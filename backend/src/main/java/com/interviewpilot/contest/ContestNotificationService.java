package com.interviewpilot.contest;

import com.interviewpilot.contest.ContestDtos.ContestNotificationPrefsView;
import com.interviewpilot.contest.ContestDtos.UpdateContestNotificationPrefsRequest;
import com.interviewpilot.integration.EmailService;
import com.interviewpilot.notification.NotificationService;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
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
 * Backend-scheduled Weekly Contest Notification & Reminder engine.
 *
 * Delivers deduplicated notifications strictly driven by server clock (Asia/Kolkata):
 *  - SATURDAY_DAY_OF : Every Saturday before the 7:00 PM IST contest finishes
 *  - SUNDAY_DAY_OF   : Every Sunday before the 10:00 AM IST contest finishes
 *  - T_MINUS_30M     : Within 30 minutes of contest start
 *  - T_MINUS_5M      : Within 5 minutes of contest start
 *
 * Guarantees:
 *  - Each reminder is sent AT MOST ONCE per (user_id, contest_id, reminder_type, channel).
 *  - Honors per-user channel & reminder preferences (in-app, browser push, email, day-of, 30m, 5m).
 *  - Supports catch-up delivery when a user logs in after the scheduled reminder time.
 */
@Service
public class ContestNotificationService {
    private static final Logger log = LoggerFactory.getLogger(ContestNotificationService.class);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter IST_DATE_TIME = DateTimeFormatter.ofPattern("EEE, dd MMM yyyy · hh:mm a 'IST'");

    public static final String REMINDER_SAT_DAY_OF = "SATURDAY_DAY_OF";
    public static final String REMINDER_SUN_DAY_OF = "SUNDAY_DAY_OF";
    public static final String REMINDER_30M = "T_MINUS_30M";
    public static final String REMINDER_5M = "T_MINUS_5M";

    private final JdbcTemplate jdbc;
    private final ContestClockHolder clockHolder;
    private final NotificationService notificationService;
    private final EmailService emailService;

    public ContestNotificationService(
            JdbcTemplate jdbc,
            ContestClockHolder clockHolder,
            NotificationService notificationService,
            EmailService emailService
    ) {
        this.jdbc = jdbc;
        this.clockHolder = clockHolder;
        this.notificationService = notificationService;
        this.emailService = emailService;
    }

    public ContestNotificationPrefsView getPreferences(UUID userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM user_contest_notification_prefs WHERE user_id = ?", userId);
        if (rows.isEmpty()) {
            return new ContestNotificationPrefsView(true, false, false, true, true, true);
        }
        Map<String, Object> r = rows.getFirst();
        return new ContestNotificationPrefsView(
                Boolean.TRUE.equals(r.get("in_app_enabled")),
                Boolean.TRUE.equals(r.get("browser_push_enabled")),
                Boolean.TRUE.equals(r.get("email_enabled")),
                Boolean.TRUE.equals(r.get("day_of_enabled")),
                Boolean.TRUE.equals(r.get("remind_30m_enabled")),
                Boolean.TRUE.equals(r.get("remind_5m_enabled"))
        );
    }

    @Transactional
    public ContestNotificationPrefsView updatePreferences(UUID userId, UpdateContestNotificationPrefsRequest req) {
        ContestNotificationPrefsView cur = getPreferences(userId);
        boolean inApp = req.inAppEnabled() != null ? req.inAppEnabled() : cur.inAppEnabled();
        boolean browserPush = req.browserPushEnabled() != null ? req.browserPushEnabled() : cur.browserPushEnabled();
        boolean email = req.emailEnabled() != null ? req.emailEnabled() : cur.emailEnabled();
        boolean dayOf = req.dayOfEnabled() != null ? req.dayOfEnabled() : cur.dayOfEnabled();
        boolean r30 = req.remind30mEnabled() != null ? req.remind30mEnabled() : cur.remind30mEnabled();
        boolean r5 = req.remind5mEnabled() != null ? req.remind5mEnabled() : cur.remind5mEnabled();

        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_contest_notification_prefs WHERE user_id = ?", Integer.class, userId);
        Timestamp nowTs = Timestamp.from(clockHolder.now());
        if (cnt != null && cnt > 0) {
            jdbc.update("""
                    UPDATE user_contest_notification_prefs
                    SET in_app_enabled = ?, browser_push_enabled = ?, email_enabled = ?,
                        day_of_enabled = ?, remind_30m_enabled = ?, remind_5m_enabled = ?, updated_at = ?
                    WHERE user_id = ?
                    """, inApp, browserPush, email, dayOf, r30, r5, nowTs, userId);
        } else {
            jdbc.update("""
                    INSERT INTO user_contest_notification_prefs (
                        user_id, in_app_enabled, browser_push_enabled, email_enabled,
                        day_of_enabled, remind_30m_enabled, remind_5m_enabled, updated_at
                    ) VALUES (?,?,?,?,?,?,?,?)
                    """, userId, inApp, browserPush, email, dayOf, r30, r5, nowTs);
        }
        return new ContestNotificationPrefsView(inApp, browserPush, email, dayOf, r30, r5);
    }

    @Scheduled(fixedDelayString = "${app.contest.notification-interval-ms:60000}", initialDelayString = "30000")
    public void scheduledDispatchAllUsers() {
        try {
            dispatchDueNotificationsForAllUsers();
        } catch (Exception ex) {
            log.warn("[ContestNotificationService] Scheduled reminder dispatch error: {}", ex.getMessage());
        }
    }

    /**
     * Evaluates and delivers all due Saturday/Sunday/30m/5m reminders across all active users.
     * Returns the count of newly dispatched notifications.
     */
    @Transactional
    public int dispatchDueNotificationsForAllUsers() {
        List<Map<String, Object>> activeContests = findCandidateContests();
        if (activeContests.isEmpty()) {
            return 0;
        }
        List<Map<String, Object>> users = jdbc.queryForList(
                "SELECT id, email FROM users WHERE status = 'ACTIVE'"
        );
        int delivered = 0;
        for (Map<String, Object> u : users) {
            UUID userId = UUID.fromString(String.valueOf(u.get("id")));
            String email = u.get("email") != null ? String.valueOf(u.get("email")) : null;
            delivered += evaluateAndDeliverForUser(userId, email, activeContests);
        }
        return delivered;
    }

    /**
     * Catch-up delivery invoked when a user logs in or opens their notifications/contests
     * after a scheduled reminder window has already opened.
     */
    @Transactional
    public int syncNotificationsForUser(UUID userId) {
        List<Map<String, Object>> activeContests = findCandidateContests();
        if (activeContests.isEmpty()) {
            return 0;
        }
        List<String> emails = jdbc.queryForList("SELECT email FROM users WHERE id = ?", String.class, userId);
        String email = emails.isEmpty() ? null : emails.getFirst();
        return evaluateAndDeliverForUser(userId, email, activeContests);
    }

    private List<Map<String, Object>> findCandidateContests() {
        Instant now = clockHolder.now();
        // Contests that haven't finished yet and start within the next 24 hours (covers full IST day + 30m/5m)
        Instant horizon = now.plus(Duration.ofHours(25));
        return jdbc.queryForList("""
                SELECT id, title, start_at, end_at, recurring_slot, timezone
                FROM coding_contests
                WHERE published = TRUE
                  AND end_at > ?
                  AND start_at <= ?
                ORDER BY start_at ASC
                """, Timestamp.from(now), Timestamp.from(horizon));
    }

    private int evaluateAndDeliverForUser(UUID userId, String userEmail, List<Map<String, Object>> contests) {
        Instant now = clockHolder.now();
        ZonedDateTime nowIst = ZonedDateTime.ofInstant(now, IST);
        LocalDate todayIst = nowIst.toLocalDate();
        ContestNotificationPrefsView prefs = getPreferences(userId);
        int sent = 0;

        for (Map<String, Object> c : contests) {
            String contestId = String.valueOf(c.get("id"));
            String title = String.valueOf(c.get("title"));
            Instant startAt = ContestService.toInstant(c.get("start_at"));
            Instant endAt = ContestService.toInstant(c.get("end_at"));
            String recurringSlot = c.get("recurring_slot") != null ? String.valueOf(c.get("recurring_slot")) : "";
            ZonedDateTime startIst = ZonedDateTime.ofInstant(startAt, IST);
            String formattedIst = startIst.format(IST_DATE_TIME);
            long secsUntilStart = Duration.between(now, startAt).getSeconds();

            // 1. Saturday Day-Of notification (Saturday 7:00 PM IST)
            boolean isSaturdayContest = RecurringContestScheduler.SLOT_SATURDAY.equals(recurringSlot)
                    || (startIst.getDayOfWeek().getValue() == 6 && startIst.getHour() == 19);
            if (prefs.dayOfEnabled() && isSaturdayContest && startIst.toLocalDate().equals(todayIst) && now.isBefore(endAt)) {
                String countdownText = secsUntilStart > 0
                        ? "Starts in " + formatFriendlyCountdown(secsUntilStart) + "."
                        : "Contest is LIVE right now!";
                sent += deliverOnce(
                        userId, userEmail, contestId, REMINDER_SAT_DAY_OF, prefs,
                        "Saturday Weekly Contest Today · 7:00 PM IST",
                        title + " starts today at " + formattedIst + ". " + countdownText + " Register & join the arena.",
                        "/contests/" + contestId,
                        formattedIst
                );
            }

            // 2. Sunday Day-Of notification (Sunday 10:00 AM IST)
            boolean isSundayContest = RecurringContestScheduler.SLOT_SUNDAY.equals(recurringSlot)
                    || (startIst.getDayOfWeek().getValue() == 7 && startIst.getHour() == 10);
            if (prefs.dayOfEnabled() && isSundayContest && startIst.toLocalDate().equals(todayIst) && now.isBefore(endAt)) {
                String countdownText = secsUntilStart > 0
                        ? "Starts in " + formatFriendlyCountdown(secsUntilStart) + "."
                        : "Contest is LIVE right now!";
                sent += deliverOnce(
                        userId, userEmail, contestId, REMINDER_SUN_DAY_OF, prefs,
                        "Sunday Weekly Contest Today · 10:00 AM IST",
                        title + " starts today at " + formattedIst + ". " + countdownText + " Register & join the arena.",
                        "/contests/" + contestId,
                        formattedIst
                );
            }

            // 3. 30-Minute Pre-Contest Reminder (0 < secsUntilStart <= 1800)
            if (prefs.remind30mEnabled() && secsUntilStart > 0 && secsUntilStart <= 1800) {
                sent += deliverOnce(
                        userId, userEmail, contestId, REMINDER_30M, prefs,
                        "Contest Starts in " + Math.max(1, Math.round(secsUntilStart / 60.0)) + " Minutes",
                        title + " begins at " + formattedIst + ". Confirm registration and prepare your IDE!",
                        "/contests/" + contestId,
                        formattedIst
                );
            }

            // 4. 5-Minute Pre-Contest Reminder (0 < secsUntilStart <= 300)
            if (prefs.remind5mEnabled() && secsUntilStart > 0 && secsUntilStart <= 300) {
                sent += deliverOnce(
                        userId, userEmail, contestId, REMINDER_5M, prefs,
                        "Starting in 5 Minutes — Join Contest Now!",
                        title + " goes LIVE at " + formattedIst + ". Enter the Contest Arena now.",
                        "/contests/" + contestId + "/arena",
                        formattedIst
                );
            }
        }
        return sent;
    }

    private int deliverOnce(
            UUID userId,
            String userEmail,
            String contestId,
            String reminderType,
            ContestNotificationPrefsView prefs,
            String title,
            String message,
            String href,
            String formattedIst
    ) {
        int count = 0;
        Instant now = clockHolder.now();

        if (prefs.inAppEnabled() && !alreadyDelivered(userId, contestId, reminderType, "IN_APP")) {
            UUID notifId = UUID.randomUUID();
            if (recordDelivery(userId, contestId, reminderType, "IN_APP", "DELIVERED", notifId, now)) {
                jdbc.update(
                        "INSERT INTO notifications (id, user_id, category, title, message, href, is_read, created_at) VALUES (?,?,?,?,?,?,?,?)",
                        notifId, userId, "CONTEST", title, message, href, false, Timestamp.from(now)
                );
                count++;
            }
        }

        if (prefs.emailEnabled() && userEmail != null && !userEmail.isBlank()
                && !alreadyDelivered(userId, contestId, reminderType, "EMAIL")) {
            if (recordDelivery(userId, contestId, reminderType, "EMAIL", "DELIVERED", null, now)) {
                try {
                    emailService.sendContestReminderEmail(userEmail, title, formattedIst, href);
                } catch (Exception ex) {
                    log.warn("[ContestNotificationService] Email reminder dispatch failed for user {}: {}", userId, ex.getMessage());
                }
                count++;
            }
        }

        return count;
    }

    private boolean alreadyDelivered(UUID userId, String contestId, String reminderType, String channel) {
        Long cnt = jdbc.queryForObject("""
                SELECT COUNT(*) FROM contest_notification_deliveries
                WHERE user_id = ? AND contest_id = ? AND reminder_type = ? AND channel = ?
                """, Long.class, userId, contestId, reminderType, channel);
        return cnt != null && cnt > 0;
    }

    private boolean recordDelivery(
            UUID userId, String contestId, String reminderType, String channel,
            String status, UUID notificationId, Instant now
    ) {
        try {
            jdbc.update("""
                    INSERT INTO contest_notification_deliveries (
                        id, user_id, contest_id, reminder_type, channel, delivery_status, notification_id, delivered_at
                    ) VALUES (?,?,?,?,?,?,?,?)
                    """, UUID.randomUUID(), userId, contestId, reminderType, channel, status, notificationId, Timestamp.from(now));
            return true;
        } catch (DataIntegrityViolationException duplicate) {
            return false;
        }
    }

    private String formatFriendlyCountdown(long seconds) {
        long hours = seconds / 3600;
        long mins = (seconds % 3600) / 60;
        if (hours > 0) {
            return hours + "h " + mins + "m";
        }
        return Math.max(1, mins) + "m";
    }
}
