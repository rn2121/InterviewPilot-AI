package com.interviewpilot.avatar;

import com.interviewpilot.avatar.TavusAvatarService.AvatarSessionRequest;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
public class AvatarController {

    private final TavusAvatarService avatarService;
    private final AppProperties properties;

    public AvatarController(TavusAvatarService avatarService, AppProperties properties) {
        this.avatarService = avatarService;
        this.properties = properties;
    }

    @GetMapping("/api/health")
    public ResponseEntity<Map<String, Object>> health() {
        boolean configured = properties.getAvatar().getTavusApiKey() != null
                && !properties.getAvatar().getTavusApiKey().isBlank();
        return ResponseEntity.ok(Map.of(
                "status", "ok",
                "provider", "tavus_cvi_webrtc",
                "tavusConfigured", configured
        ));
    }

    @PostMapping({"/api/v1/interviews/{interviewId}/avatar/session", "/api/interviews/{interviewId}/avatar/session"})
    public ResponseEntity<Map<String, Object>> createSession(
            @PathVariable String interviewId,
            @Valid @RequestBody AvatarSessionRequest req
    ) {
        Map<String, Object> grant = avatarService.createOrReuseSession(SecurityUtils.currentUserId(), interviewId, req);
        boolean reused = Boolean.TRUE.equals(grant.get("reused"));
        return ResponseEntity.status(reused ? HttpStatus.OK : HttpStatus.CREATED).body(grant);
    }

    @GetMapping({"/api/v1/interviews/{interviewId}/avatar/session/{sessionId}", "/api/interviews/{interviewId}/avatar/session/{sessionId}"})
    public ResponseEntity<Map<String, Object>> getSession(
            @PathVariable String interviewId,
            @PathVariable String sessionId
    ) {
        return ResponseEntity.ok(avatarService.getSessionStatus(SecurityUtils.currentUserId(), sessionId));
    }

    @DeleteMapping({"/api/v1/interviews/{interviewId}/avatar/session/{sessionId}", "/api/interviews/{interviewId}/avatar/session/{sessionId}"})
    public ResponseEntity<Map<String, Object>> deleteSession(
            @PathVariable String interviewId,
            @PathVariable String sessionId
    ) {
        return ResponseEntity.ok(avatarService.terminateSession(SecurityUtils.currentUserId(), sessionId));
    }

    @PostMapping({"/api/v1/interviews/{interviewId}/avatar/events", "/api/interviews/{interviewId}/avatar/events"})
    public ResponseEntity<Map<String, Object>> webhook(
            @PathVariable String interviewId,
            @RequestBody String rawPayload,
            @RequestHeader(value = "X-Tavus-Signature", required = false) String sigHeader
    ) {
        return ResponseEntity.accepted().body(avatarService.handleWebhookEvent(interviewId, rawPayload, sigHeader));
    }
}
