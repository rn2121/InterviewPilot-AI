package com.interviewpilot.notification;

import com.interviewpilot.contest.ContestNotificationService;
import jakarta.transaction.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class NotificationService {

    private final JdbcTemplate jdbc;
    private final ContestNotificationService contestNotificationService;

    public NotificationService(JdbcTemplate jdbc, @Lazy ContestNotificationService contestNotificationService) {
        this.jdbc = jdbc;
        this.contestNotificationService = contestNotificationService;
    }

    public NotificationController.NotificationInboxResponse listInbox(UUID userId) {
        // Catch-up sync ensures users logging in after scheduled reminder times receive due Saturday/Sunday/30m/5m alerts
        try {
            contestNotificationService.syncNotificationsForUser(userId);
        } catch (Exception ignored) {
            // Never block inbox reads if reminder sync encounters a transient issue
        }

        List<NotificationController.NotificationView> items = jdbc.query(
                "SELECT id, category, title, message, href, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
                (rs, idx) -> new NotificationController.NotificationView(
                        rs.getObject("id", UUID.class), rs.getString("category"), rs.getString("title"),
                        rs.getString("message"), rs.getString("href"), rs.getBoolean("is_read"),
                        rs.getTimestamp("created_at").toInstant()
                ),
                userId
        );
        Long unread = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = FALSE", Long.class, userId
        );
        return new NotificationController.NotificationInboxResponse(unread != null ? unread : 0L, items);
    }

    @Transactional
    public void markRead(UUID userId, UUID notificationId) {
        jdbc.update("UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?", notificationId, userId);
    }

    @Transactional
    public int markAllRead(UUID userId) {
        return jdbc.update("UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE", userId);
    }

    public void create(UUID userId, String category, String title, String message, String href) {
        jdbc.update(
                "INSERT INTO notifications (id, user_id, category, title, message, href, is_read, created_at) VALUES (?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, category, title, message, href, false, Timestamp.from(Instant.now())
        );
    }
}
