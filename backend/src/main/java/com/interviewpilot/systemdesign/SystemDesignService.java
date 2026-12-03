package com.interviewpilot.systemdesign;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.systemdesign.SystemDesignDtos.*;
import jakarta.transaction.Transactional;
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
public class SystemDesignService {

    private final JdbcTemplate jdbc;
    private final EntitlementService entitlementService;
    private final CryptoAndJsonUtils jsonUtils;

    public SystemDesignService(
            JdbcTemplate jdbc,
            EntitlementService entitlementService,
            CryptoAndJsonUtils jsonUtils
    ) {
        this.jdbc = jdbc;
        this.entitlementService = entitlementService;
        this.jsonUtils = jsonUtils;
    }

    @Cacheable(value = "systemDesignCatalog", key = "'categories'")
    public List<CategoryView> listCategories() {
        return jdbc.query("""
                SELECT c.id, c.name, c.description,
                       (SELECT COUNT(*) FROM system_design_topics t WHERE t.category_id = c.id) AS topic_cnt,
                       (SELECT COUNT(*) FROM system_design_problems p WHERE p.category_id = c.id) AS prob_cnt
                FROM system_design_categories c
                ORDER BY c.id DESC
                """, (rs, idx) -> new CategoryView(
                rs.getString("id"), rs.getString("name"), rs.getString("description"),
                rs.getLong("topic_cnt"), rs.getLong("prob_cnt")
        ));
    }

    public PageResponse<TopicSummaryView> listTopics(UUID userId, String category, String difficulty, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(50, Math.max(1, size));

        StringBuilder where = new StringBuilder(" WHERE 1=1");
        List<Object> params = new ArrayList<>();
        if (category != null && !category.isBlank()) {
            where.append(" AND UPPER(category_id) = UPPER(?)");
            params.add(category.trim());
        }
        if (difficulty != null && !difficulty.isBlank()) {
            where.append(" AND LOWER(difficulty) = LOWER(?)");
            params.add(difficulty.trim());
        }

        Long totalObj = jdbc.queryForObject("SELECT COUNT(*) FROM system_design_topics" + where, Long.class, params.toArray());
        long total = totalObj != null ? totalObj : 0L;

        Map<String, Boolean> completedMap = loadCompletionMap(userId);
        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(safeSize);
        pageParams.add(safePage * safeSize);

        List<TopicSummaryView> items = jdbc.query(
                "SELECT * FROM system_design_topics" + where + " ORDER BY category_id DESC, sort_order ASC, id ASC LIMIT ? OFFSET ?",
                (rs, idx) -> {
                    String id = rs.getString("id");
                    String catId = rs.getString("category_id");
                    boolean isFree = rs.getBoolean("is_free");
                    String cType = "LLD".equalsIgnoreCase(catId) ? "system_design_lld" : "system_design_hld";
                    EntitlementService.AccessCheckResult access = entitlementService.checkAccess(userId, id, cType, isFree);

                    return new TopicSummaryView(
                            id, catId, rs.getString("title"), rs.getString("short_description"),
                            rs.getString("difficulty"), rs.getInt("read_minutes"),
                            jsonUtils.fromJson(rs.getString("tags_json"), new TypeReference<>() {}, List.of()),
                            isFree, rs.getInt("price_inr"), access.accessStatus(), access.allowed(),
                            Boolean.TRUE.equals(completedMap.get(id))
                    );
                },
                pageParams.toArray()
        );

        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);
        return new PageResponse<>(items, safePage, safeSize, total, totalPages, safePage == 0, safePage + 1 >= totalPages);
    }

    public TopicDetailView getTopicDetail(UUID userId, String topicId) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM system_design_topics WHERE id = ?", topicId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("System design topic not found: " + topicId);
        }
        Map<String, Object> r = rows.getFirst();
        String catId = String.valueOf(r.get("category_id"));
        boolean isFree = Boolean.TRUE.equals(r.get("is_free"));
        String cType = "LLD".equalsIgnoreCase(catId) ? "system_design_lld" : "system_design_hld";
        entitlementService.requireAccess(userId, topicId, cType, isFree);

        ProgressRow prog = loadProgressRow(userId, topicId);

        return new TopicDetailView(
                topicId, catId, String.valueOf(r.get("title")), String.valueOf(r.get("short_description")),
                String.valueOf(r.get("difficulty")), ((Number) r.get("read_minutes")).intValue(),
                jsonUtils.fromJson(String.valueOf(r.get("tags_json")), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(String.valueOf(r.get("concept_json")), new TypeReference<>() {}, Map.of()),
                jsonUtils.fromJson(String.valueOf(r.get("diagram_json")), new TypeReference<>() {}, Map.of()),
                jsonUtils.fromJson(String.valueOf(r.get("interview_qas_json")), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(String.valueOf(r.get("how_to_explain_json")), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(String.valueOf(r.get("red_flags_json")), new TypeReference<>() {}, List.of()),
                isFree, ((Number) r.get("price_inr")).intValue(),
                isFree ? "FREE" : "PURCHASED_UNLOCKED", true,
                prog.completed(), prog.notes()
        );
    }

    public PageResponse<ProblemSummaryView> listProblems(UUID userId, String category, String difficulty, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(50, Math.max(1, size));

        StringBuilder where = new StringBuilder(" WHERE 1=1");
        List<Object> params = new ArrayList<>();
        if (category != null && !category.isBlank()) {
            where.append(" AND UPPER(category_id) = UPPER(?)");
            params.add(category.trim());
        }
        if (difficulty != null && !difficulty.isBlank()) {
            where.append(" AND LOWER(difficulty) = LOWER(?)");
            params.add(difficulty.trim());
        }

        Long totalObj = jdbc.queryForObject("SELECT COUNT(*) FROM system_design_problems" + where, Long.class, params.toArray());
        long total = totalObj != null ? totalObj : 0L;

        Map<String, Boolean> completedMap = loadCompletionMap(userId);
        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(safeSize);
        pageParams.add(safePage * safeSize);

        List<ProblemSummaryView> items = jdbc.query(
                "SELECT * FROM system_design_problems" + where + " ORDER BY category_id DESC, sort_order ASC, id ASC LIMIT ? OFFSET ?",
                (rs, idx) -> {
                    String id = rs.getString("id");
                    String catId = rs.getString("category_id");
                    boolean isFree = rs.getBoolean("is_free");
                    String cType = "LLD".equalsIgnoreCase(catId) ? "system_design_lld" : "system_design_hld";
                    EntitlementService.AccessCheckResult access = entitlementService.checkAccess(userId, id, cType, isFree);

                    return new ProblemSummaryView(
                            id, catId, rs.getString("title"), rs.getString("subtitle"),
                            rs.getString("difficulty"), rs.getInt("estimated_minutes"),
                            jsonUtils.fromJson(rs.getString("tags_json"), new TypeReference<>() {}, List.of()),
                            isFree, rs.getInt("price_inr"), access.accessStatus(), access.allowed(),
                            Boolean.TRUE.equals(completedMap.get(id))
                    );
                },
                pageParams.toArray()
        );

        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);
        return new PageResponse<>(items, safePage, safeSize, total, totalPages, safePage == 0, safePage + 1 >= totalPages);
    }

    public ProblemDetailView getProblemDetail(UUID userId, String problemId) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM system_design_problems WHERE id = ?", problemId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("System design problem not found: " + problemId);
        }
        Map<String, Object> r = rows.getFirst();
        String catId = String.valueOf(r.get("category_id"));
        boolean isFree = Boolean.TRUE.equals(r.get("is_free"));
        String cType = "LLD".equalsIgnoreCase(catId) ? "system_design_lld" : "system_design_hld";
        entitlementService.requireAccess(userId, problemId, cType, isFree);

        ProgressRow prog = loadProgressRow(userId, problemId);
        return new ProblemDetailView(
                problemId, catId, String.valueOf(r.get("title")), String.valueOf(r.get("subtitle")),
                String.valueOf(r.get("difficulty")), ((Number) r.get("estimated_minutes")).intValue(),
                jsonUtils.fromJson(String.valueOf(r.get("tags_json")), new TypeReference<>() {}, List.of()),
                String.valueOf(r.get("problem_statement")),
                jsonUtils.fromJson(String.valueOf(r.get("details_json")), new TypeReference<>() {}, Map.of()),
                isFree, ((Number) r.get("price_inr")).intValue(),
                isFree ? "FREE" : "PURCHASED_UNLOCKED", true,
                prog.completed(), prog.notes()
        );
    }

    @Transactional
    public ProgressUpdateResponse updateProgress(UUID userId, String itemId, ProgressUpdateRequest req) {
        ItemMeta meta = resolveItemMeta(itemId);
        String cType = "LLD".equalsIgnoreCase(meta.categoryId()) ? "system_design_lld" : "system_design_hld";
        entitlementService.requireAccess(userId, itemId, cType, meta.isFree());

        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT id, completed, notes FROM system_design_progress WHERE user_id = ? AND item_id = ?",
                userId, itemId
        );
        Instant now = Instant.now();
        boolean nextCompleted;
        String nextNotes;

        if (existing.isEmpty()) {
            nextCompleted = req != null && req.completed() != null ? req.completed() : true;
            nextNotes = req != null ? req.notes() : null;
            jdbc.update("""
                    INSERT INTO system_design_progress (id, user_id, item_id, category_id, completed, notes, updated_at)
                    VALUES (?,?,?,?,?,?,?)
                    """,
                    UUID.randomUUID(), userId, itemId, meta.categoryId(), nextCompleted, nextNotes, Timestamp.from(now)
            );
        } else {
            Map<String, Object> cur = existing.getFirst();
            boolean curComp = Boolean.TRUE.equals(cur.get("completed"));
            nextCompleted = (req != null && req.completed() != null) ? req.completed() : !curComp;
            nextNotes = (req != null && req.notes() != null) ? req.notes() : (String) cur.get("notes");
            jdbc.update("""
                    UPDATE system_design_progress SET completed = ?, notes = ?, updated_at = ?
                    WHERE user_id = ? AND item_id = ?
                    """,
                    nextCompleted, nextNotes, Timestamp.from(now), userId, itemId
            );
        }

        if (nextCompleted) {
            String path = meta.isProblem()
                    ? "/system-design/" + meta.categoryId().toLowerCase() + "/problems/" + itemId
                    : "/system-design/" + meta.categoryId().toLowerCase() + "/topics/" + itemId;
            jdbc.update(
                    "INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, duration_sec, href) VALUES (?,?,?,?,?,?,?,?)",
                    UUID.randomUUID(), userId, "system-design",
                    "Completed " + meta.title(),
                    ("LLD".equalsIgnoreCase(meta.categoryId()) ? "Low Level Design (LLD)" : "High Level Design (HLD)"),
                    "Done", 900, path
            );
        }

        return new ProgressUpdateResponse(itemId, meta.categoryId(), nextCompleted, nextNotes, now);
    }

    @Transactional
    public PracticeSubmissionView submitPracticeDesign(UUID userId, String problemId, PracticeSubmissionRequest req) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, category_id, title, is_free, details_json FROM system_design_problems WHERE id = ?", problemId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("System design problem not found: " + problemId);
        }
        Map<String, Object> r = rows.getFirst();
        String catId = String.valueOf(r.get("category_id"));
        String cType = "LLD".equalsIgnoreCase(catId) ? "system_design_lld" : "system_design_hld";
        entitlementService.requireAccess(userId, problemId, cType, Boolean.TRUE.equals(r.get("is_free")));

        UUID subId = UUID.randomUUID();
        Instant now = Instant.now();
        String notes = req.designNotes().trim();
        String diagramJson = req.diagram() != null ? jsonUtils.toJson(req.diagram()) : null;
        Map<String, Object> details = jsonUtils.fromJson(
                r.get("details_json") != null ? String.valueOf(r.get("details_json")) : "{}",
                new TypeReference<>() {}, Map.of()
        );
        Map<String, Object> rubric = buildStructuralRubricChecklist(catId, notes, req.diagram(), details);

        jdbc.update("""
                INSERT INTO system_design_submissions (id, user_id, problem_id, design_notes, diagram_json, evaluation_rubric_json, submitted_at)
                VALUES (?,?,?,?,?,?,?)
                """,
                subId, userId, problemId, notes, diagramJson, jsonUtils.toJson(rubric), Timestamp.from(now)
        );

        jdbc.update(
                "INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, duration_sec, href) VALUES (?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "system-design",
                "Submitted Design: " + r.get("title"),
                catId + " Architecture Practice",
                "Saved", 1200, "/system-design/" + catId.toLowerCase() + "/problems/" + problemId
        );

        return new PracticeSubmissionView(subId, problemId, notes, req.diagram() != null ? req.diagram() : Map.of(), rubric, now);
    }

    public List<PracticeSubmissionView> listPracticeSubmissions(UUID userId, String problemId) {
        return jdbc.query(
                "SELECT id, problem_id, design_notes, diagram_json, evaluation_rubric_json, submitted_at FROM system_design_submissions WHERE user_id = ? AND problem_id = ? ORDER BY submitted_at DESC LIMIT 20",
                (rs, idx) -> new PracticeSubmissionView(
                        rs.getObject("id", UUID.class),
                        rs.getString("problem_id"),
                        rs.getString("design_notes"),
                        rs.getString("diagram_json") != null
                                ? jsonUtils.fromJson(rs.getString("diagram_json"), new TypeReference<>() {}, Map.of())
                                : Map.of(),
                        rs.getString("evaluation_rubric_json") != null
                                ? jsonUtils.fromJson(rs.getString("evaluation_rubric_json"), new TypeReference<>() {}, Map.of())
                                : Map.of(),
                        rs.getTimestamp("submitted_at").toInstant()
                ),
                userId, problemId
        );
    }

    /**
     * Honest deterministic structural rubric checklist (explicitly NOT AI-graded):
     * checks whether the submission addresses core LLD/HLD structural pillars and problem criteria.
     */
    private Map<String, Object> buildStructuralRubricChecklist(
            String categoryId, String notes, Map<String, Object> diagram, Map<String, Object> details
    ) {
        String lower = notes.toLowerCase();
        boolean isLld = "LLD".equalsIgnoreCase(categoryId);
        List<Map<String, Object>> checks = new ArrayList<>();
        if (isLld) {
            checks.add(Map.of("pillar", "Entities & Interfaces", "covered", lower.contains("class") || lower.contains("interface") || lower.contains("entity")));
            checks.add(Map.of("pillar", "Design Patterns & SOLID", "covered", lower.contains("pattern") || lower.contains("strategy") || lower.contains("factory") || lower.contains("state") || lower.contains("solid")));
            checks.add(Map.of("pillar", "Concurrency & Edge Cases", "covered", lower.contains("lock") || lower.contains("thread") || lower.contains("concurrent") || lower.contains("edge")));
            checks.add(Map.of("pillar", "Extensibility & APIs", "covered", lower.contains("api") || lower.contains("method") || lower.contains("extensib") || lower.contains("service")));
        } else {
            checks.add(Map.of("pillar", "Requirements & Scale Estimation", "covered", lower.contains("qps") || lower.contains("scale") || lower.contains("latency") || lower.contains("requirement")));
            checks.add(Map.of("pillar", "Data Model & Storage", "covered", lower.contains("database") || lower.contains("postgres") || lower.contains("shard") || lower.contains("table") || lower.contains("schema")));
            checks.add(Map.of("pillar", "Caching, Queues & Load Balancing", "covered", lower.contains("cache") || lower.contains("redis") || lower.contains("queue") || lower.contains("kafka") || lower.contains("load balanc")));
            checks.add(Map.of("pillar", "Failure Modes & Tradeoffs", "covered", lower.contains("fail") || lower.contains("retry") || lower.contains("idempoten") || lower.contains("tradeoff") || lower.contains("replica")));
        }
        long coveredCount = checks.stream().filter(c -> Boolean.TRUE.equals(c.get("covered"))).count();
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("evaluationType", "DETERMINISTIC_STRUCTURAL_CHECKLIST");
        out.put("wordCount", notes.split("\\s+").length);
        out.put("hasDiagram", diagram != null && !diagram.isEmpty());
        out.put("pillarsCovered", coveredCount);
        out.put("pillarsTotal", checks.size());
        out.put("checks", checks);
        if (details.get("evaluationCriteria") instanceof List<?> criteria) {
            out.put("problemCriteria", criteria);
        }
        out.put("disclaimer", "Deterministic structural checklist verifying architectural sections mentioned — not an AI score.");
        return out;
    }

    private ItemMeta resolveItemMeta(String itemId) {
        List<Map<String, Object>> topic = jdbc.queryForList(
                "SELECT category_id, title, is_free FROM system_design_topics WHERE id = ?", itemId);
        if (!topic.isEmpty()) {
            Map<String, Object> r = topic.getFirst();
            return new ItemMeta(String.valueOf(r.get("category_id")), String.valueOf(r.get("title")), Boolean.TRUE.equals(r.get("is_free")), false);
        }
        List<Map<String, Object>> prob = jdbc.queryForList(
                "SELECT category_id, title, is_free FROM system_design_problems WHERE id = ?", itemId);
        if (!prob.isEmpty()) {
            Map<String, Object> r = prob.getFirst();
            return new ItemMeta(String.valueOf(r.get("category_id")), String.valueOf(r.get("title")), Boolean.TRUE.equals(r.get("is_free")), true);
        }
        throw ApiException.notFound("System design topic or problem not found: " + itemId);
    }

    private Map<String, Boolean> loadCompletionMap(UUID userId) {
        Map<String, Boolean> map = new HashMap<>();
        for (Map<String, Object> row : jdbc.queryForList(
                "SELECT item_id, completed FROM system_design_progress WHERE user_id = ?", userId)) {
            map.put(String.valueOf(row.get("item_id")), Boolean.TRUE.equals(row.get("completed")));
        }
        return map;
    }

    private ProgressRow loadProgressRow(UUID userId, String itemId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT completed, notes FROM system_design_progress WHERE user_id = ? AND item_id = ?",
                userId, itemId
        );
        if (rows.isEmpty()) return new ProgressRow(false, null);
        return new ProgressRow(Boolean.TRUE.equals(rows.getFirst().get("completed")), (String) rows.getFirst().get("notes"));
    }

    private record ItemMeta(String categoryId, String title, boolean isFree, boolean isProblem) {}
    private record ProgressRow(boolean completed, String notes) {}
}
