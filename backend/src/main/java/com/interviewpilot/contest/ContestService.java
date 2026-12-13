package com.interviewpilot.contest;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.activity.ActivityService;
import com.interviewpilot.admin.AuditLogService;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.contest.ContestDtos.*;
import com.interviewpilot.dsa.DsaDtos.CodeExecutionRequest;
import com.interviewpilot.dsa.DsaDtos.CodeExecutionResponse;
import com.interviewpilot.dsa.DsaService;
import com.interviewpilot.exception.ApiException;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Server-authoritative Weekly Coding Contest engine.
 *
 * Guarantees:
 * - Permanent recurring schedule in Asia/Kolkata:
 *     Saturday Weekly Contest — Every Saturday at 7:00 PM IST (19:00 Asia/Kolkata)
 *     Sunday Weekly Contest   — Every Sunday at 10:00 AM IST (10:00 Asia/Kolkata)
 * - All timestamps persisted in UTC and evaluated strictly against injected ContestClockHolder.
 * - Exactly 4 story-based problems per contest (500 / 750 / 1000 / 1500 pts).
 * - Code execution reuses the real Judge0 / local-sandbox DsaService (never fabricates Accepted).
 * - Strict server-side deadline rejection: no submissions accepted after official endAt.
 * - Transparent browser-supported integrity event logging (never destroys submissions on exit).
 * - Server-synced per-problem code drafts preserving state across refresh and reconnect.
 */
@Service
public class ContestService {
    private static final ZoneId DEFAULT_TZ = ZoneId.of("Asia/Kolkata");
    private static final int[] DEFAULT_POINTS = {500, 750, 1000, 1500};
    private static final String[] DEFAULT_SLOTS = {"Easy", "Easy / Medium", "Medium", "Medium / Hard"};
    private static final Set<String> VALID_INTEGRITY_EVENTS = Set.of(
            "FULLSCREEN_ENTERED", "FULLSCREEN_EXITED", "TAB_HIDDEN", "TAB_VISIBLE", "WINDOW_BLUR", "WINDOW_FOCUS"
    );
    private static final Set<String> WARNING_INTEGRITY_EVENTS = Set.of(
            "FULLSCREEN_EXITED", "TAB_HIDDEN", "WINDOW_BLUR"
    );
    private static final String SCORING_RULES =
            "4 Story-Based Problems: P1 = 500 pts (Easy), P2 = 750 pts (Easy/Medium), P3 = 1000 pts (Medium), P4 = 1500 pts (Medium/Hard). "
                    + "Full points awarded on Accepted; proportional partial credit (up to 50%) awarded when passing a subset of test cases. "
                    + "Ranking order: (1) Total Points DESC, (2) Problems Solved DESC, (3) Total Penalty Time ASC "
                    + "(minutes from contest start to first AC + 5-min penalty per wrong attempt before AC), (4) Earliest Last Accepted ASC. "
                    + "All executions, verdicts, and clocks are strictly server-authoritative.";

    private final JdbcTemplate jdbc;
    private final DsaService dsaService;
    private final ActivityService activityService;
    private final AuditLogService auditLogService;
    private final CryptoAndJsonUtils jsonUtils;
    private final ContestClockHolder clockHolder;
    private final RecurringContestScheduler recurringScheduler;
    private final ContestNotificationService contestNotificationService;

    public ContestService(
            JdbcTemplate jdbc,
            DsaService dsaService,
            ActivityService activityService,
            AuditLogService auditLogService,
            CryptoAndJsonUtils jsonUtils,
            ContestClockHolder clockHolder,
            RecurringContestScheduler recurringScheduler,
            ContestNotificationService contestNotificationService
    ) {
        this.jdbc = jdbc;
        this.dsaService = dsaService;
        this.activityService = activityService;
        this.auditLogService = auditLogService;
        this.jsonUtils = jsonUtils;
        this.clockHolder = clockHolder;
        this.recurringScheduler = recurringScheduler;
        this.contestNotificationService = contestNotificationService;
    }

    public List<ContestSummaryView> listContests(UUID userId, boolean includeUnpublished) {
        // Guarantee next Saturday 7:00 PM IST & Sunday 10:00 AM IST contests exist & catch up reminders
        recurringScheduler.ensureUpcomingRecurringContests();
        if (userId != null) {
            try {
                contestNotificationService.syncNotificationsForUser(userId);
            } catch (Exception ignored) {}
        }

        Instant now = clockHolder.now();
        String sql = includeUnpublished
                ? "SELECT * FROM coding_contests ORDER BY start_at DESC"
                : "SELECT * FROM coding_contests WHERE published = TRUE ORDER BY start_at DESC";

        Set<String> registeredIds = new HashSet<>(jdbc.queryForList(
                "SELECT contest_id FROM contest_registrations WHERE user_id = ?", String.class, userId
        ));
        Map<String, Long> regCounts = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT contest_id, COUNT(*) AS cnt FROM contest_registrations GROUP BY contest_id"
        )) {
            regCounts.put(String.valueOf(r.get("contest_id")), ((Number) r.get("cnt")).longValue());
        }
        Map<String, Integer> probCounts = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT contest_id, COUNT(*) AS cnt FROM contest_problems GROUP BY contest_id"
        )) {
            probCounts.put(String.valueOf(r.get("contest_id")), ((Number) r.get("cnt")).intValue());
        }

        return jdbc.query(sql, (rs, idx) -> {
            String cid = rs.getString("id");
            Instant startAt = rs.getTimestamp("start_at").toInstant();
            Instant endAt = rs.getTimestamp("end_at").toInstant();
            Instant regOpen = rs.getTimestamp("registration_open_at").toInstant();
            String status = resolveStatus(now, regOpen, startAt, endAt);
            long secsUntilStart = Math.max(0L, Duration.between(now, startAt).getSeconds());
            long secsRemaining = "LIVE".equals(status) ? Math.max(0L, Duration.between(now, endAt).getSeconds()) : 0L;
            return new ContestSummaryView(
                    cid, rs.getString("slug"), rs.getString("title"), rs.getString("description"),
                    startAt, endAt, regOpen, rs.getString("timezone"), status,
                    rs.getBoolean("published"), registeredIds.contains(cid),
                    regCounts.getOrDefault(cid, 0L), probCounts.getOrDefault(cid, 4),
                    secsUntilStart, secsRemaining, now,
                    rs.getString("recurring_slot"),
                    rs.getString("slot_key"),
                    rs.getString("preparation_status") != null ? rs.getString("preparation_status") : "READY",
                    rs.getString("preparation_error"),
                    parseViolationPolicy(rs.getString("violation_policy_json"))
            );
        });
    }

    public RecurringScheduleOverview getRecurringScheduleOverview(UUID userId) {
        RecurringContestScheduler.RecurringSyncResult synced = recurringScheduler.ensureUpcomingRecurringContests();
        Instant now = clockHolder.now();

        RecurringSlotOverview sat = buildSlotOverview(
                userId, synced.saturdayContestId(), RecurringContestScheduler.SLOT_SATURDAY,
                "Saturday Weekly Contest", "Every Saturday · 7:00 PM IST (19:00 Asia/Kolkata)", now
        );
        RecurringSlotOverview sun = buildSlotOverview(
                userId, synced.sundayContestId(), RecurringContestScheduler.SLOT_SUNDAY,
                "Sunday Weekly Contest", "Every Sunday · 10:00 AM IST (10:00 Asia/Kolkata)", now
        );
        return new RecurringScheduleOverview("Asia/Kolkata", now, sat, sun);
    }

    private RecurringSlotOverview buildSlotOverview(
            UUID userId, String contestId, String slot, String label, String rule, Instant now
    ) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, true);
        int durMins = (int) Math.max(0, Duration.between(summary.startAt(), summary.endAt()).toMinutes());
        return new RecurringSlotOverview(
                slot,
                label,
                rule,
                summary.timezone(),
                summary.id(),
                summary.title(),
                summary.status(),
                summary.preparationStatus(),
                summary.startAt(),
                summary.endAt(),
                durMins,
                summary.problemCount(),
                List.of("Easy (500)", "Easy/Medium (750)", "Medium (1000)", "Medium/Hard (1500)"),
                summary.registered(),
                summary.secondsUntilStart(),
                summary.secondsRemaining()
        );
    }

    public ContestDetailView getContestDetail(UUID userId, String contestId, boolean isAdmin) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, isAdmin);

        // Reveal problems only when LIVE, COMPLETED, or Admin (prevents leaking upcoming contest questions)
        boolean canSeeProblems = isAdmin || "LIVE".equals(summary.status()) || "COMPLETED".equals(summary.status());

        Map<String, Integer> bestPointsByProb = new HashMap<>();
        Map<String, String> statusByProb = new HashMap<>();
        for (Map<String, Object> row : jdbc.queryForList(
                "SELECT problem_id, status, points_awarded FROM contest_submissions WHERE contest_id = ? AND user_id = ?",
                summary.id(), userId
        )) {
            String pid = String.valueOf(row.get("problem_id"));
            String st = String.valueOf(row.get("status"));
            int pts = ((Number) row.get("points_awarded")).intValue();
            if ("Accepted".equalsIgnoreCase(st) || "ACCEPTED".equalsIgnoreCase(st)) {
                statusByProb.put(pid, "SOLVED");
                bestPointsByProb.merge(pid, pts, Math::max);
            } else {
                statusByProb.putIfAbsent(pid, "ATTEMPTED");
            }
        }

        List<ContestProblemView> problems = jdbc.query("""
                SELECT cp.id AS cp_id, cp.problem_order, cp.problem_id, cp.points, cp.difficulty_slot, dp.title
                FROM contest_problems cp
                JOIN dsa_problems dp ON dp.id = cp.problem_id
                WHERE cp.contest_id = ?
                ORDER BY cp.problem_order ASC
                """, (rs, idx) -> {
            String pid = rs.getString("problem_id");
            int order = rs.getInt("problem_order");
            return new ContestProblemView(
                    rs.getString("cp_id"),
                    order,
                    canSeeProblems ? pid : "locked-until-start",
                    canSeeProblems ? rs.getString("title") : "Problem #" + order + " (Unlocks when contest goes LIVE)",
                    rs.getString("difficulty_slot"),
                    rs.getInt("points"),
                    statusByProb.getOrDefault(pid, "UNATTEMPTED"),
                    bestPointsByProb.getOrDefault(pid, 0)
            );
        }, summary.id());

        return new ContestDetailView(summary, SCORING_RULES, problems);
    }

    @Transactional
    public ContestRegistrationView register(UUID userId, String contestId) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, false);
        if ("COMPLETED".equals(summary.status())) {
            throw ApiException.badRequest("Registration closed: this contest has already completed.");
        }
        if ("UPCOMING".equals(summary.status())) {
            throw ApiException.badRequest("Registration has not opened yet for this contest.");
        }

        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT id, registered_at FROM contest_registrations WHERE contest_id = ? AND user_id = ?",
                summary.id(), userId
        );
        if (!existing.isEmpty()) {
            return new ContestRegistrationView(
                    UUID.fromString(String.valueOf(existing.getFirst().get("id"))),
                    summary.id(), userId,
                    toInstant(existing.getFirst().get("registered_at")),
                    true
            );
        }

        UUID regId = UUID.randomUUID();
        Instant now = clockHolder.now();
        jdbc.update("""
                INSERT INTO contest_registrations (id, contest_id, user_id, registered_at)
                VALUES (?,?,?,?)
                """, regId, summary.id(), userId, Timestamp.from(now));

        activityService.record(userId, "CONTEST", "Registered for " + summary.title(),
                summary.timezone(), "Registered", 0, "/contests/" + summary.id());
        return new ContestRegistrationView(regId, summary.id(), userId, now, false);
    }

    @Transactional
    public CodeExecutionResponse runContestProblem(UUID userId, String contestId, int problemOrder, ContestSubmitRequest req) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, false);
        if (!"LIVE".equals(summary.status()) && !"COMPLETED".equals(summary.status())) {
            throw ApiException.forbidden("Contest problems are locked until the contest starts.");
        }
        Map<String, Object> cp = findContestProblem(summary.id(), problemOrder);
        String problemId = String.valueOf(cp.get("problem_id"));
        return dsaService.runOrSubmit(userId, problemId, "RUN", new CodeExecutionRequest(req.language(), req.sourceCode(), req.customInput()));
    }

    @Transactional
    public ContestSubmissionView submitContestProblem(UUID userId, String contestId, int problemOrder, ContestSubmitRequest req) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, false);
        Instant now = clockHolder.now();
        if (!now.isBefore(summary.endAt())) {
            throw ApiException.badRequest("Contest deadline passed: no new scored submissions are accepted after " + summary.endAt() + ".");
        }
        if (!"LIVE".equals(summary.status())) {
            throw ApiException.badRequest("Scored submissions are accepted only while the contest is LIVE (current status: " + summary.status() + ").");
        }
        if (!summary.registered()) {
            throw ApiException.forbidden("You must register for this contest before submitting solutions.");
        }

        Map<String, Object> cp = findContestProblem(summary.id(), problemOrder);
        String cpId = String.valueOf(cp.get("id"));
        String problemId = String.valueOf(cp.get("problem_id"));
        int maxPoints = ((Number) cp.get("points")).intValue();

        // Execute strictly via backend CodeExecutionProvider — never trust client scores!
        CodeExecutionResponse exec = dsaService.runOrSubmit(
                userId, problemId, "SUBMIT", new CodeExecutionRequest(req.language(), req.sourceCode(), null)
        );

        boolean accepted = "Accepted".equalsIgnoreCase(exec.status());
        int awarded;
        if (accepted) {
            awarded = maxPoints;
        } else if (exec.compiled() && exec.passedCases() > 0 && exec.totalCases() > 0) {
            awarded = (int) Math.floor((maxPoints * 0.5 * exec.passedCases()) / exec.totalCases());
        } else {
            awarded = 0;
        }
        UUID subId = UUID.randomUUID();
        Instant submittedAt = clockHolder.now();

        jdbc.update("""
                INSERT INTO contest_submissions (id, contest_id, contest_problem_id, problem_id, user_id, language,
                    source_code, status, passed_cases, total_cases, points_awarded, runtime_ms, memory_mb, execution_engine, submitted_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                subId, summary.id(), cpId, problemId, userId, req.language(), req.sourceCode(),
                exec.status(), exec.passedCases(), exec.totalCases(), awarded,
                exec.runtimeMs(), exec.memoryMb() != null ? exec.memoryMb() : BigDecimal.ZERO,
                exec.executionEngine(), Timestamp.from(submittedAt)
        );

        // Also keep user's latest submitted code synced as their draft
        upsertDraftInternal(userId, summary.id(), problemId, req.language(), req.sourceCode(), submittedAt);

        return new ContestSubmissionView(
                subId, summary.id(), problemOrder, problemId, exec.problemTitle(),
                req.language(), exec.status(), exec.passedCases(), exec.totalCases(),
                awarded, exec.runtimeMs(), exec.memoryMb(), exec.executionEngine(), submittedAt
        );
    }

    // =========================================================================
    // Transparent Browser Integrity Monitoring (Never Destroys Submissions!)
    // =========================================================================
    @Transactional
    public ContestIntegrityEventView recordIntegrityEvent(
            UUID userId, String contestId, ContestIntegrityEventRequest req
    ) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, false);
        String eventType = req.eventType().trim().toUpperCase();
        if (!VALID_INTEGRITY_EVENTS.contains(eventType)) {
            throw ApiException.badRequest("Unsupported integrity event type: " + eventType);
        }

        ViolationPolicyConfig policy = summary.violationPolicy() != null
                ? summary.violationPolicy()
                : ViolationPolicyConfig.defaults();

        Integer priorWarningsObj = jdbc.queryForObject("""
                SELECT COALESCE(MAX(warning_number), 0)
                FROM contest_integrity_events
                WHERE contest_id = ? AND user_id = ?
                """, Integer.class, summary.id(), userId);
        int priorWarnings = priorWarningsObj != null ? priorWarningsObj : 0;

        boolean countsAsWarning = WARNING_INTEGRITY_EVENTS.contains(eventType)
                && (("FULLSCREEN_EXITED".equals(eventType) && policy.logFullscreenExit())
                        || ("TAB_HIDDEN".equals(eventType) && policy.logTabSwitch())
                        || ("WINDOW_BLUR".equals(eventType) && policy.logFocusLoss()));

        int nextWarning = countsAsWarning ? priorWarnings + 1 : priorWarnings;
        UUID eventId = UUID.randomUUID();
        Instant now = clockHolder.now();

        jdbc.update("""
                INSERT INTO contest_integrity_events (id, contest_id, user_id, event_type, details, warning_number, occurred_at)
                VALUES (?,?,?,?,?,?,?)
                """, eventId, summary.id(), userId, eventType,
                req.details() != null ? req.details().trim() : "", nextWarning, Timestamp.from(now));

        // IMPORTANT: Exiting fullscreen or switching tabs NEVER destroys submissions or drafts!
        return new ContestIntegrityEventView(
                eventId, summary.id(), eventType, req.details(),
                nextWarning, policy.maxWarnings(),
                nextWarning >= policy.maxWarnings(),
                true,
                now
        );
    }

    public List<ContestIntegrityEventView> listIntegrityEvents(UUID userId, String contestId) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, false);
        ViolationPolicyConfig policy = summary.violationPolicy() != null
                ? summary.violationPolicy()
                : ViolationPolicyConfig.defaults();
        return jdbc.query("""
                SELECT id, contest_id, event_type, details, warning_number, occurred_at
                FROM contest_integrity_events
                WHERE contest_id = ? AND user_id = ?
                ORDER BY occurred_at DESC
                LIMIT 100
                """, (rs, idx) -> {
            int wn = rs.getInt("warning_number");
            return new ContestIntegrityEventView(
                    rs.getObject("id", UUID.class),
                    rs.getString("contest_id"),
                    rs.getString("event_type"),
                    rs.getString("details"),
                    wn,
                    policy.maxWarnings(),
                    wn >= policy.maxWarnings(),
                    true,
                    rs.getTimestamp("occurred_at").toInstant()
            );
        }, summary.id(), userId);
    }

    // =========================================================================
    // Server-Synced Code Drafts (Refresh / Reconnect State Preservation)
    // =========================================================================
    @Transactional
    public ContestDraftView saveDraft(UUID userId, String contestId, ContestDraftRequest req) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, false);
        Long probExists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM contest_problems WHERE contest_id = ? AND problem_id = ?",
                Long.class, summary.id(), req.problemId());
        if (probExists == null || probExists == 0) {
            throw ApiException.badRequest("Problem does not belong to contest: " + req.problemId());
        }
        Instant now = clockHolder.now();
        upsertDraftInternal(userId, summary.id(), req.problemId(), req.language().trim(), req.sourceCode(), now);
        return new ContestDraftView(summary.id(), req.problemId(), req.language().trim(), req.sourceCode(), now);
    }

    public List<ContestDraftView> listDrafts(UUID userId, String contestId) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, false);
        return jdbc.query("""
                SELECT contest_id, problem_id, language, source_code, updated_at
                FROM contest_code_drafts
                WHERE user_id = ? AND contest_id = ?
                ORDER BY updated_at DESC
                """, (rs, idx) -> new ContestDraftView(
                rs.getString("contest_id"),
                rs.getString("problem_id"),
                rs.getString("language"),
                rs.getString("source_code"),
                rs.getTimestamp("updated_at").toInstant()
        ), userId, summary.id());
    }

    private void upsertDraftInternal(
            UUID userId, String contestId, String problemId, String language, String sourceCode, Instant now
    ) {
        Integer cnt = jdbc.queryForObject("""
                SELECT COUNT(*) FROM contest_code_drafts
                WHERE user_id = ? AND contest_id = ? AND problem_id = ? AND language = ?
                """, Integer.class, userId, contestId, problemId, language);
        if (cnt != null && cnt > 0) {
            jdbc.update("""
                    UPDATE contest_code_drafts
                    SET source_code = ?, updated_at = ?
                    WHERE user_id = ? AND contest_id = ? AND problem_id = ? AND language = ?
                    """, sourceCode, Timestamp.from(now), userId, contestId, problemId, language);
        } else {
            jdbc.update("""
                    INSERT INTO contest_code_drafts (user_id, contest_id, problem_id, language, source_code, updated_at)
                    VALUES (?,?,?,?,?,?)
                    """, userId, contestId, problemId, language, sourceCode, Timestamp.from(now));
        }
    }

    public List<ContestSubmissionView> mySubmissions(UUID userId, String contestId) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, false);
        return jdbc.query("""
                SELECT cs.*, cp.problem_order, dp.title AS problem_title
                FROM contest_submissions cs
                JOIN contest_problems cp ON cp.id = cs.contest_problem_id
                JOIN dsa_problems dp ON dp.id = cs.problem_id
                WHERE cs.contest_id = ? AND cs.user_id = ?
                ORDER BY cs.submitted_at DESC
                """, (rs, idx) -> new ContestSubmissionView(
                UUID.fromString(rs.getString("id")),
                rs.getString("contest_id"),
                rs.getInt("problem_order"),
                rs.getString("problem_id"),
                rs.getString("problem_title"),
                rs.getString("language"),
                rs.getString("status"),
                rs.getInt("passed_cases"),
                rs.getInt("total_cases"),
                rs.getInt("points_awarded"),
                rs.getInt("runtime_ms"),
                rs.getBigDecimal("memory_mb"),
                rs.getString("execution_engine"),
                rs.getTimestamp("submitted_at").toInstant()
        ), summary.id(), userId);
    }

    public List<LeaderboardEntryView> getLeaderboard(UUID viewerUserId, String contestId, boolean isAdmin) {
        ContestSummaryView summary = loadContestSummary(viewerUserId, contestId, isAdmin);
        Instant startAt = summary.startAt();

        Map<UUID, String> usernames = new LinkedHashMap<>();
        for (Map<String, Object> r : jdbc.queryForList("""
                SELECT cr.user_id, COALESCE(up.full_name, u.email) AS display_name
                FROM contest_registrations cr
                JOIN users u ON u.id = cr.user_id
                LEFT JOIN user_profiles up ON up.user_id = cr.user_id
                WHERE cr.contest_id = ?
                """, summary.id())) {
            usernames.put(UUID.fromString(String.valueOf(r.get("user_id"))), String.valueOf(r.get("display_name")));
        }

        record ProbStat(boolean solved, int points, Instant firstAcAt, int wrongBeforeAc) {}
        Map<UUID, Map<String, ProbStat>> perUser = new HashMap<>();

        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT user_id, problem_id, status, points_awarded, submitted_at
                FROM contest_submissions
                WHERE contest_id = ?
                ORDER BY submitted_at ASC
                """, summary.id())) {
            UUID uid = UUID.fromString(String.valueOf(row.get("user_id")));
            String pid = String.valueOf(row.get("problem_id"));
            boolean ac = "Accepted".equalsIgnoreCase(String.valueOf(row.get("status")));
            int pts = ((Number) row.get("points_awarded")).intValue();
            Instant subAt = toInstant(row.get("submitted_at"));

            Map<String, ProbStat> pMap = perUser.computeIfAbsent(uid, k -> new HashMap<>());
            ProbStat prev = pMap.get(pid);
            if (prev != null && prev.solved()) {
                continue;
            }
            if (ac) {
                int wrong = prev != null ? prev.wrongBeforeAc() : 0;
                pMap.put(pid, new ProbStat(true, pts, subAt, wrong));
            } else {
                int wrong = (prev != null ? prev.wrongBeforeAc() : 0) + 1;
                int bestPartial = Math.max(prev != null ? prev.points() : 0, pts);
                pMap.put(pid, new ProbStat(false, bestPartial, null, wrong));
            }
        }

        List<LeaderboardEntryView> rows = new ArrayList<>();
        Set<UUID> allUsers = new HashSet<>(usernames.keySet());
        allUsers.addAll(perUser.keySet());

        for (UUID uid : allUsers) {
            Map<String, ProbStat> pMap = perUser.getOrDefault(uid, Map.of());
            int totalPoints = 0;
            int solved = 0;
            long penaltyMins = 0;
            Instant lastAc = null;

            for (ProbStat ps : pMap.values()) {
                totalPoints += ps.points();
                if (ps.solved()) {
                    solved++;
                    long minsFromStart = Math.max(0L, Duration.between(startAt, ps.firstAcAt()).toMinutes());
                    penaltyMins += minsFromStart + (ps.wrongBeforeAc() * 5L);
                    if (lastAc == null || ps.firstAcAt().isAfter(lastAc)) {
                        lastAc = ps.firstAcAt();
                    }
                }
            }
            String display = usernames.getOrDefault(uid, "Participant");
            rows.add(new LeaderboardEntryView(0, uid, display, solved, totalPoints, penaltyMins, lastAc, summary.status()));
        }

        rows.sort(Comparator.comparingInt(LeaderboardEntryView::totalPoints).reversed()
                .thenComparing(Comparator.comparingInt(LeaderboardEntryView::problemsSolved).reversed())
                .thenComparingLong(LeaderboardEntryView::totalPenaltyMinutes)
                .thenComparing(LeaderboardEntryView::lastAcceptedAt, Comparator.nullsLast(Comparator.naturalOrder())));

        List<LeaderboardEntryView> ranked = new ArrayList<>(rows.size());
        for (int i = 0; i < rows.size(); i++) {
            LeaderboardEntryView e = rows.get(i);
            ranked.add(new LeaderboardEntryView(
                    i + 1, e.userId(), e.username(), e.problemsSolved(),
                    e.totalPoints(), e.totalPenaltyMinutes(), e.lastAcceptedAt(), e.contestStatus()
            ));
        }
        return ranked;
    }

    public ContestPostSummaryView getContestSummary(UUID userId, String contestId, boolean isAdmin) {
        ContestSummaryView summary = loadContestSummary(userId, contestId, isAdmin);
        boolean completed = "COMPLETED".equals(summary.status());
        boolean canSeeProblems = isAdmin || completed || "LIVE".equals(summary.status());
        List<LeaderboardEntryView> lb = getLeaderboard(userId, summary.id(), isAdmin);
        LeaderboardEntryView me = lb.stream().filter(e -> e.userId().equals(userId)).findFirst().orElse(null);

        Map<String, Integer> bestPts = new HashMap<>();
        Map<String, Integer> attemptCount = new HashMap<>();
        Map<String, Boolean> solvedMap = new HashMap<>();
        for (Map<String, Object> row : jdbc.queryForList(
                "SELECT problem_id, status, points_awarded FROM contest_submissions WHERE contest_id = ? AND user_id = ?",
                summary.id(), userId
        )) {
            String pid = String.valueOf(row.get("problem_id"));
            attemptCount.merge(pid, 1, Integer::sum);
            int pts = ((Number) row.get("points_awarded")).intValue();
            bestPts.merge(pid, pts, Math::max);
            if ("Accepted".equalsIgnoreCase(String.valueOf(row.get("status")))) {
                solvedMap.put(pid, true);
            }
        }

        List<ContestProblemResultView> problemResults = jdbc.query("""
                SELECT cp.problem_order, cp.problem_id, cp.points, cp.difficulty_slot,
                       dp.title, dp.topics_json, dp.time_complexity_hint, dp.space_complexity_hint,
                       dp.approach_summary, dp.editorial_markdown
                FROM contest_problems cp
                JOIN dsa_problems dp ON dp.id = cp.problem_id
                WHERE cp.contest_id = ?
                ORDER BY cp.problem_order ASC
                """, (rs, idx) -> {
            String pid = rs.getString("problem_id");
            int order = rs.getInt("problem_order");
            int attempts = attemptCount.getOrDefault(pid, 0);
            int pts = bestPts.getOrDefault(pid, 0);
            boolean solved = Boolean.TRUE.equals(solvedMap.get(pid));
            String st = solved ? "SOLVED" : (pts > 0 ? "PARTIAL" : (attempts > 0 ? "ATTEMPTED" : "UNATTEMPTED"));
            List<String> topics = jsonUtils.fromJson(rs.getString("topics_json"), new TypeReference<>() {}, List.of());
            String edMd = rs.getString("editorial_markdown");
            String approach = rs.getString("approach_summary");
            String editorial = (edMd != null && !edMd.isBlank()) ? edMd : approach;
            return new ContestProblemResultView(
                    order,
                    canSeeProblems ? pid : "locked-until-start",
                    canSeeProblems ? rs.getString("title") : "Problem #" + order + " (Locked)",
                    rs.getString("difficulty_slot"),
                    rs.getInt("points"),
                    pts,
                    st,
                    attempts,
                    canSeeProblems ? topics : List.of(),
                    canSeeProblems ? rs.getString("time_complexity_hint") : "",
                    canSeeProblems ? rs.getString("space_complexity_hint") : "",
                    completed ? editorial : null
            );
        }, summary.id());

        int maxPossible = problemResults.stream().mapToInt(ContestProblemResultView::maxPoints).sum();
        int totalPts = me != null ? me.totalPoints() : problemResults.stream().mapToInt(ContestProblemResultView::bestPointsAwarded).sum();
        int solvedCnt = me != null ? me.problemsSolved() : (int) problemResults.stream().filter(p -> "SOLVED".equals(p.status())).count();
        long penaltyMins = me != null ? me.totalPenaltyMinutes() : 0L;

        List<String> insights = new ArrayList<>();
        if (solvedCnt == problemResults.size() && !problemResults.isEmpty()) {
            insights.add("Full sweep! You solved all " + problemResults.size() + " problems in this contest.");
        } else if (solvedCnt > 0) {
            insights.add("You solved " + solvedCnt + " of " + problemResults.size() + " problems earning " + totalPts + " / " + maxPossible + " points.");
        } else if (attemptCount.isEmpty()) {
            insights.add(completed
                    ? "You did not submit solutions during this contest window. Review the unlocked editorials below to practice each scenario."
                    : "Start with Problem #1 to build early momentum and secure your first 500 points.");
        } else {
            insights.add("You attempted " + attemptCount.size() + " problem(s) and earned " + totalPts + " points. Revisit edge cases and complexity constraints.");
        }
        if (penaltyMins > 0) {
            insights.add("Total penalty time: " + penaltyMins + " min (test edge cases with Run Code before submitting to minimize 5-min penalties).");
        }

        Set<String> revisionTopics = new java.util.LinkedHashSet<>();
        for (ContestProblemResultView pr : problemResults) {
            if (!"SOLVED".equals(pr.status())) {
                revisionTopics.addAll(pr.topics());
            }
        }

        return new ContestPostSummaryView(
                summary.id(),
                summary.title(),
                summary.status(),
                me != null ? me.rank() : null,
                lb.size(),
                totalPts,
                maxPossible,
                solvedCnt,
                problemResults.size(),
                penaltyMins,
                completed,
                problemResults,
                insights,
                new ArrayList<>(revisionTopics)
        );
    }

    public List<UserContestHistoryView> myContestHistory(UUID userId) {
        List<String> contestIds = jdbc.queryForList("""
                SELECT DISTINCT contest_id FROM (
                    SELECT contest_id FROM contest_registrations WHERE user_id = ?
                    UNION
                    SELECT contest_id FROM contest_submissions WHERE user_id = ?
                ) t
                """, String.class, userId, userId);

        List<UserContestHistoryView> history = new ArrayList<>();
        for (String cid : contestIds) {
            try {
                ContestSummaryView summary = loadContestSummary(userId, cid, false);
                List<LeaderboardEntryView> lb = getLeaderboard(userId, cid, false);
                LeaderboardEntryView me = lb.stream().filter(e -> e.userId().equals(userId)).findFirst().orElse(null);
                history.add(new UserContestHistoryView(
                        summary.id(),
                        summary.title(),
                        summary.status(),
                        summary.startAt(),
                        summary.endAt(),
                        me != null ? me.rank() : null,
                        lb.size(),
                        me != null ? me.totalPoints() : 0,
                        me != null ? me.problemsSolved() : 0,
                        summary.problemCount(),
                        me != null ? me.totalPenaltyMinutes() : 0L
                ));
            } catch (Exception ignored) {}
        }
        history.sort(Comparator.comparing(UserContestHistoryView::startAt).reversed());
        return history;
    }

    // =========================================================================
    // Admin Operations (RBAC Protected via Controller)
    // =========================================================================
    @Transactional
    public ContestDetailView createContest(UUID adminId, AdminContestRequest req, String ip) {
        validateWeekendScheduleAndProblems(req);

        String tz = (req.timezone() != null && !req.timezone().isBlank()) ? req.timezone().trim() : "Asia/Kolkata";
        String id = "weekend-contest-" + UUID.randomUUID().toString().substring(0, 8);
        String slug = req.title().toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "")
                + "-" + id.substring(id.length() - 4);
        Instant regOpen = req.registrationOpenAt() != null
                ? req.registrationOpenAt()
                : req.startAt().minus(Duration.ofDays(5));
        boolean published = req.published() == null || req.published();

        jdbc.update("""
                INSERT INTO coding_contests (id, slug, title, description, start_at, end_at, registration_open_at,
                    timezone, published, created_by, recurring_slot, preparation_status)
                VALUES (?,?,?,?,?,?,?,?,?,?,'MANUAL','READY')
                """,
                id, slug, req.title().trim(), req.description().trim(),
                Timestamp.from(req.startAt()), Timestamp.from(req.endAt()),
                Timestamp.from(regOpen), tz, published, adminId
        );

        for (int i = 0; i < 4; i++) {
            jdbc.update("""
                    INSERT INTO contest_problems (id, contest_id, problem_id, problem_order, points, difficulty_slot)
                    VALUES (?,?,?,?,?,?)
                    """, id + "-p" + (i + 1), id, req.problemIds().get(i), i + 1, DEFAULT_POINTS[i], DEFAULT_SLOTS[i]);
        }

        auditLogService.record(adminId, "ADMIN_CONTEST_CREATE", "CODING_CONTEST", id, ip,
                Map.of("title", req.title(), "startAt", req.startAt().toString(), "timezone", tz));
        return getContestDetail(adminId, id, true);
    }

    @Transactional
    public ContestDetailView updateContest(UUID adminId, String contestId, AdminContestRequest req, String ip) {
        validateWeekendScheduleAndProblems(req);
        Long exists = jdbc.queryForObject("SELECT COUNT(*) FROM coding_contests WHERE id = ?", Long.class, contestId);
        if (exists == null || exists == 0) {
            throw ApiException.notFound("Contest not found: " + contestId);
        }
        String tz = (req.timezone() != null && !req.timezone().isBlank()) ? req.timezone().trim() : "Asia/Kolkata";
        Instant regOpen = req.registrationOpenAt() != null ? req.registrationOpenAt() : req.startAt().minus(Duration.ofDays(5));
        boolean published = req.published() == null || req.published();

        jdbc.update("""
                UPDATE coding_contests
                SET title = ?, description = ?, start_at = ?, end_at = ?, registration_open_at = ?,
                    timezone = ?, published = ?, preparation_status = 'READY', preparation_error = NULL, updated_at = ?
                WHERE id = ?
                """,
                req.title().trim(), req.description().trim(),
                Timestamp.from(req.startAt()), Timestamp.from(req.endAt()),
                Timestamp.from(regOpen), tz, published, Timestamp.from(clockHolder.now()), contestId
        );

        jdbc.update("DELETE FROM contest_problems WHERE contest_id = ?", contestId);
        for (int i = 0; i < 4; i++) {
            jdbc.update("""
                    INSERT INTO contest_problems (id, contest_id, problem_id, problem_order, points, difficulty_slot)
                    VALUES (?,?,?,?,?,?)
                    """, contestId + "-p" + (i + 1), contestId, req.problemIds().get(i), i + 1, DEFAULT_POINTS[i], DEFAULT_SLOTS[i]);
        }
        auditLogService.record(adminId, "ADMIN_CONTEST_UPDATE", "CODING_CONTEST", contestId, ip,
                Map.of("title", req.title(), "published", published));
        return getContestDetail(adminId, contestId, true);
    }

    @Transactional
    public ContestDetailView adminReplaceProblems(UUID adminId, String contestId, List<String> problemIds, String ip) {
        ContestSummaryView summary = loadContestSummary(adminId, contestId, true);
        if ("COMPLETED".equals(summary.status())) {
            throw ApiException.badRequest("Cannot replace problems on a completed contest.");
        }
        if (problemIds == null || problemIds.size() != 4 || new HashSet<>(problemIds).size() != 4) {
            throw ApiException.badRequest("Exactly 4 distinct DSA problem IDs are required.");
        }
        RecurringContestScheduler.ProblemValidationResult validation = recurringScheduler.validateProblemSet(problemIds);
        if (!validation.valid()) {
            throw ApiException.badRequest(validation.errorMessage());
        }

        jdbc.update("DELETE FROM contest_problems WHERE contest_id = ?", summary.id());
        for (int i = 0; i < 4; i++) {
            jdbc.update("""
                    INSERT INTO contest_problems (id, contest_id, problem_id, problem_order, points, difficulty_slot)
                    VALUES (?,?,?,?,?,?)
                    """, summary.id() + "-p" + (i + 1), summary.id(), problemIds.get(i), i + 1, DEFAULT_POINTS[i], DEFAULT_SLOTS[i]);
        }
        jdbc.update("""
                UPDATE coding_contests
                SET preparation_status = 'READY', preparation_error = NULL, updated_at = ?
                WHERE id = ?
                """, Timestamp.from(clockHolder.now()), summary.id());

        auditLogService.record(adminId, "ADMIN_CONTEST_REPLACE_PROBLEMS", "CODING_CONTEST", summary.id(), ip,
                Map.of("problemIds", problemIds));
        return getContestDetail(adminId, summary.id(), true);
    }

    @Transactional
    public ContestSummaryView adminUpdateViolationPolicy(UUID adminId, String contestId, ViolationPolicyConfig policy, String ip) {
        ContestSummaryView summary = loadContestSummary(adminId, contestId, true);
        ViolationPolicyConfig safe = new ViolationPolicyConfig(
                Math.max(1, Math.min(20, policy.maxWarnings() > 0 ? policy.maxWarnings() : 3)),
                policy.requireFullscreenConsent(),
                policy.logFullscreenExit(),
                policy.logTabSwitch(),
                policy.logFocusLoss(),
                (policy.penaltyAction() != null && !policy.penaltyAction().isBlank()) ? policy.penaltyAction() : "WARN_AND_FLAG",
                true // Always preserve user submissions on fullscreen exit
        );
        jdbc.update("UPDATE coding_contests SET violation_policy_json = ?, updated_at = ? WHERE id = ?",
                jsonUtils.toJson(safe), Timestamp.from(clockHolder.now()), summary.id());
        auditLogService.record(adminId, "ADMIN_CONTEST_POLICY_UPDATE", "CODING_CONTEST", summary.id(), ip,
                Map.of("maxWarnings", safe.maxWarnings(), "penaltyAction", safe.penaltyAction()));
        return loadContestSummary(adminId, summary.id(), true);
    }

    @Transactional
    public AdminSyncRecurringResponse adminSyncRecurring(UUID adminId, String ip) {
        RecurringContestScheduler.RecurringSyncResult res = recurringScheduler.ensureUpcomingRecurringContests();
        auditLogService.record(adminId, "ADMIN_CONTEST_SYNC_RECURRING", "CODING_CONTEST", "recurring", ip,
                Map.of("saturdaySlot", res.saturdaySlotKey(), "sundaySlot", res.sundaySlotKey()));
        return new AdminSyncRecurringResponse(
                res.saturdayContestId(), res.saturdaySlotKey(), res.saturdayPreparationStatus(),
                res.sundayContestId(), res.sundaySlotKey(), res.sundayPreparationStatus(),
                res.newlyCreatedCount(),
                Map.of("utcNow", clockHolder.now().toString(), "istNow", clockHolder.nowIst().toString())
        );
    }

    @Transactional
    public ContestSummaryView setPublished(UUID adminId, String contestId, boolean published, String ip) {
        int updated = jdbc.update("UPDATE coding_contests SET published = ?, updated_at = ? WHERE id = ?",
                published, Timestamp.from(clockHolder.now()), contestId);
        if (updated == 0) {
            throw ApiException.notFound("Contest not found: " + contestId);
        }
        auditLogService.record(adminId, "ADMIN_CONTEST_PUBLISH", "CODING_CONTEST", contestId, ip,
                Map.of("published", published));
        return loadContestSummary(adminId, contestId, true);
    }

    public List<Map<String, Object>> listParticipants(String contestId) {
        return jdbc.queryForList("""
                SELECT cr.user_id, u.email, COALESCE(up.full_name, u.email) AS full_name, cr.registered_at
                FROM contest_registrations cr
                JOIN users u ON u.id = cr.user_id
                LEFT JOIN user_profiles up ON up.user_id = cr.user_id
                WHERE cr.contest_id = ?
                ORDER BY cr.registered_at DESC
                """, contestId);
    }

    // =========================================================================
    // Validation & Helpers
    // =========================================================================
    private void validateWeekendScheduleAndProblems(AdminContestRequest req) {
        ZoneId zone;
        try {
            zone = (req.timezone() != null && !req.timezone().isBlank()) ? ZoneId.of(req.timezone().trim()) : DEFAULT_TZ;
        } catch (Exception ex) {
            throw ApiException.badRequest("Invalid timezone: " + req.timezone());
        }

        if (!req.endAt().isAfter(req.startAt())) {
            throw ApiException.badRequest("Contest endAt must be strictly after startAt.");
        }
        long durationMinutes = Duration.between(req.startAt(), req.endAt()).toMinutes();
        if (durationMinutes < 30 || durationMinutes > 360) {
            throw ApiException.badRequest("Contest duration must be between 30 and 360 minutes.");
        }

        DayOfWeek startDay = ZonedDateTime.ofInstant(req.startAt(), zone).getDayOfWeek();
        if (startDay != DayOfWeek.SATURDAY && startDay != DayOfWeek.SUNDAY) {
            throw ApiException.badRequest(
                    "Weekend contests must be scheduled strictly on Saturday or Sunday (" + zone + "), got " + startDay + "."
            );
        }

        if (req.problemIds() == null || req.problemIds().size() != 4 || new HashSet<>(req.problemIds()).size() != 4) {
            throw ApiException.badRequest("A weekend contest must contain exactly 4 distinct DSA problems.");
        }
        for (String pid : req.problemIds()) {
            Long cnt = jdbc.queryForObject("SELECT COUNT(*) FROM dsa_problems WHERE id = ? AND active = TRUE", Long.class, pid);
            if (cnt == null || cnt == 0) {
                throw ApiException.badRequest("Referenced DSA problem does not exist: " + pid);
            }
        }
    }

    private ContestSummaryView loadContestSummary(UUID userId, String contestId, boolean includeUnpublished) {
        String sql = includeUnpublished
                ? "SELECT * FROM coding_contests WHERE id = ? OR slug = ?"
                : "SELECT * FROM coding_contests WHERE (id = ? OR slug = ?) AND published = TRUE";
        List<Map<String, Object>> rows = jdbc.queryForList(sql, contestId, contestId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("Weekend contest not found: " + contestId);
        }
        Map<String, Object> r = rows.getFirst();
        String cid = String.valueOf(r.get("id"));
        Instant now = clockHolder.now();
        Instant startAt = toInstant(r.get("start_at"));
        Instant endAt = toInstant(r.get("end_at"));
        Instant regOpen = toInstant(r.get("registration_open_at"));
        String status = resolveStatus(now, regOpen, startAt, endAt);

        Long regCnt = jdbc.queryForObject("SELECT COUNT(*) FROM contest_registrations WHERE contest_id = ?", Long.class, cid);
        Long userReg = userId != null
                ? jdbc.queryForObject("SELECT COUNT(*) FROM contest_registrations WHERE contest_id = ? AND user_id = ?", Long.class, cid, userId)
                : 0L;
        Integer probCnt = jdbc.queryForObject("SELECT COUNT(*) FROM contest_problems WHERE contest_id = ?", Integer.class, cid);

        return new ContestSummaryView(
                cid, String.valueOf(r.get("slug")), String.valueOf(r.get("title")), String.valueOf(r.get("description")),
                startAt, endAt, regOpen, String.valueOf(r.get("timezone")), status,
                Boolean.TRUE.equals(r.get("published")),
                userReg != null && userReg > 0,
                regCnt != null ? regCnt : 0L,
                probCnt != null ? probCnt : 4,
                Math.max(0L, Duration.between(now, startAt).getSeconds()),
                "LIVE".equals(status) ? Math.max(0L, Duration.between(now, endAt).getSeconds()) : 0L,
                now,
                r.get("recurring_slot") != null ? String.valueOf(r.get("recurring_slot")) : "MANUAL",
                r.get("slot_key") != null ? String.valueOf(r.get("slot_key")) : null,
                r.get("preparation_status") != null ? String.valueOf(r.get("preparation_status")) : "READY",
                r.get("preparation_error") != null ? String.valueOf(r.get("preparation_error")) : null,
                parseViolationPolicy(r.get("violation_policy_json") != null ? String.valueOf(r.get("violation_policy_json")) : null)
        );
    }

    private ViolationPolicyConfig parseViolationPolicy(String json) {
        if (json == null || json.isBlank()) {
            return ViolationPolicyConfig.defaults();
        }
        return jsonUtils.fromJson(json, new TypeReference<>() {}, ViolationPolicyConfig.defaults());
    }

    private Map<String, Object> findContestProblem(String contestId, int problemOrder) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM contest_problems WHERE contest_id = ? AND problem_order = ?",
                contestId, problemOrder
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("Contest problem #" + problemOrder + " not found");
        }
        return rows.getFirst();
    }

    static Instant toInstant(Object raw) {
        if (raw == null) return null;
        if (raw instanceof Instant i) return i;
        if (raw instanceof java.time.OffsetDateTime odt) return odt.toInstant();
        if (raw instanceof Timestamp ts) return ts.toInstant();
        if (raw instanceof java.time.LocalDateTime ldt) return ldt.toInstant(java.time.ZoneOffset.UTC);
        return Instant.parse(String.valueOf(raw));
    }

    static String resolveStatus(Instant now, Instant regOpenAt, Instant startAt, Instant endAt) {
        if (!now.isBefore(endAt)) return "COMPLETED";
        if (!now.isBefore(startAt)) return "LIVE";
        if (!now.isBefore(regOpenAt)) return "REGISTRATION_OPEN";
        return "UPCOMING";
    }
}
