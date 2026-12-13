package com.interviewpilot.dsa;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Idempotent seeder for the verified InterviewPilot DSA & Contest problem bank:
 *  1) 65 curated, verified DSA problems (dsa-13..dsa-77) covering all 27 interview topics
 *     (together with dsa-1..dsa-12 from Flyway V3/V4 -> 77 real DSA practice problems).
 *  2) 8 original story-based Weekly Contest problems (contest-story-01..08).
 *  3) Enriches every problem (including legacy dsa-1..dsa-12) with structured input/output
 *     formats, edge cases, estimated time, acceptance criteria, 3 progressive hints, and
 *     editorial markdown.
 */
@Component
@Order(5)
public class DsaInterviewBankSeeder implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(DsaInterviewBankSeeder.class);

    private static final List<String> SEED_FILES = List.of(
            "dsa-seed/interview-dsa-part1-arrays-strings-ll.json",
            "dsa-seed/interview-dsa-part2-core-topics.json",
            "dsa-seed/interview-dsa-part3-complete-topics.json",
            "dsa-seed/contest-story-problems.json"
    );

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public DsaInterviewBankSeeder(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    public record SeedTestCase(
            String id,
            String input,
            String expectedOutput,
            String explanation,
            boolean hidden
    ) {}

    public record SeedDsaProblem(
            String id,
            int problemNumber,
            String title,
            String slug,
            String difficulty,
            List<String> topics,
            String subtopic,
            List<String> companies,
            double acceptanceRate,
            String timeComplexityHint,
            String spaceComplexityHint,
            Integer estimatedMinutes,
            String description,
            String inputFormat,
            String outputFormat,
            List<String> constraints,
            List<Map<String, Object>> examples,
            List<String> edgeCases,
            List<String> acceptanceCriteria,
            List<String> hints,
            String approachSummary,
            String editorialMarkdown,
            Boolean isFree,
            Integer priceInr,
            Map<String, String> starterCode,
            List<SeedTestCase> testCases
    ) {}

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        // Retire legacy dummy placeholder rows (dsa-t01-*..dsa-t27-* with fake 'sample_1' examples)
        // and release their canonical slugs so verified curated problems (dsa-48..dsa-77) insert cleanly
        // while preserving any historical user submissions or foreign keys.
        jdbc.update("""
                UPDATE dsa_problems
                SET active = FALSE,
                    slug = CASE WHEN slug LIKE '%-legacy-%' THEN slug ELSE slug || '-legacy-' || id END
                WHERE id LIKE 'dsa-t%' AND examples_json LIKE '%sample_1%'
                """);

        Set<String> existingIds = new HashSet<>(jdbc.queryForList("SELECT id FROM dsa_problems", String.class));
        Map<String, String> idBySlug = new LinkedHashMap<>();
        for (Map<String, Object> row : jdbc.queryForList("SELECT id, slug FROM dsa_problems")) {
            if (row.get("slug") != null && row.get("id") != null) {
                idBySlug.put(String.valueOf(row.get("slug")), String.valueOf(row.get("id")));
            }
        }
        Set<String> existingTcIds = new HashSet<>(jdbc.queryForList("SELECT id FROM dsa_test_cases", String.class));

        Integer maxNumObj = jdbc.queryForObject("SELECT COALESCE(MAX(problem_number), 0) FROM dsa_problems", Integer.class);
        int nextNum = (maxNumObj != null ? maxNumObj : 0) + 1;

        int addedProblems = 0;
        int addedCases = 0;
        int enrichedExisting = 0;

        for (String resourcePath : SEED_FILES) {
            ClassPathResource res = new ClassPathResource(resourcePath);
            if (!res.exists()) {
                continue;
            }
            try (InputStream is = res.getInputStream()) {
                List<SeedDsaProblem> problems = objectMapper.readValue(is, new TypeReference<>() {});
                for (SeedDsaProblem p : problems) {
                    String edgeCasesJson = objectMapper.writeValueAsString(p.edgeCases() != null ? p.edgeCases() : List.of());
                    String acceptanceJson = objectMapper.writeValueAsString(p.acceptanceCriteria() != null ? p.acceptanceCriteria() : List.of());
                    String hintsJson = objectMapper.writeValueAsString(p.hints() != null ? p.hints() : List.of());
                    int estMinutes = p.estimatedMinutes() != null && p.estimatedMinutes() > 0
                            ? p.estimatedMinutes()
                            : defaultMinutes(p.difficulty());

                    if (existingIds.contains(p.id()) || idBySlug.containsKey(p.slug())) {
                        // Resolve the actual DB primary key (handles both ID match and slug match safely)
                        String targetProblemId = existingIds.contains(p.id()) ? p.id() : idBySlug.get(p.slug());
                        int updated = jdbc.update("""
                                UPDATE dsa_problems
                                SET input_format = COALESCE(NULLIF(input_format, ''), ?),
                                    output_format = COALESCE(NULLIF(output_format, ''), ?),
                                    edge_cases_json = CASE WHEN edge_cases_json = '[]' OR edge_cases_json IS NULL THEN ? ELSE edge_cases_json END,
                                    estimated_minutes = CASE WHEN estimated_minutes IS NULL OR estimated_minutes <= 0 THEN ? ELSE estimated_minutes END,
                                    acceptance_criteria_json = CASE WHEN acceptance_criteria_json = '[]' OR acceptance_criteria_json IS NULL THEN ? ELSE acceptance_criteria_json END,
                                    editorial_markdown = COALESCE(NULLIF(editorial_markdown, ''), ?),
                                    hints_json = ?
                                WHERE id = ?
                                """,
                                p.inputFormat() != null ? p.inputFormat() : "",
                                p.outputFormat() != null ? p.outputFormat() : "",
                                edgeCasesJson,
                                estMinutes,
                                acceptanceJson,
                                p.editorialMarkdown() != null ? p.editorialMarkdown() : "",
                                hintsJson,
                                targetProblemId
                        );
                        enrichedExisting += updated;
                        addedCases += upsertMissingTestCases(targetProblemId, p.testCases(), existingTcIds);
                        continue;
                    }

                    String topicsJson = objectMapper.writeValueAsString(p.topics() != null ? p.topics() : List.of("Arrays"));
                    String companiesJson = objectMapper.writeValueAsString(p.companies() != null ? p.companies() : List.of("Amazon", "Google"));
                    String constraintsJson = objectMapper.writeValueAsString(p.constraints() != null ? p.constraints() : List.of());
                    String examplesJson = objectMapper.writeValueAsString(p.examples() != null ? p.examples() : List.of());
                    Map<String, String> starter = (p.starterCode() != null && !p.starterCode().isEmpty())
                            ? p.starterCode()
                            : buildStarterTemplates(p.title(), p.slug());
                    String starterJson = objectMapper.writeValueAsString(starter);

                    boolean isFree = p.isFree() == null || p.isFree();
                    int price = p.priceInr() != null ? p.priceInr() : (isFree ? 0 : 49);

                    jdbc.update("""
                            INSERT INTO dsa_problems (
                                id, problem_number, title, slug, difficulty, topics_json, companies_json,
                                acceptance_rate, time_complexity_hint, space_complexity_hint, description,
                                constraints_json, examples_json, hints_json, starter_code_json,
                                approach_summary, is_free, price_inr, subtopic, external_url,
                                input_format, output_format, edge_cases_json, estimated_minutes,
                                acceptance_criteria_json, editorial_markdown
                            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                            """,
                            p.id(),
                            nextNum++,
                            p.title(),
                            p.slug(),
                            p.difficulty(),
                            topicsJson,
                            companiesJson,
                            BigDecimal.valueOf(p.acceptanceRate() > 0 ? p.acceptanceRate() : 50.0),
                            p.timeComplexityHint() != null ? p.timeComplexityHint() : "O(N)",
                            p.spaceComplexityHint() != null ? p.spaceComplexityHint() : "O(N)",
                            p.description(),
                            constraintsJson,
                            examplesJson,
                            hintsJson,
                            starterJson,
                            p.approachSummary() != null ? p.approachSummary() : "",
                            isFree,
                            price,
                            p.subtopic() != null ? p.subtopic() : "Core Interview Pattern",
                            "",
                            p.inputFormat() != null ? p.inputFormat() : "",
                            p.outputFormat() != null ? p.outputFormat() : "",
                            edgeCasesJson,
                            estMinutes,
                            acceptanceJson,
                            p.editorialMarkdown() != null ? p.editorialMarkdown() : ""
                    );
                    existingIds.add(p.id());
                    idBySlug.put(p.slug(), p.id());
                    addedProblems++;

                    addedCases += upsertMissingTestCases(p.id(), p.testCases(), existingTcIds);
                }
            } catch (Exception ex) {
                log.error("[DsaInterviewBankSeeder] Failed to load {}: {}", resourcePath, ex.getMessage(), ex);
                throw new IllegalStateException("Failed to seed DSA bank from " + resourcePath, ex);
            }
        }

        // Enrich legacy SQL-seeded dsa-1..dsa-12 with complete V13 metadata & 3 progressive hints
        enrichLegacySqlSeededProblems();

        if (addedProblems > 0 || addedCases > 0 || enrichedExisting > 0) {
            log.info("[DsaInterviewBankSeeder] Synchronized curated DSA & Contest bank: +{} problems, +{} test cases, {} enriched",
                    addedProblems, addedCases, enrichedExisting);
        }
    }

    private void enrichLegacySqlSeededProblems() {
        List<Map<String, Object>> legacy = jdbc.queryForList("""
                SELECT id, title, difficulty, topics_json, time_complexity_hint, space_complexity_hint,
                       examples_json, hints_json, approach_summary
                FROM dsa_problems
                WHERE active = TRUE AND (input_format IS NULL OR input_format = '' OR editorial_markdown IS NULL OR editorial_markdown = '')
                """);
        for (Map<String, Object> row : legacy) {
            String id = String.valueOf(row.get("id"));
            String title = String.valueOf(row.get("title"));
            String diff = String.valueOf(row.get("difficulty"));
            String tc = row.get("time_complexity_hint") != null ? String.valueOf(row.get("time_complexity_hint")) : "O(N)";
            String sc = row.get("space_complexity_hint") != null ? String.valueOf(row.get("space_complexity_hint")) : "O(N)";
            String approach = row.get("approach_summary") != null ? String.valueOf(row.get("approach_summary")) : "";

            List<String> existingHints = new ArrayList<>();
            try {
                existingHints = objectMapper.readValue(String.valueOf(row.get("hints_json")), new TypeReference<>() {});
            } catch (Exception ignored) {}

            while (existingHints.size() < 3) {
                if (existingHints.isEmpty()) {
                    existingHints.add("Carefully trace the sample inputs for " + title + " and write down the exact input/output invariant.");
                } else if (existingHints.size() == 1) {
                    existingHints.add("Consider how an auxiliary data structure or pointer invariant eliminates nested brute-force scans.");
                } else {
                    existingHints.add("Key insight: structure the traversal to maintain optimal " + tc + " time and " + sc + " space across all edge cases.");
                }
            }

            List<String> edgeCases = List.of(
                    "Smallest valid input size allowed by the constraints.",
                    "Duplicate, negative, or boundary values (where permitted by the specification).",
                    "Large input stress case validating " + tc + " runtime without Time Limit Exceeded."
            );
            List<String> criteria = List.of(
                    "All public examples and confidential hidden test cases pass cleanly.",
                    "Solution targets " + tc + " time and " + sc + " space complexity.",
                    "Zero unhandled exceptions or off-by-one boundary defects."
            );
            String editorial = "### Optimal Approach — " + title + "\n\n"
                    + "#### Intuition & Algorithm\n"
                    + (approach.isBlank() ? "Apply the optimal algorithmic pattern matching the problem constraints." : approach)
                    + "\n\n#### Complexity Analysis\n"
                    + "- **Time Complexity:** `" + tc + "`\n"
                    + "- **Space Complexity:** `" + sc + "`\n";

            List<Map<String, Object>> existingExamples = new ArrayList<>();
            try {
                existingExamples = objectMapper.readValue(String.valueOf(row.get("examples_json")), new TypeReference<>() {});
            } catch (Exception ignored) {}

            if (existingExamples.size() < 2) {
                List<Map<String, Object>> pubCases = jdbc.queryForList("""
                        SELECT input_data, expected_output, explanation
                        FROM dsa_test_cases
                        WHERE problem_id = ? AND is_hidden = FALSE
                        ORDER BY sort_order ASC
                        """, id);
                for (Map<String, Object> tcRow : pubCases) {
                    if (existingExamples.size() >= 2) break;
                    String tcIn = String.valueOf(tcRow.get("input_data"));
                    String tcOut = String.valueOf(tcRow.get("expected_output"));
                    boolean alreadyPresent = existingExamples.stream()
                            .anyMatch(ex -> tcOut.equals(String.valueOf(ex.get("output"))) && tcIn.equals(String.valueOf(ex.get("input"))));
                    if (!alreadyPresent) {
                        String tcExp = tcRow.get("explanation") != null && !String.valueOf(tcRow.get("explanation")).isBlank()
                                ? String.valueOf(tcRow.get("explanation"))
                                : "Demonstrates expected behavior on a verified public test case for " + title + ".";
                        Map<String, Object> exMap = new LinkedHashMap<>();
                        exMap.put("input", tcIn);
                        exMap.put("output", tcOut);
                        exMap.put("explanation", tcExp);
                        existingExamples.add(exMap);
                    }
                }
            }

            try {
                jdbc.update("""
                        UPDATE dsa_problems
                        SET input_format = COALESCE(NULLIF(input_format, ''), ?),
                            output_format = COALESCE(NULLIF(output_format, ''), ?),
                            edge_cases_json = CASE WHEN edge_cases_json = '[]' OR edge_cases_json IS NULL THEN ? ELSE edge_cases_json END,
                            estimated_minutes = CASE WHEN estimated_minutes IS NULL OR estimated_minutes <= 0 THEN ? ELSE estimated_minutes END,
                            acceptance_criteria_json = CASE WHEN acceptance_criteria_json = '[]' OR acceptance_criteria_json IS NULL THEN ? ELSE acceptance_criteria_json END,
                            editorial_markdown = COALESCE(NULLIF(editorial_markdown, ''), ?),
                            examples_json = ?,
                            hints_json = ?
                        WHERE id = ?
                        """,
                        "Structured function arguments / standard input matching the examples shown below for " + title + ".",
                        "Exact return value or formatted output matching the problem specification.",
                        objectMapper.writeValueAsString(edgeCases),
                        defaultMinutes(diff),
                        objectMapper.writeValueAsString(criteria),
                        editorial,
                        objectMapper.writeValueAsString(existingExamples),
                        objectMapper.writeValueAsString(existingHints),
                        id
                );
            } catch (Exception ignored) {}
        }
    }

    private int defaultMinutes(String difficulty) {
        if ("Easy".equalsIgnoreCase(difficulty)) return 15;
        if ("Hard".equalsIgnoreCase(difficulty)) return 35;
        return 25;
    }

    private int upsertMissingTestCases(String targetProblemId, List<SeedTestCase> testCases, Set<String> existingTcIds) {
        if (testCases == null || testCases.isEmpty() || targetProblemId == null || targetProblemId.isBlank()) {
            return 0;
        }
        List<Object[]> batch = new ArrayList<>();
        int sortOrder = 1;
        for (SeedTestCase tc : testCases) {
            if (!existingTcIds.contains(tc.id())) {
                batch.add(new Object[]{
                        tc.id(), targetProblemId, tc.input(), tc.expectedOutput(),
                        tc.explanation() != null ? tc.explanation() : "",
                        tc.hidden(), sortOrder
                });
                existingTcIds.add(tc.id());
            }
            sortOrder++;
        }
        if (!batch.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO dsa_test_cases (id, problem_id, input_data, expected_output, explanation, is_hidden, sort_order)
                    VALUES (?,?,?,?,?,?,?)
                    """, batch);
        }
        return batch.size();
    }

    private Map<String, String> buildStarterTemplates(String title, String slug) {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("Java", """
                import java.util.*;

                class Solution {
                    // Read the exact input format from `input` and return the formatted output string.
                    public String solve(String input) {
                        String[] lines = input.trim().split("\\\\R+");
                        // Implement %s
                        return "";
                    }
                }
                """.formatted(title));
        map.put("Python", """
                def solve(data: str):
                    lines = [line.strip() for line in data.strip().splitlines() if line.strip()]
                    # Implement %s
                    return ""
                """.formatted(title));
        map.put("JavaScript", """
                function solve(input) {
                  const lines = input.trim().split(/\\r?\\n/).map((l) => l.trim()).filter(Boolean);
                  // Implement %s
                  return '';
                }
                """.formatted(title));
        map.put("TypeScript", """
                export function solve(input: string): string {
                  const lines: string[] = input.trim().split(/\\r?\\n/).map((l: string) => l.trim()).filter(Boolean);
                  // Implement %s
                  return '';
                }
                """.formatted(title));
        map.put("C++", """
                #include <bits/stdc++.h>
                using namespace std;

                int main() {
                    ios::sync_with_stdio(false);
                    cin.tie(nullptr);
                    // Implement %s (%s)
                    return 0;
                }
                """.formatted(title, slug));
        return map;
    }
}
