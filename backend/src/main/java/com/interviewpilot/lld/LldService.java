package com.interviewpilot.lld;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.activity.ActivityService;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.lld.LldDtos.*;
import jakarta.transaction.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class LldService {

    private final JdbcTemplate jdbc;
    private final CryptoAndJsonUtils jsonUtils;
    private final ActivityService activityService;

    public LldService(JdbcTemplate jdbc, CryptoAndJsonUtils jsonUtils, ActivityService activityService) {
        this.jdbc = jdbc;
        this.jsonUtils = jsonUtils;
        this.activityService = activityService;
    }

    // =========================================================================
    // 1. Overview Dashboard Metrics (100% live PostgreSQL progress)
    // =========================================================================
    public LldOverviewView getOverview(UUID userId) {
        int totalTopics = count("SELECT COUNT(*) FROM lld_topics");
        int totalConcepts = count("SELECT COUNT(*) FROM lld_concepts");
        int completedConcepts = count(
                "SELECT COUNT(*) FROM user_lld_concept_progress WHERE user_id = ? AND completed = TRUE", userId);

        int totalQuestions = count("SELECT COUNT(*) FROM lld_interview_questions");
        int practicedQuestions = count(
                "SELECT COUNT(*) FROM user_lld_question_progress WHERE user_id = ? AND practiced = TRUE", userId);

        int totalExamples = count("SELECT COUNT(*) FROM lld_design_examples");
        int completedExamples = count(
                "SELECT COUNT(*) FROM user_lld_example_progress WHERE user_id = ? AND completed = TRUE", userId);

        int totalPractice = count("SELECT COUNT(*) FROM lld_practice_exercises");
        int completedPractice = count(
                "SELECT COUNT(DISTINCT exercise_id) FROM user_lld_practice_attempts WHERE user_id = ? AND is_correct = TRUE",
                userId);

        Double avgScoreObj = jdbc.queryForObject(
                "SELECT AVG(score) FROM user_lld_practice_attempts WHERE user_id = ?", Double.class, userId);
        int avgScore = avgScoreObj != null ? (int) Math.round(avgScoreObj) : 0;

        int bookmarkCount = count(
                "SELECT COUNT(*) FROM bookmarks WHERE user_id = ? AND UPPER(module) = 'LLD'", userId);

        int totalUnits = totalConcepts + totalQuestions + totalExamples + totalPractice;
        int completedUnits = completedConcepts + practicedQuestions + completedExamples + completedPractice;
        int overallPct = totalUnits > 0 ? (int) Math.round((completedUnits * 100.0) / totalUnits) : 0;

        RecommendedLessonView recommended = computeRecommendedNext(userId);

        return new LldOverviewView(
                totalTopics, totalConcepts, completedConcepts,
                totalQuestions, practicedQuestions,
                totalExamples, completedExamples,
                totalPractice, completedPractice,
                avgScore, overallPct, bookmarkCount, recommended
        );
    }

    private RecommendedLessonView computeRecommendedNext(UUID userId) {
        // 1. First uncompleted concept in curriculum order
        List<Map<String, Object>> nextConcepts = jdbc.queryForList("""
                SELECT c.id, c.slug, c.title, t.title AS topic_title
                FROM lld_concepts c
                JOIN lld_topics t ON t.id = c.topic_id
                LEFT JOIN user_lld_concept_progress p ON p.concept_id = c.id AND p.user_id = ?
                WHERE COALESCE(p.completed, FALSE) = FALSE
                ORDER BY t.sort_order ASC, c.sort_order ASC
                LIMIT 1
                """, userId);
        if (!nextConcepts.isEmpty()) {
            Map<String, Object> r = nextConcepts.getFirst();
            return new RecommendedLessonView(
                    "CONCEPT",
                    String.valueOf(r.get("id")),
                    String.valueOf(r.get("title")),
                    "Module: " + r.get("topic_title"),
                    "/system-design/lld/concepts/" + r.get("slug")
            );
        }

        // 2. First uncompleted real-world design example
        List<Map<String, Object>> nextExamples = jdbc.queryForList("""
                SELECT e.id, e.slug, e.title, e.difficulty
                FROM lld_design_examples e
                LEFT JOIN user_lld_example_progress p ON p.example_id = e.id AND p.user_id = ?
                WHERE COALESCE(p.completed, FALSE) = FALSE
                ORDER BY e.sort_order ASC
                LIMIT 1
                """, userId);
        if (!nextExamples.isEmpty()) {
            Map<String, Object> r = nextExamples.getFirst();
            return new RecommendedLessonView(
                    "EXAMPLE",
                    String.valueOf(r.get("id")),
                    String.valueOf(r.get("title")),
                    "Real-World Design Walkthrough (" + r.get("difficulty") + ")",
                    "/system-design/lld/examples/" + r.get("slug")
            );
        }

        // 3. First unpracticed interview question
        List<Map<String, Object>> nextQ = jdbc.queryForList("""
                SELECT q.id, q.question_title, q.category
                FROM lld_interview_questions q
                LEFT JOIN user_lld_question_progress p ON p.question_id = q.id AND p.user_id = ?
                WHERE COALESCE(p.practiced, FALSE) = FALSE
                ORDER BY q.sort_order ASC
                LIMIT 1
                """, userId);
        if (!nextQ.isEmpty()) {
            Map<String, Object> r = nextQ.getFirst();
            return new RecommendedLessonView(
                    "INTERVIEW_QUESTION",
                    String.valueOf(r.get("id")),
                    String.valueOf(r.get("question_title")),
                    "Interview Prep: " + r.get("category"),
                    "/system-design/lld/interview-prep/" + r.get("id")
            );
        }

        return new RecommendedLessonView(
                "PRACTICE", "practice-hub", "Test Your Mastery in LLD Practice & Assessment",
                "All core lessons completed — reinforce with timed MCQs and design assignments",
                "/system-design/lld/practice"
        );
    }

    // =========================================================================
    // 2. Curriculum & Concept Lessons
    // =========================================================================
    public List<LldTopicWithConceptsView> getCurriculum(UUID userId) {
        Map<String, Map<String, Object>> progressMap = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT concept_id, completed, reading_progress_pct FROM user_lld_concept_progress WHERE user_id = ?",
                userId)) {
            progressMap.put(String.valueOf(r.get("concept_id")), r);
        }
        Set<String> bookmarkedKeys = loadLldBookmarks(userId);

        Map<String, List<LldConceptSummaryView>> conceptsByTopic = new LinkedHashMap<>();
        jdbc.query("""
                SELECT id, topic_id, slug, category_group, title, difficulty, read_minutes, sort_order, summary
                FROM lld_concepts
                ORDER BY sort_order ASC, id ASC
                """, rs -> {
            String cid = rs.getString("id");
            String tid = rs.getString("topic_id");
            Map<String, Object> p = progressMap.get(cid);
            boolean completed = p != null && Boolean.TRUE.equals(p.get("completed"));
            int readPct = p != null && p.get("reading_progress_pct") != null
                    ? ((Number) p.get("reading_progress_pct")).intValue() : 0;
            boolean bm = bookmarkedKeys.contains("lld-concept:" + cid) || bookmarkedKeys.contains(cid);

            conceptsByTopic.computeIfAbsent(tid, k -> new ArrayList<>()).add(new LldConceptSummaryView(
                    cid, tid, rs.getString("slug"), rs.getString("category_group"),
                    rs.getString("title"), rs.getString("difficulty"),
                    rs.getInt("read_minutes"), rs.getInt("sort_order"),
                    rs.getString("summary"), completed, readPct, bm
            ));
        });

        return jdbc.query("SELECT * FROM lld_topics ORDER BY sort_order ASC, module_number ASC", (rs, idx) -> {
            String tid = rs.getString("id");
            List<LldConceptSummaryView> list = conceptsByTopic.getOrDefault(tid, List.of());
            int comp = (int) list.stream().filter(LldConceptSummaryView::completed).count();
            return new LldTopicWithConceptsView(
                    tid, rs.getString("slug"), rs.getInt("module_number"),
                    rs.getString("title"), rs.getString("subtitle"),
                    rs.getString("description"), rs.getInt("estimated_minutes"),
                    comp, list.size(), list
            );
        });
    }

    public LldConceptDetailView getConceptDetail(UUID userId, String conceptIdOrSlug) {
        List<Map<String, Object>> ordered = jdbc.queryForList("""
                SELECT c.id, c.slug, c.title, t.title AS topic_title, t.module_number
                FROM lld_concepts c
                JOIN lld_topics t ON t.id = c.topic_id
                ORDER BY t.sort_order ASC, c.sort_order ASC, c.id ASC
                """);

        int matchIndex = -1;
        for (int i = 0; i < ordered.size(); i++) {
            Map<String, Object> row = ordered.get(i);
            if (conceptIdOrSlug.equals(String.valueOf(row.get("id")))
                    || conceptIdOrSlug.equals(String.valueOf(row.get("slug")))) {
                matchIndex = i;
                break;
            }
        }
        if (matchIndex < 0) {
            throw ApiException.notFound("LLD concept not found: " + conceptIdOrSlug);
        }

        String cid = String.valueOf(ordered.get(matchIndex).get("id"));
        Map<String, Object> c = jdbc.queryForMap("""
                SELECT c.*, t.title AS topic_title, t.module_number
                FROM lld_concepts c
                JOIN lld_topics t ON t.id = c.topic_id
                WHERE c.id = ?
                """, cid);

        List<Map<String, Object>> progRows = jdbc.queryForList(
                "SELECT completed, reading_progress_pct, notes FROM user_lld_concept_progress WHERE user_id = ? AND concept_id = ?",
                userId, cid);
        boolean completed = !progRows.isEmpty() && Boolean.TRUE.equals(progRows.getFirst().get("completed"));
        int readPct = !progRows.isEmpty() && progRows.getFirst().get("reading_progress_pct") != null
                ? ((Number) progRows.getFirst().get("reading_progress_pct")).intValue() : 0;
        String notes = !progRows.isEmpty() ? (String) progRows.getFirst().get("notes") : null;

        Set<String> bookmarks = loadLldBookmarks(userId);
        boolean bookmarked = bookmarks.contains("lld-concept:" + cid) || bookmarks.contains(cid);

        LldConceptNavLink prev = matchIndex > 0 ? toNavLink(ordered.get(matchIndex - 1)) : null;
        LldConceptNavLink next = matchIndex + 1 < ordered.size() ? toNavLink(ordered.get(matchIndex + 1)) : null;

        return new LldConceptDetailView(
                cid,
                String.valueOf(c.get("topic_id")),
                String.valueOf(c.get("topic_title")),
                ((Number) c.get("module_number")).intValue(),
                String.valueOf(c.get("slug")),
                (String) c.get("category_group"),
                String.valueOf(c.get("title")),
                String.valueOf(c.get("difficulty")),
                ((Number) c.get("read_minutes")).intValue(),
                String.valueOf(c.get("summary")),
                jsonUtils.fromJson(String.valueOf(c.get("content_json")), new TypeReference<>() {}, Map.of()),
                completed, readPct, notes, bookmarked, prev, next
        );
    }

    @Transactional
    public ConceptProgressResponse saveConceptProgress(UUID userId, String conceptIdOrSlug, ConceptProgressRequest req) {
        List<Map<String, Object>> found = jdbc.queryForList(
                "SELECT id, slug, title FROM lld_concepts WHERE id = ? OR slug = ?", conceptIdOrSlug, conceptIdOrSlug);
        if (found.isEmpty()) {
            throw ApiException.notFound("LLD concept not found: " + conceptIdOrSlug);
        }
        String cid = String.valueOf(found.getFirst().get("id"));
        String slug = String.valueOf(found.getFirst().get("slug"));
        String title = String.valueOf(found.getFirst().get("title"));

        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT completed, reading_progress_pct, notes FROM user_lld_concept_progress WHERE user_id = ? AND concept_id = ?",
                userId, cid);
        Instant now = Instant.now();

        boolean nextCompleted;
        int nextPct;
        String nextNotes;

        if (existing.isEmpty()) {
            nextCompleted = req != null && Boolean.TRUE.equals(req.completed());
            nextPct = req != null && req.readingProgressPct() != null
                    ? req.readingProgressPct() : (nextCompleted ? 100 : 25);
            nextNotes = req != null ? req.notes() : null;
            jdbc.update("""
                    INSERT INTO user_lld_concept_progress
                        (id, user_id, concept_id, completed, reading_progress_pct, notes, completed_at, updated_at)
                    VALUES (?,?,?,?,?,?,?,?)
                    """,
                    UUID.randomUUID(), userId, cid, nextCompleted, nextPct, nextNotes,
                    nextCompleted ? Timestamp.from(now) : null, Timestamp.from(now));
        } else {
            Map<String, Object> cur = existing.getFirst();
            boolean curComp = Boolean.TRUE.equals(cur.get("completed"));
            int curPct = cur.get("reading_progress_pct") != null ? ((Number) cur.get("reading_progress_pct")).intValue() : 0;
            nextCompleted = req != null && req.completed() != null ? req.completed() : curComp;
            nextPct = req != null && req.readingProgressPct() != null
                    ? Math.max(curPct, req.readingProgressPct()) : (nextCompleted ? 100 : curPct);
            nextNotes = req != null && req.notes() != null ? req.notes() : (String) cur.get("notes");
            jdbc.update("""
                    UPDATE user_lld_concept_progress
                    SET completed = ?, reading_progress_pct = ?, notes = ?,
                        completed_at = COALESCE(completed_at, ?), updated_at = ?
                    WHERE user_id = ? AND concept_id = ?
                    """,
                    nextCompleted, nextPct, nextNotes,
                    nextCompleted ? Timestamp.from(now) : null, Timestamp.from(now), userId, cid);
        }

        if (nextCompleted) {
            activityService.record(userId, "lld", "Completed LLD Lesson: " + title,
                    "Low-Level Design Curriculum", "Completed", 600, "/system-design/lld/concepts/" + slug);
        }
        return new ConceptProgressResponse(cid, nextCompleted, nextPct, nextNotes, now);
    }

    // =========================================================================
    // 3. LLD Interview Preparation Question Bank
    // =========================================================================
    public InterviewQuestionCatalogResponse listInterviewQuestions(
            UUID userId, String category, String difficulty, String status, Boolean bookmarkedOnly,
            String search, int page, int size
    ) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));

        Map<String, Map<String, Object>> progMap = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT question_id, practiced, confidence_level FROM user_lld_question_progress WHERE user_id = ?",
                userId)) {
            progMap.put(String.valueOf(r.get("question_id")), r);
        }
        Set<String> bookmarks = loadLldBookmarks(userId);

        Map<String, Long> categoryCounts = new LinkedHashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT category, COUNT(*) AS cnt FROM lld_interview_questions GROUP BY category ORDER BY MIN(sort_order)")) {
            categoryCounts.put(String.valueOf(r.get("category")), ((Number) r.get("cnt")).longValue());
        }

        List<InterviewQuestionSummaryView> all = jdbc.query(
                "SELECT id, category, topic_slug, difficulty, question_title, what_interviewer_expects, diagram_mermaid FROM lld_interview_questions ORDER BY sort_order ASC, id ASC",
                (rs, idx) -> {
                    String qid = rs.getString("id");
                    Map<String, Object> p = progMap.get(qid);
                    boolean practiced = p != null && Boolean.TRUE.equals(p.get("practiced"));
                    String conf = p != null && p.get("confidence_level") != null
                            ? String.valueOf(p.get("confidence_level")) : "MEDIUM";
                    String diag = rs.getString("diagram_mermaid");
                    boolean bm = bookmarks.contains("lld-question:" + qid) || bookmarks.contains(qid);
                    return new InterviewQuestionSummaryView(
                            qid, rs.getString("category"), rs.getString("topic_slug"),
                            rs.getString("difficulty"), rs.getString("question_title"),
                            rs.getString("what_interviewer_expects"),
                            diag != null && !diag.isBlank(), practiced, conf, bm
                    );
                });

        int totalCount = all.size();
        int practicedCount = (int) all.stream().filter(InterviewQuestionSummaryView::practiced).count();

        List<InterviewQuestionSummaryView> filtered = all.stream().filter(q -> {
            if (category != null && !category.isBlank() && !"All".equalsIgnoreCase(category)
                    && !q.category().equalsIgnoreCase(category.trim())) return false;
            if (difficulty != null && !difficulty.isBlank() && !"All".equalsIgnoreCase(difficulty)
                    && !q.difficulty().equalsIgnoreCase(difficulty.trim())) return false;
            if ("PRACTICED".equalsIgnoreCase(status) && !q.practiced()) return false;
            if ("UNPRACTICED".equalsIgnoreCase(status) && q.practiced()) return false;
            if (Boolean.TRUE.equals(bookmarkedOnly) && !q.bookmarked()) return false;
            if (search != null && !search.isBlank()) {
                String needle = search.trim().toLowerCase(Locale.ROOT);
                return q.questionTitle().toLowerCase(Locale.ROOT).contains(needle)
                        || q.category().toLowerCase(Locale.ROOT).contains(needle)
                        || q.whatInterviewerExpects().toLowerCase(Locale.ROOT).contains(needle);
            }
            return true;
        }).toList();

        long total = filtered.size();
        int from = Math.min(filtered.size(), safePage * safeSize);
        int to = Math.min(filtered.size(), from + safeSize);
        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);

        return new InterviewQuestionCatalogResponse(
                filtered.subList(from, to), safePage, safeSize, total, totalPages,
                categoryCounts, practicedCount, totalCount
        );
    }

    public InterviewQuestionDetailView getInterviewQuestionDetail(UUID userId, String questionId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM lld_interview_questions WHERE id = ?", questionId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("LLD interview question not found: " + questionId);
        }
        Map<String, Object> r = rows.getFirst();
        List<Map<String, Object>> prog = jdbc.queryForList(
                "SELECT practiced, confidence_level, notes FROM user_lld_question_progress WHERE user_id = ? AND question_id = ?",
                userId, questionId);
        boolean practiced = !prog.isEmpty() && Boolean.TRUE.equals(prog.getFirst().get("practiced"));
        String conf = !prog.isEmpty() && prog.getFirst().get("confidence_level") != null
                ? String.valueOf(prog.getFirst().get("confidence_level")) : "MEDIUM";
        String notes = !prog.isEmpty() ? (String) prog.getFirst().get("notes") : null;
        boolean bm = loadLldBookmarks(userId).contains("lld-question:" + questionId);

        return new InterviewQuestionDetailView(
                questionId,
                String.valueOf(r.get("category")),
                String.valueOf(r.get("topic_slug")),
                String.valueOf(r.get("difficulty")),
                String.valueOf(r.get("question_title")),
                String.valueOf(r.get("what_interviewer_expects")),
                String.valueOf(r.get("detailed_explanation")),
                jsonUtils.fromJson(String.valueOf(r.get("step_by_step_json")), new TypeReference<>() {}, List.of()),
                String.valueOf(r.get("interview_ready_answer")),
                String.valueOf(r.get("practical_example")),
                (String) r.get("diagram_mermaid"),
                jsonUtils.fromJson(String.valueOf(r.get("follow_up_json")), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(String.valueOf(r.get("common_mistakes_json")), new TypeReference<>() {}, List.of()),
                practiced, conf, notes, bm
        );
    }

    @Transactional
    public QuestionProgressResponse saveQuestionProgress(UUID userId, String questionId, QuestionProgressRequest req) {
        List<Map<String, Object>> found = jdbc.queryForList(
                "SELECT id, question_title FROM lld_interview_questions WHERE id = ?", questionId);
        if (found.isEmpty()) {
            throw ApiException.notFound("LLD interview question not found: " + questionId);
        }
        String title = String.valueOf(found.getFirst().get("question_title"));
        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT practiced, confidence_level, notes FROM user_lld_question_progress WHERE user_id = ? AND question_id = ?",
                userId, questionId);
        Instant now = Instant.now();

        boolean nextPracticed;
        String nextConf;
        String nextNotes;

        if (existing.isEmpty()) {
            nextPracticed = req == null || req.practiced() == null || req.practiced();
            nextConf = req != null && req.confidenceLevel() != null && !req.confidenceLevel().isBlank()
                    ? req.confidenceLevel().trim().toUpperCase(Locale.ROOT) : "MEDIUM";
            nextNotes = req != null ? req.notes() : null;
            jdbc.update("""
                    INSERT INTO user_lld_question_progress (id, user_id, question_id, practiced, confidence_level, notes, updated_at)
                    VALUES (?,?,?,?,?,?,?)
                    """, UUID.randomUUID(), userId, questionId, nextPracticed, nextConf, nextNotes, Timestamp.from(now));
        } else {
            Map<String, Object> cur = existing.getFirst();
            boolean curP = Boolean.TRUE.equals(cur.get("practiced"));
            nextPracticed = req != null && req.practiced() != null ? req.practiced() : !curP;
            nextConf = req != null && req.confidenceLevel() != null && !req.confidenceLevel().isBlank()
                    ? req.confidenceLevel().trim().toUpperCase(Locale.ROOT) : String.valueOf(cur.get("confidence_level"));
            nextNotes = req != null && req.notes() != null ? req.notes() : (String) cur.get("notes");
            jdbc.update("""
                    UPDATE user_lld_question_progress
                    SET practiced = ?, confidence_level = ?, notes = ?, updated_at = ?
                    WHERE user_id = ? AND question_id = ?
                    """, nextPracticed, nextConf, nextNotes, Timestamp.from(now), userId, questionId);
        }

        if (nextPracticed) {
            activityService.record(userId, "lld", "Practiced LLD Interview Question",
                    title, nextConf, 300, "/system-design/lld/interview-prep/" + questionId);
        }
        return new QuestionProgressResponse(questionId, nextPracticed, nextConf, nextNotes, now);
    }

    // =========================================================================
    // 4. Real-World LLD Design Examples (14 complete 10-step walkthroughs)
    // =========================================================================
    public List<DesignExampleSummaryView> listDesignExamples(UUID userId) {
        Map<String, Map<String, Object>> progMap = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT example_id, completed, current_step FROM user_lld_example_progress WHERE user_id = ?", userId)) {
            progMap.put(String.valueOf(r.get("example_id")), r);
        }
        Map<String, Integer> subCounts = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT problem_id, COUNT(*) AS cnt FROM system_design_submissions WHERE user_id = ? GROUP BY problem_id",
                userId)) {
            subCounts.put(String.valueOf(r.get("problem_id")), ((Number) r.get("cnt")).intValue());
        }
        Set<String> bookmarks = loadLldBookmarks(userId);

        return jdbc.query("SELECT * FROM lld_design_examples ORDER BY sort_order ASC, id ASC", (rs, idx) -> {
            String eid = rs.getString("id");
            String pid = rs.getString("problem_id");
            Map<String, Object> p = progMap.get(eid);
            boolean completed = p != null && Boolean.TRUE.equals(p.get("completed"));
            int step = p != null && p.get("current_step") != null ? ((Number) p.get("current_step")).intValue() : 1;
            return new DesignExampleSummaryView(
                    eid, pid, rs.getString("slug"), rs.getString("title"), rs.getString("subtitle"),
                    rs.getString("difficulty"), rs.getInt("estimated_minutes"),
                    jsonUtils.fromJson(rs.getString("concepts_covered_json"), new TypeReference<>() {}, List.of()),
                    completed, step, subCounts.getOrDefault(pid, 0),
                    bookmarks.contains("lld-example:" + eid)
            );
        });
    }

    public DesignExampleDetailView getDesignExampleDetail(UUID userId, String exampleIdOrSlug) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM lld_design_examples WHERE id = ? OR slug = ? OR problem_id = ?",
                exampleIdOrSlug, exampleIdOrSlug, exampleIdOrSlug);
        if (rows.isEmpty()) {
            throw ApiException.notFound("LLD design example not found: " + exampleIdOrSlug);
        }
        Map<String, Object> r = rows.getFirst();
        String eid = String.valueOf(r.get("id"));
        List<Map<String, Object>> prog = jdbc.queryForList(
                "SELECT completed, current_step, notes FROM user_lld_example_progress WHERE user_id = ? AND example_id = ?",
                userId, eid);
        boolean completed = !prog.isEmpty() && Boolean.TRUE.equals(prog.getFirst().get("completed"));
        int step = !prog.isEmpty() && prog.getFirst().get("current_step") != null
                ? ((Number) prog.getFirst().get("current_step")).intValue() : 1;
        String notes = !prog.isEmpty() ? (String) prog.getFirst().get("notes") : null;
        boolean bm = loadLldBookmarks(userId).contains("lld-example:" + eid);

        return new DesignExampleDetailView(
                eid,
                String.valueOf(r.get("problem_id")),
                String.valueOf(r.get("slug")),
                String.valueOf(r.get("title")),
                String.valueOf(r.get("subtitle")),
                String.valueOf(r.get("difficulty")),
                ((Number) r.get("estimated_minutes")).intValue(),
                jsonUtils.fromJson(String.valueOf(r.get("concepts_covered_json")), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(String.valueOf(r.get("walkthrough_json")), new TypeReference<>() {}, Map.of()),
                completed, step, notes, bm
        );
    }

    @Transactional
    public ExampleProgressResponse saveExampleProgress(UUID userId, String exampleIdOrSlug, ExampleProgressRequest req) {
        List<Map<String, Object>> found = jdbc.queryForList(
                "SELECT id, slug, title FROM lld_design_examples WHERE id = ? OR slug = ? OR problem_id = ?",
                exampleIdOrSlug, exampleIdOrSlug, exampleIdOrSlug);
        if (found.isEmpty()) {
            throw ApiException.notFound("LLD design example not found: " + exampleIdOrSlug);
        }
        String eid = String.valueOf(found.getFirst().get("id"));
        String slug = String.valueOf(found.getFirst().get("slug"));
        String title = String.valueOf(found.getFirst().get("title"));
        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT completed, current_step, notes FROM user_lld_example_progress WHERE user_id = ? AND example_id = ?",
                userId, eid);
        Instant now = Instant.now();

        boolean nextCompleted;
        int nextStep;
        String nextNotes;

        if (existing.isEmpty()) {
            nextCompleted = req != null && Boolean.TRUE.equals(req.completed());
            nextStep = req != null && req.currentStep() != null ? req.currentStep() : (nextCompleted ? 10 : 1);
            nextNotes = req != null ? req.notes() : null;
            jdbc.update("""
                    INSERT INTO user_lld_example_progress (id, user_id, example_id, completed, current_step, notes, updated_at)
                    VALUES (?,?,?,?,?,?,?)
                    """, UUID.randomUUID(), userId, eid, nextCompleted, nextStep, nextNotes, Timestamp.from(now));
        } else {
            Map<String, Object> cur = existing.getFirst();
            boolean curComp = Boolean.TRUE.equals(cur.get("completed"));
            int curStep = cur.get("current_step") != null ? ((Number) cur.get("current_step")).intValue() : 1;
            nextCompleted = req != null && req.completed() != null ? req.completed() : curComp;
            nextStep = req != null && req.currentStep() != null ? req.currentStep() : (nextCompleted ? 10 : curStep);
            nextNotes = req != null && req.notes() != null ? req.notes() : (String) cur.get("notes");
            jdbc.update("""
                    UPDATE user_lld_example_progress
                    SET completed = ?, current_step = ?, notes = ?, updated_at = ?
                    WHERE user_id = ? AND example_id = ?
                    """, nextCompleted, nextStep, nextNotes, Timestamp.from(now), userId, eid);
        }

        if (nextCompleted) {
            activityService.record(userId, "lld", "Completed LLD Case Study: " + title,
                    "Real-World LLD Walkthrough", "Completed", 1200, "/system-design/lld/examples/" + slug);
        }
        return new ExampleProgressResponse(eid, nextCompleted, nextStep, nextNotes, now);
    }

    // =========================================================================
    // 5. Practice & Assessment (Server-Graded MCQs + Structural Design Rubric)
    // =========================================================================
    public PageResponse<PracticeExerciseView> listPracticeExercises(
            UUID userId, String exerciseType, String topic, String difficulty, int page, int size
    ) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));

        Map<String, int[]> attemptStats = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList("""
                SELECT exercise_id, COUNT(*) AS cnt, MAX(score) AS best,
                       MAX(CASE WHEN is_correct = TRUE THEN 1 ELSE 0 END) AS solved
                FROM user_lld_practice_attempts
                WHERE user_id = ?
                GROUP BY exercise_id
                """, userId)) {
            attemptStats.put(String.valueOf(r.get("exercise_id")), new int[]{
                    ((Number) r.get("cnt")).intValue(),
                    r.get("best") != null ? ((Number) r.get("best")).intValue() : 0,
                    ((Number) r.get("solved")).intValue()
            });
        }
        Set<String> bookmarks = loadLldBookmarks(userId);

        List<PracticeExerciseView> all = jdbc.query(
                "SELECT id, exercise_type, topic_slug, difficulty, title, prompt, diagram_mermaid, options_json, linked_problem_id FROM lld_practice_exercises ORDER BY sort_order ASC, id ASC",
                (rs, idx) -> {
                    String id = rs.getString("id");
                    int[] st = attemptStats.get(id);
                    List<String> opts = rs.getString("options_json") != null
                            ? jsonUtils.fromJson(rs.getString("options_json"), new TypeReference<>() {}, List.of())
                            : List.of();
                    return new PracticeExerciseView(
                            id, rs.getString("exercise_type"), rs.getString("topic_slug"),
                            rs.getString("difficulty"), rs.getString("title"), rs.getString("prompt"),
                            rs.getString("diagram_mermaid"), opts, rs.getString("linked_problem_id"),
                            st != null ? st[0] : 0, st != null ? st[1] : null,
                            st != null && st[2] == 1, bookmarks.contains("lld-practice:" + id)
                    );
                });

        List<PracticeExerciseView> filtered = all.stream().filter(ex -> {
            if (exerciseType != null && !exerciseType.isBlank() && !"ALL".equalsIgnoreCase(exerciseType)
                    && !ex.exerciseType().equalsIgnoreCase(exerciseType.trim())) return false;
            if (topic != null && !topic.isBlank() && !"ALL".equalsIgnoreCase(topic)
                    && !ex.topicSlug().equalsIgnoreCase(topic.trim())) return false;
            if (difficulty != null && !difficulty.isBlank() && !"ALL".equalsIgnoreCase(difficulty)
                    && !ex.difficulty().equalsIgnoreCase(difficulty.trim())) return false;
            return true;
        }).toList();

        long total = filtered.size();
        int from = Math.min(filtered.size(), safePage * safeSize);
        int to = Math.min(filtered.size(), from + safeSize);
        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);

        return new PageResponse<>(filtered.subList(from, to), safePage, safeSize, total, totalPages,
                safePage == 0, safePage + 1 >= totalPages);
    }

    @Transactional
    public PracticeSubmitResponse submitPractice(UUID userId, String exerciseId, PracticeSubmitRequest req) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM lld_practice_exercises WHERE id = ?", exerciseId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("LLD practice exercise not found: " + exerciseId);
        }
        Map<String, Object> ex = rows.getFirst();
        String type = String.valueOf(ex.get("exercise_type"));
        String title = String.valueOf(ex.get("title"));
        Integer correctIdx = ex.get("correct_option_index") != null
                ? ((Number) ex.get("correct_option_index")).intValue() : null;
        String modelAnswer = String.valueOf(ex.get("model_answer"));
        String explanation = String.valueOf(ex.get("detailed_explanation"));

        boolean correct;
        int score;
        Map<String, Object> feedback = new LinkedHashMap<>();

        if (correctIdx != null) {
            if (req == null || req.selectedOptionIndex() == null) {
                throw ApiException.badRequest("Please select an answer option before submitting.");
            }
            List<String> options = jsonUtils.fromJson(
                    String.valueOf(ex.get("options_json")), new TypeReference<>() {}, List.of());
            if (req.selectedOptionIndex() < 0 || req.selectedOptionIndex() >= options.size()) {
                throw ApiException.badRequest("Selected option index is out of bounds.");
            }
            correct = req.selectedOptionIndex().equals(correctIdx);
            score = correct ? 100 : 0;
            feedback.put("evaluationType", "EXACT_OPTION_CHECK");
            feedback.put("selectedOption", options.get(req.selectedOptionIndex()));
            feedback.put("correctOption", options.get(correctIdx));
        } else {
            String text = req != null && req.submittedText() != null ? req.submittedText().trim() : "";
            if (text.length() < 25) {
                throw ApiException.badRequest(
                        "Please provide a meaningful design explanation (at least 25 characters) before submitting.");
            }
            List<String> keywords = ex.get("rubric_keywords_json") != null
                    ? jsonUtils.fromJson(String.valueOf(ex.get("rubric_keywords_json")), new TypeReference<>() {}, List.of())
                    : List.of("class", "interface", "responsibility", "pattern");
            String lower = text.toLowerCase(Locale.ROOT);
            List<String> matched = new ArrayList<>();
            List<String> missing = new ArrayList<>();
            for (String kw : keywords) {
                if (lower.contains(kw.toLowerCase(Locale.ROOT))) matched.add(kw);
                else missing.add(kw);
            }
            int kwScore = keywords.isEmpty() ? 70 : (int) Math.round((matched.size() * 80.0) / keywords.size());
            int depthBonus = text.split("\\s+").length >= 30 ? 20 : (text.split("\\s+").length >= 15 ? 12 : 5);
            score = Math.min(100, kwScore + depthBonus);
            correct = score >= 60;
            feedback.put("evaluationType", "STRUCTURAL_RUBRIC");
            feedback.put("matchedConcepts", matched);
            feedback.put("suggestedConceptsToAdd", missing);
            feedback.put("wordCount", text.split("\\s+").length);
            feedback.put("note", "Deterministic rubric score based on domain modeling pillars covered; compare with the reference model answer.");
        }

        UUID attemptId = UUID.randomUUID();
        Instant now = Instant.now();
        jdbc.update("""
                INSERT INTO user_lld_practice_attempts
                    (id, user_id, exercise_id, selected_option_index, submitted_text, is_correct, score, max_score, feedback_json, attempted_at)
                VALUES (?,?,?,?,?,?,?,?,?,?)
                """,
                attemptId, userId, exerciseId,
                req != null ? req.selectedOptionIndex() : null,
                req != null ? req.submittedText() : null,
                correct, score, 100, jsonUtils.toJson(feedback), Timestamp.from(now));

        activityService.record(userId, "lld", "LLD Practice: " + title,
                type, score + "/100", 180, "/system-design/lld/practice");

        return new PracticeSubmitResponse(
                attemptId, exerciseId, type, correct, score, 100,
                correctIdx, modelAnswer, explanation, feedback, now
        );
    }

    public List<PracticeAttemptHistoryItem> listPracticeHistory(UUID userId) {
        return jdbc.query("""
                SELECT a.id, a.exercise_id, e.title, e.exercise_type, e.topic_slug,
                       a.is_correct, a.score, a.max_score, a.attempted_at
                FROM user_lld_practice_attempts a
                JOIN lld_practice_exercises e ON e.id = a.exercise_id
                WHERE a.user_id = ?
                ORDER BY a.attempted_at DESC
                LIMIT 100
                """, (rs, idx) -> new PracticeAttemptHistoryItem(
                UUID.fromString(rs.getString("id")),
                rs.getString("exercise_id"),
                rs.getString("title"),
                rs.getString("exercise_type"),
                rs.getString("topic_slug"),
                rs.getBoolean("is_correct"),
                rs.getInt("score"),
                rs.getInt("max_score"),
                toInstant(rs.getObject("attempted_at"))
        ), userId);
    }

    // =========================================================================
    // 6. Bookmarks (Persisted in PostgreSQL bookmarks table under module='LLD')
    // =========================================================================
    @Transactional
    public LldBookmarkView toggleBookmark(UUID userId, LldBookmarkToggleRequest req) {
        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT id FROM bookmarks WHERE user_id = ? AND item_key = ?", userId, req.itemKey());
        if (!existing.isEmpty()) {
            jdbc.update("DELETE FROM bookmarks WHERE user_id = ? AND item_key = ?", userId, req.itemKey());
            return new LldBookmarkView(req.itemKey(), req.title(), req.subtitle(), req.href(), false);
        }
        jdbc.update("""
                INSERT INTO bookmarks (id, user_id, item_key, module, title, subtitle, href, saved_at)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), userId, req.itemKey(), "LLD",
                req.title(), req.subtitle(), req.href(), Timestamp.from(Instant.now()));
        return new LldBookmarkView(req.itemKey(), req.title(), req.subtitle(), req.href(), true);
    }

    public List<LldBookmarkView> listBookmarks(UUID userId) {
        return jdbc.query("""
                SELECT item_key, title, subtitle, href
                FROM bookmarks
                WHERE user_id = ? AND UPPER(module) = 'LLD'
                ORDER BY saved_at DESC
                """, (rs, idx) -> new LldBookmarkView(
                rs.getString("item_key"), rs.getString("title"),
                rs.getString("subtitle"), rs.getString("href"), true
        ), userId);
    }

    // =========================================================================
    // Helpers
    // =========================================================================
    private Set<String> loadLldBookmarks(UUID userId) {
        return new HashSet<>(jdbc.queryForList(
                "SELECT item_key FROM bookmarks WHERE user_id = ? AND UPPER(module) = 'LLD'",
                String.class, userId));
    }

    private int count(String sql, Object... args) {
        Long c = jdbc.queryForObject(sql, Long.class, args);
        return c != null ? c.intValue() : 0;
    }

    private LldConceptNavLink toNavLink(Map<String, Object> r) {
        return new LldConceptNavLink(
                String.valueOf(r.get("id")),
                String.valueOf(r.get("slug")),
                String.valueOf(r.get("title")),
                String.valueOf(r.get("topic_title"))
        );
    }

    private static Instant toInstant(Object raw) {
        if (raw == null) return null;
        if (raw instanceof Instant i) return i;
        if (raw instanceof OffsetDateTime odt) return odt.toInstant();
        if (raw instanceof Timestamp ts) return ts.toInstant();
        if (raw instanceof LocalDateTime ldt) return ldt.toInstant(ZoneOffset.UTC);
        return Instant.parse(String.valueOf(raw));
    }
}
