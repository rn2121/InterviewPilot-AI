package com.interviewpilot.assistant;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.assistant.AiAssistantDtos.DsaHelpRequest;
import com.interviewpilot.assistant.AiAssistantDtos.DsaHelpResponse;
import com.interviewpilot.assistant.AiProviderClient.AiCallResult;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.exception.ApiException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * DSA Progressive Learning & Debugging Helper Service.
 *
 * Security & Honesty Rules:
 * - NEVER reads or exposes hidden DSA test cases (`is_hidden = TRUE`).
 * - NEVER claims code was executed or verified; directs users to Run/Submit in the compiler.
 * - Explicitly reports `liveAiAvailable = false` when no external LLM key is configured.
 */
@Service
public class AiAssistantService {

    private static final String VERIFICATION_DISCLAIMER =
            "Guidance and code examples are NOT automatically executed. Use Run Code or Submit Code in the DSA Workspace to verify against server test cases.";

    private final JdbcTemplate jdbc;
    private final AiProviderClient aiClient;
    private final CryptoAndJsonUtils jsonUtils;

    public AiAssistantService(
            JdbcTemplate jdbc,
            AiProviderClient aiClient,
            CryptoAndJsonUtils jsonUtils
    ) {
        this.jdbc = jdbc;
        this.aiClient = aiClient;
        this.jsonUtils = jsonUtils;
    }

    public DsaHelpResponse dsaHelp(UUID userId, DsaHelpRequest req) {
        String mode = normalizeDsaMode(req.mode());
        String language = safe(req.language(), "Python");

        // Load ONLY public metadata if problemId is provided (NEVER hidden test cases!)
        Map<String, Object> problemRow = null;
        if (req.problemId() != null && !req.problemId().isBlank()) {
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    SELECT id, title, difficulty, topics_json, description, constraints_json,
                           examples_json, hints_json, time_complexity_hint, space_complexity_hint,
                           approach_summary, starter_code_json
                    FROM dsa_problems
                    WHERE id = ? AND active = TRUE
                    """, req.problemId().trim());
            if (!rows.isEmpty()) {
                problemRow = rows.getFirst();
            }
        }

        String problemTitle = problemRow != null
                ? String.valueOf(problemRow.get("title"))
                : "Custom DSA Problem";
        String statement = problemRow != null
                ? String.valueOf(problemRow.get("description"))
                : safe(req.problemStatement(), "");
        if (statement.isBlank()) {
            throw ApiException.badRequest("Provide either a valid problemId or a problemStatement.");
        }

        List<String> dbTopics = problemRow != null
                ? jsonUtils.fromJson(String.valueOf(problemRow.get("topics_json")), new TypeReference<>() {}, List.of())
                : List.of("Algorithms");
        List<String> dbHints = problemRow != null
                ? jsonUtils.fromJson(String.valueOf(problemRow.get("hints_json")), new TypeReference<>() {}, List.of())
                : List.of();
        List<String> dbConstraints = problemRow != null
                ? jsonUtils.fromJson(String.valueOf(problemRow.get("constraints_json")), new TypeReference<>() {}, List.of())
                : List.of();
        String expectedTime = problemRow != null ? safe((String) problemRow.get("time_complexity_hint"), "O(N)") : "Analyze constraints";
        String expectedSpace = problemRow != null ? safe((String) problemRow.get("space_complexity_hint"), "O(N)") : "O(N)";
        String approachSummary = problemRow != null ? safe((String) problemRow.get("approach_summary"), "") : "";

        String systemPrompt = switch (mode) {
            case "HINT" -> "You are a DSA mentor in HINT MODE. Give 2 concise progressive hints and edge cases to think about. STRICT RULE: Do NOT write full solution code or spoil the complete implementation.";
            case "APPROACH" -> "You are a DSA mentor in APPROACH MODE. Explain the intuition, data structures, step-by-step algorithm walkthrough, edge cases, and Time/Space complexity. Do NOT paste full production code yet.";
            case "DEBUG" -> "You are a DSA debugging mentor. Inspect the user's code, compiler/runtime output, and execution status. Identify likely root causes, explain why it failed, and suggest targeted corrections without claiming you executed the code.";
            default -> "You are a DSA mentor in FULL SOLUTION MODE. Provide a clean, optimal " + language + " solution, line-by-line explanation of key blocks, edge cases, and exact Time/Space complexity. Never claim you executed the code.";
        };

        StringBuilder userPrompt = new StringBuilder();
        userPrompt.append("Problem: ").append(problemTitle).append("\n")
                .append("Language: ").append(language).append("\n")
                .append("Statement:\n").append(statement).append("\n");
        if (!dbConstraints.isEmpty()) {
            userPrompt.append("Constraints: ").append(String.join("; ", dbConstraints)).append("\n");
        }
        if (req.userCode() != null && !req.userCode().isBlank()) {
            userPrompt.append("User's Current Code:\n```").append(language).append("\n")
                    .append(req.userCode().substring(0, Math.min(req.userCode().length(), 3500))).append("\n```\n");
        }
        if (req.executionStatus() != null && !req.executionStatus().isBlank()) {
            userPrompt.append("Latest Execution Status: ").append(req.executionStatus()).append("\n");
        }
        if (req.compilerOutput() != null && !req.compilerOutput().isBlank()) {
            userPrompt.append("Compiler / Runtime Output:\n").append(req.compilerOutput()).append("\n");
        }
        if (req.customInput() != null && !req.customInput().isBlank()) {
            userPrompt.append("Custom Input:\n").append(req.customInput()).append("\n");
        }

        AiCallResult aiResult = aiClient.complete(systemPrompt, List.of(), userPrompt.toString(), 1100);

        List<String> hints = new ArrayList<>();
        if (!dbHints.isEmpty()) {
            hints.addAll(dbHints);
        } else {
            hints.add("Identify the core invariant from the constraints and verify a brute-force baseline first.");
            hints.add("Look for repeated work you can eliminate using " + String.join(" / ", dbTopics) + ".");
        }

        List<String> edgeCases = List.of(
                "Minimum input size (N = 1 or empty string/list).",
                "Duplicate values, negative numbers, or zero values.",
                "64-bit integer overflow when summing or multiplying large constraints.",
                "Exact whitespace/newline formatting matching Output Format."
        );

        List<String> algoSteps = new ArrayList<>();
        String explanation;
        String codeSnippet = null;
        List<String> lineNotes = new ArrayList<>();
        String debugDiagnosis = null;
        String disclaimer = null;

        if (aiResult.liveAiUsed() && aiResult.content() != null) {
            explanation = aiResult.content();
            if ("FULL_SOLUTION".equals(mode) || "DEBUG".equals(mode)) {
                codeSnippet = extractFirstCodeBlock(aiResult.content());
            }
            if ("DEBUG".equals(mode)) {
                debugDiagnosis = "Analyzed using your submitted code and compiler/execution feedback.";
            }
        } else {
            disclaimer = "Live AI provider is not configured (" + aiResult.providerStatus()
                    + "). Providing structured, verified platform guidance grounded in the problem metadata and compiler output.";
            switch (mode) {
                case "HINT" -> explanation = "Start by focusing on the core pattern behind **" + problemTitle + "** ("
                        + String.join(", ", dbTopics) + "). Try tracing the smallest non-trivial example by hand before writing code — no full solution is spoiled in Hint Mode.";
                case "APPROACH" -> {
                    explanation = !approachSummary.isBlank()
                            ? "**Optimal Approach for " + problemTitle + ":**\n" + approachSummary
                            : "Break **" + problemTitle + "** down using **" + String.join(", ", dbTopics)
                                    + "**. Target **" + expectedTime + "** time and **" + expectedSpace + "** space.";
                    algoSteps.add("1. Parse the exact Input Format cleanly (trim empty lines and split tokens).");
                    algoSteps.add("2. Apply the core " + String.join(" + ", dbTopics) + " invariant: "
                            + (!approachSummary.isBlank() ? approachSummary : "eliminate nested scans by maintaining auxiliary state."));
                    algoSteps.add("3. Trace all sample examples and boundary cases before clicking Submit Code.");
                }
                case "DEBUG" -> {
                    debugDiagnosis = diagnoseCompilerAndCode(req.executionStatus(), req.compilerOutput(), req.userCode(), language);
                    explanation = "**Debug Analysis for " + problemTitle + " (" + language + "):**\n" + debugDiagnosis;
                    algoSteps.add("1. Fix the top-most compiler/runtime issue identified above first.");
                    algoSteps.add("2. Test a minimal case using the Custom Input tab and compare stdout character-by-character.");
                    algoSteps.add("3. Re-run with Run Code before clicking Submit Code.");
                    lineNotes.add("Check input line parsing (e.g., handling trailing spaces or blank lines).");
                    lineNotes.add("Confirm return format matches Expected Output (spacing, casing `true`/`false`, newlines).");
                }
                default -> {
                    explanation = "**Structured Solution Guide for " + problemTitle + " (" + language + "):**\n"
                            + (!approachSummary.isBlank()
                                    ? approachSummary
                                    : "Use an optimal " + String.join(" / ", dbTopics) + " algorithm targeting " + expectedTime + " time.");
                    algoSteps.add("1. Parse input strictly per the Input Format specification.");
                    algoSteps.add("2. Maintain the optimal " + String.join(" / ", dbTopics) + " state achieving " + expectedTime + " time.");
                    algoSteps.add("3. Format output exactly as required and verify via Run Code & Submit Code.");
                    codeSnippet = buildAnnotatedTemplate(problemRow, problemTitle, language, approachSummary);
                    lineNotes.add("Entrypoint matches the InterviewPilot execution harness for " + language + ".");
                    lineNotes.add("Target Complexity: Time " + expectedTime + " · Space " + expectedSpace + ".");
                }
            }
        }

        return new DsaHelpResponse(
                req.conversationId(), mode, problemTitle, language,
                aiResult.liveAiUsed(), aiResult.providerStatus(), disclaimer,
                explanation,
                "HINT".equals(mode) ? hints : hints.subList(0, Math.min(1, hints.size())),
                edgeCases, algoSteps, codeSnippet, lineNotes,
                expectedTime, expectedSpace, debugDiagnosis, VERIFICATION_DISCLAIMER
        );
    }

    private String diagnoseCompilerAndCode(String status, String compilerOut, String userCode, String language) {
        String st = status != null ? status : "";
        String out = compilerOut != null ? compilerOut : "";
        String code = userCode != null ? userCode : "";
        List<String> findings = new ArrayList<>();

        if (code.isBlank()) {
            findings.add("Your editor code is empty — start from the problem's starter template.");
        }
        if (st.toLowerCase(Locale.ROOT).contains("compilation") || out.contains("SyntaxError") || out.contains("error:")) {
            findings.add("Compilation/Syntax error detected: inspect the first line number reported in Compiler Output for missing colons, parentheses, semicolons, or mismatched types.");
            if (!out.isBlank()) {
                findings.add("Reported diagnostic: `" + out.lines().findFirst().orElse("").trim() + "`");
            }
        } else if (st.toLowerCase(Locale.ROOT).contains("runtime") || out.contains("Exception") || out.contains("Traceback")) {
            findings.add("Runtime crash detected: check for index-out-of-bounds, empty-line parsing (`split()` on blank lines), division by zero, or null dereference.");
            if (!out.isBlank()) {
                findings.add("Stderr excerpt: `" + out.lines().reduce((a, b) -> b).orElse("").trim() + "`");
            }
        } else if (st.toLowerCase(Locale.ROOT).contains("time limit")) {
            findings.add("Time Limit Exceeded: look for nested O(N^2) loops or unmemoized recursion and replace with hashing, sorting, sliding window, or DP.");
        } else if (st.toLowerCase(Locale.ROOT).contains("wrong")) {
            findings.add("Wrong Answer: your code compiled and ran cleanly, so check edge cases (negative numbers, duplicates, off-by-one bounds, or exact output formatting like `0 1` vs `[0, 1]`).");
        } else {
            findings.add("No execution error was attached yet. Click **Run Code** first so I can inspect the exact stdout/stderr, or trace edge cases in " + language + ".");
        }
        return String.join("\n- ", findings);
    }

    private String buildAnnotatedTemplate(Map<String, Object> problemRow, String title, String language, String approach) {
        if (problemRow != null && problemRow.get("starter_code_json") != null) {
            Map<String, String> starters = jsonUtils.fromJson(
                    String.valueOf(problemRow.get("starter_code_json")), new TypeReference<>() {}, Map.of());
            String base = starters.getOrDefault(language, starters.getOrDefault("Python", ""));
            if (!base.isBlank()) {
                String commentPrefix = "Python".equalsIgnoreCase(language) ? "# " : "// ";
                return commentPrefix + "Optimal Approach (" + title + "): " + safe(approach, "Apply optimal pattern")
                        + "\n" + base;
            }
        }
        return "// Implement optimal solution for " + title + " in " + language;
    }

    private String normalizeDsaMode(String raw) {
        String m = raw == null ? "HINT" : raw.trim().toUpperCase(Locale.ROOT);
        return switch (m) {
            case "HINT", "APPROACH", "FULL_SOLUTION", "DEBUG" -> m;
            default -> throw ApiException.badRequest("Invalid DSA mode: " + raw + ". Allowed: HINT, APPROACH, FULL_SOLUTION, DEBUG.");
        };
    }

    private String extractFirstCodeBlock(String markdown) {
        int start = markdown.indexOf("```");
        if (start < 0) return null;
        int lineEnd = markdown.indexOf('\n', start);
        if (lineEnd < 0) return null;
        int end = markdown.indexOf("```", lineEnd);
        if (end < 0) return null;
        return markdown.substring(lineEnd + 1, end).trim();
    }

    private String safe(String v, String fallback) {
        return (v == null || v.isBlank()) ? fallback : v.trim();
    }
}
