package com.interviewpilot.admin;

import com.interviewpilot.common.CryptoAndJsonUtils;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class AuditLogService {

    private final JdbcTemplate jdbc;
    private final CryptoAndJsonUtils jsonUtils;

    public AuditLogService(JdbcTemplate jdbc, CryptoAndJsonUtils jsonUtils) {
        this.jdbc = jdbc;
        this.jsonUtils = jsonUtils;
    }

    public void record(UUID actorUserId, String action, String targetType, String targetId, String ipAddress,
            Map<String, Object> details) {
        jdbc.update(
                """
                        INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, ip_address, correlation_id, details_json, created_at)
                        VALUES (?,?,?,?,?,?,?,?,?)
                        """,
                UUID.randomUUID(), actorUserId, action, targetType, targetId,
                ipAddress, CryptoAndJsonUtils.correlationId(),
                details != null ? jsonUtils.toJson(details) : null,
                Timestamp.from(Instant.now()));
    }
}
