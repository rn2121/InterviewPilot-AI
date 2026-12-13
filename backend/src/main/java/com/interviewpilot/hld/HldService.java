package com.interviewpilot.hld;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.activity.ActivityService;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.hld.HldDtos.*;
import jakarta.transaction.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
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
public class HldService {

        private final JdbcTemplate jdbc;
        private final CryptoAndJsonUtils jsonUtils;
        private final ActivityService activityService;

        public HldService(JdbcTemplate jdbc, CryptoAndJsonUtils jsonUtils, ActivityService activityService) {
                this.jdbc = jdbc;
                this.jsonUtils = jsonUtils;
                this.activityService = activityService;
        }

        // =========================================================================
        // 1. Overview Dashboard Metrics & Recently Studied (100% live PostgreSQL)
        // =========================================================================

        public HldOverviewView getOverview(UUID userId) {
                int totalTopics = count("SELECT COUNT(*) FROM hld_topics");
                int totalConcepts = count("SELECT COUNT(*) FROM hld_concepts");
                int completedConcepts = count(
                                "SELECT COUNT(*) FROM user_hld_concept_progress WHERE user_id = ? AND completed = TRUE",
                                userId);

                int totalQuestions = count("SELECT COUNT(*) FROM hld_interview_questions");
                int practicedQuestions = count(
                                "SELECT COUNT(*) FROM user_hld_question_progress WHERE user_id = ? AND practiced = TRUE",
                                userId);

                int totalExamples = count("SELECT COUNT(*) FROM hld_design_examples");
                int completedExamples = count(
                                "SELECT COUNT(*) FROM user_hld_example_progress WHERE user_id = ? AND completed = TRUE",
                                userId);

                int totalPractice = count("SELECT COUNT(*) FROM hld_practice_exercises");
                int completedPractice = count(
                                "SELECT COUNT(DISTINCT exercise_id) FROM user_hld_practice_attempts WHERE user_id = ? AND is_correct = TRUE",
                                userId);

                Double avgScoreObj = jdbc.queryForObject(
                                "SELECT AVG(score) FROM user_hld_practice_attempts WHERE user_id = ?", Double.class,
                                userId);
                int avgScore = avgScoreObj != null ? (int) Math.round(avgScoreObj) : 0;

                int bookmarkCount = count(
                                "SELECT COUNT(*) FROM bookmarks WHERE user_id = ? AND UPPER(module) = 'HLD'", userId);

                int totalUnits = totalConcepts + totalQuestions + totalExamples + totalPractice;
                int completedUnits = completedConcepts + practicedQuestions + completedExamples + completedPractice;
                int overallPct = totalUnits > 0 ? (int) Math.round((completedUnits * 100.0) / totalUnits) : 0;

                RecommendedLessonView recommended = computeRecommendedNext(userId);
                List<RecentlyStudiedItemView> recentlyStudied = loadRecentlyStudied(userId);

                return new HldOverviewView(
                                totalTopics, totalConcepts, completedConcepts,
                                totalQuestions, practicedQuestions,
                                totalExamples, completedExamples,
                                totalPractice, completedPractice,
                                avgScore, overallPct, bookmarkCount,
                                recommended, recentlyStudied);
        }

        private RecommendedLessonView computeRecommendedNext(UUID userId) {
                // 1. First uncompleted HLD concept in curriculum order
                List<Map<String, Object>> nextConcepts = jdbc.queryForList("""
                                SELECT c.id, c.slug, c.title, t.title AS topic_title
                                FROM hld_concepts c
                                JOIN hld_topics t ON t.id = c.topic_id
                                LEFT JOIN user_hld_concept_progress p ON p.concept_id = c.id AND p.user_id = ?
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
                                        "/system-design/hld/concepts/" + r.get("slug"));
                }

                // 2. First uncompleted real-world system design example
                List<Map<String, Object>> nextExamples = jdbc.queryForList("""
                                SELECT e.id, e.slug, e.title, e.difficulty
                                FROM hld_design_examples e
                                LEFT JOIN user_hld_example_progress p ON p.example_id = e.id AND p.user_id = ?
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
                                        "Real-World System Architecture (" + r.get("difficulty") + ")",
                                        "/system-design/hld/examples/" + r.get("slug"));
                }

                // 3. First unpracticed HLD interview question
                List<Map<String, Object>> nextQ = jdbc.queryForList("""
                                SELECT q.id, q.question_title, q.category
                                FROM hld_interview_questions q
                                LEFT JOIN user_hld_question_progress p ON p.question_id = q.id AND p.user_id = ?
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
                                        "/system-design/hld/interview-prep/" + r.get("id"));
                }

                return new RecommendedLessonView(
                                "PRACTICE", "hld-practice-hub", "Validate Your Mastery in HLD Practice & Assessment",
                                "All core lessons completed — practice capacity math, architecture drills, and full designs",
                                "/system-design/hld/practice");
        }

        private List<RecentlyStudiedItemView> loadRecentlyStudied(UUID userId) {
                List<RecentlyStudiedItemView> items = new ArrayList<>();

                for (Map<String, Object> r : jdbc.queryForList("""
                                SELECT c.id, c.slug, c.title, t.title AS topic_title,
                                       p.completed, p.reading_progress_pct, p.updated_at
                                FROM user_hld_concept_progress p
                                JOIN hld_concepts c ON c.id = p.concept_id
                                JOIN hld_topics t ON t.id = c.topic_id
                                WHERE p.user_id = ?
                                ORDER BY p.updated_at DESC
                                LIMIT 6
                                """, userId)) {
                        boolean comp = Boolean.TRUE.equals(r.get("completed"));
                        int pct = r.get("reading_progress_pct") != null
                                        ? ((Number) r.get("reading_progress_pct")).intValue()
                                        : (comp ? 100 : 25);
                        items.add(new RecentlyStudiedItemView(
                                        "CONCEPT",
                                        String.valueOf(r.get("id")),
                                        String.valueOf(r.get("title")),
                                        "Concept · " + r.get("topic_title"),
                                        "/system-design/hld/concepts/" + r.get("slug"),
                                        comp, pct, toInstant(r.get("updated_at"))));
                }

                for (Map<String, Object> r : jdbc.queryForList("""
                                SELECT e.id, e.slug, e.title, e.difficulty,
                                       p.completed, p.current_step, p.updated_at
                                FROM user_hld_example_progress p
                                JOIN hld_design_examples e ON e.id = p.example_id
                                WHERE p.user_id = ?
                                ORDER BY p.updated_at DESC
                                LIMIT 4
                                """, userId)) {
                        boolean comp = Boolean.TRUE.equals(r.get("completed"));
                        int step = r.get("current_step") != null ? ((Number) r.get("current_step")).intValue() : 1;
                        int pct = comp ? 100 : Math.min(90, step * 10);
                        items.add(new RecentlyStudiedItemView(
                                        "EXAMPLE",
                                        String.valueOf(r.get("id")),
                                        String.valueOf(r.get("title")),
                                        "System Design · Step " + step + "/10",
                                        "/system-design/hld/examples/" + r.get("slug"),
                                        comp, pct, toInstant(r.get("updated_at"))));
                }

                for (Map<String, Object> r : jdbc.queryForList("""
                                SELECT q.id, q.question_title, q.category, p.practiced, p.updated_at
                                FROM user_hld_question_progress p
                                JOIN hld_interview_questions q ON q.id = p.question_id
                                WHERE p.user_id = ?
                                ORDER BY p.updated_at DESC
                                LIMIT 4
                                """, userId)) {
                        boolean practiced = Boolean.TRUE.equals(r.get("practiced"));
                        items.add(new RecentlyStudiedItemView(
                                        "INTERVIEW_QUESTION",
                                        String.valueOf(r.get("id")),
                                        String.valueOf(r.get("question_title")),
                                        "Interview Q&A · " + r.get("category"),
                                        "/system-design/hld/interview-prep/" + r.get("id"),
                                        practiced, practiced ? 100 : 50, toInstant(r.get("updated_at"))));
                }

                items.sort(Comparator.comparing(RecentlyStudiedItemView::studiedAt,
                                Comparator.nullsLast(Comparator.reverseOrder())));
                return items.size() > 6 ? items.subList(0, 6) : items;
        }

        // =========================================================================
        // 2. Curriculum & Concept Lessons (13 Modules)
        // =========================================================================
        public List<HldTopicWithConceptsView> getCurriculum(UUID userId) {
                Map<String, Map<String, Object>> progressMap = new HashMap<>();
                for (Map<String, Object> r : jdbc.queryForList(
                                "SELECT concept_id, completed, reading_progress_pct FROM user_hld_concept_progress WHERE user_id = ?",
                                userId)) {
                        progressMap.put(String.valueOf(r.get("concept_id")), r);
                }
                Set<String> bookmarkedKeys = loadHldBookmarks(userId);

                Map<String, List<HldConceptSummaryView>> conceptsByTopic = new LinkedHashMap<>();
                jdbc.query("""
                                SELECT id, topic_id, slug, category_group, title, difficulty, read_minutes, sort_order, summary
                                FROM hld_concepts
                                ORDER BY sort_order ASC, id ASC
                                """,
                                rs -> {
                                        String cid = rs.getString("id");
                                        String tid = rs.getString("topic_id");
                                        Map<String, Object> p = progressMap.get(cid);
                                        boolean completed = p != null && Boolean.TRUE.equals(p.get("completed"));
                                        int readPct = p != null && p.get("reading_progress_pct") != null
                                                        ? ((Number) p.get("reading_progress_pct")).intValue()
                                                        : 0;
                                        boolean bm = bookmarkedKeys.contains("hld-concept:" + cid)
                                                        || bookmarkedKeys.contains(cid);

                                        conceptsByTopic.computeIfAbsent(tid, k -> new ArrayList<>())
                                                        .add(new HldConceptSummaryView(
                                                                        cid, tid, rs.getString("slug"),
                                                                        rs.getString("category_group"),
                                                                        rs.getString("title"),
                                                                        rs.getString("difficulty"),
                                                                        rs.getInt("read_minutes"),
                                                                        rs.getInt("sort_order"),
                                                                        rs.getString("summary"), completed, readPct,
                                                                        bm));
                                });

                return jdbc.query("SELECT * FROM hld_topics ORDER BY sort_order ASC, module_number ASC", (rs, idx) -> {
                        String tid = rs.getString("id");
                        List<HldConceptSummaryView> list = conceptsByTopic.getOrDefault(tid, List.of());
                        int comp = (int) list.stream().filter(HldConceptSummaryView::completed).count();
                        return new HldTopicWithConceptsView(
                                        tid, rs.getString("slug"), rs.getInt("module_number"),
                                        rs.getString("title"), rs.getString("subtitle"),
                                        rs.getString("description"), rs.getInt("estimated_minutes"),
                                        comp, list.size(), list);
                });
        }

        public HldConceptDetailView getConceptDetail(UUID userId, String conceptIdOrSlug) {
                List<Map<String, Object>> ordered = jdbc.queryForList("""
                                SELECT c.id, c.slug, c.title, t.title AS topic_title, t.module_number
                                FROM hld_concepts c
                                JOIN hld_topics t ON t.id = c.topic_id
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
                        throw ApiException.notFound("HLD concept not found: " + conceptIdOrSlug);
                }

                String cid = String.valueOf(ordered.get(matchIndex).get("id"));
                Map<String, Object> c = jdbc.queryForMap("""
                                SELECT c.*, t.title AS topic_title, t.module_number
                                FROM hld_concepts c
                                JOIN hld_topics t ON t.id = c.topic_id
                                WHERE c.id = ?
                                """, cid);

                List<Map<String, Object>> progRows = jdbc.queryForList(
                                "SELECT completed, reading_progress_pct, notes FROM user_hld_concept_progress WHERE user_id = ? AND concept_id = ?",
                                userId, cid);
                boolean completed = !progRows.isEmpty() && Boolean.TRUE.equals(progRows.getFirst().get("completed"));
                int readPct = !progRows.isEmpty() && progRows.getFirst().get("reading_progress_pct") != null
                                ? ((Number) progRows.getFirst().get("reading_progress_pct")).intValue()
                                : 0;
                String notes = !progRows.isEmpty() ? (String) progRows.getFirst().get("notes") : null;

                Set<String> bookmarks = loadHldBookmarks(userId);
                boolean bookmarked = bookmarks.contains("hld-concept:" + cid) || bookmarks.contains(cid);

                HldConceptNavLink prev = matchIndex > 0 ? toNavLink(ordered.get(matchIndex - 1)) : null;
                HldConceptNavLink next = matchIndex + 1 < ordered.size() ? toNavLink(ordered.get(matchIndex + 1))
                                : null;

                return new HldConceptDetailView(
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
                                jsonUtils.fromJson(String.valueOf(c.get("content_json")), new TypeReference<>() {
                                }, Map.of()),
                                completed, readPct, notes, bookmarked, prev, next);
        }

        @Transactional
        public ConceptProgressResponse saveConceptProgress(UUID userId, String conceptIdOrSlug,
                        ConceptProgressRequest req) {
                List<Map<String, Object>> found = jdbc.queryForList(
                                "SELECT id, slug, title FROM hld_concepts WHERE id = ? OR slug = ?", conceptIdOrSlug,
                                conceptIdOrSlug);
                if (found.isEmpty()) {
                        throw ApiException.notFound("HLD concept not found: " + conceptIdOrSlug);
                }
                String cid = String.valueOf(found.getFirst().get("id"));
                String slug = String.valueOf(found.getFirst().get("slug"));
                String title = String.valueOf(found.getFirst().get("title"));

                List<Map<String, Object>> existing = jdbc.queryForList(
                                "SELECT completed, reading_progress_pct, notes FROM user_hld_concept_progress WHERE user_id = ? AND concept_id = ?",
                                userId, cid);
                Instant now = Instant.now();

                boolean nextCompleted;
                int nextPct;
                String nextNotes;

                if (existing.isEmpty()) {
                        nextCompleted = req != null && Boolean.TRUE.equals(req.completed());
                        nextPct = req != null && req.readingProgressPct() != null
                                        ? req.readingProgressPct()
                                        : (nextCompleted ? 100 : 25);
                        nextNotes = req != null ? req.notes() : null;
                        jdbc.update("""
                                        INSERT INTO user_hld_concept_progress
                                            (id, user_id, concept_id, completed, reading_progress_pct, notes, completed_at, updated_at)
                                        VALUES (?,?,?,?,?,?,?,?)
                                        """,
                                        UUID.randomUUID(), userId, cid, nextCompleted, nextPct, nextNotes,
                                        nextCompleted ? Timestamp.from(now) : null, Timestamp.from(now));
                } else {
                        Map<String, Object> cur = existing.getFirst();
                        boolean curComp = Boolean.TRUE.equals(cur.get("completed"));
                        int curPct = cur.get("reading_progress_pct") != null
                                        ? ((Number) cur.get("reading_progress_pct")).intValue()
                                        : 0;
                        nextCompleted = req != null && req.completed() != null ? req.completed() : curComp;
                        nextPct = req != null && req.readingProgressPct() != null
                                        ? req.readingProgressPct()
                                        : (nextCompleted ? 100 : curPct);
                        nextNotes = req != null && req.notes() != null ? req.notes() : (String) cur.get("notes");
                        jdbc.update("""
                                        UPDATE user_hld_concept_progress
                                        SET completed = ?, reading_progress_pct = ?, notes = ?,
                                            completed_at = COALESCE(completed_at, ?), updated_at = ?
                                        WHERE user_id = ? AND concept_id = ?
                                        """,
                                        nextCompleted, nextPct, nextNotes,
                                        nextCompleted ? Timestamp.from(now) : null, Timestamp.from(now), userId, cid);
                }

                if (nextCompleted) {
                        activityService.record(userId, "hld", "Completed HLD Lesson: " + title,
                                        "High-Level Design Curriculum", "Completed", 720,
                                        "/system-design/hld/concepts/" + slug);
                }
                return new ConceptProgressResponse(cid, nextCompleted, nextPct, nextNotes, now);
        }

        // =========================================================================
        // 3. HLD Interview Preparation Question Bank (11 Categories)
        // =========================================================================
        public InterviewQuestionCatalogResponse listInterviewQuestions(
                        UUID userId, String category, String difficulty, String status, Boolean bookmarkedOnly,
                        String search, int page, int size) {
                int safePage = Math.max(0, page);
                int safeSize = Math.min(100, Math.max(1, size));

                Map<String, Map<String, Object>> progMap = new HashMap<>();
                for (Map<String, Object> r : jdbc.queryForList(
                                "SELECT question_id, practiced, confidence_level FROM user_hld_question_progress WHERE user_id = ?",
                                userId)) {
                        progMap.put(String.valueOf(r.get("question_id")), r);
                }
                Set<String> bookmarks = loadHldBookmarks(userId);

                Map<String, Long> categoryCounts = new LinkedHashMap<>();
                for (Map<String, Object> r : jdbc.queryForList(
                                "SELECT category, COUNT(*) AS cnt FROM hld_interview_questions GROUP BY category ORDER BY MIN(sort_order)")) {
                        categoryCounts.put(String.valueOf(r.get("category")), ((Number) r.get("cnt")).longValue());
                }

                List<InterviewQuestionSummaryView> all = jdbc.query(
                                "SELECT id, category, topic_slug, difficulty, question_title, what_interviewer_expects, diagram_mermaid FROM hld_interview_questions ORDER BY sort_order ASC, id ASC",
                                (rs, idx) -> {
                                        String qid = rs.getString("id");
                                        Map<String, Object> p = progMap.get(qid);
                                        boolean practiced = p != null && Boolean.TRUE.equals(p.get("practiced"));
                                        String conf = p != null && p.get("confidence_level") != null
                                                        ? String.valueOf(p.get("confidence_level"))
                                                        : "MEDIUM";
                                        String diag = rs.getString("diagram_mermaid");
                                        boolean bm = bookmarks.contains("hld-question:" + qid)
                                                        || bookmarks.contains(qid);
                                        return new InterviewQuestionSummaryView(
                                                        qid, rs.getString("category"), rs.getString("topic_slug"),
                                                        rs.getString("difficulty"), rs.getString("question_title"),
                                                        rs.getString("what_interviewer_expects"),
                                                        diag != null && !diag.isBlank(), practiced, conf, bm);
                                });

                int totalCount = all.size();
                int practicedCount = (int) all.stream().filter(InterviewQuestionSummaryView::practiced).count();

                List<InterviewQuestionSummaryView> filtered = all.stream().filter(q -> {
                        if (category != null && !category.isBlank() && !"All".equalsIgnoreCase(category)
                                        && !q.category().equalsIgnoreCase(category.trim()))
                                return false;
                        if (difficulty != null && !difficulty.isBlank() && !"All".equalsIgnoreCase(difficulty)
                                        && !q.difficulty().equalsIgnoreCase(difficulty.trim()))
                                return false;
                        if ("PRACTICED".equalsIgnoreCase(status) && !q.practiced())
                                return false;
                        if ("UNPRACTICED".equalsIgnoreCase(status) && q.practiced())
                                return false;
                        if (Boolean.TRUE.equals(bookmarkedOnly) && !q.bookmarked())
                                return false;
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
                                categoryCounts, practicedCount, totalCount);
        }

        public InterviewQuestionDetailView getInterviewQuestionDetail(UUID userId, String questionId) {
                List<Map<String, Object>> rows = jdbc.queryForList(
                                "SELECT * FROM hld_interview_questions WHERE id = ?", questionId);
                if (rows.isEmpty()) {
                        throw ApiException.notFound("HLD interview question not found: " + questionId);
                }
                Map<String, Object> r = rows.getFirst();
                List<Map<String, Object>> prog = jdbc.queryForList(
                                "SELECT practiced, confidence_level, notes FROM user_hld_question_progress WHERE user_id = ? AND question_id = ?",
                                userId, questionId);
                boolean practiced = !prog.isEmpty() && Boolean.TRUE.equals(prog.getFirst().get("practiced"));
                String conf = !prog.isEmpty() && prog.getFirst().get("confidence_level") != null
                                ? String.valueOf(prog.getFirst().get("confidence_level"))
                                : "MEDIUM";
                String notes = !prog.isEmpty() ? (String) prog.getFirst().get("notes") : null;
                boolean bm = loadHldBookmarks(userId).contains("hld-question:" + questionId);

                return new InterviewQuestionDetailView(
                                questionId,
                                String.valueOf(r.get("category")),
                                String.valueOf(r.get("topic_slug")),
                                String.valueOf(r.get("difficulty")),
                                String.valueOf(r.get("question_title")),
                                String.valueOf(r.get("what_interviewer_expects")),
                                String.valueOf(r.get("detailed_explanation")),
                                jsonUtils.fromJson(String.valueOf(r.get("step_by_step_json")), new TypeReference<>() {
                                }, List.of()),
                                String.valueOf(r.get("interview_ready_answer")),
                                String.valueOf(r.get("real_world_example")),
                                (String) r.get("diagram_mermaid"),
                                jsonUtils.fromJson(String.valueOf(r.get("trade_offs_json")), new TypeReference<>() {
                                }, List.of()),
                                jsonUtils.fromJson(String.valueOf(r.get("follow_up_json")), new TypeReference<>() {
                                }, List.of()),
                                jsonUtils.fromJson(String.valueOf(r.get("common_mistakes_json")),
                                                new TypeReference<>() {
                                                }, List.of()),
                                practiced, conf, notes, bm);
        }

        @Transactional
        public QuestionProgressResponse saveQuestionProgress(UUID userId, String questionId,
                        QuestionProgressRequest req) {
                List<Map<String, Object>> found = jdbc.queryForList(
                                "SELECT id, question_title FROM hld_interview_questions WHERE id = ?", questionId);
                if (found.isEmpty()) {
                        throw ApiException.notFound("HLD interview question not found: " + questionId);
                }
                String title = String.valueOf(found.getFirst().get("question_title"));
                List<Map<String, Object>> existing = jdbc.queryForList(
                                "SELECT practiced, confidence_level, notes FROM user_hld_question_progress WHERE user_id = ? AND question_id = ?",
                                userId, questionId);
                Instant now = Instant.now();

                boolean nextPracticed;
                String nextConf;
                String nextNotes;

                if (existing.isEmpty()) {
                        nextPracticed = req == null || req.practiced() == null || req.practiced();
                        nextConf = req != null && req.confidenceLevel() != null && !req.confidenceLevel().isBlank()
                                        ? req.confidenceLevel().trim().toUpperCase(Locale.ROOT)
                                        : "MEDIUM";
                        nextNotes = req != null ? req.notes() : null;
                        jdbc.update("""
                                        INSERT INTO user_hld_question_progress (id, user_id, question_id, practiced, confidence_level, notes, updated_at)
                                        VALUES (?,?,?,?,?,?,?)
                                        """,
                                        UUID.randomUUID(), userId, questionId, nextPracticed, nextConf, nextNotes,
                                        Timestamp.from(now));
                } else {
                        Map<String, Object> cur = existing.getFirst();
                        boolean curP = Boolean.TRUE.equals(cur.get("practiced"));
                        nextPracticed = req != null && req.practiced() != null ? req.practiced() : !curP;
                        nextConf = req != null && req.confidenceLevel() != null && !req.confidenceLevel().isBlank()
                                        ? req.confidenceLevel().trim().toUpperCase(Locale.ROOT)
                                        : String.valueOf(cur.get("confidence_level"));
                        nextNotes = req != null && req.notes() != null ? req.notes() : (String) cur.get("notes");
                        jdbc.update("""
                                        UPDATE user_hld_question_progress
                                        SET practiced = ?, confidence_level = ?, notes = ?, updated_at = ?
                                        WHERE user_id = ? AND question_id = ?
                                        """, nextPracticed, nextConf, nextNotes, Timestamp.from(now), userId,
                                        questionId);
                }

                if (nextPracticed) {
                        activityService.record(userId, "hld", "Practiced HLD Interview Question",
                                        title, nextConf, 300, "/system-design/hld/interview-prep/" + questionId);
                }
                return new QuestionProgressResponse(questionId, nextPracticed, nextConf, nextNotes, now);
        }

        // =========================================================================
        // 4. Real-World System Design Examples (16 complete 10-step walkthroughs)
        // =========================================================================
        public List<DesignExampleSummaryView> listDesignExamples(UUID userId) {
                Map<String, Map<String, Object>> progMap = new HashMap<>();
                for (Map<String, Object> r : jdbc.queryForList(
                                "SELECT example_id, completed, current_step FROM user_hld_example_progress WHERE user_id = ?",
                                userId)) {
                        progMap.put(String.valueOf(r.get("example_id")), r);
                }
                Map<String, Integer> hldSubCounts = new HashMap<>();
                for (Map<String, Object> r : jdbc.queryForList(
                                "SELECT example_id, COUNT(*) AS cnt FROM hld_design_submissions WHERE user_id = ? GROUP BY example_id",
                                userId)) {
                        hldSubCounts.put(String.valueOf(r.get("example_id")), ((Number) r.get("cnt")).intValue());
                }
                Map<String, Integer> legacySubCounts = new HashMap<>();
                for (Map<String, Object> r : jdbc.queryForList(
                                "SELECT problem_id, COUNT(*) AS cnt FROM system_design_submissions WHERE user_id = ? GROUP BY problem_id",
                                userId)) {
                        legacySubCounts.put(String.valueOf(r.get("problem_id")), ((Number) r.get("cnt")).intValue());
                }
                Set<String> bookmarks = loadHldBookmarks(userId);

                return jdbc.query("SELECT * FROM hld_design_examples ORDER BY sort_order ASC, id ASC", (rs, idx) -> {
                        String eid = rs.getString("id");
                        String pid = rs.getString("problem_id");
                        Map<String, Object> p = progMap.get(eid);
                        boolean completed = p != null && Boolean.TRUE.equals(p.get("completed"));
                        int step = p != null && p.get("current_step") != null
                                        ? ((Number) p.get("current_step")).intValue()
                                        : 1;
                        int totalSubs = hldSubCounts.getOrDefault(eid, 0) + legacySubCounts.getOrDefault(pid, 0);
                        return new DesignExampleSummaryView(
                                        eid, pid, rs.getString("slug"), rs.getString("title"), rs.getString("subtitle"),
                                        rs.getString("difficulty"), rs.getInt("estimated_minutes"),
                                        jsonUtils.fromJson(rs.getString("concepts_covered_json"),
                                                        new TypeReference<>() {
                                                        }, List.of()),
                                        completed, step, totalSubs,
                                        bookmarks.contains("hld-example:" + eid));
                });
        }

        public DesignExampleDetailView getDesignExampleDetail(UUID userId, String exampleIdOrSlug) {
                List<Map<String, Object>> rows = jdbc.queryForList(
                                "SELECT * FROM hld_design_examples WHERE id = ? OR slug = ? OR problem_id = ?",
                                exampleIdOrSlug, exampleIdOrSlug, exampleIdOrSlug);
                if (rows.isEmpty()) {
                        throw ApiException.notFound("HLD design example not found: " + exampleIdOrSlug);
                }
                Map<String, Object> r = rows.getFirst();
                String eid = String.valueOf(r.get("id"));
                List<Map<String, Object>> prog = jdbc.queryForList(
                                "SELECT completed, current_step, notes FROM user_hld_example_progress WHERE user_id = ? AND example_id = ?",
                                userId, eid);
                boolean completed = !prog.isEmpty() && Boolean.TRUE.equals(prog.getFirst().get("completed"));
                int step = !prog.isEmpty() && prog.getFirst().get("current_step") != null
                                ? ((Number) prog.getFirst().get("current_step")).intValue()
                                : 1;
                String notes = !prog.isEmpty() ? (String) prog.getFirst().get("notes") : null;
                boolean bm = loadHldBookmarks(userId).contains("hld-example:" + eid);

                return new DesignExampleDetailView(
                                eid,
                                String.valueOf(r.get("problem_id")),
                                String.valueOf(r.get("slug")),
                                String.valueOf(r.get("title")),
                                String.valueOf(r.get("subtitle")),
                                String.valueOf(r.get("difficulty")),
                                ((Number) r.get("estimated_minutes")).intValue(),
                                jsonUtils.fromJson(String.valueOf(r.get("concepts_covered_json")),
                                                new TypeReference<>() {
                                                }, List.of()),
                                jsonUtils.fromJson(String.valueOf(r.get("walkthrough_json")), new TypeReference<>() {
                                }, Map.of()),
                                completed, step, notes, bm);
        }

        @Transactional
        public ExampleProgressResponse saveExampleProgress(UUID userId, String exampleIdOrSlug,
                        ExampleProgressRequest req) {
                List<Map<String, Object>> found = jdbc.queryForList(
                                "SELECT id, slug, title FROM hld_design_examples WHERE id = ? OR slug = ? OR problem_id = ?",
                                exampleIdOrSlug, exampleIdOrSlug, exampleIdOrSlug);
                if (found.isEmpty()) {
                        throw ApiException.notFound("HLD design example not found: " + exampleIdOrSlug);
                }
                String eid = String.valueOf(found.getFirst().get("id"));
                String slug = String.valueOf(found.getFirst().get("slug"));
                String title = String.valueOf(found.getFirst().get("title"));
                List<Map<String, Object>> existing = jdbc.queryForList(
                                "SELECT completed, current_step, notes FROM user_hld_example_progress WHERE user_id = ? AND example_id = ?",
                                userId, eid);
                Instant now = Instant.now();

                boolean nextCompleted;
                int nextStep;
                String nextNotes;

                if (existing.isEmpty()) {
                        nextCompleted = req != null && Boolean.TRUE.equals(req.completed());
                        nextStep = req != null && req.currentStep() != null ? req.currentStep()
                                        : (nextCompleted ? 10 : 1);
                        nextNotes = req != null ? req.notes() : null;
                        jdbc.update("""
                                        INSERT INTO user_hld_example_progress (id, user_id, example_id, completed, current_step, notes, updated_at)
                                        VALUES (?,?,?,?,?,?,?)
                                        """,
                                        UUID.randomUUID(), userId, eid, nextCompleted, nextStep, nextNotes,
                                        Timestamp.from(now));
                } else {
                        Map<String, Object> cur = existing.getFirst();
                        boolean curComp = Boolean.TRUE.equals(cur.get("completed"));
                        int curStep = cur.get("current_step") != null ? ((Number) cur.get("current_step")).intValue()
                                        : 1;
                        nextCompleted = req != null && req.completed() != null ? req.completed() : curComp;
                        nextStep = req != null && req.currentStep() != null ? req.currentStep()
                                        : (nextCompleted ? 10 : curStep);
                        nextNotes = req != null && req.notes() != null ? req.notes() : (String) cur.get("notes");
                        jdbc.update("""
                                        UPDATE user_hld_example_progress
                                        SET completed = ?, current_step = ?, notes = ?, updated_at = ?
                                        WHERE user_id = ? AND example_id = ?
                                        """, nextCompleted, nextStep, nextNotes, Timestamp.from(now), userId, eid);
                }

                if (nextCompleted) {
                        activityService.record(userId, "hld", "Completed HLD System Design: " + title,
                                        "Real-World System Architecture", "Completed", 1500,
                                        "/system-design/hld/examples/" + slug);
                }
                return new ExampleProgressResponse(eid, nextCompleted, nextStep, nextNotes, now);
        }

        // =========================================================================
        // 5. Full System Design Submissions (All 16 Systems + Diagram Upload + Rubric)
        // =========================================================================
        @Transactional
        public DesignSubmissionView submitDesignAssignment(UUID userId, String exampleIdOrSlug,
                        DesignSubmissionRequest req) {
                List<Map<String, Object>> found = jdbc.queryForList(
                                "SELECT id, slug, title FROM hld_design_examples WHERE id = ? OR slug = ? OR problem_id = ?",
                                exampleIdOrSlug, exampleIdOrSlug, exampleIdOrSlug);
                if (found.isEmpty()) {
                        throw ApiException.notFound("HLD design example not found: " + exampleIdOrSlug);
                }
                String eid = String.valueOf(found.getFirst().get("id"));
                String slug = String.valueOf(found.getFirst().get("slug"));
                String title = String.valueOf(found.getFirst().get("title"));

                String notes = req.designNotes().trim();
                if (notes.length() < 30) {
                        throw ApiException.badRequest(
                                        "Please provide at least 30 characters describing your system architecture.");
                }
                String diagramMermaid = req.diagramMermaid() != null && !req.diagramMermaid().isBlank()
                                ? req.diagramMermaid().trim()
                                : null;
                Map<String, Object> diagramMap = req.diagram() != null ? req.diagram() : Map.of();
                String diagramJson = !diagramMap.isEmpty() ? jsonUtils.toJson(diagramMap) : null;
                String fileName = req.diagramFileName() != null && !req.diagramFileName().isBlank()
                                ? req.diagramFileName().trim()
                                : null;
                String fileData = req.diagramFileData() != null && !req.diagramFileData().isBlank()
                                ? req.diagramFileData()
                                : null;

                boolean hasDiagram = diagramMermaid != null || !diagramMap.isEmpty() || fileData != null;
                Map<String, Object> rubric = evaluateHldArchitectureRubric(notes, hasDiagram);
                int score = ((Number) rubric.get("score")).intValue();
                boolean complete = Boolean.TRUE.equals(rubric.get("complete"));

                UUID subId = UUID.randomUUID();
                Instant now = Instant.now();
                jdbc.update("""
                                INSERT INTO hld_design_submissions
                                    (id, user_id, example_id, design_notes, diagram_mermaid, diagram_json,
                                     diagram_file_name, diagram_file_data, evaluation_rubric_json, is_complete, score, submitted_at)
                                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                                """,
                                subId, userId, eid, notes, diagramMermaid, diagramJson,
                                fileName, fileData, jsonUtils.toJson(rubric), complete, score, Timestamp.from(now));

                // Do NOT automatically mark incomplete submissions as completed in
                // user_hld_example_progress.
                activityService.record(userId, "hld", "Submitted HLD Architecture: " + title,
                                complete ? "Complete Architecture (" + score + "/100)"
                                                : "Draft / Incomplete (" + score + "/100)",
                                score + "/100", 1200, "/system-design/hld/examples/" + slug);

                return new DesignSubmissionView(
                                subId, eid, notes, diagramMermaid, diagramMap, fileName, fileData, rubric, complete,
                                score, now);
        }

        public List<DesignSubmissionView> listDesignSubmissions(UUID userId, String exampleIdOrSlug) {
                List<Map<String, Object>> found = jdbc.queryForList(
                                "SELECT id, problem_id FROM hld_design_examples WHERE id = ? OR slug = ? OR problem_id = ?",
                                exampleIdOrSlug, exampleIdOrSlug, exampleIdOrSlug);
                if (found.isEmpty()) {
                        throw ApiException.notFound("HLD design example not found: " + exampleIdOrSlug);
                }
                String eid = String.valueOf(found.getFirst().get("id"));
                String pid = String.valueOf(found.getFirst().get("problem_id"));

                List<DesignSubmissionView> results = new ArrayList<>(jdbc.query("""
                                SELECT id, example_id, design_notes, diagram_mermaid, diagram_json,
                                       diagram_file_name, diagram_file_data, evaluation_rubric_json,
                                       is_complete, score, submitted_at
                                FROM hld_design_submissions
                                WHERE user_id = ? AND example_id = ?
                                ORDER BY submitted_at DESC
                                LIMIT 25
                                """, (rs, idx) -> new DesignSubmissionView(
                                UUID.fromString(rs.getString("id")),
                                rs.getString("example_id"),
                                rs.getString("design_notes"),
                                rs.getString("diagram_mermaid"),
                                rs.getString("diagram_json") != null
                                                ? jsonUtils.fromJson(rs.getString("diagram_json"),
                                                                new TypeReference<>() {
                                                                }, Map.of())
                                                : Map.of(),
                                rs.getString("diagram_file_name"),
                                rs.getString("diagram_file_data"),
                                rs.getString("evaluation_rubric_json") != null
                                                ? jsonUtils.fromJson(rs.getString("evaluation_rubric_json"),
                                                                new TypeReference<>() {
                                                                }, Map.of())
                                                : Map.of(),
                                rs.getBoolean("is_complete"),
                                rs.getInt("score"),
                                toInstant(rs.getObject("submitted_at"))), userId, eid));

                // Also surface any legacy system_design_submissions rows for the same HLD
                // problem
                List<DesignSubmissionView> legacy = jdbc.query("""
                                SELECT id, problem_id, design_notes, diagram_json, evaluation_rubric_json, submitted_at
                                FROM system_design_submissions
                                WHERE user_id = ? AND problem_id = ?
                                ORDER BY submitted_at DESC
                                LIMIT 10
                                """, (rs, idx) -> {
                        Map<String, Object> rubric = rs.getString("evaluation_rubric_json") != null
                                        ? jsonUtils.fromJson(rs.getString("evaluation_rubric_json"),
                                                        new TypeReference<>() {
                                                        }, Map.of())
                                        : Map.of();
                        int covered = rubric.get("pillarsCovered") instanceof Number n ? n.intValue() : 0;
                        int total = rubric.get("pillarsTotal") instanceof Number n ? Math.max(1, n.intValue()) : 4;
                        int score = (int) Math.round((covered * 100.0) / total);
                        return new DesignSubmissionView(
                                        UUID.fromString(rs.getString("id")),
                                        eid,
                                        rs.getString("design_notes"),
                                        null,
                                        rs.getString("diagram_json") != null
                                                        ? jsonUtils.fromJson(rs.getString("diagram_json"),
                                                                        new TypeReference<>() {
                                                                        }, Map.of())
                                                        : Map.of(),
                                        null,
                                        null,
                                        rubric,
                                        covered >= 3,
                                        score,
                                        toInstant(rs.getObject("submitted_at")));
                }, userId, pid);

                results.addAll(legacy);
                results.sort(Comparator.comparing(DesignSubmissionView::submittedAt,
                                Comparator.nullsLast(Comparator.reverseOrder())));
                return results;
        }

        private Map<String, Object> evaluateHldArchitectureRubric(String notes, boolean hasDiagram) {
                String lower = notes.toLowerCase(Locale.ROOT);
                int wordCount = notes.trim().isEmpty() ? 0 : notes.trim().split("\\s+").length;

                List<Map<String, Object>> checks = new ArrayList<>();
                checks.add(Map.of(
                                "pillar", "Requirements & Scope",
                                "covered", containsAny(lower, "functional", "non-functional", "requirement", "latency",
                                                "availability", "consistency", "scope", "sla", "slo")));
                checks.add(Map.of(
                                "pillar", "Capacity & Traffic Estimation",
                                "covered", containsAny(lower, "qps", "rps", "dau", "mau", "bandwidth", "storage", "tb",
                                                "gb", "mb", "peak", "read/write", "ratio")));
                checks.add(Map.of(
                                "pillar", "API Design & Contracts",
                                "covered", containsAny(lower, "api", "rest", "grpc", "graphql", "endpoint", "post ",
                                                "get ", "websocket", "idempoten", "rate limit", "gateway")));
                checks.add(Map.of(
                                "pillar", "Database Schema & Partitioning",
                                "covered",
                                containsAny(lower, "database", "postgres", "sql", "nosql", "cassandra", "dynamodb",
                                                "shard", "partition", "index", "replica", "schema", "table")));
                checks.add(Map.of(
                                "pillar", "Caching, Queues & Load Balancing",
                                "covered", containsAny(lower, "cache", "redis", "cdn", "kafka", "queue", "rabbitmq",
                                                "load balanc", "pub/sub", "async", "worker")));
                checks.add(Map.of(
                                "pillar", "Reliability & Failure Recovery",
                                "covered",
                                containsAny(lower, "failover", "retry", "dlq", "dead-letter", "circuit breaker",
                                                "redundan", "backup", "disaster", "fault", "timeout", "health check")));
                checks.add(Map.of(
                                "pillar", "Architectural Trade-offs",
                                "covered",
                                containsAny(lower, "trade-off", "tradeoff", "cap", "eventual", "strong consistency",
                                                "fan-out", "hot key", "hotkey", "bottleneck", "alternative")));

                int coveredCount = (int) checks.stream().filter(c -> Boolean.TRUE.equals(c.get("covered"))).count();
                int pillarPoints = (int) Math.round((coveredCount * 70.0) / checks.size());
                int depthPoints = wordCount >= 120 ? 20 : (wordCount >= 60 ? 14 : (wordCount >= 35 ? 8 : 2));
                int diagramPoints = hasDiagram ? 10 : 0;
                int score = Math.min(100, pillarPoints + depthPoints + diagramPoints);

                // Strict completeness policy: incomplete drafts are NEVER marked complete
                boolean complete = coveredCount >= 4 && wordCount >= 45 && score >= 65;

                List<String> missingPillars = checks.stream()
                                .filter(c -> !Boolean.TRUE.equals(c.get("covered")))
                                .map(c -> String.valueOf(c.get("pillar")))
                                .toList();

                Map<String, Object> out = new LinkedHashMap<>();
                out.put("evaluationType", "HLD_7_PILLAR_STRUCTURAL_RUBRIC");
                out.put("wordCount", wordCount);
                out.put("hasDiagram", hasDiagram);
                out.put("pillarsCovered", coveredCount);
                out.put("pillarsTotal", checks.size());
                out.put("score", score);
                out.put("complete", complete);
                out.put("checks", checks);
                out.put("missingPillars", missingPillars);
                out.put("note", complete
                                ? "Strong architectural coverage across core HLD pillars. Compare with the 10-step reference walkthrough."
                                : "Saved as incomplete draft — cover at least 4 of 7 HLD pillars and 45+ words to meet completion criteria.");
                return out;
        }

        // =========================================================================
        // 6. Practice & Assessment (8 Exercise Types — Server-Graded)
        // =========================================================================
        public PageResponse<PracticeExerciseView> listPracticeExercises(
                        UUID userId, String exerciseType, String topic, String difficulty, String search, int page,
                        int size) {
                int safePage = Math.max(0, page);
                int safeSize = Math.min(100, Math.max(1, size));

                Map<String, int[]> attemptStats = new HashMap<>();
                for (Map<String, Object> r : jdbc.queryForList("""
                                SELECT exercise_id, COUNT(*) AS cnt, MAX(score) AS best,
                                       MAX(CASE WHEN is_correct = TRUE THEN 1 ELSE 0 END) AS solved
                                FROM user_hld_practice_attempts
                                WHERE user_id = ?
                                GROUP BY exercise_id
                                """, userId)) {
                        attemptStats.put(String.valueOf(r.get("exercise_id")), new int[] {
                                        ((Number) r.get("cnt")).intValue(),
                                        r.get("best") != null ? ((Number) r.get("best")).intValue() : 0,
                                        ((Number) r.get("solved")).intValue()
                        });
                }
                Set<String> bookmarks = loadHldBookmarks(userId);

                List<PracticeExerciseView> all = jdbc.query(
                                "SELECT id, exercise_type, topic_slug, difficulty, title, prompt, diagram_mermaid, options_json, linked_example_id FROM hld_practice_exercises ORDER BY sort_order ASC, id ASC",
                                (rs, idx) -> {
                                        String id = rs.getString("id");
                                        int[] st = attemptStats.get(id);
                                        List<String> opts = rs.getString("options_json") != null
                                                        ? jsonUtils.fromJson(rs.getString("options_json"),
                                                                        new TypeReference<>() {
                                                                        }, List.of())
                                                        : List.of();
                                        return new PracticeExerciseView(
                                                        id, rs.getString("exercise_type"), rs.getString("topic_slug"),
                                                        rs.getString("difficulty"), rs.getString("title"),
                                                        rs.getString("prompt"),
                                                        rs.getString("diagram_mermaid"), opts,
                                                        rs.getString("linked_example_id"),
                                                        st != null ? st[0] : 0, st != null ? st[1] : null,
                                                        st != null && st[2] == 1,
                                                        bookmarks.contains("hld-practice:" + id));
                                });

                List<PracticeExerciseView> filtered = all.stream().filter(ex -> {
                        if (exerciseType != null && !exerciseType.isBlank() && !"ALL".equalsIgnoreCase(exerciseType)
                                        && !ex.exerciseType().equalsIgnoreCase(exerciseType.trim()))
                                return false;
                        if (topic != null && !topic.isBlank() && !"ALL".equalsIgnoreCase(topic)
                                        && !ex.topicSlug().equalsIgnoreCase(topic.trim()))
                                return false;
                        if (difficulty != null && !difficulty.isBlank() && !"ALL".equalsIgnoreCase(difficulty)
                                        && !ex.difficulty().equalsIgnoreCase(difficulty.trim()))
                                return false;
                        if (search != null && !search.isBlank()) {
                                String needle = search.trim().toLowerCase(Locale.ROOT);
                                return ex.title().toLowerCase(Locale.ROOT).contains(needle)
                                                || ex.prompt().toLowerCase(Locale.ROOT).contains(needle)
                                                || ex.topicSlug().toLowerCase(Locale.ROOT).contains(needle);
                        }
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
                                "SELECT * FROM hld_practice_exercises WHERE id = ?", exerciseId);
                if (rows.isEmpty()) {
                        throw ApiException.notFound("HLD practice exercise not found: " + exerciseId);
                }
                Map<String, Object> ex = rows.getFirst();
                String type = String.valueOf(ex.get("exercise_type"));
                String title = String.valueOf(ex.get("title"));
                Integer correctIdx = ex.get("correct_option_index") != null
                                ? ((Number) ex.get("correct_option_index")).intValue()
                                : null;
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
                                        String.valueOf(ex.get("options_json")), new TypeReference<>() {
                                        }, List.of());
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
                        if (text.length() < 30) {
                                throw ApiException.badRequest(
                                                "Incomplete submission: please provide at least 30 characters explaining your architecture, calculations, or trade-offs.");
                        }
                        List<String> keywords = ex.get("rubric_keywords_json") != null
                                        ? jsonUtils.fromJson(String.valueOf(ex.get("rubric_keywords_json")),
                                                        new TypeReference<>() {
                                                        }, List.of())
                                        : List.of("scale", "database", "cache", "latency", "availability");
                        String lower = text.toLowerCase(Locale.ROOT);
                        List<String> matched = new ArrayList<>();
                        List<String> missing = new ArrayList<>();
                        for (String kw : keywords) {
                                if (lower.contains(kw.toLowerCase(Locale.ROOT)))
                                        matched.add(kw);
                                else
                                        missing.add(kw);
                        }
                        int wordCount = text.split("\\s+").length;
                        boolean hasDiagram = req != null && req.diagramMermaid() != null
                                        && !req.diagramMermaid().isBlank();
                        int kwScore = keywords.isEmpty() ? 60
                                        : (int) Math.round((matched.size() * 75.0) / keywords.size());
                        int depthBonus = wordCount >= 40 ? 20 : (wordCount >= 20 ? 12 : 4);
                        int diagBonus = hasDiagram ? 5 : 0;
                        score = Math.min(100, kwScore + depthBonus + diagBonus);
                        // Do NOT mark incomplete or superficial responses as solved
                        correct = score >= 65 && matched.size() >= Math.min(2, keywords.size()) && wordCount >= 15;
                        feedback.put("evaluationType", "HLD_STRUCTURAL_RUBRIC");
                        feedback.put("matchedConcepts", matched);
                        feedback.put("suggestedConceptsToAdd", missing);
                        feedback.put("wordCount", wordCount);
                        feedback.put("hasDiagram", hasDiagram);
                        feedback.put("note", correct
                                        ? "Strong distributed systems reasoning covering key rubric pillars."
                                        : "Marked as needing improvement — address the suggested architecture pillars and compare with the reference model answer.");
                }

                UUID attemptId = UUID.randomUUID();
                Instant now = Instant.now();
                jdbc.update("""
                                INSERT INTO user_hld_practice_attempts
                                    (id, user_id, exercise_id, selected_option_index, submitted_text, diagram_mermaid,
                                     is_correct, score, max_score, feedback_json, attempted_at)
                                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                                """,
                                attemptId, userId, exerciseId,
                                req != null ? req.selectedOptionIndex() : null,
                                req != null ? req.submittedText() : null,
                                req != null ? req.diagramMermaid() : null,
                                correct, score, 100, jsonUtils.toJson(feedback), Timestamp.from(now));

                activityService.record(userId, "hld", "HLD Practice: " + title,
                                type, score + "/100", 240, "/system-design/hld/practice");

                return new PracticeSubmitResponse(
                                attemptId, exerciseId, type, correct, score, 100,
                                correctIdx, modelAnswer, explanation, feedback, now);
        }

        public List<PracticeAttemptHistoryItem> listPracticeHistory(UUID userId) {
                return jdbc.query("""
                                SELECT a.id, a.exercise_id, e.title, e.exercise_type, e.topic_slug,
                                       a.is_correct, a.score, a.max_score, a.attempted_at
                                FROM user_hld_practice_attempts a
                                JOIN hld_practice_exercises e ON e.id = a.exercise_id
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
                                toInstant(rs.getObject("attempted_at"))), userId);
        }

        // =========================================================================
        // 7. Bookmarks (Persisted in PostgreSQL bookmarks table under module='HLD')
        // =========================================================================
        @Transactional
        public HldBookmarkView toggleBookmark(UUID userId, HldBookmarkToggleRequest req) {
                List<Map<String, Object>> existing = jdbc.queryForList(
                                "SELECT id FROM bookmarks WHERE user_id = ? AND item_key = ?", userId, req.itemKey());
                if (!existing.isEmpty()) {
                        jdbc.update("DELETE FROM bookmarks WHERE user_id = ? AND item_key = ?", userId, req.itemKey());
                        return new HldBookmarkView(req.itemKey(), req.title(), req.subtitle(), req.href(), false);
                }
                jdbc.update("""
                                INSERT INTO bookmarks (id, user_id, item_key, module, title, subtitle, href, saved_at)
                                VALUES (?,?,?,?,?,?,?,?)
                                """,
                                UUID.randomUUID(), userId, req.itemKey(), "HLD",
                                req.title(), req.subtitle(), req.href(), Timestamp.from(Instant.now()));
                return new HldBookmarkView(req.itemKey(), req.title(), req.subtitle(), req.href(), true);
        }

        public List<HldBookmarkView> listBookmarks(UUID userId) {
                return jdbc.query("""
                                SELECT item_key, title, subtitle, href
                                FROM bookmarks
                                WHERE user_id = ? AND UPPER(module) = 'HLD'
                                ORDER BY saved_at DESC
                                """, (rs, idx) -> new HldBookmarkView(
                                rs.getString("item_key"), rs.getString("title"),
                                rs.getString("subtitle"), rs.getString("href"), true), userId);
        }

        // =========================================================================
        // Helpers
        // =========================================================================
        private Set<String> loadHldBookmarks(UUID userId) {
                return new HashSet<>(jdbc.queryForList(
                                "SELECT item_key FROM bookmarks WHERE user_id = ? AND UPPER(module) = 'HLD'",
                                String.class, userId));
        }

        private int count(String sql, Object... args) {
                Long c = jdbc.queryForObject(sql, Long.class, args);
                return c != null ? c.intValue() : 0;
        }

        private HldConceptNavLink toNavLink(Map<String, Object> r) {
                return new HldConceptNavLink(
                                String.valueOf(r.get("id")),
                                String.valueOf(r.get("slug")),
                                String.valueOf(r.get("title")),
                                String.valueOf(r.get("topic_title")));
        }

        private static boolean containsAny(String haystack, String... needles) {
                for (String n : needles) {
                        if (haystack.contains(n))
                                return true;
                }
                return false;
        }

        private static Instant toInstant(Object raw) {
                if (raw == null)
                        return null;
                if (raw instanceof Instant i)
                        return i;
                if (raw instanceof OffsetDateTime odt)
                        return odt.toInstant();
                if (raw instanceof Timestamp ts)
                        return ts.toInstant();
                if (raw instanceof LocalDateTime ldt)
                        return ldt.toInstant(ZoneOffset.UTC);
                return Instant.parse(String.valueOf(raw));
        }
}
