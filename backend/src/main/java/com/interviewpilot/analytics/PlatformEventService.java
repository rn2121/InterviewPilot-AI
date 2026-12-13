package com.interviewpilot.analytics;

import com.interviewpilot.common.CryptoAndJsonUtils;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Authoritative Server-Side Platform Event Tracking & Retention Service.
 *
 * Security & Reliability Guarantees:
 * - Events are emitted exclusively by trusted backend services (never arbitrary frontend payloads).
 * - Supports idempotent recording via optional UNIQUE `event_key` so retries/webhooks never double-count.
 * - Sanitizes metadata to ensure passwords, JWTs, secrets, MFA codes, or resume text are never stored.
 * - Enforces bounded retention via configurable `analytics.event_retention_days` (default 180 days).
 */
@Service
public class PlatformEventService {

    private static final Logger log = LoggerFactory.getLogger(PlatformEventService.class);
    public static final String RETENTION_SETTING_KEY = "analytics.event_retention_days";
    private static final int DEFAULT_RETENTION_DAYS = 180;
    private static final Set<String> SENSITIVE_KEYS = Set.of(
            "password", "passwordhash", "secret", "token", "accesstoken", "refreshtoken",
            "jwt", "otp", "totp", "mfacode", "recoverycode", "resumetext", "rawtext", "signature"
    );

    private final JdbcTemplate jdbc;
    private final CryptoAndJsonUtils jsonUtils;
    private final AtomicReference<Instant> lastRetentionRunAt = new AtomicReference<>(null);
    private final AtomicReference<String> lastRetentionStatus = new AtomicReference<>("IDLE");

    public PlatformEventService(JdbcTemplate jdbc, CryptoAndJsonUtils jsonUtils) {
        this.jdbc = jdbc;
        this.jsonUtils = jsonUtils;
    }

    /**
     * Records a server-side platform event with optional idempotency key.
     * Safe against duplicate event keys (silently deduplicated) and never crashes caller transactions
     * on non-critical analytics writes.
     */
    public boolean record(
            String eventType,
            UUID userId,
            String entityType,
            String entityId,
            String eventKey,
            Integer amountInr,
            Map<String, Object> metadata
    ) {
        if (eventType == null || eventType.isBlank()) {
            return false;
        }
        String normalizedType = eventType.trim().toUpperCase();
        String cleanKey = (eventKey != null && !eventKey.isBlank()) ? truncate(eventKey.trim(), 160) : null;

        try {
            if (cleanKey != null) {
                Integer exists = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM platform_events WHERE event_key = ?",
                        Integer.class, cleanKey
                );
                if (exists != null && exists > 0) {
                    return false;
                }
            }

            Map<String, Object> safeMeta = sanitizeMetadata(metadata);
            jdbc.update(
                    """
                    INSERT INTO platform_events
                      (id, event_key, event_type, user_id, entity_type, entity_id, source, amount_inr, metadata_json, created_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?)
                    """,
                    UUID.randomUUID(),
                    cleanKey,
                    truncate(normalizedType, 64),
                    userId,
                    truncate(entityType, 64),
                    truncate(entityId, 128),
                    "BACKEND",
                    amountInr,
                    jsonUtils.toJson(safeMeta),
                    Timestamp.from(Instant.now())
            );
            return true;
        } catch (DuplicateKeyException dup) {
            return false;
        } catch (Exception ex) {
            log.warn("[PlatformEventService] Failed to record event {}: {}", normalizedType, ex.getMessage());
            return false;
        }
    }

    public boolean record(String eventType, UUID userId, String entityType, String entityId, Map<String, Object> metadata) {
        return record(eventType, userId, entityType, entityId, null, null, metadata);
    }

    /**
     * Daily bounded retention cleanup to prevent unbounded table growth.
     */
    @Scheduled(cron = "0 30 3 * * *")
    public int enforceRetentionPolicy() {
        int retentionDays = resolveRetentionDays();
        Instant cutoff = Instant.now().minus(retentionDays, ChronoUnit.DAYS);
        try {
            int deleted = jdbc.update(
                    "DELETE FROM platform_events WHERE created_at < ?",
                    Timestamp.from(cutoff)
            );
            lastRetentionRunAt.set(Instant.now());
            lastRetentionStatus.set("OK (deleted=" + deleted + ", retentionDays=" + retentionDays + ")");
            return deleted;
        } catch (Exception ex) {
            lastRetentionRunAt.set(Instant.now());
            lastRetentionStatus.set("ERROR: " + ex.getClass().getSimpleName());
            log.warn("[PlatformEventService] Retention cleanup failed: {}", ex.getMessage());
            return 0;
        }
    }

    public int resolveRetentionDays() {
        try {
            List<String> vals = jdbc.query(
                    "SELECT setting_value FROM platform_settings WHERE setting_key = ?",
                    (rs, n) -> rs.getString("setting_value"),
                    RETENTION_SETTING_KEY
            );
            if (!vals.isEmpty()) {
                int parsed = Integer.parseInt(vals.getFirst().trim());
                return Math.max(30, Math.min(730, parsed));
            }
        } catch (Exception ignored) {
            // Fall back to safe default
        }
        return DEFAULT_RETENTION_DAYS;
    }

    public Map<String, Object> getRetentionJobStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("jobName", "platformEventRetentionCleanup");
        status.put("schedule", "0 30 3 * * * (Daily UTC)");
        status.put("retentionDays", resolveRetentionDays());
        status.put("lastRunAt", lastRetentionRunAt.get());
        status.put("status", lastRetentionStatus.get());
        return status;
    }

    private Map<String, Object> sanitizeMetadata(Map<String, Object> raw) {
        Map<String, Object> safe = new LinkedHashMap<>();
        if (raw == null || raw.isEmpty()) {
            return safe;
        }
        for (Map.Entry<String, Object> entry : raw.entrySet()) {
            if (entry.getKey() == null || entry.getValue() == null) continue;
            String keyLower = entry.getKey().toLowerCase().replaceAll("[^a-z0-9]", "");
            if (SENSITIVE_KEYS.stream().anyMatch(keyLower::contains)) {
                continue;
            }
            Object val = entry.getValue();
            if (val instanceof String s) {
                safe.put(entry.getKey(), truncate(s, 200));
            } else if (val instanceof Number || val instanceof Boolean) {
                safe.put(entry.getKey(), val);
            } else {
                safe.put(entry.getKey(), truncate(String.valueOf(val), 200));
            }
        }
        return safe;
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }
}
