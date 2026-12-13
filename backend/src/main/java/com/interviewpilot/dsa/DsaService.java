package com.interviewpilot.dsa;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.dsa.DsaDtos.*;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class DsaService {

    private final JdbcTemplate jdbc;
    private final EntitlementService entitlementService;
    private final CodeExecutionProvider executionProvider;
    private final Judge0DriverHarness driverHarness;
    private final CryptoAndJsonUtils jsonUtils;

    public DsaService(
            JdbcTemplate jdbc,
            EntitlementService entitlementService,
            CodeExecutionProvider executionProvider,
            Judge0DriverHarness driverHarness,
            CryptoAndJsonUtils jsonUtils
    ) {
        this.jdbc = jdbc;
        this.entitlementService = entitlementService;
        this.executionProvider = executionProvider;
        this.driverHarness = driverHarness;
        this.jsonUtils = jsonUtils;
    }

    public List<DsaTopicView> listTopics(UUID userId) {
        List<Map<String, Object>> allProblems = jdbc.queryForList(
                "SELECT id, difficulty, topics_json FROM dsa_problems WHERE active = TRUE AND id NOT LIKE 'contest-story-%'"
        );
        java.util.Set<String> solvedIds = userId != null
                ? new java.util.HashSet<>(jdbc.queryForList(
                        "SELECT problem_id FROM dsa_user_progress WHERE user_id = ? AND status = 'SOLVED'",
                        String.class, userId))
                : java.util.Set.of();

        return jdbc.query("SELECT id, name FROM dsa_topics ORDER BY name ASC", (rs, idx) -> {
            String name = rs.getString("name");
            String needle = name.toLowerCase();
            long total = 0, solved = 0, easy = 0, med = 0, hard = 0;
            for (Map<String, Object> p : allProblems) {
                String tj = p.get("topics_json") != null ? String.valueOf(p.get("topics_json")).toLowerCase() : "";
                boolean match = tj.contains("\"" + needle + "\"")
                        || (needle.equals("hashing") && tj.contains("\"hash map\""))
                        || (needle.equals("heaps and priority queues") && (tj.contains("\"heaps\"") || tj.contains("\"heap\"")))
                        || (needle.equals("greedy algorithms") && tj.contains("\"greedy\""))
                        || (needle.equals("stacks") && tj.contains("\"stack\""))
                        || (needle.equals("queues") && tj.contains("\"queue\""))
                        || (needle.equals("linked lists") && tj.contains("\"linked list\""));
                if (match) {
                    total++;
                    if (solvedIds.contains(String.valueOf(p.get("id")))) solved++;
                    String diff = String.valueOf(p.get("difficulty"));
                    if ("Easy".equalsIgnoreCase(diff)) easy++;
                    else if ("Medium".equalsIgnoreCase(diff)) med++;
                    else if ("Hard".equalsIgnoreCase(diff)) hard++;
                }
            }
            int pct = total > 0 ? (int) Math.round((solved * 100.0) / total) : 0;
            return new DsaTopicView(rs.getString("id"), name, total, solved, easy, med, hard, pct);
        });
    }

    public List<DsaTopicView> listTopics() {
        return listTopics(null);
    }

    public PageResponse<DsaProblemSummaryView> listProblems(
            UUID userId, String difficulty, String topic, String search, int page, int size
    ) {
        return listProblems(userId, difficulty, topic, search, null, null, page, size);
    }

    public PageResponse<DsaProblemSummaryView> listProblems(
            UUID userId, String difficulty, String topic, String search, String status, Boolean bookmarkedOnly, int page, int size
    ) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));

        StringBuilder where = new StringBuilder(" WHERE active = TRUE AND id NOT LIKE 'contest-story-%'");
        List<Object> params = new ArrayList<>();
        if (difficulty != null && !difficulty.isBlank()) {
            where.append(" AND LOWER(difficulty) = LOWER(?)");
            params.add(difficulty.trim());
        }
        if (topic != null && !topic.isBlank()) {
            String t = topic.trim().toLowerCase();
            if (t.equals("hashing")) {
                where.append(" AND (LOWER(topics_json) LIKE ? OR LOWER(topics_json) LIKE ?)");
                params.add("%\"hashing\"%");
                params.add("%\"hash map\"%");
            } else if (t.equals("heaps and priority queues")) {
                where.append(" AND (LOWER(topics_json) LIKE ? OR LOWER(topics_json) LIKE ?)");
                params.add("%\"heaps and priority queues\"%");
                params.add("%\"heaps\"%");
            } else if (t.equals("greedy algorithms")) {
                where.append(" AND (LOWER(topics_json) LIKE ? OR LOWER(topics_json) LIKE ?)");
                params.add("%\"greedy algorithms\"%");
                params.add("%\"greedy\"%");
            } else if (t.equals("stacks")) {
                where.append(" AND (LOWER(topics_json) LIKE ? OR LOWER(topics_json) LIKE ?)");
                params.add("%\"stacks\"%");
                params.add("%\"stack\"%");
            } else if (t.equals("queues")) {
                where.append(" AND (LOWER(topics_json) LIKE ? OR LOWER(topics_json) LIKE ?)");
                params.add("%\"queues\"%");
                params.add("%\"queue\"%");
            } else if (t.equals("linked lists")) {
                where.append(" AND (LOWER(topics_json) LIKE ? OR LOWER(topics_json) LIKE ?)");
                params.add("%\"linked lists\"%");
                params.add("%\"linked list\"%");
            } else {
                where.append(" AND LOWER(topics_json) LIKE LOWER(?)");
                params.add("%" + topic.trim() + "%");
            }
        }
        if (search != null && !search.isBlank()) {
            where.append(" AND (LOWER(title) LIKE LOWER(?) OR LOWER(slug) LIKE LOWER(?) OR LOWER(topics_json) LIKE LOWER(?))");
            String pattern = "%" + search.trim() + "%";
            params.add(pattern);
            params.add(pattern);
            params.add(pattern);
        }

        Map<String, Map<String, Object>> progressMap = new HashMap<>();
        for (Map<String, Object> row : jdbc.queryForList(
                "SELECT problem_id, status, attempts_count, best_runtime_ms FROM dsa_user_progress WHERE user_id = ?",
                userId
        )) {
            progressMap.put(String.valueOf(row.get("problem_id")), row);
        }

        java.util.Set<String> bookmarkedIds = new java.util.HashSet<>(jdbc.queryForList(
                "SELECT item_key FROM bookmarks WHERE user_id = ? AND LOWER(module) = 'dsa'",
                String.class, userId
        ));

        List<DsaProblemSummaryView> allMatched = jdbc.query(
                "SELECT * FROM dsa_problems" + where + " ORDER BY problem_number ASC",
                (rs, idx) -> {
                    String pid = rs.getString("id");
                    boolean isFree = rs.getBoolean("is_free");
                    EntitlementService.AccessCheckResult access =
                            entitlementService.checkAccess(userId, pid, "dsa_problem", isFree);
                    Map<String, Object> prog = progressMap.get(pid);
                    String userStatus = prog != null ? String.valueOf(prog.get("status")) : "UNATTEMPTED";
                    int attempts = prog != null ? ((Number) prog.get("attempts_count")).intValue() : 0;
                    Integer bestMs = prog != null && prog.get("best_runtime_ms") != null
                            ? ((Number) prog.get("best_runtime_ms")).intValue() : null;
                    boolean isBookmarked = bookmarkedIds.contains(pid) || bookmarkedIds.contains("dsa-" + pid);

                    int estMins = rs.getObject("estimated_minutes") != null ? rs.getInt("estimated_minutes") : 25;
                    return new DsaProblemSummaryView(
                            pid, rs.getInt("problem_number"), rs.getString("title"), rs.getString("slug"),
                            rs.getString("difficulty"),
                            jsonUtils.fromJson(rs.getString("topics_json"), new TypeReference<>() {}, List.of()),
                            rs.getString("subtopic"),
                            jsonUtils.fromJson(rs.getString("companies_json"), new TypeReference<>() {}, List.of()),
                            rs.getBigDecimal("acceptance_rate"),
                            estMins,
                            rs.getString("external_url"),
                            isFree, rs.getInt("price_inr"),
                            access.accessStatus(), access.allowed(),
                            userStatus, attempts, bestMs, isBookmarked
                    );
                },
                params.toArray()
        );

        if (status != null && !status.isBlank()) {
            String st = status.trim().toUpperCase();
            allMatched = allMatched.stream().filter(p -> {
                if ("SOLVED".equals(st)) return "SOLVED".equalsIgnoreCase(p.userStatus());
                if ("UNSOLVED".equals(st)) return !"SOLVED".equalsIgnoreCase(p.userStatus());
                return st.equalsIgnoreCase(p.userStatus());
            }).toList();
        }
        if (Boolean.TRUE.equals(bookmarkedOnly)) {
            allMatched = allMatched.stream().filter(DsaProblemSummaryView::bookmarked).toList();
        }

        long total = allMatched.size();
        int from = Math.min(allMatched.size(), safePage * safeSize);
        int to = Math.min(allMatched.size(), from + safeSize);
        List<DsaProblemSummaryView> items = allMatched.subList(from, to);

        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);
        return new PageResponse<>(items, safePage, safeSize, total, totalPages, safePage == 0, safePage + 1 >= totalPages);
    }

    public DsaProblemDetailView getProblemDetail(UUID userId, String problemId) {
        return getProblemDetail(userId, problemId, false);
    }

    public DsaProblemDetailView getProblemDetail(UUID userId, String problemId, boolean revealEditorial) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM dsa_problems WHERE id = ? AND active = TRUE", problemId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("DSA problem not found: " + problemId);
        }
        Map<String, Object> r = rows.getFirst();
        boolean isFree = Boolean.TRUE.equals(r.get("is_free"));
        entitlementService.requireAccess(userId, problemId, "dsa_problem", isFree);

        // STRICT SECURITY RULE: Never expose hidden test cases (`is_hidden = TRUE`)
        List<DsaPublicTestCaseView> sampleCases = jdbc.query(
                "SELECT id, input_data, expected_output, explanation FROM dsa_test_cases WHERE problem_id = ? AND is_hidden = FALSE ORDER BY sort_order ASC",
                (rs, idx) -> new DsaPublicTestCaseView(
                        rs.getString("id"), unescapeSeedText(rs.getString("input_data")),
                        unescapeSeedText(rs.getString("expected_output")), rs.getString("explanation")
                ),
                problemId
        );
        Long hiddenCountObj = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dsa_test_cases WHERE problem_id = ? AND is_hidden = TRUE",
                Long.class, problemId
        );
        int hiddenCount = hiddenCountObj != null ? hiddenCountObj.intValue() : 0;

        List<String> statusRows = jdbc.queryForList(
                "SELECT status FROM dsa_user_progress WHERE user_id = ? AND problem_id = ?",
                String.class, userId, problemId
        );
        String userStatus = statusRows.isEmpty() ? "UNATTEMPTED" : statusRows.getFirst();
        // Only reveal editorial/approach after user solves the problem OR explicitly requests it
        boolean editorialUnlocked = "SOLVED".equals(userStatus) || revealEditorial;
        String approach = editorialUnlocked ? (String) r.get("approach_summary") : null;
        String editorialMd = editorialUnlocked ? (String) r.get("editorial_markdown") : null;

        List<String> topicsList = jsonUtils.fromJson(String.valueOf(r.get("topics_json")), new TypeReference<>() {}, List.of());
        String primaryTopic = topicsList.isEmpty() ? "" : topicsList.getFirst();
        List<SimilarProblemView> similarProblems = primaryTopic.isBlank()
                ? List.of()
                : jdbc.query("""
                        SELECT id, problem_number, title, difficulty, topics_json
                        FROM dsa_problems
                        WHERE active = TRUE AND id <> ? AND id NOT LIKE 'contest-story-%'
                          AND LOWER(topics_json) LIKE LOWER(?)
                        ORDER BY problem_number ASC
                        LIMIT 4
                        """,
                        (rs, idx) -> new SimilarProblemView(
                                rs.getString("id"),
                                rs.getInt("problem_number"),
                                rs.getString("title"),
                                rs.getString("difficulty"),
                                jsonUtils.fromJson(rs.getString("topics_json"), new TypeReference<>() {}, List.of())
                        ),
                        problemId, "%" + primaryTopic + "%");

        int estMinutes = r.get("estimated_minutes") instanceof Number n ? n.intValue() : 25;
        return new DsaProblemDetailView(
                problemId,
                ((Number) r.get("problem_number")).intValue(),
                String.valueOf(r.get("title")),
                String.valueOf(r.get("slug")),
                String.valueOf(r.get("difficulty")),
                topicsList,
                (String) r.get("subtopic"),
                jsonUtils.fromJson(String.valueOf(r.get("companies_json")), new TypeReference<>() {}, List.of()),
                (BigDecimal) r.get("acceptance_rate"),
                estMinutes,
                (String) r.get("time_complexity_hint"),
                (String) r.get("space_complexity_hint"),
                (String) r.get("external_url"),
                String.valueOf(r.get("description")),
                (String) r.get("input_format"),
                (String) r.get("output_format"),
                jsonUtils.fromJson(String.valueOf(r.get("constraints_json")), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(String.valueOf(r.get("examples_json")), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(r.get("edge_cases_json") != null ? String.valueOf(r.get("edge_cases_json")) : "[]", new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(r.get("acceptance_criteria_json") != null ? String.valueOf(r.get("acceptance_criteria_json")) : "[]", new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(String.valueOf(r.get("hints_json")), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(String.valueOf(r.get("starter_code_json")), new TypeReference<>() {}, Map.of()),
                approach,
                editorialMd,
                editorialUnlocked,
                isFree,
                ((Number) r.get("price_inr")).intValue(),
                isFree ? "FREE" : "PURCHASED_UNLOCKED",
                true,
                userStatus,
                sampleCases,
                hiddenCount,
                similarProblems
        );
    }

    @Transactional
    public CodeExecutionResponse runOrSubmit(UUID userId, String problemId, String mode, CodeExecutionRequest req) {
        String normalizedMode = "SUBMIT".equalsIgnoreCase(mode) ? "SUBMIT" : "RUN";
        if (req.sourceCode() == null || req.sourceCode().isBlank()) {
            throw ApiException.badRequest("Source code cannot be empty.");
        }
        if (!executionProvider.supportsLanguage(req.language())) {
            throw ApiException.badRequest("Unsupported language: " + req.language() + ". Supported: Java, C++, Python, JavaScript, TypeScript.");
        }

        List<Map<String, Object>> probRows = jdbc.queryForList(
                "SELECT id, title, is_free FROM dsa_problems WHERE id = ? AND active = TRUE", problemId);
        if (probRows.isEmpty()) {
            throw ApiException.notFound("DSA problem not found: " + problemId);
        }
        Map<String, Object> prob = probRows.getFirst();
        String problemTitle = String.valueOf(prob.get("title"));
        entitlementService.requireAccess(userId, problemId, "dsa_problem", Boolean.TRUE.equals(prob.get("is_free")));

        boolean hasCustomInput = "RUN".equals(normalizedMode)
                && req.customInput() != null
                && !req.customInput().isBlank();

        String tcSql = "RUN".equals(normalizedMode)
                ? "SELECT id, input_data, expected_output, is_hidden FROM dsa_test_cases WHERE problem_id = ? AND is_hidden = FALSE ORDER BY sort_order ASC"
                : "SELECT id, input_data, expected_output, is_hidden FROM dsa_test_cases WHERE problem_id = ? ORDER BY sort_order ASC";
        List<TestCaseRow> testCases = hasCustomInput
                ? List.of(new TestCaseRow("custom-input", unescapeSeedText(req.customInput()), null, false))
                : jdbc.query(tcSql, (rs, idx) -> new TestCaseRow(
                        rs.getString("id"),
                        unescapeSeedText(rs.getString("input_data")),
                        unescapeSeedText(rs.getString("expected_output")),
                        rs.getBoolean("is_hidden")
                ), problemId);

        UUID submissionId = UUID.randomUUID();
        Instant now = Instant.now();

        // Honest unconfigured Judge0 handling: NEVER fabricates Accepted!
        if (!executionProvider.isConfigured()) {
            String notice = "External code execution provider (Judge0) is not configured on the backend. Set JUDGE0_BASE_URL to enable real isolated compilation and test evaluation.";
            jdbc.update("""
                    INSERT INTO dsa_submissions (id, user_id, problem_id, mode, language, source_code, status, runtime_ms, memory_mb, passed_cases, total_cases, compiler_output, execution_engine, submitted_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """,
                    submissionId, userId, problemId, normalizedMode, req.language().trim(), req.sourceCode(),
                    "PROVIDER_UNCONFIGURED", 0, BigDecimal.ZERO, 0, testCases.size(), notice,
                    executionProvider.providerName(), Timestamp.from(now)
            );
            return new CodeExecutionResponse(
                    submissionId, problemId, problemTitle, normalizedMode, req.language().trim(),
                    "PROVIDER_UNCONFIGURED", false, notice, 0, BigDecimal.ZERO,
                    0, testCases.size(), executionProvider.providerName(), false, notice,
                    List.of(), now
            );
        }

        int passedCases = 0;
        int totalRuntimeMs = 0;
        BigDecimal maxMemoryMb = BigDecimal.ZERO;
        boolean compiled = true;
        String overallStatus = "Accepted";
        String compilerOutput = "";
        List<TestCaseOutcomeView> outcomes = new ArrayList<>();
        List<PersistedCaseResult> persistedCases = new ArrayList<>();

        String runnableSourceCode = driverHarness.wrapForExecution(problemId, req.language().trim(), req.sourceCode());

        for (TestCaseRow tc : testCases) {
            CodeExecutionProvider.ExecutionResult res = executionProvider.executeSingleCase(
                    req.language().trim(), runnableSourceCode, tc.inputData(), tc.expectedOutput()
            );
            totalRuntimeMs += res.runtimeMs();
            if (res.memoryMb().compareTo(maxMemoryMb) > 0) {
                maxMemoryMb = res.memoryMb();
            }

            if (!res.compiled()) {
                compiled = false;
                overallStatus = "Compilation Error";
                compilerOutput = !res.compileOutput().isBlank() ? res.compileOutput() : res.stderr();
                outcomes.add(new TestCaseOutcomeView(
                        tc.id(), tc.hidden(), false,
                        tc.hidden() ? null : tc.inputData(),
                        tc.hidden() ? null : tc.expectedOutput(),
                        null,
                        res.runtimeMs(), "Compilation Error"
                ));
                persistedCases.add(new PersistedCaseResult(tc.id(), tc.hidden(), false, null, res.runtimeMs(), "Compilation Error"));
                break;
            }

            if (res.passed()) {
                passedCases++;
            } else if ("Accepted".equals(overallStatus)) {
                overallStatus = res.statusLabel();
                if (!res.stderr().isBlank()) {
                    compilerOutput = res.stderr();
                }
            }

            // NEVER leak hidden test case inputs, expected outputs, or actual outputs!
            outcomes.add(new TestCaseOutcomeView(
                    tc.id(), tc.hidden(), res.passed(),
                    tc.hidden() ? null : tc.inputData(),
                    tc.hidden() ? null : tc.expectedOutput(),
                    tc.hidden() ? null : res.stdout(),
                    res.runtimeMs(), res.statusLabel()
            ));
            persistedCases.add(new PersistedCaseResult(
                    tc.id(), tc.hidden(), res.passed(),
                    tc.hidden() ? "[REDACTED_HIDDEN_CASE]" : res.stdout(),
                    res.runtimeMs(), res.statusLabel()
            ));
        }

        if (compiled && hasCustomInput && "Accepted".equals(overallStatus)) {
            overallStatus = "Executed";
        } else if (compiled && passedCases < testCases.size() && "Accepted".equals(overallStatus)) {
            overallStatus = "Wrong Answer";
        }

        if ("SUBMIT".equals(normalizedMode)) {
            jdbc.update("""
                    INSERT INTO dsa_submissions (id, user_id, problem_id, mode, language, source_code, status, runtime_ms, memory_mb, passed_cases, total_cases, compiler_output, execution_engine, submitted_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """,
                    submissionId, userId, problemId, normalizedMode, req.language().trim(), req.sourceCode(),
                    overallStatus, totalRuntimeMs, maxMemoryMb, passedCases, testCases.size(),
                    compilerOutput, executionProvider.providerName(), Timestamp.from(now)
            );

            for (PersistedCaseResult pcr : persistedCases) {
                jdbc.update("""
                        INSERT INTO dsa_submission_results (id, submission_id, test_case_id, is_hidden, passed, actual_output, runtime_ms, status_label)
                        VALUES (?,?,?,?,?,?,?,?)
                        """,
                        UUID.randomUUID(), submissionId, pcr.testCaseId(), pcr.hidden(),
                        pcr.passed(), pcr.actualOutput(), pcr.runtimeMs(), pcr.statusLabel()
                );
            }

            upsertDsaProgress(userId, problemId, req.language().trim(), "Accepted".equals(overallStatus), totalRuntimeMs, now);
            jdbc.update(
                    "INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, duration_sec, href) VALUES (?,?,?,?,?,?,?,?)",
                    UUID.randomUUID(), userId, "dsa",
                    ("Accepted".equals(overallStatus) ? "Solved " : "Attempted ") + problemTitle + " in " + req.language().trim(),
                    overallStatus + " · " + passedCases + "/" + testCases.size() + " cases",
                    totalRuntimeMs + " ms", 300, "/dsa/" + problemId
            );
        }

        String notice = hasCustomInput
                ? "Executed with your custom input via " + executionProvider.providerName() + "."
                : null;

        return new CodeExecutionResponse(
                submissionId, problemId, problemTitle, normalizedMode, req.language().trim(),
                overallStatus, compiled, compilerOutput, totalRuntimeMs, maxMemoryMb,
                passedCases, testCases.size(), executionProvider.providerName(), true, notice,
                outcomes, now
        );
    }

    public PageResponse<DsaSubmissionView> listSubmissions(UUID userId, String problemId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(50, Math.max(1, size));

        StringBuilder where = new StringBuilder(" WHERE s.user_id = ?");
        List<Object> params = new ArrayList<>();
        params.add(userId);
        if (problemId != null && !problemId.isBlank()) {
            where.append(" AND s.problem_id = ?");
            params.add(problemId.trim());
        }

        Long totalObj = jdbc.queryForObject("SELECT COUNT(*) FROM dsa_submissions s" + where, Long.class, params.toArray());
        long total = totalObj != null ? totalObj : 0L;

        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(safeSize);
        pageParams.add(safePage * safeSize);

        List<DsaSubmissionView> items = jdbc.query(
                """
                SELECT s.id, s.problem_id, p.title AS problem_title, s.mode, s.language,
                       s.status, s.runtime_ms, s.memory_mb, s.passed_cases, s.total_cases,
                       s.execution_engine, s.submitted_at
                FROM dsa_submissions s
                JOIN dsa_problems p ON p.id = s.problem_id
                """ + where + " ORDER BY s.submitted_at DESC LIMIT ? OFFSET ?",
                (rs, idx) -> new DsaSubmissionView(
                        rs.getObject("id", UUID.class),
                        rs.getString("problem_id"),
                        rs.getString("problem_title"),
                        rs.getString("mode"),
                        rs.getString("language"),
                        rs.getString("status"),
                        rs.getInt("runtime_ms"),
                        rs.getBigDecimal("memory_mb"),
                        rs.getInt("passed_cases"),
                        rs.getInt("total_cases"),
                        rs.getString("execution_engine"),
                        rs.getTimestamp("submitted_at").toInstant()
                ),
                pageParams.toArray()
        );

        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);
        return new PageResponse<>(items, safePage, safeSize, total, totalPages, safePage == 0, safePage + 1 >= totalPages);
    }

    @Transactional
    public CodeSnapshotView saveSnapshot(UUID userId, String problemId, SaveSnapshotRequest req) {
        List<Map<String, Object>> probRows = jdbc.queryForList(
                "SELECT id, is_free FROM dsa_problems WHERE id = ? AND active = TRUE", problemId);
        if (probRows.isEmpty()) {
            throw ApiException.notFound("DSA problem not found: " + problemId);
        }
        entitlementService.requireAccess(userId, problemId, "dsa_problem", Boolean.TRUE.equals(probRows.getFirst().get("is_free")));

        UUID snapId = UUID.randomUUID();
        Instant now = Instant.now();
        jdbc.update(
                "INSERT INTO dsa_code_snapshots (id, user_id, problem_id, language, source_code, saved_at) VALUES (?,?,?,?,?,?)",
                snapId, userId, problemId, req.language().trim(), req.sourceCode(), Timestamp.from(now)
        );
        return new CodeSnapshotView(snapId, problemId, req.language().trim(), req.sourceCode(), now);
    }

    public List<CodeSnapshotView> listSnapshots(UUID userId, String problemId) {
        return jdbc.query(
                "SELECT id, problem_id, language, source_code, saved_at FROM dsa_code_snapshots WHERE user_id = ? AND problem_id = ? ORDER BY saved_at DESC LIMIT 20",
                (rs, idx) -> new CodeSnapshotView(
                        rs.getObject("id", UUID.class), rs.getString("problem_id"),
                        rs.getString("language"), rs.getString("source_code"),
                        rs.getTimestamp("saved_at").toInstant()
                ),
                userId, problemId
        );
    }

    private void upsertDsaProgress(UUID userId, String problemId, String language, boolean solved, int runtimeMs, Instant now) {
        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT id, status, attempts_count, best_runtime_ms FROM dsa_user_progress WHERE user_id = ? AND problem_id = ?",
                userId, problemId
        );
        if (existing.isEmpty()) {
            jdbc.update("""
                    INSERT INTO dsa_user_progress (id, user_id, problem_id, status, attempts_count, best_runtime_ms, preferred_language, solved_at, updated_at)
                    VALUES (?,?,?,?,?,?,?,?,?)
                    """,
                    UUID.randomUUID(), userId, problemId,
                    solved ? "SOLVED" : "ATTEMPTED",
                    1, solved ? runtimeMs : null, language,
                    solved ? Timestamp.from(now) : null, Timestamp.from(now)
            );
        } else {
            Map<String, Object> cur = existing.getFirst();
            boolean alreadySolved = "SOLVED".equals(cur.get("status"));
            String nextStatus = (alreadySolved || solved) ? "SOLVED" : "ATTEMPTED";
            int nextAttempts = ((Number) cur.get("attempts_count")).intValue() + 1;
            Integer curBest = cur.get("best_runtime_ms") != null ? ((Number) cur.get("best_runtime_ms")).intValue() : null;
            Integer nextBest = solved ? (curBest == null ? runtimeMs : Math.min(curBest, runtimeMs)) : curBest;

            jdbc.update("""
                    UPDATE dsa_user_progress
                    SET status = ?, attempts_count = ?, best_runtime_ms = ?, preferred_language = ?,
                        solved_at = COALESCE(solved_at, ?), updated_at = ?
                    WHERE user_id = ? AND problem_id = ?
                    """,
                    nextStatus, nextAttempts, nextBest, language,
                    solved ? Timestamp.from(now) : null, Timestamp.from(now),
                    userId, problemId
            );
        }
    }

    private String unescapeSeedText(String raw) {
        if (raw == null) return null;
        return raw.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\\t", "\t");
    }

    private record TestCaseRow(String id, String inputData, String expectedOutput, boolean hidden) {}

    private record PersistedCaseResult(String testCaseId, boolean hidden, boolean passed, String actualOutput, int runtimeMs, String statusLabel) {}
}
