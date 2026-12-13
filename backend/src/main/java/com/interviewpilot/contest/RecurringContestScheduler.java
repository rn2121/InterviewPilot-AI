package com.interviewpilot.contest;

import com.interviewpilot.notification.NotificationService;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Authoritative recurring Weekly Contest scheduler for InterviewPilot AI.
 *
 * Permanent fixed weekly schedule (interpreted strictly in Asia/Kolkata, stored in UTC):
 *  - Saturday Weekly Contest: Every Saturday at 7:00 PM IST (19:00–20:30 Asia/Kolkata)
 *  - Sunday Weekly Contest:   Every Sunday at 10:00 AM IST (10:00–11:30 Asia/Kolkata)
 *
 * Guarantees:
 *  - Exactly one contest exists per recurring slot (`slot_key` unique constraint).
 *  - Zero duplicate creation even across restarts or concurrent calls.
 *  - Problem set & hidden test cases are validated before marking READY; preparation
 *    failures record NEEDS_ATTENTION + notify admins instead of failing silently.
 */
@Service
public class RecurringContestScheduler {
    private static final Logger log = LoggerFactory.getLogger(RecurringContestScheduler.class);
    public static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    public static final String SLOT_SATURDAY = "SATURDAY_1900_IST";
    public static final String SLOT_SUNDAY = "SUNDAY_1000_IST";
    public static final LocalTime SATURDAY_START_IST = LocalTime.of(19, 0);
    public static final LocalTime SUNDAY_START_IST = LocalTime.of(10, 0);
    public static final int CONTEST_DURATION_MINUTES = 90;

    private static final int[] DEFAULT_POINTS = {500, 750, 1000, 1500};
    private static final String[] DEFAULT_SLOTS = {"Easy", "Easy / Medium", "Medium", "Medium / Hard"};
    private static final DateTimeFormatter DISPLAY_DATE = DateTimeFormatter.ofPattern("dd MMM yyyy");

    private static final List<String> SATURDAY_STORY_SET = List.of(
            "contest-story-01", "contest-story-02", "contest-story-03", "contest-story-04"
    );
    private static final List<String> SUNDAY_STORY_SET = List.of(
            "contest-story-05", "contest-story-06", "contest-story-07", "contest-story-08"
    );

    private final JdbcTemplate jdbc;
    private final ContestClockHolder clockHolder;
    private final NotificationService notificationService;

    public RecurringContestScheduler(
            JdbcTemplate jdbc,
            ContestClockHolder clockHolder,
            NotificationService notificationService
    ) {
        this.jdbc = jdbc;
        this.clockHolder = clockHolder;
        this.notificationService = notificationService;
    }

    public record RecurringSyncResult(
            String saturdayContestId,
            String saturdaySlotKey,
            String saturdayPreparationStatus,
            String sundayContestId,
            String sundaySlotKey,
            String sundayPreparationStatus,
            int newlyCreatedCount
    ) {}

    /**
     * Computes the exact next (or currently live) Saturday 7:00 PM IST start timestamp.
     * Advances to next week ONLY after the 90-minute contest window has ended (20:30 IST).
     */
    public ZonedDateTime computeNextSaturdayStartIst(Instant referenceUtc) {
        ZonedDateTime nowIst = ZonedDateTime.ofInstant(referenceUtc, IST);
        LocalDate candidateDate = nowIst.toLocalDate().with(TemporalAdjusters.nextOrSame(DayOfWeek.SATURDAY));
        ZonedDateTime start = ZonedDateTime.of(candidateDate, SATURDAY_START_IST, IST);
        ZonedDateTime end = start.plusMinutes(CONTEST_DURATION_MINUTES);
        if (!nowIst.isBefore(end)) {
            start = ZonedDateTime.of(candidateDate.plusWeeks(1), SATURDAY_START_IST, IST);
        }
        return start;
    }

    /**
     * Computes the exact next (or currently live) Sunday 10:00 AM IST start timestamp.
     * Advances to next week ONLY after the 90-minute contest window has ended (11:30 IST).
     */
    public ZonedDateTime computeNextSundayStartIst(Instant referenceUtc) {
        ZonedDateTime nowIst = ZonedDateTime.ofInstant(referenceUtc, IST);
        LocalDate candidateDate = nowIst.toLocalDate().with(TemporalAdjusters.nextOrSame(DayOfWeek.SUNDAY));
        ZonedDateTime start = ZonedDateTime.of(candidateDate, SUNDAY_START_IST, IST);
        ZonedDateTime end = start.plusMinutes(CONTEST_DURATION_MINUTES);
        if (!nowIst.isBefore(end)) {
            start = ZonedDateTime.of(candidateDate.plusWeeks(1), SUNDAY_START_IST, IST);
        }
        return start;
    }

    public static String slotKeyFor(LocalDate istDate, String recurringSlot) {
        return istDate + ":" + recurringSlot;
    }

    @Scheduled(fixedDelayString = "${app.contest.scheduler-interval-ms:300000}", initialDelayString = "15000")
    public void scheduledRecurringSync() {
        try {
            ensureUpcomingRecurringContests();
        } catch (Exception ex) {
            log.warn("[RecurringContestScheduler] Periodic sync encountered error: {}", ex.getMessage());
        }
    }

    @Transactional
    public RecurringSyncResult ensureUpcomingRecurringContests() {
        Instant now = clockHolder.now();
        ZonedDateTime satStartIst = computeNextSaturdayStartIst(now);
        ZonedDateTime sunStartIst = computeNextSundayStartIst(now);

        SlotEnsureOutcome sat = ensureSingleRecurringSlot(
                SLOT_SATURDAY,
                satStartIst,
                "Saturday Weekly Contest (" + satStartIst.format(DISPLAY_DATE) + " · 7:00 PM IST)",
                "Official Saturday 7:00 PM IST 90-minute rated coding contest featuring 4 original real-world engineering scenario problems with server-authoritative scoring, partial credit, and post-contest editorials.",
                SATURDAY_STORY_SET,
                "weekend-contest-02-saturday"
        );

        SlotEnsureOutcome sun = ensureSingleRecurringSlot(
                SLOT_SUNDAY,
                sunStartIst,
                "Sunday Weekly Contest (" + sunStartIst.format(DISPLAY_DATE) + " · 10:00 AM IST)",
                "Official Sunday 10:00 AM IST 90-minute rated coding contest featuring 4 original engineering scenarios testing Prefix Hashing, Binary Search on Answer, Dynamic Programming, and DAG Critical Path optimization.",
                SUNDAY_STORY_SET,
                "weekend-contest-03-sunday"
        );

        return new RecurringSyncResult(
                sat.contestId(), sat.slotKey(), sat.preparationStatus(),
                sun.contestId(), sun.slotKey(), sun.preparationStatus(),
                (sat.created() ? 1 : 0) + (sun.created() ? 1 : 0)
        );
    }

    private record SlotEnsureOutcome(String contestId, String slotKey, String preparationStatus, boolean created) {}

    private SlotEnsureOutcome ensureSingleRecurringSlot(
            String recurringSlot,
            ZonedDateTime startIst,
            String title,
            String description,
            List<String> preferredProblems,
            String legacySeedId
    ) {
        LocalDate istDate = startIst.toLocalDate();
        String slotKey = slotKeyFor(istDate, recurringSlot);

        // 1. Check if a contest already exists for this exact recurring slot_key
        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT id, preparation_status FROM coding_contests WHERE slot_key = ?",
                slotKey
        );
        if (!existing.isEmpty()) {
            Map<String, Object> row = existing.getFirst();
            return new SlotEnsureOutcome(
                    String.valueOf(row.get("id")),
                    slotKey,
                    String.valueOf(row.getOrDefault("preparation_status", "READY")),
                    false
            );
        }

        Instant startUtc = startIst.toInstant();
        Instant endUtc = startIst.plusMinutes(CONTEST_DURATION_MINUTES).toInstant();
        // Open registration 6 days ahead (always open during the current week)
        Instant regOpenUtc = startUtc.minus(Duration.ofDays(6));

        // 2. If legacy seeded contest matches this slot date/time and has no slot_key yet, adopt it cleanly (zero duplicates!)
        List<Map<String, Object>> legacyRows = jdbc.queryForList(
                "SELECT id, start_at, slot_key FROM coding_contests WHERE id = ?",
                legacySeedId
        );
        if (!legacyRows.isEmpty()) {
            Map<String, Object> legacy = legacyRows.getFirst();
            String existingKey = legacy.get("slot_key") != null ? String.valueOf(legacy.get("slot_key")) : null;
            Instant legacyStart = ContestService.toInstant(legacy.get("start_at"));
            boolean sameDate = legacyStart != null && ZonedDateTime.ofInstant(legacyStart, IST).toLocalDate().equals(istDate);
            if ((existingKey == null || existingKey.isBlank()) && sameDate) {
                jdbc.update("""
                        UPDATE coding_contests
                        SET start_at = ?, end_at = ?, registration_open_at = ?, recurring_slot = ?, slot_key = ?,
                            timezone = 'Asia/Kolkata', updated_at = ?
                        WHERE id = ?
                        """,
                        Timestamp.from(startUtc), Timestamp.from(endUtc), Timestamp.from(regOpenUtc),
                        recurringSlot, slotKey, Timestamp.from(clockHolder.now()), legacySeedId
                );
                return new SlotEnsureOutcome(legacySeedId, slotKey, "READY", false);
            }
        }

        // 3. Validate candidate problem set & hidden test cases before creating contest
        ProblemValidationResult validation = validateProblemSet(preferredProblems);
        String prepStatus = validation.valid() ? "READY" : "NEEDS_ATTENTION";
        String prepError = validation.valid() ? null : validation.errorMessage();

        String dayTag = SLOT_SATURDAY.equals(recurringSlot) ? "sat" : "sun";
        String id = "weekly-" + dayTag + "-" + istDate;
        String slug = "weekly-" + dayTag + "-contest-" + istDate;

        try {
            jdbc.update("""
                    INSERT INTO coding_contests (
                        id, slug, title, description, start_at, end_at, registration_open_at,
                        timezone, published, recurring_slot, slot_key, preparation_status, preparation_error
                    ) VALUES (?,?,?,?,?,?,?,'Asia/Kolkata',?,?,?,?,?)
                    """,
                    id, slug, title, description,
                    Timestamp.from(startUtc), Timestamp.from(endUtc), Timestamp.from(regOpenUtc),
                    validation.valid(), // Only publish automatically if problem set passed validation!
                    recurringSlot, slotKey, prepStatus, prepError
            );

            List<String> problemIds = validation.problemIds();
            for (int i = 0; i < Math.min(4, problemIds.size()); i++) {
                jdbc.update("""
                        INSERT INTO contest_problems (id, contest_id, problem_id, problem_order, points, difficulty_slot)
                        VALUES (?,?,?,?,?,?)
                        """,
                        id + "-p" + (i + 1), id, problemIds.get(i), i + 1, DEFAULT_POINTS[i], DEFAULT_SLOTS[i]
                );
            }

            if (!validation.valid()) {
                notifyAdminsOfPreparationFailure(id, title, prepError);
            } else {
                log.info("[RecurringContestScheduler] Prepared recurring contest {} ({}) starting {} IST",
                        id, slotKey, startIst);
            }
            return new SlotEnsureOutcome(id, slotKey, prepStatus, true);
        } catch (DataIntegrityViolationException dup) {
            // Concurrent creation race won by another thread — fetch the winner cleanly
            List<Map<String, Object>> winner = jdbc.queryForList(
                    "SELECT id, preparation_status FROM coding_contests WHERE slot_key = ?", slotKey);
            if (!winner.isEmpty()) {
                return new SlotEnsureOutcome(
                        String.valueOf(winner.getFirst().get("id")),
                        slotKey,
                        String.valueOf(winner.getFirst().getOrDefault("preparation_status", "READY")),
                        false
                );
            }
            throw dup;
        }
    }

    public record ProblemValidationResult(boolean valid, List<String> problemIds, String errorMessage) {}

    public ProblemValidationResult validateProblemSet(List<String> candidateIds) {
        List<String> validIds = new ArrayList<>();
        List<String> errors = new ArrayList<>();

        for (String pid : candidateIds) {
            Long exists = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dsa_problems WHERE id = ? AND active = TRUE", Long.class, pid);
            if (exists == null || exists == 0) {
                errors.add("Missing active problem: " + pid);
                continue;
            }
            Long publicTc = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dsa_test_cases WHERE problem_id = ? AND is_hidden = FALSE", Long.class, pid);
            Long hiddenTc = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dsa_test_cases WHERE problem_id = ? AND is_hidden = TRUE", Long.class, pid);
            if (publicTc == null || publicTc < 1) {
                errors.add("Problem " + pid + " has no public test cases");
                continue;
            }
            if (hiddenTc == null || hiddenTc < 1) {
                errors.add("Problem " + pid + " has no hidden test cases");
                continue;
            }
            validIds.add(pid);
        }

        if (validIds.size() == 4 && errors.isEmpty()) {
            return new ProblemValidationResult(true, validIds, null);
        }
        return new ProblemValidationResult(
                false,
                validIds,
                "Contest preparation requires 4 verified problems with public & hidden test cases: " + String.join("; ", errors)
        );
    }

    private void notifyAdminsOfPreparationFailure(String contestId, String title, String error) {
        log.error("[RecurringContestScheduler] Contest {} failed preparation validation: {}", contestId, error);
        List<UUID> adminIds = jdbc.query(
                """
                SELECT DISTINCT ur.user_id
                FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE UPPER(r.name) = 'ADMIN'
                """,
                (rs, idx) -> rs.getObject("user_id", UUID.class)
        );
        for (UUID adminId : adminIds) {
            notificationService.create(
                    adminId,
                    "CONTEST_ADMIN",
                    "Contest Preparation Needs Attention: " + title,
                    error,
                    "/admin"
            );
        }
    }
}
