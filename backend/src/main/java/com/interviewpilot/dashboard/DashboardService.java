package com.interviewpilot.dashboard;

import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.contest.ContestDtos.ContestSummaryView;
import com.interviewpilot.contest.ContestService;
import com.interviewpilot.dashboard.DashboardDtos.*;
import com.interviewpilot.entitlement.EntitlementEntity;
import com.interviewpilot.entitlement.EntitlementRepository;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.roadmap.RoadmapDtos.RoadmapSelectionView;
import com.interviewpilot.roadmap.RoadmapService;
import com.interviewpilot.subscription.SubscriptionService;
import com.interviewpilot.user.UserEntity;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import com.interviewpilot.user.UserRepository;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Database-backed Dashboard & Analytics Aggregation Service.
 * All metrics are calculated directly via SQL aggregate queries — zero
 * hardcoded baselines.
 */
@Service
public class DashboardService {

        private final JdbcTemplate jdbc;
        private final UserRepository userRepository;
        private final UserProfileRepository profileRepository;
        private final SubscriptionService subscriptionService;
        private final EntitlementService entitlementService;
        private final EntitlementRepository entitlementRepository;
        private final RoadmapService roadmapService;
        private final ContestService contestService;

        public DashboardService(
                        JdbcTemplate jdbc,
                        UserRepository userRepository,
                        UserProfileRepository profileRepository,
                        SubscriptionService subscriptionService,
                        EntitlementService entitlementService,
                        EntitlementRepository entitlementRepository,
                        RoadmapService roadmapService,
                        ContestService contestService) {
                this.jdbc = jdbc;
                this.userRepository = userRepository;
                this.profileRepository = profileRepository;
                this.subscriptionService = subscriptionService;
                this.entitlementService = entitlementService;
                this.entitlementRepository = entitlementRepository;
                this.roadmapService = roadmapService;
                this.contestService = contestService;
        }

        public DashboardOverviewResponse getOverview(UUID userId) {
                UserEntity user = userRepository.findById(userId)
                                .orElseThrow(() -> ApiException.unauthorized(ErrorCode.AUTH_REQUIRED,
                                                "User session is no longer valid"));
                UserProfileEntity profile = profileRepository.findById(userId).orElseGet(() -> {
                        UserProfileEntity p = new UserProfileEntity();
                        p.setUserId(userId);
                        p.setFullName(user.getEmail().split("@")[0]);
                        return p;
                });

                ProfileSnapshot profileSnap = new ProfileSnapshot(
                                profile.getFullName(),
                                user.getEmail(),
                                profile.getProfileType(),
                                profile.getExperienceBand(),
                                profile.getDesignation(),
                                profile.getTargetRole(),
                                profile.getPreferredLanguage(),
                                profile.getCollegeOrCompany(),
                                profile.getDailyGoalMinutes(),
                                profile.isOnboardingCompleted());

                Map<String, Object> aptAgg = jdbc.queryForMap("""
                                SELECT COUNT(*) AS attempts_cnt,
                                       COUNT(DISTINCT test_id) AS unique_tests,
                                       COALESCE(SUM(attempted), 0) AS total_attempted,
                                       COALESCE(SUM(correct), 0) AS total_correct,
                                       COALESCE(SUM(time_taken_seconds), 0) AS total_time_sec,
                                       AVG(accuracy_percent) AS avg_acc
                                FROM aptitude_results
                                WHERE user_id = ?
                                """, userId);

                long aptAttempts = toLong(aptAgg.get("attempts_cnt"));
                long aptUniqueTests = toLong(aptAgg.get("unique_tests"));
                long totalQuestionsAttempted = toLong(aptAgg.get("total_attempted"));
                long totalCorrect = toLong(aptAgg.get("total_correct"));
                long aptTimeSec = toLong(aptAgg.get("total_time_sec"));
                Integer aptAvgAcc = aptAgg.get("avg_acc") != null
                                ? (int) Math.round(((Number) aptAgg.get("avg_acc")).doubleValue())
                                : null;

                long dsaSolved = queryLong(
                                "SELECT COUNT(*) FROM dsa_user_progress WHERE user_id = ? AND status = 'SOLVED'",
                                userId);
                long dsaTotal = queryLong("SELECT COUNT(*) FROM dsa_problems WHERE active = TRUE");
                long dsaSubmissions = queryLong(
                                "SELECT COUNT(*) FROM dsa_submissions WHERE user_id = ? AND mode = 'SUBMIT'", userId);

                List<String> completedLessonIds = jdbc.queryForList(
                                "SELECT item_id FROM lesson_progress WHERE user_id = ? AND item_kind = 'LESSON' AND completed = TRUE",
                                String.class, userId);
                List<String> completedCoreIds = jdbc.queryForList(
                                "SELECT item_id FROM lesson_progress WHERE user_id = ? AND item_kind = 'CORE_TOPIC' AND completed = TRUE",
                                String.class, userId);
                List<String> completedSdIds = jdbc.queryForList(
                                "SELECT item_id FROM system_design_progress WHERE user_id = ? AND completed = TRUE",
                                String.class, userId);

                long coreTotal = queryLong("SELECT COUNT(*) FROM subject_topics");
                long lessonsTotal = queryLong("SELECT COUNT(*) FROM learning_lessons");
                long sdTotal = queryLong("SELECT COUNT(*) FROM system_design_topics")
                                + queryLong("SELECT COUNT(*) FROM system_design_problems");

                Map<String, Object> intAgg = jdbc.queryForMap("""
                                SELECT COUNT(*) AS cnt,
                                       AVG(overall_score) AS avg_score,
                                       COALESCE(SUM(duration_spent_minutes), 0) AS total_mins
                                FROM interview_reports
                                WHERE user_id = ?
                                """, userId);
                long interviewsCompleted = toLong(intAgg.get("cnt"));
                Integer interviewAvgScore = intAgg.get("avg_score") != null
                                ? (int) Math.round(((Number) intAgg.get("avg_score")).doubleValue())
                                : null;
                long interviewSeconds = toLong(intAgg.get("total_mins")) * 60L;

                long activitySeconds = queryLong(
                                "SELECT COALESCE(SUM(duration_sec), 0) FROM user_activity WHERE user_id = ?", userId);
                long totalPracticeSeconds = Math.max(activitySeconds, aptTimeSec + interviewSeconds);
                int currentStreakDays = calculateStreakDays(userId);

                int overallAccuracy = totalQuestionsAttempted > 0
                                ? (int) Math.round((totalCorrect * 100.0) / totalQuestionsAttempted)
                                : 0;
                int aptProgress = aptUniqueTests == 0
                                ? 0
                                : Math.min(100, (int) Math.round(Math.min(50.0, aptUniqueTests * 10.0)
                                                + (aptAvgAcc != null ? aptAvgAcc * 0.5 : 0.0)));
                int coreProgress = coreTotal > 0 ? (int) Math.round((completedCoreIds.size() * 100.0) / coreTotal) : 0;
                int dsaProgress = dsaTotal > 0 ? (int) Math.round((dsaSolved * 100.0) / dsaTotal) : 0;
                int sdProgress = sdTotal > 0 ? (int) Math.round((completedSdIds.size() * 100.0) / sdTotal) : 0;

                boolean hasAnyProgress = aptAttempts > 0 || dsaSubmissions > 0 || interviewsCompleted > 0
                                || !completedLessonIds.isEmpty() || !completedCoreIds.isEmpty()
                                || !completedSdIds.isEmpty();

                int overallReadiness = hasAnyProgress
                                ? Math.min(100, (int) Math.round(
                                                aptProgress * 0.25 + coreProgress * 0.25 + dsaProgress * 0.20
                                                                + sdProgress * 0.15
                                                                + (interviewAvgScore != null ? interviewAvgScore * 0.15
                                                                                : 0.0)))
                                : 0;
                String readinessTier = overallReadiness >= 80
                                ? "Interview Ready"
                                : overallReadiness >= 45 ? "Building Momentum" : "Getting Started";

                DashboardStats stats = new DashboardStats(
                                totalQuestionsAttempted, totalCorrect, overallAccuracy,
                                aptUniqueTests, aptAvgAcc,
                                dsaSolved, dsaTotal, dsaSubmissions,
                                completedCoreIds.size(), coreTotal,
                                completedLessonIds.size(), lessonsTotal,
                                0L, 0L,
                                completedSdIds.size(), sdTotal,
                                interviewsCompleted, interviewAvgScore,
                                currentStreakDays, totalPracticeSeconds,
                                overallReadiness, readinessTier, hasAnyProgress);

                SubscriptionService.CurrentSubscriptionResponse sub = subscriptionService
                                .getCurrentSubscription(userId);
                Instant now = Instant.now();
                List<String> activeEntIds = entitlementRepository.findByUserIdOrderByGrantedAtDesc(userId).stream()
                                .filter(e -> "ACTIVE".equals(e.getStatus())
                                                && (e.getExpiresAt() == null || now.isBefore(e.getExpiresAt())))
                                .map(EntitlementEntity::getContentId)
                                .distinct()
                                .toList();

                SubscriptionSnapshot subSnap = new SubscriptionSnapshot(
                                sub.activePlanId(), sub.activePlanName(), sub.status(),
                                entitlementService.hasActiveProSubscription(userId),
                                sub.interviewCredits(), sub.currentPeriodEnd(), activeEntIds);

                List<RecentActivityView> recentActivities = jdbc.query("""
                                SELECT id, activity_type, title, subtitle, metric, duration_sec, href, created_at
                                FROM user_activity
                                WHERE user_id = ?
                                ORDER BY created_at DESC
                                LIMIT 10
                                """, (rs, idx) -> new RecentActivityView(
                                rs.getObject("id", UUID.class),
                                rs.getString("activity_type"),
                                rs.getString("title"),
                                rs.getString("subtitle"),
                                rs.getString("metric"),
                                rs.getInt("duration_sec"),
                                rs.getString("href"),
                                toInstant(rs.getTimestamp("created_at"))), userId);

                List<RecentInterviewView> recentInterviews = jdbc.query("""
                                SELECT r.id AS report_id, r.interview_id, i.role_title, i.interview_type,
                                       r.overall_score, r.verdict, r.duration_spent_minutes, r.completed_at
                                FROM interview_reports r
                                JOIN interviews i ON i.id = r.interview_id
                                WHERE r.user_id = ?
                                ORDER BY r.completed_at DESC
                                LIMIT 5
                                """, (rs, idx) -> new RecentInterviewView(
                                rs.getObject("report_id", UUID.class),
                                rs.getObject("interview_id", UUID.class),
                                rs.getString("role_title"),
                                rs.getString("interview_type"),
                                rs.getInt("overall_score"),
                                rs.getString("verdict"),
                                rs.getInt("duration_spent_minutes"),
                                toInstant(rs.getTimestamp("completed_at"))), userId);

                List<RecommendedTaskView> recommendations = buildRecommendations(
                                aptUniqueTests, dsaSolved, completedCoreIds.size(), interviewsCompleted,
                                profile.getPreferredLanguage());
                List<StudyCalendarDay> calendar = buildStudyCalendar(userId);

                RoadmapSelectionView roadSel = roadmapService.getSelection(userId);
                SelectedRoadmapSnapshot selectedRoadmap = roadSel != null
                                ? new SelectedRoadmapSnapshot(
                                                roadSel.roadmapId(), roadSel.roadmapTitle(), roadSel.profileType(),
                                                roadSel.experienceLevel(),
                                                roadSel.completedStages(), roadSel.totalStages(),
                                                roadSel.progressPercent(),
                                                roadSel.nextStageId(), roadSel.nextStageTitle())
                                : null;

                UpcomingContestSnapshot upcomingContest = contestService.listContests(userId, false).stream()
                                .filter(c -> !"COMPLETED".equals(c.status()))
                                .sorted(java.util.Comparator.comparing(ContestSummaryView::startAt))
                                .findFirst()
                                .map(c -> new UpcomingContestSnapshot(
                                                c.id(), c.title(), c.status(), c.startAt(), c.endAt(),
                                                c.timezone(), c.registered(), c.participantCount()))
                                .orElse(null);

                return new DashboardOverviewResponse(
                                profileSnap, stats, subSnap, recentActivities, recentInterviews,
                                recommendations, calendar,
                                completedLessonIds, completedCoreIds, completedSdIds, List.of(),
                                selectedRoadmap, upcomingContest);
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

                if (activeDates.isEmpty())
                        return 0;
                Set<LocalDate> dateSet = new HashSet<>(activeDates);
                LocalDate today = LocalDate.now(ZoneOffset.UTC);
                LocalDate cursor = dateSet.contains(today) ? today : today.minusDays(1);
                if (!dateSet.contains(cursor))
                        return 0;

                int streak = 0;
                while (dateSet.contains(cursor)) {
                        streak++;
                        cursor = cursor.minusDays(1);
                }
                return streak;
        }

        private List<StudyCalendarDay> buildStudyCalendar(UUID userId) {
                Instant since = Instant.now().minusSeconds(14L * 86400L);
                List<Map<String, Object>> rows = jdbc.queryForList("""
                                SELECT CAST(created_at AS DATE) AS day_date,
                                       COUNT(*) AS cnt,
                                       COALESCE(SUM(duration_sec), 0) AS total_sec
                                FROM user_activity
                                WHERE user_id = ? AND created_at >= ?
                                GROUP BY CAST(created_at AS DATE)
                                ORDER BY day_date ASC
                                """, userId, Timestamp.from(since));

                List<StudyCalendarDay> days = new ArrayList<>();
                for (Map<String, Object> row : rows) {
                        Object d = row.get("day_date");
                        int cnt = (int) toLong(row.get("cnt"));
                        int mins = (int) Math.ceil(toLong(row.get("total_sec")) / 60.0);
                        days.add(new StudyCalendarDay(String.valueOf(d), cnt, mins));
                }
                return days;
        }

        private List<RecommendedTaskView> buildRecommendations(
                        long aptTests, long dsaSolved, int coreDone, long interviewsDone, String lang) {
                List<RecommendedTaskView> list = new ArrayList<>();
                if (aptTests == 0) {
                        list.add(new RecommendedTaskView(
                                        "rec-apt-1", "Aptitude", "Percentages — Foundation Drill 01",
                                        "Complete your first free timed drill to unlock live accuracy tracking.",
                                        "10 min", "/aptitude/test/apt-quant-percentage-test-01"));
                }
                if (dsaSolved < 2) {
                        list.add(new RecommendedTaskView(
                                        "rec-dsa-1", "DSA Practice",
                                        "Solve Two Sum in " + (lang != null ? lang : "Java"),
                                        "Warm up hash-map fundamentals inside the coding workspace.",
                                        "15 min", "/dsa/dsa-1"));
                }
                if (coreDone == 0) {
                        list.add(new RecommendedTaskView(
                                        "rec-core-1", "Core Subjects", "DBMS ACID & Isolation Levels",
                                        "High-frequency backend interview concept with PostgreSQL MVCC notes.",
                                        "14 min", "/core-subjects/dbms"));
                }
                if (interviewsDone == 0) {
                        list.add(new RecommendedTaskView(
                                        "rec-mock-1", "AI Mock Interview", "Launch Your Complimentary AI Mock",
                                        "Test your communication & technical depth with evidence-based scoring.",
                                        "30 min", "/mock-interview/configure"));
                }
                if (list.isEmpty()) {
                        list.add(new RecommendedTaskView(
                                        "rec-sd-1", "System Design", "SOLID Design Principles (LLD)",
                                        "Strengthen clean architecture explanations for senior technical rounds.",
                                        "15 min", "/system-design/lld/topics/lld-solid-principles"));
                }
                return list;
        }

        private long queryLong(String sql, Object... args) {
                Long val = jdbc.queryForObject(sql, Long.class, args);
                return val != null ? val : 0L;
        }

        private long toLong(Object val) {
                return val instanceof Number n ? n.longValue() : 0L;
        }

        private Instant toInstant(Timestamp ts) {
                return ts != null ? ts.toInstant() : Instant.now();
        }
}
