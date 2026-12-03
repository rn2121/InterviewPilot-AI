package com.interviewpilot.notification;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {

    public record NotificationView(
            UUID id,
            String category,
            String title,
            String message,
            String href,
            boolean read,
            Instant createdAt
    ) {}

    public record NotificationInboxResponse(
            long unreadCount,
            List<NotificationView> items
    ) {}

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<NotificationInboxResponse>> list() {
        return ResponseEntity.ok(ApiResponse.ok(
                notificationService.listInbox(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/{notificationId}/read")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markRead(@PathVariable UUID notificationId) {
        notificationService.markRead(SecurityUtils.currentUserId(), notificationId);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("read", true, "id", notificationId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/read-all")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markAllRead() {
        int updated = notificationService.markAllRead(SecurityUtils.currentUserId());
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("updated", updated),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
