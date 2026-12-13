package com.interviewpilot.workspace;

import com.interviewpilot.activity.ActivityService;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.interview.managerial.ManagerialEligibilityService;
import com.interviewpilot.interview.managerial.ManagerialReportRepository;
import com.interviewpilot.interview.managerial.UserResumeRepository;
import com.interviewpilot.roadmap.RoadmapDtos.PlatformModuleLink;
import com.interviewpilot.roadmap.RoadmapDtos.RoadmapDetailView;
import com.interviewpilot.roadmap.RoadmapDtos.RoadmapSelectionRequest;
import com.interviewpilot.roadmap.RoadmapDtos.RoadmapSelectionView;
import com.interviewpilot.roadmap.RoadmapDtos.RoadmapStageView;
import com.interviewpilot.roadmap.RoadmapService;
import com.interviewpilot.user.UserEntity;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import com.interviewpilot.user.UserRepository;
import com.interviewpilot.workspace.WorkspaceDtos.*;
import jakarta.transaction.Transactional;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Personalized Student & Working Professional Workspace Aggregation Service.
 *
 * Single source of truth shared between the Personalized Dashboard, Module Progress
 * dashboards, Learn/Revision/Test tracking, and My Reports so every number stays
 * 100% consistent and grounded in persisted PostgreSQL activity.
 */
@Service
public class WorkspaceService {

    private static final Set<String> ALLOWED_MODULES = Set.of("HLD", "LLD", "CORE_SUBJECTS", "APTITUDE", "DSA");
    private static final Set<String> ALLOWED_ACTIONS = Set.of(
            "LEARN_PROGRESS", "LEARN_COMPLETE", "REVISION_COMPLETE", "TEST_RESULT"
    );

    private final JdbcTemplate jdbc;
    private final UserRepository userRepository;
    private final UserProfileRepository profileRepository;
    private final RoadmapService roadmapService;
    private final ManagerialEligibilityService managerialEligibilityService;
    private final UserResumeRepository userResumeRepository;
    private final ManagerialReportRepository managerialReportRepository;
    private final ActivityService activityService;

    public WorkspaceService(
            JdbcTemplate jdbc,
            UserRepository userRepository,
            UserProfileRepository profileRepository,
            RoadmapService roadmapService,
            ManagerialEligibilityService managerialEligibilityService,
            UserResumeRepository userResumeRepository,
            ManagerialReportRepository managerialReportRepository,
            ActivityService activityService
    ) {
        this.jdbc = jdbc;
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.roadmapService = roadmapService;
        this.managerialEligibilityService = managerialEligibilityService;
        this.userResumeRepository = userResumeRepository;
        this.managerialReportRepository = managerialReportRepository;
        this.activityService = activityService;
    }

    // -------------------------------------------------------------------------
    // 1. Personalized Workspace Dashboard (Student vs Working Professional)
    // -------------------------------------------------------------------------

    @Transactional
    public PersonalizedWorkspaceResponse getPersonalizedDashboard(UUID userId) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.unauthorized(ErrorCode.AUTH_REQUIRED, "User session is no longer valid"));
        UserProfileEntity profile = profileRepository.findById(userId).orElseGet(() -> {
            UserProfileEntity p = new UserProfileEntity();
            p.setUserId(userId);
            p.setFullName(user.getEmail().split("@")[0]);
            p.setProfileType("College Student");
            p.setExperienceBand("Fresher");
            return p;
        });

        boolean managerialEligible = managerialEligibilityService.evaluateEligibility(userId).eligible();
        String workspaceMode = resolveWorkspaceMode(profile);

        // Ensure an authoritative roadmap assignment exists for both new and existing users
        RoadmapDetailView rawRoadmap = resolveOrAssignUserRoadmap(userId, profile, workspaceMode);
        ModuleProgressBundle modules = computeModuleProgressBundle(userId);
        List<ModuleHealthItem> moduleHealth = computeModuleHealth(modules);
        PersonalizedRoadmapView roadmap = buildPersonalizedRoadmap(rawRoadmap, modules);
        ImprovementSummaryView improvement = buildImprovementSummary(roadmap, moduleHealth, modules);

        int streakDays = calculateStreakDays(userId);
        long totalPracticeMinutes = computeTotalPracticeMinutes(userId);
        int totalRevisions = (int) queryLong("SELECT COUNT(*) FROM user_revision_events WHERE user_id = ?", userId);

        ProfessionalHighlightsView proHighlights = "PROFESSIONAL".equals(workspaceMode)
                ? buildProfessionalHighlights(userId, profile, managerialEligible, modules, roadmap)
                : null;

        WorkspaceProfileSnapshot snapshot = new WorkspaceProfileSnapshot(
                profile.getFullName(),
                user.getEmail(),
                profile.getProfileType(),
                profile.getExperienceBand(),
                profile.getDesignation(),
                profile.getTargetRole(),
                profile.getCollegeOrCompany(),
                profile.getGraduationYear(),
                profile.getPreferredLanguage(),
                profile.isOnboardingCompleted()
        );

        int totalTopicsCompleted = modules.aptitude().completedTopics()
                + modules.coreSubjects().completedTopics()
                + modules.dsa().problemsSolved()
                + modules.lld().completedConcepts()
                + modules.hld().completedConcepts();
        int totalTestsAttempted = modules.aptitude().testsAttempted()
                + (int) queryLong("SELECT COALESCE(SUM(test_attempts), 0) FROM user_topic_learning_progress WHERE user_id = ?", userId);
        int overallPreparationPercent = improvement.overallCompletionPercent();

        List<ContinueLearningItem> continueLearning = buildContinueLearning(userId);
        List<WeeklyActivityDay> weeklyActivity = buildWeeklyActivity(userId);
        List<RecommendedStepItem> recommendedNextSteps = buildRecommendedNextSteps(
                workspaceMode, managerialEligible, roadmap, moduleHealth, modules, proHighlights
        );

        return new PersonalizedWorkspaceResponse(
                workspaceMode,
                snapshot,
                managerialEligible,
                roadmap,
                improvement,
                modules,
                proHighlights,
                streakDays,
                totalPracticeMinutes,
                totalRevisions,
                totalTopicsCompleted,
                totalTestsAttempted,
                overallPreparationPercent,
                continueLearning,
                weeklyActivity,
                recommendedNextSteps
        );
    }

    // -------------------------------------------------------------------------
    // 2. Module-Specific Progress & Learn / Revision / Test Tracking
    // -------------------------------------------------------------------------

    public ModuleDetailProgressResponse getModuleProgress(UUID userId, String rawModuleKey) {
        String moduleKey = normalizeModuleKey(rawModuleKey);
        ModuleProgressBundle bundle = computeModuleProgressBundle(userId);
        List<ModuleHealthItem> health = computeModuleHealth(bundle);
        ModuleHealthItem summary = health.stream()
                .filter(h -> h.moduleKey().equals(moduleKey))
                .findFirst()
                .orElse(health.getFirst());

        List<TopicLearningProgressView> topicProgress = listTopicProgress(userId, moduleKey);

        return new ModuleDetailProgressResponse(
                moduleKey,
                summary,
                "APTITUDE".equals(moduleKey) ? bundle.aptitude() : null,
                "CORE_SUBJECTS".equals(moduleKey) ? bundle.coreSubjects() : null,
                "DSA".equals(moduleKey) ? bundle.dsa() : null,
                "LLD".equals(moduleKey) ? bundle.lld() : ("HLD".equals(moduleKey) ? bundle.hld() : null),
                topicProgress
        );
    }

    public List<TopicLearningProgressView> listTopicProgress(UUID userId, String rawModuleKey) {
        if (rawModuleKey == null || rawModuleKey.isBlank()) {
            return jdbc.query("""
                    SELECT module_key, topic_key, topic_title, learn_status, revision_status,
                           revision_count, test_attempts, best_test_score, last_test_score,
                           completion_status, last_activity_at
                    FROM user_topic_learning_progress
                    WHERE user_id = ?
                    ORDER BY last_activity_at DESC
                    """, (rs, idx) -> mapTopicRow(rs), userId);
        }
        String moduleKey = normalizeModuleKey(rawModuleKey);
        return jdbc.query("""
                SELECT module_key, topic_key, topic_title, learn_status, revision_status,
                       revision_count, test_attempts, best_test_score, last_test_score,
                       completion_status, last_activity_at
                FROM user_topic_learning_progress
                WHERE user_id = ? AND module_key = ?
                ORDER BY last_activity_at DESC
                """, (rs, idx) -> mapTopicRow(rs), userId, moduleKey);
    }

    /**
     * Records meaningful Learn, Revision, or Test progress idempotently per (user_id, module_key, topic_key).
     * Never marks a topic COMPLETED merely because the user opened a page.
     */
    @Transactional
    public TopicLearningProgressView recordTopicAction(UUID userId, RecordTopicActionRequest req) {
        String moduleKey = normalizeModuleKey(req.moduleKey());
        String actionType = req.actionType().trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_ACTIONS.contains(actionType)) {
            throw ApiException.badRequest("Invalid actionType. Allowed: LEARN_PROGRESS, LEARN_COMPLETE, REVISION_COMPLETE, TEST_RESULT");
        }
        String topicKey = req.topicKey().trim();
        if (topicKey.isBlank()) {
            throw ApiException.badRequest("topicKey is required");
        }
        String topicTitle = (req.topicTitle() != null && !req.topicTitle().isBlank())
                ? req.topicTitle().trim()
                : topicKey;
        Instant now = Instant.now();
        Timestamp nowTs = Timestamp.from(now);

        List<Map<String, Object>> existingRows = jdbc.queryForList("""
                SELECT * FROM user_topic_learning_progress
                WHERE user_id = ? AND module_key = ? AND topic_key = ?
                """, userId, moduleKey, topicKey);

        String learnStatus = "NOT_STARTED";
        Timestamp learnCompletedAt = null;
        String revisionStatus = "NOT_STARTED";
        int revisionCount = 0;
        Timestamp lastRevisedAt = null;
        int testAttempts = 0;
        Integer bestTestScore = null;
        Integer lastTestScore = null;
        Timestamp lastTestedAt = null;

        if (!existingRows.isEmpty()) {
            Map<String, Object> cur = existingRows.getFirst();
            learnStatus = String.valueOf(cur.get("learn_status"));
            learnCompletedAt = toTimestamp(cur.get("learn_completed_at"));
            revisionStatus = String.valueOf(cur.get("revision_status"));
            revisionCount = (int) toLong(cur.get("revision_count"));
            lastRevisedAt = toTimestamp(cur.get("last_revised_at"));
            testAttempts = (int) toLong(cur.get("test_attempts"));
            bestTestScore = cur.get("best_test_score") instanceof Number n ? n.intValue() : null;
            lastTestScore = cur.get("last_test_score") instanceof Number n ? n.intValue() : null;
            lastTestedAt = toTimestamp(cur.get("last_tested_at"));
        }

        int durationSec = req.durationSeconds() != null ? req.durationSeconds() : 0;

        switch (actionType) {
            case "LEARN_PROGRESS" -> {
                if ("NOT_STARTED".equals(learnStatus)) {
                    learnStatus = "IN_PROGRESS";
                }
            }
            case "LEARN_COMPLETE" -> {
                learnStatus = "COMPLETED";
                if (learnCompletedAt == null) learnCompletedAt = nowTs;
            }
            case "REVISION_COMPLETE" -> {
                revisionStatus = "COMPLETED";
                revisionCount = revisionCount + 1;
                lastRevisedAt = nowTs;
                jdbc.update("""
                        INSERT INTO user_revision_events
                        (id, user_id, module_key, topic_key, topic_title, notes_reviewed, duration_seconds, created_at)
                        VALUES (?,?,?,?,?,?,?,?)
                        """,
                        UUID.randomUUID(), userId, moduleKey, topicKey, topicTitle,
                        req.notesReviewed() != null ? req.notesReviewed().trim() : "Completed structured topic revision",
                        Math.max(60, durationSec), nowTs
                );
                activityService.record(
                        userId, "REVISION", "Revised " + topicTitle,
                        moduleKey + " Revision #" + revisionCount, "Revised",
                        Math.max(60, durationSec), resolveModuleHref(moduleKey)
                );
            }
            case "TEST_RESULT" -> {
                if (req.scorePercent() == null) {
                    throw ApiException.badRequest("scorePercent is required for TEST_RESULT action");
                }
                int score = req.scorePercent();
                testAttempts = testAttempts + 1;
                lastTestScore = score;
                bestTestScore = bestTestScore == null ? score : Math.max(bestTestScore, score);
                lastTestedAt = nowTs;
                activityService.record(
                        userId, "TEST", "Completed " + topicTitle + " Check",
                        moduleKey + " Assessment", score + "%",
                        Math.max(60, durationSec), resolveModuleHref(moduleKey)
                );
            }
        }

        // Meaningful server-side completion rules:
        // - COMPLETED: Learned AND (passed test >= 60% OR completed at least 1 structured revision when no failing test)
        // - NEEDS_IMPROVEMENT: Attempted test(s) with best score < 60%
        // - IN_PROGRESS: Any learn/revision/test activity started
        String completionStatus;
        if (testAttempts > 0 && bestTestScore != null && bestTestScore < 60) {
            completionStatus = "NEEDS_IMPROVEMENT";
        } else if ("COMPLETED".equals(learnStatus) && ((bestTestScore != null && bestTestScore >= 60) || revisionCount >= 1)) {
            completionStatus = "COMPLETED";
        } else if (testAttempts > 0 && bestTestScore != null && bestTestScore >= 75) {
            completionStatus = "COMPLETED";
        } else if (!"NOT_STARTED".equals(learnStatus) || revisionCount > 0 || testAttempts > 0) {
            completionStatus = "IN_PROGRESS";
        } else {
            completionStatus = "NOT_STARTED";
        }

        if (existingRows.isEmpty()) {
            jdbc.update("""
                    INSERT INTO user_topic_learning_progress
                    (id, user_id, module_key, topic_key, topic_title, learn_status, learn_completed_at,
                     revision_status, revision_count, last_revised_at, test_attempts, best_test_score,
                     last_test_score, last_tested_at, completion_status, last_activity_at, created_at, updated_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """,
                    UUID.randomUUID(), userId, moduleKey, topicKey, topicTitle,
                    learnStatus, learnCompletedAt, revisionStatus, revisionCount, lastRevisedAt,
                    testAttempts, bestTestScore, lastTestScore, lastTestedAt,
                    completionStatus, nowTs, nowTs, nowTs
            );
        } else {
            jdbc.update("""
                    UPDATE user_topic_learning_progress
                    SET topic_title = ?, learn_status = ?, learn_completed_at = ?,
                        revision_status = ?, revision_count = ?, last_revised_at = ?,
                        test_attempts = ?, best_test_score = ?, last_test_score = ?,
                        last_tested_at = ?, completion_status = ?, last_activity_at = ?, updated_at = ?
                    WHERE user_id = ? AND module_key = ? AND topic_key = ?
                    """,
                    topicTitle, learnStatus, learnCompletedAt,
                    revisionStatus, revisionCount, lastRevisedAt,
                    testAttempts, bestTestScore, lastTestScore,
                    lastTestedAt, completionStatus, nowTs, nowTs,
                    userId, moduleKey, topicKey
            );
        }

        return new TopicLearningProgressView(
                moduleKey, topicKey, topicTitle, learnStatus, revisionStatus,
                revisionCount, testAttempts, bestTestScore, lastTestScore,
                completionStatus, now
        );
    }

    // -------------------------------------------------------------------------
    // 3. Personalized My Reports (100% consistent with Dashboard calculations)
    // -------------------------------------------------------------------------

    @Transactional
    public PersonalizedReportResponse getPersonalizedReport(UUID userId) {
        PersonalizedWorkspaceResponse ws = getPersonalizedDashboard(userId);
        ModuleProgressBundle m = ws.modules();

        // Real chronological improvement trend combining activity & aptitude results
        List<TrendPoint> trends = buildImprovementTrends(userId);

        // Recent persisted activity (paginated to top 15)
        List<RecentActivityItem> recentActivity = jdbc.query("""
                SELECT id, activity_type, title, subtitle, metric, href, created_at
                FROM user_activity
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT 15
                """, (rs, idx) -> new RecentActivityItem(
                String.valueOf(rs.getObject("id")),
                rs.getString("activity_type"),
                rs.getString("title"),
                rs.getString("subtitle"),
                rs.getString("metric"),
                rs.getString("href"),
                rs.getTimestamp("created_at") != null ? rs.getTimestamp("created_at").toInstant() : Instant.now()
        ), userId);

        // Aggregate real strong & weak topics strictly from submitted attempts & topic checks
        List<String> strongTopics = new ArrayList<>(m.aptitude().strongTopics());
        List<String> weakTopics = new ArrayList<>(m.aptitude().weakTopics());
        weakTopics.addAll(m.dsa().weakTopics());

        for (TopicLearningProgressView tp : listTopicProgress(userId, null)) {
            if (tp.bestTestScore() != null) {
                if (tp.bestTestScore() >= 75 && !strongTopics.contains(tp.topicTitle())) {
                    strongTopics.add(tp.topicTitle() + " (" + tp.moduleKey() + ")");
                } else if (tp.bestTestScore() < 60 && !weakTopics.contains(tp.topicTitle())) {
                    weakTopics.add(tp.topicTitle() + " (" + tp.moduleKey() + ")");
                }
            }
        }

        int totalTopicTests = (int) queryLong(
                "SELECT COALESCE(SUM(test_attempts), 0) FROM user_topic_learning_progress WHERE user_id = ?", userId
        );
        int totalAssessments = m.aptitude().testsAttempted() + m.dsa().totalSubmissions()
                + m.mockInterviewsCompleted() + totalTopicTests;

        // Weighted overall assessment accuracy ONLY if assessments exist
        List<Integer> accSamples = new ArrayList<>();
        if (m.aptitude().accuracyPercent() != null) accSamples.add(m.aptitude().accuracyPercent());
        if (m.dsa().acceptanceRatePercent() != null) accSamples.add(m.dsa().acceptanceRatePercent());
        if (m.mockInterviewAvgScore() != null) accSamples.add(m.mockInterviewAvgScore());
        Integer overallAcc = accSamples.isEmpty()
                ? null
                : (int) Math.round(accSamples.stream().mapToInt(Integer::intValue).average().orElse(0));

        boolean hasHistory = totalAssessments > 0
                || ws.roadmap().completedStages() > 0
                || ws.totalRevisionsCount() > 0
                || m.coreSubjects().completedTopics() > 0
                || m.lld().completedConcepts() > 0
                || m.hld().completedConcepts() > 0;

        String honestyNote = hasHistory
                ? "All roadmap, module, accuracy, and trend figures are calculated directly from your persisted database submissions, revisions, and assessments."
                : "No completed assessments or study sessions recorded yet. Start your active roadmap stage or submit an aptitude/DSA check to unlock accuracy trends and topic diagnostics.";

        List<String> nextSteps = buildRecommendedNextSteps(ws, weakTopics);

        return new PersonalizedReportResponse(
                ws.workspaceMode(),
                ws.profile(),
                ws.roadmap(),
                m,
                ws.improvementSummary().areas(),
                ws.streakDays(),
                ws.totalPracticeMinutes(),
                ws.totalRevisionsCount(),
                totalAssessments,
                overallAcc,
                strongTopics.stream().distinct().limit(6).toList(),
                weakTopics.stream().distinct().limit(6).toList(),
                trends,
                recentActivity,
                nextSteps,
                hasHistory,
                honestyNote
        );
    }

    // -------------------------------------------------------------------------
    // Internal Aggregation Helpers (Zero N+1, Null-Safe)
    // -------------------------------------------------------------------------

    private String resolveWorkspaceMode(UserProfileEntity profile) {
        String pt = profile.getProfileType() == null ? "" : profile.getProfileType().trim().toLowerCase(Locale.ROOT);
        String exp = profile.getExperienceBand() == null ? "" : profile.getExperienceBand().trim().toLowerCase(Locale.ROOT);
        if (pt.contains("working professional") || pt.contains("experienced")) {
            if (!exp.equals("fresher") && !exp.contains("student")) {
                return "PROFESSIONAL";
            }
        }
        return "STUDENT";
    }

    private RoadmapDetailView resolveOrAssignUserRoadmap(UUID userId, UserProfileEntity profile, String workspaceMode) {
        RoadmapSelectionView sel = roadmapService.getSelection(userId);
        if (sel != null && sel.roadmapId() != null) {
            return roadmapService.getRoadmapDetail(userId, sel.roadmapId());
        }
        // Auto-assign appropriate roadmap based on verified DB profile so new & existing users never hit empty state
        String assignProfile = "PROFESSIONAL".equals(workspaceMode) ? "Working Professional" : "College Student";
        String assignExp = "PROFESSIONAL".equals(workspaceMode)
                ? normalizeExpForRoadmap(profile.getExperienceBand())
                : null;
        RoadmapSelectionView created = roadmapService.saveSelection(
                userId, new RoadmapSelectionRequest(assignProfile, assignExp)
        );
        return roadmapService.getRoadmapDetail(userId, created.roadmapId());
    }

    private String normalizeExpForRoadmap(String band) {
        if (band == null) return "2-4 Years";
        String compact = band.replace("–", "-").replace("—", "-").toLowerCase(Locale.ROOT);
        if (compact.contains("6+") || compact.contains("senior") || compact.contains("staff")) return "6+ Years";
        if (compact.contains("1-2") || compact.contains("0-2")) return "1-2 Years";
        return "2-4 Years";
    }

    private ModuleProgressBundle computeModuleProgressBundle(UUID userId) {
        // 1. Aptitude metrics
        int aptTotalTopics = (int) queryLong("SELECT COUNT(*) FROM aptitude_topics");
        int aptTotalTests = (int) queryLong("SELECT COUNT(*) FROM aptitude_tests");
        int aptAttemptedUniqueTests = (int) queryLong(
                "SELECT COUNT(DISTINCT test_id) FROM aptitude_results WHERE user_id = ?", userId
        );
        int aptCompletedTopics = (int) queryLong("""
                SELECT COUNT(DISTINCT t.topic_id)
                FROM aptitude_results r
                JOIN aptitude_tests t ON t.id = r.test_id
                WHERE r.user_id = ?
                """, userId);
        Map<String, Object> aptAgg = jdbc.queryForMap(
                "SELECT AVG(accuracy_percent) AS avg_acc FROM aptitude_results WHERE user_id = ?", userId
        );
        Integer aptAccuracy = aptAgg.get("avg_acc") instanceof Number n ? (int) Math.round(n.doubleValue()) : null;

        List<String> aptStrong = new ArrayList<>();
        List<String> aptWeak = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT tp.name AS topic_name, AVG(r.accuracy_percent) AS avg_acc
                FROM aptitude_results r
                JOIN aptitude_tests t ON t.id = r.test_id
                JOIN aptitude_topics tp ON tp.id = t.topic_id
                WHERE r.user_id = ?
                GROUP BY tp.name
                """, userId)) {
            int acc = row.get("avg_acc") instanceof Number n ? (int) Math.round(n.doubleValue()) : 0;
            String name = String.valueOf(row.get("topic_name"));
            if (acc >= 75) aptStrong.add(name);
            else if (acc < 60) aptWeak.add(name);
        }

        AptitudeModuleMetrics aptitude = new AptitudeModuleMetrics(
                aptTotalTopics,
                aptCompletedTopics,
                Math.max(0, aptTotalTopics - aptCompletedTopics),
                aptTotalTests,
                aptAttemptedUniqueTests,
                Math.max(0, aptTotalTests - aptAttemptedUniqueTests),
                aptAccuracy,
                aptStrong,
                aptWeak,
                "/aptitude"
        );

        // 2. Core Subjects metrics
        int coreTotalSubjects = (int) queryLong("SELECT COUNT(*) FROM subjects");
        int coreTotalTopics = (int) queryLong("SELECT COUNT(*) FROM subject_topics");
        int coreCompletedTopics = (int) queryLong(
                "SELECT COUNT(*) FROM lesson_progress WHERE user_id = ? AND item_kind = 'CORE_TOPIC' AND completed = TRUE",
                userId
        );
        Map<String, Integer> coreBySubj = new LinkedHashMap<>();
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT st.subject_id,
                       COUNT(*) AS total_cnt,
                       SUM(CASE WHEN lp.completed = TRUE THEN 1 ELSE 0 END) AS done_cnt
                FROM subject_topics st
                LEFT JOIN lesson_progress lp
                  ON lp.item_id = st.id AND lp.user_id = ? AND lp.item_kind = 'CORE_TOPIC'
                GROUP BY st.subject_id
                """, userId)) {
            long tot = toLong(row.get("total_cnt"));
            long done = toLong(row.get("done_cnt"));
            int pct = tot > 0 ? (int) Math.round((done * 100.0) / tot) : 0;
            coreBySubj.put(String.valueOf(row.get("subject_id")), pct);
        }
        int corePct = coreTotalTopics > 0 ? (int) Math.round((coreCompletedTopics * 100.0) / coreTotalTopics) : 0;
        CoreSubjectsModuleMetrics coreSubjects = new CoreSubjectsModuleMetrics(
                coreTotalSubjects,
                coreTotalTopics,
                coreCompletedTopics,
                Math.max(0, coreTotalTopics - coreCompletedTopics),
                corePct,
                coreBySubj,
                "/core-subjects"
        );

        // 3. DSA metrics
        int dsaTotalTopics = (int) queryLong("SELECT COUNT(*) FROM dsa_topics");
        int dsaTotalProblems = (int) queryLong("SELECT COUNT(*) FROM dsa_problems WHERE active = TRUE");
        int dsaSolved = (int) queryLong(
                "SELECT COUNT(*) FROM dsa_user_progress WHERE user_id = ? AND status = 'SOLVED'", userId
        );
        int dsaSubmissions = (int) queryLong(
                "SELECT COUNT(*) FROM dsa_submissions WHERE user_id = ? AND mode = 'SUBMIT'", userId
        );
        int dsaAccepted = (int) queryLong(
                "SELECT COUNT(*) FROM dsa_submissions WHERE user_id = ? AND mode = 'SUBMIT' AND status = 'Accepted'", userId
        );
        Integer dsaAccRate = dsaSubmissions > 0 ? (int) Math.round((dsaAccepted * 100.0) / dsaSubmissions) : null;
        int dsaBookmarks = (int) queryLong(
                "SELECT COUNT(*) FROM bookmarks WHERE user_id = ? AND module = 'DSA'", userId
        );

        Map<String, Integer> totalByDiff = new LinkedHashMap<>();
        totalByDiff.put("Easy", 0);
        totalByDiff.put("Medium", 0);
        totalByDiff.put("Hard", 0);
        for (Map<String, Object> row : jdbc.queryForList(
                "SELECT difficulty, COUNT(*) AS cnt FROM dsa_problems WHERE active = TRUE GROUP BY difficulty")) {
            totalByDiff.put(String.valueOf(row.get("difficulty")), (int) toLong(row.get("cnt")));
        }

        Map<String, Integer> solvedByDiff = new LinkedHashMap<>();
        solvedByDiff.put("Easy", 0);
        solvedByDiff.put("Medium", 0);
        solvedByDiff.put("Hard", 0);
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT p.difficulty, COUNT(*) AS cnt
                FROM dsa_user_progress up
                JOIN dsa_problems p ON p.id = up.problem_id
                WHERE up.user_id = ? AND up.status = 'SOLVED'
                GROUP BY p.difficulty
                """, userId)) {
            solvedByDiff.put(String.valueOf(row.get("difficulty")), (int) toLong(row.get("cnt")));
        }

        // Topics with solved problems vs attempted-but-not-solved weak topics
        int dsaCompletedTopics = (int) queryLong("""
                SELECT COUNT(DISTINCT p.topics_json)
                FROM dsa_user_progress up
                JOIN dsa_problems p ON p.id = up.problem_id
                WHERE up.user_id = ? AND up.status = 'SOLVED'
                """, userId);
        List<String> dsaWeakTopics = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT p.title
                FROM dsa_user_progress up
                JOIN dsa_problems p ON p.id = up.problem_id
                WHERE up.user_id = ? AND up.status <> 'SOLVED' AND up.attempts_count >= 1
                LIMIT 4
                """, userId)) {
            dsaWeakTopics.add(String.valueOf(row.get("title")));
        }

        DsaModuleMetrics dsa = new DsaModuleMetrics(
                dsaTotalTopics,
                Math.min(dsaTotalTopics, dsaCompletedTopics),
                dsaTotalProblems,
                dsaSolved,
                Math.max(0, dsaTotalProblems - dsaSolved),
                dsaSubmissions,
                dsaAccRate,
                dsaBookmarks,
                solvedByDiff,
                totalByDiff,
                dsaWeakTopics,
                "/dsa"
        );

        // 4. LLD metrics
        int lldTopics = (int) queryLong("SELECT COUNT(*) FROM lld_topics");
        int lldConcepts = (int) queryLong("SELECT COUNT(*) FROM lld_concepts");
        int lldDoneConcepts = (int) queryLong(
                "SELECT COUNT(*) FROM user_lld_concept_progress WHERE user_id = ? AND completed = TRUE", userId
        );
        int lldPracticeTotal = (int) queryLong("SELECT COUNT(*) FROM lld_practice_exercises");
        int lldPracticeDone = (int) queryLong(
                "SELECT COUNT(DISTINCT exercise_id) FROM user_lld_practice_attempts WHERE user_id = ? AND is_correct = TRUE", userId
        );
        int lldRevisions = (int) queryLong(
                "SELECT COUNT(*) FROM user_revision_events WHERE user_id = ? AND module_key = 'LLD'", userId
        );
        int lldCompletedTopics = (int) queryLong("""
                SELECT COUNT(*) FROM (
                    SELECT c.topic_id
                    FROM lld_concepts c
                    LEFT JOIN user_lld_concept_progress p ON p.concept_id = c.id AND p.user_id = ? AND p.completed = TRUE
                    GROUP BY c.topic_id
                    HAVING COUNT(*) > 0 AND COUNT(*) = COUNT(p.concept_id)
                ) t
                """, userId);
        int lldTotalWork = lldConcepts + lldPracticeTotal;
        int lldPct = lldTotalWork > 0 ? (int) Math.round(((lldDoneConcepts + lldPracticeDone) * 100.0) / lldTotalWork) : 0;
        SystemDesignModuleMetrics lld = new SystemDesignModuleMetrics(
                "LLD", lldTopics, lldCompletedTopics, lldConcepts, lldDoneConcepts,
                lldPracticeDone, lldPracticeTotal, lldRevisions, lldPct, "/system-design/lld"
        );

        // 5. HLD metrics
        int hldTopics = (int) queryLong("SELECT COUNT(*) FROM hld_topics");
        int hldConcepts = (int) queryLong("SELECT COUNT(*) FROM hld_concepts");
        int hldDoneConcepts = (int) queryLong(
                "SELECT COUNT(*) FROM user_hld_concept_progress WHERE user_id = ? AND completed = TRUE", userId
        );
        int hldPracticeTotal = (int) queryLong("SELECT COUNT(*) FROM hld_practice_exercises");
        int hldPracticeDone = (int) queryLong(
                "SELECT COUNT(DISTINCT exercise_id) FROM user_hld_practice_attempts WHERE user_id = ? AND is_correct = TRUE", userId
        );
        int hldRevisions = (int) queryLong(
                "SELECT COUNT(*) FROM user_revision_events WHERE user_id = ? AND module_key = 'HLD'", userId
        );
        int hldCompletedTopics = (int) queryLong("""
                SELECT COUNT(*) FROM (
                    SELECT c.topic_id
                    FROM hld_concepts c
                    LEFT JOIN user_hld_concept_progress p ON p.concept_id = c.id AND p.user_id = ? AND p.completed = TRUE
                    GROUP BY c.topic_id
                    HAVING COUNT(*) > 0 AND COUNT(*) = COUNT(p.concept_id)
                ) t
                """, userId);
        int hldTotalWork = hldConcepts + hldPracticeTotal;
        int hldPct = hldTotalWork > 0 ? (int) Math.round(((hldDoneConcepts + hldPracticeDone) * 100.0) / hldTotalWork) : 0;
        SystemDesignModuleMetrics hld = new SystemDesignModuleMetrics(
                "HLD", hldTopics, hldCompletedTopics, hldConcepts, hldDoneConcepts,
                hldPracticeDone, hldPracticeTotal, hldRevisions, hldPct, "/system-design/hld"
        );

        // 6. Mock interviews
        Map<String, Object> intAgg = jdbc.queryForMap(
                "SELECT COUNT(*) AS cnt, AVG(overall_score) AS avg_score FROM interview_reports WHERE user_id = ?",
                userId
        );
        int mockCount = (int) toLong(intAgg.get("cnt"));
        Integer mockAvg = intAgg.get("avg_score") instanceof Number n ? (int) Math.round(n.doubleValue()) : null;

        return new ModuleProgressBundle(aptitude, coreSubjects, dsa, lld, hld, mockCount, mockAvg);
    }

    private PersonalizedRoadmapView buildPersonalizedRoadmap(RoadmapDetailView raw, ModuleProgressBundle modules) {
        List<PersonalizedStageView> stages = new ArrayList<>();
        String resumeHref = "/career-roadmap";

        for (RoadmapStageView s : raw.stages()) {
            int checklistTotal = s.checklist() != null ? s.checklist().size() : 0;
            int checklistDone = s.completedChecklist() != null ? s.completedChecklist().size() : 0;
            int pct = s.completed()
                    ? 100
                    : (checklistTotal > 0 ? (int) Math.round((checklistDone * 100.0) / checklistTotal) : 0);

            // Detect real performance-based NEEDS_IMPROVEMENT signal where applicable
            String titleLower = s.title().toLowerCase(Locale.ROOT);
            boolean needsImprovement = false;
            String statusReason = null;
            if (!s.completed()) {
                if (titleLower.contains("aptitude") && modules.aptitude().accuracyPercent() != null && modules.aptitude().accuracyPercent() < 60) {
                    needsImprovement = true;
                    statusReason = "Aptitude accuracy is " + modules.aptitude().accuracyPercent() + "% — reinforce weak topics";
                } else if ((titleLower.contains("dsa") || titleLower.contains("data structure") || titleLower.contains("algorithm"))
                        && modules.dsa().acceptanceRatePercent() != null && modules.dsa().acceptanceRatePercent() < 55) {
                    needsImprovement = true;
                    statusReason = "DSA acceptance rate is " + modules.dsa().acceptanceRatePercent() + "% — revisit problem patterns";
                } else if (titleLower.contains("interview") && modules.mockInterviewAvgScore() != null && modules.mockInterviewAvgScore() < 65) {
                    needsImprovement = true;
                    statusReason = "Average mock interview score is " + modules.mockInterviewAvgScore() + "/100";
                }
            }

            String status;
            if (s.completed()) {
                status = "COMPLETED";
                statusReason = "Stage completed";
            } else if (needsImprovement) {
                status = "NEEDS_IMPROVEMENT";
            } else if ("ACTIVE".equalsIgnoreCase(s.state()) || checklistDone > 0) {
                status = "IN_PROGRESS";
                statusReason = checklistDone > 0
                        ? checklistDone + " of " + checklistTotal + " milestones checked"
                        : "Current recommended stage";
            } else {
                status = "NOT_STARTED";
                statusReason = "Upcoming stage";
            }

            PlatformModuleLink primaryLink = (s.platformModules() != null && !s.platformModules().isEmpty())
                    ? s.platformModules().getFirst()
                    : null;
            String continueHref = primaryLink != null && primaryLink.href() != null && !primaryLink.href().isBlank()
                    ? primaryLink.href()
                    : "/career-roadmap";
            String continueLabel = s.completed()
                    ? "Review Stage"
                    : ("IN_PROGRESS".equals(status) || "NEEDS_IMPROVEMENT".equals(status) ? "Continue" : "Start Stage");

            if (s.id().equals(raw.resumeStageId())) {
                resumeHref = continueHref;
            }

            List<String> objectives = s.checklist() != null && !s.checklist().isEmpty()
                    ? s.checklist().stream().limit(3).toList()
                    : (s.practiceTasks() != null ? s.practiceTasks().stream().limit(3).toList() : List.of());

            stages.add(new PersonalizedStageView(
                    s.id(),
                    s.stageNumber(),
                    s.title(),
                    s.whatToLearn(),
                    objectives,
                    s.estimatedDuration(),
                    pct,
                    status,
                    statusReason,
                    continueHref,
                    continueLabel,
                    s.checklist() != null ? s.checklist() : List.of(),
                    s.completedChecklist() != null ? s.completedChecklist() : List.of(),
                    s.completedAt()
            ));
        }

        int remaining = Math.max(0, raw.totalStages() - raw.completedStages());
        return new PersonalizedRoadmapView(
                raw.id(),
                raw.slug(),
                raw.title(),
                raw.subtitle(),
                raw.estimatedWeeks(),
                raw.totalStages(),
                raw.completedStages(),
                remaining,
                raw.progressPercent(),
                raw.resumeStageId(),
                raw.resumeStageTitle(),
                resumeHref,
                stages
        );
    }

    private List<ModuleHealthItem> computeModuleHealth(ModuleProgressBundle m) {
        List<ModuleHealthItem> list = new ArrayList<>();

        // DSA
        DsaModuleMetrics d = m.dsa();
        int dsaPct = d.totalProblems() > 0 ? (int) Math.round((d.problemsSolved() * 100.0) / d.totalProblems()) : 0;
        String dsaStatus = (d.problemsSolved() == 0 && d.totalSubmissions() == 0) ? "NOT_STARTED"
                : ((d.acceptanceRatePercent() != null && d.acceptanceRatePercent() < 55) || !d.weakTopics().isEmpty() && d.problemsSolved() < 3) ? "NEEDS_IMPROVEMENT"
                : (dsaPct >= 40 || d.problemsSolved() >= 10) ? "STRONG" : "GOOD_PROGRESS";
        list.add(new ModuleHealthItem(
                "DSA", "DSA & Problem Solving", dsaStatus, dsaPct, d.acceptanceRatePercent(),
                d.problemsSolved(), d.totalProblems(),
                d.problemsSolved() == 0 ? "No problems solved yet" : d.problemsSolved() + " of " + d.totalProblems() + " solved",
                "Practice DSA", "/dsa", d.totalSubmissions() > 0 || d.problemsSolved() > 0
        ));

        // Aptitude
        AptitudeModuleMetrics a = m.aptitude();
        int aptPct = a.totalTopics() > 0 ? (int) Math.round((a.completedTopics() * 100.0) / a.totalTopics()) : 0;
        String aptStatus = a.testsAttempted() == 0 ? "NOT_STARTED"
                : (a.accuracyPercent() != null && a.accuracyPercent() < 60) ? "NEEDS_IMPROVEMENT"
                : (a.accuracyPercent() != null && a.accuracyPercent() >= 80) ? "STRONG" : "GOOD_PROGRESS";
        list.add(new ModuleHealthItem(
                "APTITUDE", "Aptitude & Reasoning", aptStatus, aptPct, a.accuracyPercent(),
                a.testsAttempted(), a.totalTests(),
                a.testsAttempted() == 0 ? "No aptitude tests attempted yet" : a.testsAttempted() + " test(s) · " + (a.accuracyPercent() != null ? a.accuracyPercent() + "% accuracy" : "in progress"),
                "Open Aptitude", "/aptitude", a.testsAttempted() > 0
        ));

        // Core Subjects
        CoreSubjectsModuleMetrics c = m.coreSubjects();
        String coreStatus = c.completedTopics() == 0 ? "NOT_STARTED"
                : (c.progressPercent() >= 70 ? "STRONG" : "GOOD_PROGRESS");
        list.add(new ModuleHealthItem(
                "CORE_SUBJECTS", "Core CS (DBMS, OS, CN, OOP)", coreStatus, c.progressPercent(), null,
                c.completedTopics(), c.totalTopics(),
                c.completedTopics() == 0 ? "No core subject chapters completed yet" : c.completedTopics() + " of " + c.totalTopics() + " topics completed",
                "Study Core CS", "/core-subjects", c.completedTopics() > 0
        ));

        // LLD
        SystemDesignModuleMetrics l = m.lld();
        String lldStatus = (l.completedConcepts() == 0 && l.practiceCompleted() == 0 && l.revisionSessionsCount() == 0) ? "NOT_STARTED"
                : (l.progressPercent() >= 65 ? "STRONG" : "GOOD_PROGRESS");
        list.add(new ModuleHealthItem(
                "LLD", "Low-Level Design (LLD)", lldStatus, l.progressPercent(), null,
                l.completedConcepts(), l.totalConcepts(),
                l.completedConcepts() == 0 ? "Not started yet" : l.completedConcepts() + " of " + l.totalConcepts() + " concepts mastered",
                "Open LLD", "/system-design/lld", l.completedConcepts() > 0 || l.practiceCompleted() > 0 || l.revisionSessionsCount() > 0
        ));

        // HLD
        SystemDesignModuleMetrics h = m.hld();
        String hldStatus = (h.completedConcepts() == 0 && h.practiceCompleted() == 0 && h.revisionSessionsCount() == 0) ? "NOT_STARTED"
                : (h.progressPercent() >= 65 ? "STRONG" : "GOOD_PROGRESS");
        list.add(new ModuleHealthItem(
                "HLD", "High-Level Design (HLD)", hldStatus, h.progressPercent(), null,
                h.completedConcepts(), h.totalConcepts(),
                h.completedConcepts() == 0 ? "Not started yet" : h.completedConcepts() + " of " + h.totalConcepts() + " concepts mastered",
                "Open HLD", "/system-design/hld", h.completedConcepts() > 0 || h.practiceCompleted() > 0 || h.revisionSessionsCount() > 0
        ));

        return list;
    }

    private ImprovementSummaryView buildImprovementSummary(
            PersonalizedRoadmapView roadmap,
            List<ModuleHealthItem> areas,
            ModuleProgressBundle modules
    ) {
        boolean hasHistory = areas.stream().anyMatch(ModuleHealthItem::hasEvidence)
                || roadmap.completedStages() > 0
                || modules.mockInterviewsCompleted() > 0;

        ModuleHealthItem weakArea = areas.stream()
                .filter(a -> "NEEDS_IMPROVEMENT".equals(a.status()))
                .findFirst()
                .orElse(null);

        String focusTitle;
        String focusReason;
        String focusHref;
        if (weakArea != null) {
            focusTitle = "Strengthen " + weakArea.label();
            focusReason = weakArea.summary() + " — targeted revision and practice will raise your readiness fastest.";
            focusHref = weakArea.nextActionHref();
        } else if (roadmap.resumeStageTitle() != null) {
            focusTitle = roadmap.resumeStageTitle();
            focusReason = hasHistory
                    ? "Your next active roadmap stage to maintain steady preparation momentum."
                    : "Start with Stage 1 of your personalized roadmap to begin recording real progress.";
            focusHref = roadmap.resumeStageHref() != null ? roadmap.resumeStageHref() : "/career-roadmap";
        } else {
            focusTitle = "Run an AI Mock Interview";
            focusReason = "All roadmap stages are complete — validate your interview readiness end-to-end.";
            focusHref = "/mock-interview";
        }

        String transparencyNote = hasHistory
                ? "Status badges reflect your actual completed topics, submitted assessments, and accuracy scores."
                : "No assessment history yet — areas remain marked 'Not Started' until you complete lessons or submit tests.";

        return new ImprovementSummaryView(
                roadmap.progressPercent(),
                roadmap.completedStages(),
                roadmap.remainingStages(),
                areas,
                focusTitle,
                focusReason,
                focusHref,
                hasHistory,
                transparencyNote
        );
    }

    private ProfessionalHighlightsView buildProfessionalHighlights(
            UUID userId,
            UserProfileEntity profile,
            boolean managerialEligible,
            ModuleProgressBundle modules,
            PersonalizedRoadmapView roadmap
    ) {
        boolean hasResume = userResumeRepository.findFirstByUserIdAndActiveTrueOrderByCreatedAtDesc(userId).isPresent();
        var mgrReports = managerialReportRepository.findByUserIdOrderByCreatedAtDesc(userId);
        int mgrCount = mgrReports.size();
        Integer latestMgrScore = mgrReports.isEmpty() ? null : mgrReports.getFirst().getOverallScore();

        int sdCombined = (modules.lld().progressPercent() + modules.hld().progressPercent()) / 2;
        int readiness = (int) Math.round(
                roadmap.progressPercent() * 0.35
                        + sdCombined * 0.30
                        + (modules.dsa().problemsSolved() > 0 ? Math.min(100, modules.dsa().problemsSolved() * 5) : 0) * 0.20
                        + (modules.mockInterviewAvgScore() != null ? modules.mockInterviewAvgScore() : 0) * 0.15
        );

        String nextAction;
        String nextHref;
        if (managerialEligible && mgrCount == 0) {
            nextAction = hasResume ? "Start Resume-Based Managerial Interview" : "Upload Resume for Managerial Round";
            nextHref = "/mock-interview/managerial";
        } else if (modules.hld().progressPercent() < 40) {
            nextAction = "Deepen High-Level System Design";
            nextHref = "/system-design/hld";
        } else if (modules.lld().progressPercent() < 40) {
            nextAction = "Master Low-Level Design Patterns";
            nextHref = "/system-design/lld";
        } else {
            nextAction = "Continue " + (roadmap.resumeStageTitle() != null ? roadmap.resumeStageTitle() : "Career Roadmap");
            nextHref = roadmap.resumeStageHref() != null ? roadmap.resumeStageHref() : "/career-roadmap";
        }

        return new ProfessionalHighlightsView(
                profile.getExperienceBand() != null ? profile.getExperienceBand() : "2–4 years",
                managerialEligible,
                hasResume,
                mgrCount,
                latestMgrScore,
                sdCombined,
                Math.min(100, readiness),
                nextAction,
                nextHref
        );
    }

    private List<TrendPoint> buildImprovementTrends(UUID userId) {
        Instant since = Instant.now().minusSeconds(21L * 86400L);
        Map<String, Integer> accByDay = new LinkedHashMap<>();
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT CAST(completed_at AS DATE) AS d, AVG(accuracy_percent) AS avg_acc
                FROM aptitude_results
                WHERE user_id = ? AND completed_at >= ?
                GROUP BY CAST(completed_at AS DATE)
                ORDER BY d ASC
                """, userId, Timestamp.from(since))) {
            accByDay.put(String.valueOf(row.get("d")), row.get("avg_acc") instanceof Number n ? (int) Math.round(n.doubleValue()) : null);
        }

        List<TrendPoint> points = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT CAST(created_at AS DATE) AS d,
                       COUNT(*) AS cnt,
                       COALESCE(SUM(duration_sec), 0) AS total_sec
                FROM user_activity
                WHERE user_id = ? AND created_at >= ?
                GROUP BY CAST(created_at AS DATE)
                ORDER BY d ASC
                """, userId, Timestamp.from(since))) {
            String day = String.valueOf(row.get("d"));
            int cnt = (int) toLong(row.get("cnt"));
            int mins = (int) Math.ceil(toLong(row.get("total_sec")) / 60.0);
            points.add(new TrendPoint(day, accByDay.get(day), cnt, mins));
        }
        return points;
    }

    private List<String> buildRecommendedNextSteps(PersonalizedWorkspaceResponse ws, List<String> weakTopics) {
        List<String> steps = new ArrayList<>();
        if (ws.roadmap().resumeStageTitle() != null) {
            steps.add("Continue your active roadmap stage: " + ws.roadmap().resumeStageTitle());
        }
        if (!weakTopics.isEmpty()) {
            steps.add("Revise and re-test weak areas: " + String.join(", ", weakTopics.stream().limit(3).toList()));
        }
        if (ws.modules().dsa().problemsSolved() < 5) {
            steps.add("Solve at least 3 foundational DSA problems to build problem-solving consistency");
        }
        if ("PROFESSIONAL".equals(ws.workspaceMode()) && ws.managerialEligible()) {
            steps.add("Practice a resume-grounded Managerial Interview Round to sharpen leadership and ownership stories");
        } else if (ws.modules().aptitude().testsAttempted() == 0) {
            steps.add("Complete your first free Aptitude diagnostic test to establish baseline accuracy");
        }
        if (ws.totalRevisionsCount() == 0) {
            steps.add("Use the Amber Revision action in HLD, LLD, or Core Subjects to reinforce completed lessons");
        }
        return steps;
    }

    private TopicLearningProgressView mapTopicRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        Object bestObj = rs.getObject("best_test_score");
        Object lastObj = rs.getObject("last_test_score");
        Timestamp lastTs = rs.getTimestamp("last_activity_at");
        return new TopicLearningProgressView(
                rs.getString("module_key"),
                rs.getString("topic_key"),
                rs.getString("topic_title"),
                rs.getString("learn_status"),
                rs.getString("revision_status"),
                rs.getInt("revision_count"),
                rs.getInt("test_attempts"),
                bestObj instanceof Number n ? n.intValue() : null,
                lastObj instanceof Number n ? n.intValue() : null,
                rs.getString("completion_status"),
                lastTs != null ? lastTs.toInstant() : Instant.now()
        );
    }

    // -------------------------------------------------------------------------
    // 4. Persisted Personal Study Notes (Per User + Module + Topic)
    // -------------------------------------------------------------------------

    public List<TopicNoteView> listTopicNotes(UUID userId, String rawModuleKey, String rawTopicKey) {
        if (rawModuleKey != null && !rawModuleKey.isBlank() && rawTopicKey != null && !rawTopicKey.isBlank()) {
            String moduleKey = normalizeModuleKey(rawModuleKey);
            return jdbc.query("""
                    SELECT id, module_key, topic_key, topic_title, content, updated_at
                    FROM user_topic_notes
                    WHERE user_id = ? AND module_key = ? AND topic_key = ?
                    ORDER BY updated_at DESC
                    """, (rs, idx) -> mapNoteRow(rs), userId, moduleKey, rawTopicKey.trim());
        }
        if (rawModuleKey != null && !rawModuleKey.isBlank()) {
            String moduleKey = normalizeModuleKey(rawModuleKey);
            return jdbc.query("""
                    SELECT id, module_key, topic_key, topic_title, content, updated_at
                    FROM user_topic_notes
                    WHERE user_id = ? AND module_key = ?
                    ORDER BY updated_at DESC
                    """, (rs, idx) -> mapNoteRow(rs), userId, moduleKey);
        }
        return jdbc.query("""
                SELECT id, module_key, topic_key, topic_title, content, updated_at
                FROM user_topic_notes
                WHERE user_id = ?
                ORDER BY updated_at DESC
                LIMIT 100
                """, (rs, idx) -> mapNoteRow(rs), userId);
    }

    @Transactional
    public TopicNoteView saveTopicNote(UUID userId, SaveTopicNoteRequest req) {
        String moduleKey = normalizeModuleKey(req.moduleKey());
        String topicKey = req.topicKey().trim();
        if (topicKey.isBlank()) {
            throw ApiException.badRequest("topicKey is required");
        }
        String content = req.content().trim();
        if (content.isBlank()) {
            throw ApiException.badRequest("Note content cannot be blank");
        }
        String topicTitle = (req.topicTitle() != null && !req.topicTitle().isBlank())
                ? req.topicTitle().trim()
                : topicKey;
        Instant now = Instant.now();
        Timestamp nowTs = Timestamp.from(now);

        List<Map<String, Object>> existing = jdbc.queryForList("""
                SELECT id FROM user_topic_notes
                WHERE user_id = ? AND module_key = ? AND topic_key = ?
                """, userId, moduleKey, topicKey);

        UUID id;
        if (existing.isEmpty()) {
            id = UUID.randomUUID();
            jdbc.update("""
                    INSERT INTO user_topic_notes
                    (id, user_id, module_key, topic_key, topic_title, content, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """, id, userId, moduleKey, topicKey, topicTitle, content, nowTs, nowTs);
        } else {
            id = existing.getFirst().get("id") instanceof UUID u ? u : UUID.fromString(String.valueOf(existing.getFirst().get("id")));
            jdbc.update("""
                    UPDATE user_topic_notes
                    SET topic_title = ?, content = ?, updated_at = ?
                    WHERE id = ? AND user_id = ?
                    """, topicTitle, content, nowTs, id, userId);
        }

        return new TopicNoteView(id.toString(), moduleKey, topicKey, topicTitle, content, now);
    }

    @Transactional
    public boolean deleteTopicNote(UUID userId, String rawModuleKey, String rawTopicKey) {
        String moduleKey = normalizeModuleKey(rawModuleKey);
        if (rawTopicKey == null || rawTopicKey.isBlank()) {
            throw ApiException.badRequest("topicKey is required");
        }
        int removed = jdbc.update("""
                DELETE FROM user_topic_notes
                WHERE user_id = ? AND module_key = ? AND topic_key = ?
                """, userId, moduleKey, rawTopicKey.trim());
        return removed > 0;
    }

    private TopicNoteView mapNoteRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        Timestamp updatedTs = rs.getTimestamp("updated_at");
        return new TopicNoteView(
                String.valueOf(rs.getObject("id")),
                rs.getString("module_key"),
                rs.getString("topic_key"),
                rs.getString("topic_title"),
                rs.getString("content"),
                updatedTs != null ? updatedTs.toInstant() : Instant.now()
        );
    }

    // -------------------------------------------------------------------------
    // 5. Continue Learning, Weekly Activity & Structured Recommendations
    // -------------------------------------------------------------------------

    private List<ContinueLearningItem> buildContinueLearning(UUID userId) {
        List<ContinueLearningItem> items = new ArrayList<>();
        Set<String> seenKeys = new HashSet<>();

        // Primary source: structured topic learning progress (Learn / Revision / Test)
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT module_key, topic_key, topic_title, learn_status, revision_status,
                       test_attempts, completion_status, last_activity_at
                FROM user_topic_learning_progress
                WHERE user_id = ?
                ORDER BY last_activity_at DESC
                LIMIT 6
                """, userId)) {
            String moduleKey = String.valueOf(row.get("module_key"));
            String topicKey = String.valueOf(row.get("topic_key"));
            String topicTitle = String.valueOf(row.get("topic_title"));
            String learnStatus = String.valueOf(row.get("learn_status"));
            String revStatus = String.valueOf(row.get("revision_status"));
            String compStatus = String.valueOf(row.get("completion_status"));
            int tests = (int) toLong(row.get("test_attempts"));
            Timestamp ts = toTimestamp(row.get("last_activity_at"));

            int pct = "COMPLETED".equals(compStatus) ? 100
                    : ("COMPLETED".equals(learnStatus) ? 65 : 30)
                      + ("COMPLETED".equals(revStatus) ? 20 : 0)
                      + (tests > 0 ? 15 : 0);
            pct = Math.min(100, pct);

            String href = resolveTopicContinueHref(moduleKey, topicKey);
            String dedupeKey = moduleKey + "::" + topicKey;
            if (seenKeys.add(dedupeKey)) {
                items.add(new ContinueLearningItem(
                        dedupeKey,
                        moduleKey,
                        resolveModuleLabel(moduleKey),
                        topicTitle,
                        pct,
                        compStatus,
                        ts != null ? ts.toInstant() : Instant.now(),
                        href
                ));
            }
        }

        // Supplement with recent user_activity entries if fewer than 4 items
        if (items.size() < 4) {
            for (Map<String, Object> row : jdbc.queryForList("""
                    SELECT id, activity_type, title, subtitle, href, created_at
                    FROM user_activity
                    WHERE user_id = ?
                    ORDER BY created_at DESC
                    LIMIT 10
                    """, userId)) {
                if (items.size() >= 4) break;
                String href = row.get("href") != null ? String.valueOf(row.get("href")) : "/dashboard";
                if (href.contains("/college-prep")) continue;
                String title = String.valueOf(row.get("title"));
                String type = String.valueOf(row.get("activity_type"));
                String moduleKey = inferModuleKeyFromHrefOrType(href, type);
                String dedupeKey = moduleKey + "::" + title;
                if (!seenKeys.add(dedupeKey)) continue;
                Timestamp ts = toTimestamp(row.get("created_at"));
                items.add(new ContinueLearningItem(
                        String.valueOf(row.get("id")),
                        moduleKey,
                        resolveModuleLabel(moduleKey),
                        title,
                        type.contains("COMPLETE") || type.contains("ACCEPTED") ? 100 : 50,
                        type.contains("COMPLETE") || type.contains("ACCEPTED") ? "COMPLETED" : "IN_PROGRESS",
                        ts != null ? ts.toInstant() : Instant.now(),
                        href
                ));
            }
        }

        return items;
    }

    private List<WeeklyActivityDay> buildWeeklyActivity(UUID userId) {
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate start = today.minusDays(6);
        Timestamp startTs = Timestamp.from(start.atStartOfDay().toInstant(ZoneOffset.UTC));

        Map<LocalDate, int[]> buckets = new LinkedHashMap<>();
        // [0]=activities, [1]=topicsCompleted, [2]=assessments, [3]=practice, [4]=minutes
        for (int i = 0; i < 7; i++) {
            buckets.put(start.plusDays(i), new int[5]);
        }

        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT activity_type, duration_sec, created_at
                FROM user_activity
                WHERE user_id = ? AND created_at >= ?
                """, userId, startTs)) {
            Timestamp ts = toTimestamp(row.get("created_at"));
            if (ts == null) continue;
            LocalDate day = ts.toInstant().atZone(ZoneOffset.UTC).toLocalDate();
            int[] b = buckets.get(day);
            if (b == null) continue;
            b[0]++;
            String type = String.valueOf(row.get("activity_type")).toUpperCase(Locale.ROOT);
            if (type.contains("LEARN") || type.contains("CONCEPT") || type.contains("TOPIC") || type.contains("LESSON")) {
                b[1]++;
            } else if (type.contains("TEST") || type.contains("APTITUDE") || type.contains("ASSESSMENT")) {
                b[2]++;
            } else {
                b[3]++;
            }
            int mins = (int) Math.max(0, Math.round(toLong(row.get("duration_sec")) / 60.0));
            b[4] += mins;
        }

        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT time_taken_seconds, completed_at
                FROM aptitude_results
                WHERE user_id = ? AND completed_at >= ?
                """, userId, startTs)) {
            Timestamp ts = toTimestamp(row.get("completed_at"));
            if (ts == null) continue;
            LocalDate day = ts.toInstant().atZone(ZoneOffset.UTC).toLocalDate();
            int[] b = buckets.get(day);
            if (b == null) continue;
            if (b[2] == 0) b[2]++;
            if (b[0] == 0) b[0]++;
            int mins = (int) Math.max(1, Math.round(toLong(row.get("time_taken_seconds")) / 60.0));
            b[4] = Math.max(b[4], mins);
        }

        List<WeeklyActivityDay> result = new ArrayList<>(7);
        for (Map.Entry<LocalDate, int[]> e : buckets.entrySet()) {
            LocalDate d = e.getKey();
            int[] b = e.getValue();
            result.add(new WeeklyActivityDay(
                    d.toString(),
                    d.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.ENGLISH),
                    b[0],
                    b[1],
                    b[2],
                    b[3],
                    b[4]
            ));
        }
        return result;
    }

    private List<RecommendedStepItem> buildRecommendedNextSteps(
            String workspaceMode,
            boolean managerialEligible,
            PersonalizedRoadmapView roadmap,
            List<ModuleHealthItem> moduleHealth,
            ModuleProgressBundle modules,
            ProfessionalHighlightsView proHighlights
    ) {
        List<RecommendedStepItem> steps = new ArrayList<>();

        if (roadmap.resumeStageTitle() != null && !roadmap.resumeStageTitle().isBlank()) {
            steps.add(new RecommendedStepItem(
                    "Advance Stage: " + roadmap.resumeStageTitle(),
                    "Active milestone in your " + roadmap.title() + " (" + roadmap.completedStages() + "/" + roadmap.totalStages() + " done).",
                    "ROADMAP",
                    "LEARN",
                    "Continue Stage",
                    roadmap.resumeStageHref() != null ? roadmap.resumeStageHref() : "/career-roadmap"
            ));
        }

        if (!modules.aptitude().weakTopics().isEmpty()) {
            String weak = modules.aptitude().weakTopics().getFirst();
            steps.add(new RecommendedStepItem(
                    "Strengthen Weak Topic: " + weak,
                    "Review formulas & shortcuts, then retake a timed aptitude check to push accuracy above 75%.",
                    "APTITUDE",
                    "REVISION",
                    "Revise & Retake",
                    "/aptitude"
            ));
        } else if ("STUDENT".equals(workspaceMode) && modules.aptitude().testsAttempted() == 0) {
            steps.add(new RecommendedStepItem(
                    "Take Your First Free Aptitude Test",
                    "94 free starter tests across Quantitative, Logical, Verbal & Puzzles build placement speed.",
                    "APTITUDE",
                    "TEST",
                    "Start Free Test",
                    "/aptitude"
            ));
        }

        if (modules.dsa().problemsSolved() < 5) {
            steps.add(new RecommendedStepItem(
                    "Practice Core DSA Patterns",
                    modules.dsa().problemsSolved() + " of " + modules.dsa().totalProblems() + " problems solved — tackle guided Easy & Medium problems with progressive hints.",
                    "DSA",
                    "PRACTICE",
                    "Solve DSA",
                    "/dsa"
            ));
        }

        if ("PROFESSIONAL".equals(workspaceMode)) {
            if (modules.hld().progressPercent() < 40) {
                steps.add(new RecommendedStepItem(
                        "Deepen High-Level System Design",
                        "Master distributed architecture concepts, scalability trade-offs, and production blueprints.",
                        "HLD",
                        "LEARN",
                        "Study HLD",
                        "/system-design/hld"
                ));
            }
            if (managerialEligible && (proHighlights == null || proHighlights.managerialInterviewsCompleted() == 0)) {
                steps.add(new RecommendedStepItem(
                        "Try Resume-Based Managerial Round",
                        "Exclusive for working professionals: upload your resume for personalized leadership & ownership probing.",
                        "INTERVIEW",
                        "INTERVIEW",
                        "Launch Managerial AI",
                        "/mock-interview"
                ));
            }
        } else {
            if (modules.coreSubjects().completedTopics() == 0) {
                steps.add(new RecommendedStepItem(
                        "Study Core CS Fundamentals",
                        "Build interview-ready clarity in DBMS, Operating Systems, Computer Networks & OOP.",
                        "CORE_SUBJECTS",
                        "LEARN",
                        "Learn Core CS",
                        "/core-subjects"
                ));
            }
            if (modules.mockInterviewsCompleted() == 0) {
                steps.add(new RecommendedStepItem(
                        "Run Your First Technical AI Mock",
                        "Practice verbal explanations and live coding under realistic placement interview timing.",
                        "INTERVIEW",
                        "INTERVIEW",
                        "Start AI Mock",
                        "/mock-interview"
                ));
            }
        }

        if (steps.size() < 4) {
            for (ModuleHealthItem area : moduleHealth) {
                if (steps.size() >= 4) break;
                if ("NEEDS_IMPROVEMENT".equals(area.status()) || "NOT_STARTED".equals(area.status())) {
                    String kind = switch (area.moduleKey()) {
                        case "DSA" -> "PRACTICE";
                        case "APTITUDE" -> "TEST";
                        default -> "LEARN";
                    };
                    steps.add(new RecommendedStepItem(
                            area.nextActionLabel(),
                            area.summary(),
                            area.moduleKey(),
                            kind,
                            "Open Module",
                            area.nextActionHref()
                    ));
                }
            }
        }

        return steps.size() > 4 ? steps.subList(0, 4) : steps;
    }

    private String resolveModuleLabel(String moduleKey) {
        return switch (moduleKey) {
            case "HLD" -> "High-Level Design";
            case "LLD" -> "Low-Level Design";
            case "CORE_SUBJECTS" -> "Core Subjects";
            case "APTITUDE" -> "Aptitude";
            case "DSA" -> "DSA Practice";
            case "INTERVIEW" -> "AI Interview";
            default -> "Preparation";
        };
    }

    private String resolveTopicContinueHref(String moduleKey, String topicKey) {
        return switch (moduleKey) {
            case "HLD" -> "/system-design/hld/concepts/" + topicKey;
            case "LLD" -> "/system-design/lld/concepts/" + topicKey;
            case "CORE_SUBJECTS" -> "/core-subjects";
            case "APTITUDE" -> "/aptitude";
            case "DSA" -> "/dsa/" + topicKey;
            default -> resolveModuleHref(moduleKey);
        };
    }

    private String inferModuleKeyFromHrefOrType(String href, String type) {
        String h = href != null ? href.toLowerCase(Locale.ROOT) : "";
        String t = type != null ? type.toUpperCase(Locale.ROOT) : "";
        if (h.contains("/system-design/hld") || t.contains("HLD")) return "HLD";
        if (h.contains("/system-design/lld") || t.contains("LLD")) return "LLD";
        if (h.contains("/core-subjects") || t.contains("SUBJECT") || t.contains("CORE")) return "CORE_SUBJECTS";
        if (h.contains("/aptitude") || t.contains("APTITUDE")) return "APTITUDE";
        if (h.contains("/dsa") || t.contains("DSA")) return "DSA";
        if (h.contains("/mock-interview") || t.contains("INTERVIEW")) return "INTERVIEW";
        return "CORE_SUBJECTS";
    }

    private String normalizeModuleKey(String raw) {
        if (raw == null || raw.isBlank()) {
            throw ApiException.badRequest("moduleKey is required");
        }
        String norm = raw.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
        if (!ALLOWED_MODULES.contains(norm)) {
            throw ApiException.badRequest("Unsupported moduleKey. Allowed: HLD, LLD, CORE_SUBJECTS, APTITUDE, DSA");
        }
        return norm;
    }

    private String resolveModuleHref(String moduleKey) {
        return switch (moduleKey) {
            case "HLD" -> "/system-design/hld";
            case "LLD" -> "/system-design/lld";
            case "CORE_SUBJECTS" -> "/core-subjects";
            case "APTITUDE" -> "/aptitude";
            case "DSA" -> "/dsa";
            default -> "/dashboard";
        };
    }

    private int calculateStreakDays(UUID userId) {
        List<LocalDate> activeDates = jdbc.query("""
                SELECT DISTINCT CAST(created_at AS DATE) AS d
                FROM user_activity
                WHERE user_id = ?
                ORDER BY d DESC
                LIMIT 60
                """, (rs, idx) -> {
            Date dt = rs.getDate("d");
            return dt != null ? dt.toLocalDate() : null;
        }, userId).stream().filter(d -> d != null).toList();

        if (activeDates.isEmpty()) return 0;
        Set<LocalDate> dateSet = new HashSet<>(activeDates);
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate cursor = dateSet.contains(today) ? today : today.minusDays(1);
        if (!dateSet.contains(cursor)) return 0;

        int streak = 0;
        while (dateSet.contains(cursor)) {
            streak++;
            cursor = cursor.minusDays(1);
        }
        return streak;
    }

    private long computeTotalPracticeMinutes(UUID userId) {
        long activitySec = queryLong("SELECT COALESCE(SUM(duration_sec), 0) FROM user_activity WHERE user_id = ?", userId);
        long aptSec = queryLong("SELECT COALESCE(SUM(time_taken_seconds), 0) FROM aptitude_results WHERE user_id = ?", userId);
        long intMins = queryLong("SELECT COALESCE(SUM(duration_spent_minutes), 0) FROM interview_reports WHERE user_id = ?", userId);
        return Math.max(activitySec / 60L, (aptSec / 60L) + intMins);
    }

    private long queryLong(String sql, Object... args) {
        Long val = jdbc.queryForObject(sql, Long.class, args);
        return val != null ? val : 0L;
    }

    private long toLong(Object val) {
        return val instanceof Number n ? n.longValue() : 0L;
    }

    private Timestamp toTimestamp(Object val) {
        if (val == null) return null;
        if (val instanceof Timestamp ts) return ts;
        if (val instanceof java.time.OffsetDateTime odt) return Timestamp.from(odt.toInstant());
        if (val instanceof Instant inst) return Timestamp.from(inst);
        return null;
    }
}
