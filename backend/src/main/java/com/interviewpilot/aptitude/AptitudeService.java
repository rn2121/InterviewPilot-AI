package com.interviewpilot.aptitude;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.aptitude.AptitudeDtos.AttemptQuestionView;
import com.interviewpilot.aptitude.AptitudeDtos.AttemptResultResponse;
import com.interviewpilot.aptitude.AptitudeDtos.AttemptSessionResponse;
import com.interviewpilot.aptitude.AptitudeDtos.CategoryView;
import com.interviewpilot.aptitude.AptitudeDtos.GradedQuestionReview;
import com.interviewpilot.aptitude.AptitudeDtos.SaveAnswerRequest;
import com.interviewpilot.aptitude.AptitudeDtos.SubmitAttemptRequest;
import com.interviewpilot.aptitude.AptitudeDtos.TestSummaryView;
import com.interviewpilot.aptitude.AptitudeDtos.TopicScoreItem;
import com.interviewpilot.aptitude.AptitudeDtos.TopicView;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class AptitudeService {

    private final JdbcTemplate jdbc;
    private final AptitudeAttemptRepository attemptRepository;
    private final AptitudeAttemptAnswerRepository answerRepository;
    private final AptitudeResultRepository resultRepository;
    private final EntitlementService entitlementService;
    private final CryptoAndJsonUtils jsonUtils;

    public AptitudeService(
            JdbcTemplate jdbc,
            AptitudeAttemptRepository attemptRepository,
            AptitudeAttemptAnswerRepository answerRepository,
            AptitudeResultRepository resultRepository,
            EntitlementService entitlementService,
            CryptoAndJsonUtils jsonUtils
    ) {
        this.jdbc = jdbc;
        this.attemptRepository = attemptRepository;
        this.answerRepository = answerRepository;
        this.resultRepository = resultRepository;
        this.entitlementService = entitlementService;
        this.jsonUtils = jsonUtils;
    }

    @Cacheable(value = "aptitudeCatalog", key = "'categories'")
    public List<CategoryView> listCategories() {
        String sql = """
                SELECT c.id, c.name, c.short_name, c.description, c.icon, c.accent_color,
                       (SELECT COUNT(*) FROM aptitude_topics t WHERE t.category_id = c.id) AS topic_cnt
                FROM aptitude_categories c
                ORDER BY c.sort_order ASC
                """;
        return jdbc.query(sql, (rs, idx) -> new CategoryView(
                rs.getString("id"), rs.getString("name"), rs.getString("short_name"),
                rs.getString("description"), rs.getString("icon"), rs.getString("accent_color"),
                rs.getInt("topic_cnt")
        ));
    }

    public List<TopicView> listTopics(String categoryId) {
        String sql = categoryId == null || categoryId.isBlank()
                ? "SELECT * FROM aptitude_topics ORDER BY category_id, sort_order ASC"
                : "SELECT * FROM aptitude_topics WHERE category_id = ? ORDER BY sort_order ASC";
        Object[] args = categoryId == null || categoryId.isBlank() ? new Object[0] : new Object[]{categoryId};
        return jdbc.query(sql, (rs, idx) -> new TopicView(
                rs.getString("id"), rs.getString("category_id"), rs.getString("name"),
                rs.getString("description"), rs.getInt("estimated_minutes"), rs.getString("difficulty"),
                jsonUtils.fromJson(rs.getString("focus_skills_json"), new TypeReference<>() {}, List.of())
        ), args);
    }

    public List<TestSummaryView> listTests(UUID userId, String categoryId, String topicId, String difficulty) {
        StringBuilder sql = new StringBuilder("SELECT * FROM aptitude_tests WHERE active = TRUE");
        List<Object> params = new ArrayList<>();
        if (categoryId != null && !categoryId.isBlank()) {
            sql.append(" AND category_id = ?");
            params.add(categoryId);
        }
        if (topicId != null && !topicId.isBlank()) {
            sql.append(" AND topic_id = ?");
            params.add(topicId);
        }
        if (difficulty != null && !difficulty.isBlank()) {
            sql.append(" AND LOWER(difficulty) = LOWER(?)");
            params.add(difficulty);
        }
        sql.append(" ORDER BY test_number ASC, id ASC");
        return jdbc.query(sql.toString(), (rs, idx) -> mapTestSummary(rs, userId), params.toArray());
    }

    public TestSummaryView getTestSummary(UUID userId, String testId) {
        List<TestSummaryView> rows = jdbc.query(
                "SELECT * FROM aptitude_tests WHERE id = ? AND active = TRUE",
                (rs, idx) -> mapTestSummary(rs, userId),
                testId
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("Aptitude test not found: " + testId);
        }
        return rows.getFirst();
    }

    @Transactional
    public AttemptSessionResponse startOrResumeAttempt(UUID userId, String testId) {
        TestSummaryView test = getTestSummary(userId, testId);
        String cType = "CORE_SUBJECT".equalsIgnoreCase(test.moduleKind()) ? "core_subject_mock" : "aptitude_test";
        entitlementService.requireAccess(userId, test.id(), cType, test.isFree());

        Instant now = Instant.now();
        Optional<AptitudeAttemptEntity> existingOpt = attemptRepository
                .findFirstByUserIdAndTestIdAndStatusOrderByStartedAtDesc(userId, testId, "IN_PROGRESS");

        AptitudeAttemptEntity attempt;
        if (existingOpt.isPresent()) {
            AptitudeAttemptEntity candidate = existingOpt.get();
            if (now.isBefore(candidate.getExpiresAt())) {
                attempt = candidate;
            } else {
                // Server-enforced expiry for stale open attempt
                candidate.setStatus("EXPIRED");
                attemptRepository.save(candidate);
                attempt = createFreshAttempt(userId, test, now);
            }
        } else {
            attempt = createFreshAttempt(userId, test, now);
        }

        List<QuestionRow> questions = loadQuestionsForTest(testId);
        Map<String, AptitudeAttemptAnswerEntity> saved = new HashMap<>();
        for (AptitudeAttemptAnswerEntity a : answerRepository.findByAttemptId(attempt.getId())) {
            saved.put(a.getQuestionId(), a);
        }

        List<AttemptQuestionView> sanitized = questions.stream().map(q -> {
            AptitudeAttemptAnswerEntity ans = saved.get(q.id());
            return new AttemptQuestionView(
                    q.id(), q.topicName(), q.questionText(), q.options(), q.difficulty(),
                    ans != null ? ans.getSelectedIndex() : null,
                    ans != null && ans.isMarkedForReview()
            );
        }).toList();

        long remaining = Math.max(0L, Duration.between(now, attempt.getExpiresAt()).getSeconds());
        return new AttemptSessionResponse(
                attempt.getId(), test.id(), test.title(), attempt.getStatus(),
                attempt.getStartedAt(), attempt.getExpiresAt(), remaining, sanitized
        );
    }

    @Transactional
    public Map<String, Object> autosaveAnswer(UUID userId, UUID attemptId, SaveAnswerRequest req) {
        AptitudeAttemptEntity attempt = attemptRepository.findByIdAndUserId(attemptId, userId)
                .orElseThrow(() -> ApiException.notFound("Test attempt not found"));
        if (!"IN_PROGRESS".equals(attempt.getStatus())) {
            throw ApiException.conflict("Cannot modify answers after test attempt is finalized");
        }
        if (Instant.now().isAfter(attempt.getExpiresAt().plusSeconds(15))) {
            throw ApiException.conflict("Attempt timer has expired on the server — please submit");
        }

        QuestionRow question = loadQuestionsForTest(attempt.getTestId()).stream()
                .filter(q -> q.id().equals(req.questionId()))
                .findFirst()
                .orElseThrow(() -> ApiException.badRequest("Question does not belong to this test"));

        if (req.selectedIndex() != null && (req.selectedIndex() < 0 || req.selectedIndex() >= question.options().size())) {
            throw ApiException.badRequest("Selected option index is out of valid bounds");
        }

        AptitudeAttemptAnswerEntity entity = answerRepository
                .findByAttemptIdAndQuestionId(attemptId, req.questionId())
                .orElseGet(() -> {
                    AptitudeAttemptAnswerEntity a = new AptitudeAttemptAnswerEntity();
                    a.setId(UUID.randomUUID());
                    a.setAttemptId(attemptId);
                    a.setQuestionId(req.questionId());
                    return a;
                });

        entity.setSelectedIndex(req.selectedIndex());
        if (req.markedForReview() != null) {
            entity.setMarkedForReview(req.markedForReview());
        }
        entity.setUpdatedAt(Instant.now());
        answerRepository.save(entity);

        return Map.of("saved", true, "questionId", req.questionId());
    }

    @Transactional
    public AttemptResultResponse submitAttempt(UUID userId, UUID attemptId, SubmitAttemptRequest req) {
        AptitudeAttemptEntity attempt = attemptRepository.findByIdAndUserId(attemptId, userId)
                .orElseThrow(() -> ApiException.notFound("Test attempt not found"));

        if (!"IN_PROGRESS".equals(attempt.getStatus())) {
            throw ApiException.conflict("Duplicate submission blocked: attempt is already " + attempt.getStatus());
        }

        TestSummaryView test = getTestSummary(userId, attempt.getTestId());
        List<QuestionRow> questions = loadQuestionsForTest(attempt.getTestId());
        Map<String, QuestionRow> questionById = new HashMap<>();
        for (QuestionRow q : questions) questionById.put(q.id(), q);

        // Merge any final answers sent on submit
        Map<String, AptitudeAttemptAnswerEntity> answerMap = new HashMap<>();
        for (AptitudeAttemptAnswerEntity existing : answerRepository.findByAttemptId(attemptId)) {
            answerMap.put(existing.getQuestionId(), existing);
        }

        Set<String> markedSet = req != null && req.markedForReview() != null
                ? new HashSet<>(req.markedForReview()) : Set.of();

        if (req != null && req.answers() != null) {
            for (Map.Entry<String, Integer> entry : req.answers().entrySet()) {
                String qId = entry.getKey();
                QuestionRow qRow = questionById.get(qId);
                if (qRow == null) {
                    throw ApiException.badRequest("Submitted unknown questionId: " + qId);
                }
                Integer sel = entry.getValue();
                if (sel != null && (sel < 0 || sel >= qRow.options().size())) {
                    throw ApiException.badRequest("Selected option index out of bounds for questionId: " + qId);
                }
                AptitudeAttemptAnswerEntity row = answerMap.computeIfAbsent(qId, k -> {
                    AptitudeAttemptAnswerEntity e = new AptitudeAttemptAnswerEntity();
                    e.setId(UUID.randomUUID());
                    e.setAttemptId(attemptId);
                    e.setQuestionId(k);
                    return e;
                });
                row.setSelectedIndex(sel);
                row.setMarkedForReview(markedSet.contains(qId));
                row.setUpdatedAt(Instant.now());
            }
        }

        int correct = 0;
        int incorrect = 0;
        int unanswered = 0;
        Map<String, int[]> topicCounts = new LinkedHashMap<>();
        List<GradedQuestionReview> reviews = new ArrayList<>();

        for (QuestionRow q : questions) {
            AptitudeAttemptAnswerEntity ans = answerMap.get(q.id());
            Integer chosen = ans != null ? ans.getSelectedIndex() : null;
            int[] bucket = topicCounts.computeIfAbsent(q.topicName(), k -> new int[2]);
            bucket[1] += 1;

            boolean isCorrect = false;
            if (chosen == null) {
                unanswered++;
            } else if (chosen.equals(q.correctIndex())) {
                correct++;
                bucket[0] += 1;
                isCorrect = true;
            } else {
                incorrect++;
            }

            if (ans != null) {
                ans.setCorrect(chosen != null ? isCorrect : null);
                answerRepository.save(ans);
            }

            reviews.add(new GradedQuestionReview(
                    q.id(), q.topicName(), q.questionText(), q.options(),
                    chosen, q.correctIndex(), isCorrect,
                    ans != null && ans.isMarkedForReview(),
                    q.explanation(), q.shortcutTip()
            ));
        }

        int total = questions.size();
        int attempted = correct + incorrect;
        BigDecimal rawScore = test.marksPerQuestion().multiply(BigDecimal.valueOf(correct))
                .subtract(test.negativeMarking().multiply(BigDecimal.valueOf(incorrect)));
        BigDecimal score = rawScore.compareTo(BigDecimal.ZERO) < 0
                ? BigDecimal.ZERO : rawScore.setScale(2, RoundingMode.HALF_UP);
        BigDecimal maxScore = test.marksPerQuestion().multiply(BigDecimal.valueOf(total)).setScale(2, RoundingMode.HALF_UP);
        int accuracy = attempted > 0 ? (int) Math.round((correct * 100.0) / attempted) : 0;

        Instant now = Instant.now();
        int maxAllowedSec = test.durationMinutes() * 60;
        int elapsed = (int) Math.min(maxAllowedSec, Math.max(1, Duration.between(attempt.getStartedAt(), now).getSeconds()));

        attempt.setStatus("SUBMITTED");
        attempt.setSubmittedAt(now);
        attempt.setTimeTakenSeconds(elapsed);
        attemptRepository.save(attempt);

        List<TopicScoreItem> breakdown = topicCounts.entrySet().stream()
                .map(e -> new TopicScoreItem(
                        e.getKey(), e.getValue()[0], e.getValue()[1],
                        e.getValue()[1] > 0 ? (int) Math.round((e.getValue()[0] * 100.0) / e.getValue()[1]) : 0
                ))
                .toList();

        AptitudeResultEntity res = new AptitudeResultEntity();
        res.setId(UUID.randomUUID());
        res.setAttemptId(attemptId);
        res.setUserId(userId);
        res.setTestId(test.id());
        res.setTotalQuestions(total);
        res.setAttempted(attempted);
        res.setCorrect(correct);
        res.setIncorrect(incorrect);
        res.setUnanswered(unanswered);
        res.setScore(score);
        res.setMaxScore(maxScore);
        res.setAccuracyPercent(accuracy);
        res.setTimeTakenSeconds(elapsed);
        res.setTopicBreakdownJson(jsonUtils.toJson(breakdown));
        res.setCompletedAt(now);
        resultRepository.save(res);

        // Log real database activity & notification row
        jdbc.update(
                "INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, duration_sec, href) VALUES (?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "test", "Completed " + test.title(),
                correct + "/" + total + " correct · Accuracy " + accuracy + "%",
                score + " / " + maxScore, elapsed, "/aptitude/results/" + attemptId
        );
        jdbc.update(
                "INSERT INTO notifications (id, user_id, category, title, message, href, is_read, created_at) VALUES (?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "test", "Test Result Recorded",
                "Scored " + score + "/" + maxScore + " (" + accuracy + "% accuracy) on " + test.title() + ".",
                "/aptitude/results/" + attemptId, false, java.sql.Timestamp.from(now)
        );

        return new AttemptResultResponse(
                attemptId, test.id(), test.title(), "SUBMITTED",
                total, attempted, correct, incorrect, unanswered,
                score, maxScore, accuracy, elapsed, now, breakdown, reviews
        );
    }

    public AttemptResultResponse getAttemptResult(UUID userId, UUID attemptId) {
        AptitudeAttemptEntity attempt = attemptRepository.findByIdAndUserId(attemptId, userId)
                .orElseThrow(() -> ApiException.notFound("Attempt not found"));
        if (!"SUBMITTED".equals(attempt.getStatus())) {
            throw ApiException.conflict("Answers and explanations are unavailable until the attempt is submitted");
        }
        AptitudeResultEntity res = resultRepository.findByAttemptId(attemptId)
                .orElseThrow(() -> ApiException.notFound("Attempt result not found"));
        TestSummaryView test = getTestSummary(userId, attempt.getTestId());
        List<QuestionRow> questions = loadQuestionsForTest(attempt.getTestId());
        Map<String, AptitudeAttemptAnswerEntity> ansMap = new HashMap<>();
        for (AptitudeAttemptAnswerEntity a : answerRepository.findByAttemptId(attemptId)) {
            ansMap.put(a.getQuestionId(), a);
        }

        List<GradedQuestionReview> review = questions.stream().map(q -> {
            AptitudeAttemptAnswerEntity a = ansMap.get(q.id());
            Integer chosen = a != null ? a.getSelectedIndex() : null;
            return new GradedQuestionReview(
                    q.id(), q.topicName(), q.questionText(), q.options(), chosen,
                    q.correctIndex(), chosen != null && chosen.equals(q.correctIndex()),
                    a != null && a.isMarkedForReview(), q.explanation(), q.shortcutTip()
            );
        }).toList();

        List<TopicScoreItem> breakdown = jsonUtils.fromJson(
                res.getTopicBreakdownJson(), new TypeReference<>() {}, List.of()
        );
        return new AttemptResultResponse(
                attemptId, test.id(), test.title(), attempt.getStatus(),
                res.getTotalQuestions(), res.getAttempted(), res.getCorrect(), res.getIncorrect(), res.getUnanswered(),
                res.getScore(), res.getMaxScore(), res.getAccuracyPercent(), res.getTimeTakenSeconds(),
                res.getCompletedAt(), breakdown, review
        );
    }

    public List<Map<String, Object>> listUserAttempts(UUID userId) {
        Map<String, String> testTitles = new HashMap<>();
        jdbc.query("SELECT id, title FROM aptitude_tests", rs -> {
            testTitles.put(rs.getString("id"), rs.getString("title"));
        });
        return resultRepository.findByUserIdOrderByCompletedAtDesc(userId).stream()
                .map(r -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("attemptId", r.getAttemptId());
                    m.put("testId", r.getTestId());
                    m.put("testTitle", testTitles.getOrDefault(r.getTestId(), r.getTestId()));
                    m.put("totalQuestions", r.getTotalQuestions());
                    m.put("attempted", r.getAttempted());
                    m.put("correct", r.getCorrect());
                    m.put("incorrect", r.getIncorrect());
                    m.put("unanswered", r.getUnanswered());
                    m.put("score", r.getScore());
                    m.put("maxScore", r.getMaxScore());
                    m.put("accuracyPercent", r.getAccuracyPercent());
                    m.put("timeTakenSeconds", r.getTimeTakenSeconds());
                    m.put("completedAt", r.getCompletedAt());
                    m.put("topicBreakdown", jsonUtils.fromJson(
                            r.getTopicBreakdownJson(), new TypeReference<List<TopicScoreItem>>() {}, List.of()
                    ));
                    return m;
                }).toList();
    }

    private AptitudeAttemptEntity createFreshAttempt(UUID userId, TestSummaryView test, Instant now) {
        AptitudeAttemptEntity a = new AptitudeAttemptEntity();
        a.setId(UUID.randomUUID());
        a.setUserId(userId);
        a.setTestId(test.id());
        a.setStatus("IN_PROGRESS");
        a.setStartedAt(now);
        a.setExpiresAt(now.plusSeconds((long) test.durationMinutes() * 60L));
        return attemptRepository.save(a);
    }

    private TestSummaryView mapTestSummary(java.sql.ResultSet rs, UUID userId) throws java.sql.SQLException {
        String id = rs.getString("id");
        String moduleKind = rs.getString("module_kind");
        boolean isFree = rs.getBoolean("is_free");
        String cType = "CORE_SUBJECT".equalsIgnoreCase(moduleKind) ? "core_subject_mock" : "aptitude_test";
        EntitlementService.AccessCheckResult access = entitlementService.checkAccess(userId, id, cType, isFree);

        return new TestSummaryView(
                id, rs.getString("category_id"), rs.getString("topic_id"), moduleKind,
                rs.getInt("test_number"), rs.getString("title"), rs.getString("description"),
                rs.getInt("question_count"), rs.getInt("duration_minutes"),
                rs.getBigDecimal("marks_per_question"), rs.getBigDecimal("negative_marking"),
                rs.getBigDecimal("total_marks"), rs.getString("difficulty"), rs.getString("pricing_tier"),
                isFree, rs.getInt("price_inr"),
                jsonUtils.fromJson(rs.getString("tags_json"), new TypeReference<>() {}, List.of()),
                jsonUtils.fromJson(rs.getString("instructions_json"), new TypeReference<>() {}, List.of()),
                access.accessStatus(), access.allowed()
        );
    }

    private record QuestionRow(
            String id, String topicName, String questionText,
            List<String> options, int correctIndex, String explanation,
            String difficulty, String shortcutTip
    ) {}

    private List<QuestionRow> loadQuestionsForTest(String testId) {
        String sql = """
                SELECT q.id, q.topic_name, q.question_text, q.correct_index, q.explanation, q.difficulty, q.shortcut_tip
                FROM aptitude_test_questions tq
                JOIN aptitude_questions q ON q.id = tq.question_id
                WHERE tq.test_id = ?
                ORDER BY tq.question_order ASC
                """;
        return jdbc.query(sql, (rs, idx) -> {
            String qId = rs.getString("id");
            List<String> opts = jdbc.queryForList(
                    "SELECT option_text FROM aptitude_options WHERE question_id = ? ORDER BY option_index ASC",
                    String.class, qId
            );
            return new QuestionRow(
                    qId, rs.getString("topic_name"), rs.getString("question_text"),
                    opts, rs.getInt("correct_index"), rs.getString("explanation"),
                    rs.getString("difficulty"), rs.getString("shortcut_tip")
            );
        }, testId);
    }
}
