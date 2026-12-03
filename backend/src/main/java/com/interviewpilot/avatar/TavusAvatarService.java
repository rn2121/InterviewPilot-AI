package com.interviewpilot.avatar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import jakarta.transaction.Transactional;
import jakarta.validation.constraints.NotBlank;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Spring Boot Tavus CVI (Phoenix-3 + Daily WebRTC) Session & Signed Webhook Broker.
 *
 * Security & Integrity Guarantees:
 * - Never exposes `TAVUS_API_KEY` to clients; returns only short-lived `conversationUrl`.
 * - Enforces `properties.enable_recording = false` for candidate privacy.
 * - Reuses active session per interview (prevents duplicate Tavus room compute).
 * - Returns honest 503 `AVATAR_PROVIDER_NOT_CONFIGURED` when Tavus credentials are unset.
 */
@Service
public class TavusAvatarService {

    private static final Set<String> ALLOWED_EVENTS = Set.of(
            "system.replica_joined", "system.shutdown",
            "conversation.started_speaking", "conversation.stopped_speaking",
            "conversation.replica.started_speaking", "conversation.replica.stopped_speaking",
            "conversation.utterance", "conversation.perception_analysis", "application.transcription_ready"
    );

    public record AvatarSessionRequest(
            @NotBlank String avatarGender,
            @NotBlank String personaName,
            String personaAvatarId,
            String language
    ) {}

    private final JdbcTemplate jdbc;
    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public TavusAvatarService(JdbcTemplate jdbc, AppProperties properties, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    }

    @Transactional
    public Map<String, Object> createOrReuseSession(UUID userId, String interviewKey, AvatarSessionRequest req) {
        UUID interviewId = resolveOrVerifyInterview(userId, interviewKey, req);
        String gender = "male".equalsIgnoreCase(req.avatarGender()) ? "male" : "female";

        // Reuse existing active session for this interview
        List<Map<String, Object>> active = jdbc.queryForList(
                "SELECT * FROM interview_sessions WHERE interview_id = ? AND status = 'ACTIVE' ORDER BY created_at DESC",
                interviewId
        );
        if (!active.isEmpty()) {
            Map<String, Object> row = active.getFirst();
            return formatGrant(interviewKey, row, true);
        }

        List<String> missing = missingTavusVars(gender);
        if (!missing.isEmpty()) {
            throw new ApiException(
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
                    ErrorCode.INVALID_REQUEST,
                    "Real-time digital human provider (Tavus CVI) is not configured. Missing: " + String.join(", ", missing)
            );
        }

        String replicaId = "male".equals(gender)
                ? properties.getAvatar().getTavusMaleReplicaId()
                : properties.getAvatar().getTavusFemaleReplicaId();
        String personaId = "male".equals(gender)
                ? properties.getAvatar().getTavusMalePersonaId()
                : properties.getAvatar().getTavusFemalePersonaId();

        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("replica_id", replicaId);
            body.put("persona_id", personaId);
            body.put("conversation_name", "InterviewPilot-" + interviewKey);
            body.put("custom_greeting", "");
            body.put("properties", Map.of(
                    "enable_recording", false,
                    "enable_closed_captions", false,
                    "max_call_duration", 3600
            ));
            if (properties.getAvatar().getTavusWebhookCallbackUrl() != null
                    && !properties.getAvatar().getTavusWebhookCallbackUrl().isBlank()) {
                body.put("callback_url", properties.getAvatar().getTavusWebhookCallbackUrl()
                        .replace(":interviewId", interviewKey));
            }

            HttpRequest httpReq = HttpRequest.newBuilder(
                            URI.create(properties.getAvatar().getTavusApiBaseUrl().replaceAll("/+$", "") + "/conversations"))
                    .timeout(Duration.ofSeconds(12))
                    .header("Content-Type", "application/json")
                    .header("x-api-key", properties.getAvatar().getTavusApiKey().trim())
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();

            HttpResponse<String> resp = httpClient.send(httpReq, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR, "Tavus conversation creation failed");
            }

            JsonNode json = objectMapper.readTree(resp.body());
            String convId = json.path("conversation_id").asText("");
            String convUrl = json.path("conversation_url").asText("");
            if (convId.isBlank() || convUrl.isBlank()) {
                throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR, "Incomplete Tavus conversation response");
            }

            UUID sessionId = UUID.randomUUID();
            jdbc.update("""
                    INSERT INTO interview_sessions
                    (id, interview_id, user_id, avatar_provider, provider_conversation_id, conversation_url, avatar_replica_id, avatar_persona_id, status)
                    VALUES (?,?,?, 'tavus_cvi_webrtc', ?,?,?,?, 'ACTIVE')
                    """,
                    sessionId, interviewId, userId, convId, convUrl, replicaId, personaId
            );

            List<Map<String, Object>> saved = jdbc.queryForList("SELECT * FROM interview_sessions WHERE id = ?", sessionId);
            return formatGrant(interviewKey, saved.getFirst(), false);
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR, "Unable to connect to Tavus CVI API");
        }
    }

    public Map<String, Object> getSessionStatus(UUID userId, String sessionIdStr) {
        UUID sid = UUID.fromString(sessionIdStr);
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM interview_sessions WHERE id = ?", sid);
        if (rows.isEmpty()) throw ApiException.notFound("Avatar session not found");
        Map<String, Object> row = rows.getFirst();
        UUID owner = row.get("user_id") instanceof UUID u ? u : UUID.fromString(String.valueOf(row.get("user_id")));
        if (!owner.equals(userId)) {
            throw ApiException.forbidden("You do not own this avatar session");
        }
        return row;
    }

    @Transactional
    public Map<String, Object> terminateSession(UUID userId, String sessionIdStr) {
        Map<String, Object> row = getSessionStatus(userId, sessionIdStr);
        UUID sid = (UUID) row.get("id");
        String convId = (String) row.get("provider_conversation_id");

        if (convId != null && !convId.isBlank()
                && properties.getAvatar().getTavusApiKey() != null
                && !properties.getAvatar().getTavusApiKey().isBlank()) {
            try {
                HttpRequest endReq = HttpRequest.newBuilder(
                                URI.create(properties.getAvatar().getTavusApiBaseUrl().replaceAll("/+$", "") + "/conversations/" + convId + "/end"))
                        .timeout(Duration.ofSeconds(6))
                        .header("x-api-key", properties.getAvatar().getTavusApiKey().trim())
                        .POST(HttpRequest.BodyPublishers.noBody())
                        .build();
                httpClient.send(endReq, HttpResponse.BodyHandlers.discarding());
            } catch (Exception ignored) {}
        }

        jdbc.update("UPDATE interview_sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ?", sid);
        return Map.of("deleted", true, "sessionId", sid);
    }

    @Transactional
    public Map<String, Object> handleWebhookEvent(String interviewKey, String rawBody, String signatureHeader) {
        String secret = properties.getAvatar().getTavusWebhookSecret();
        if (secret == null || secret.isBlank()) {
            throw ApiException.serviceUnavailable(ErrorCode.INVALID_REQUEST, "Tavus webhook secret is not configured");
        }
        if (signatureHeader == null || signatureHeader.isBlank()) {
            throw ApiException.unauthorized(ErrorCode.ACCESS_DENIED, "Missing Tavus webhook signature");
        }
        String cleanSig = signatureHeader.trim().replaceFirst("(?i)^sha256=", "");
        String expected = CryptoAndJsonUtils.hmacSha256Hex(rawBody, secret.trim());
        if (!CryptoAndJsonUtils.constantTimeEquals(expected, cleanSig)) {
            throw ApiException.unauthorized(ErrorCode.ACCESS_DENIED, "Invalid Tavus webhook HMAC signature");
        }

        try {
            JsonNode node = objectMapper.readTree(rawBody);
            String evtType = node.path("event_type").asText("");
            String convId = node.path("conversation_id").asText("");
            if (!ALLOWED_EVENTS.contains(evtType) || convId.isBlank()) {
                throw ApiException.badRequest("Unsupported or malformed Tavus webhook event");
            }

            List<Map<String, Object>> sessions = jdbc.queryForList(
                    "SELECT id, interview_id FROM interview_sessions WHERE provider_conversation_id = ?", convId);
            if (!sessions.isEmpty()) {
                UUID sid = (UUID) sessions.getFirst().get("id");
                UUID iid = (UUID) sessions.getFirst().get("interview_id");
                jdbc.update("INSERT INTO interview_events (id, interview_id, session_id, event_source, event_type, payload_json) VALUES (?,?,?, 'TAVUS', ?,?)",
                        UUID.randomUUID(), iid, sid, evtType, rawBody);
                if ("system.shutdown".equals(evtType)) {
                    jdbc.update("UPDATE interview_sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ?", sid);
                }
            }
            return Map.of("accepted", true, "eventType", evtType, "interviewId", interviewKey);
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.badRequest("Malformed Tavus webhook JSON");
        }
    }

    /**
     * Strictly requires an actual persisted `interviews` UUID owned by the authenticated user.
     * Never creates synthetic/unlinked interview shell rows for arbitrary room IDs.
     */
    private UUID resolveOrVerifyInterview(UUID userId, String interviewKey, AvatarSessionRequest req) {
        UUID parsed;
        try {
            parsed = UUID.fromString(interviewKey);
        } catch (IllegalArgumentException ex) {
            throw ApiException.badRequest("Avatar sessions require a valid persisted interview UUID.");
        }
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT user_id FROM interviews WHERE id = ?", parsed);
        if (rows.isEmpty()) {
            throw ApiException.notFound("Interview session not found: " + interviewKey);
        }
        UUID owner = rows.getFirst().get("user_id") instanceof UUID u
                ? u
                : UUID.fromString(String.valueOf(rows.getFirst().get("user_id")));
        if (!owner.equals(userId)) {
            throw ApiException.forbidden("Interview belongs to another user");
        }
        return parsed;
    }

    private List<String> missingTavusVars(String gender) {
        List<String> m = new ArrayList<>();
        if (properties.getAvatar().getTavusApiKey() == null || properties.getAvatar().getTavusApiKey().isBlank()) {
            m.add("TAVUS_API_KEY");
        }
        if ("male".equals(gender)) {
            if (isBlank(properties.getAvatar().getTavusMaleReplicaId())) m.add("TAVUS_MALE_REPLICA_ID");
            if (isBlank(properties.getAvatar().getTavusMalePersonaId())) m.add("TAVUS_MALE_PERSONA_ID");
        } else {
            if (isBlank(properties.getAvatar().getTavusFemaleReplicaId())) m.add("TAVUS_FEMALE_REPLICA_ID");
            if (isBlank(properties.getAvatar().getTavusFemalePersonaId())) m.add("TAVUS_FEMALE_PERSONA_ID");
        }
        return m;
    }

    private boolean isBlank(String s) { return s == null || s.isBlank(); }

    private Map<String, Object> formatGrant(String interviewKey, Map<String, Object> row, boolean reused) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("provider", "tavus_cvi_webrtc");
        out.put("interviewId", interviewKey);
        out.put("sessionId", row.get("id"));
        out.put("providerConversationId", row.get("provider_conversation_id"));
        out.put("conversationUrl", row.get("conversation_url"));
        out.put("avatarId", row.get("avatar_replica_id"));
        out.put("personaId", row.get("avatar_persona_id"));
        out.put("expiresAt", Instant.now().plus(1, ChronoUnit.HOURS).toString());
        out.put("reused", reused);
        return out;
    }
}
