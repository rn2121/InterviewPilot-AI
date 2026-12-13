package com.interviewpilot.security;

import jakarta.annotation.PostConstruct;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Database-backed Role-Based Access Control (RBAC) & Permission Resolution Service.
 *
 * Security Invariants:
 * - Never trusts role/permission claims solely from frontend state.
 * - Resolves live user status, roles, and granular permissions from PostgreSQL so
 *   account suspensions and role revocations take effect IMMEDIATELY.
 * - Idempotently seeds canonical roles (USER, ADMIN, CONTENT_MANAGER, SUPPORT) and
 *   granular permission mappings without ever modifying existing user assignments.
 */
@Service
public class RbacService {

    private static final Logger log = LoggerFactory.getLogger(RbacService.class);

    public record PermissionDef(String id, String category, String description) {}

    public record UserSecuritySnapshot(
            UUID userId,
            String status,
            Set<String> roles,
            Set<String> permissions
    ) {
        public boolean isActive() {
            return "ACTIVE".equalsIgnoreCase(status);
        }
    }

    public static final List<PermissionDef> CANONICAL_PERMISSIONS = List.of(
            new PermissionDef("USER_READ", "USERS", "View registered users, profiles, and learning summaries"),
            new PermissionDef("USER_UPDATE", "USERS", "Update user metadata and credits"),
            new PermissionDef("USER_SUSPEND", "USERS", "Suspend or reactivate user accounts"),
            new PermissionDef("USER_DELETE", "USERS", "Execute authorized user deletion/anonymization workflows"),
            new PermissionDef("CONTENT_CREATE", "CONTENT", "Create aptitude, core subject, DSA, roadmap, and template items"),
            new PermissionDef("CONTENT_UPDATE", "CONTENT", "Edit existing educational content and metadata"),
            new PermissionDef("CONTENT_PUBLISH", "CONTENT", "Publish, unpublish, or archive platform content"),
            new PermissionDef("CONTEST_CREATE", "CONTESTS", "Create and schedule weekly coding contests"),
            new PermissionDef("CONTEST_UPDATE", "CONTESTS", "Modify, publish, or cancel contests and review standings"),
            new PermissionDef("PAYMENT_READ", "BILLING", "View payment transactions, subscriptions, and invoices"),
            new PermissionDef("PAYMENT_MANAGE", "BILLING", "Manage plans, pricing, and authorized refund workflows"),
            new PermissionDef("COUPON_MANAGE", "BILLING", "Create, edit, enable, and disable promotional coupons"),
            new PermissionDef("SUPPORT_MANAGE", "SUPPORT", "View, assign, add internal notes, and resolve support tickets"),
            new PermissionDef("REPORT_READ", "ANALYTICS", "View platform overview, analytics reports, and CSV exports"),
            new PermissionDef("ADMIN_MANAGE", "SECURITY", "Manage roles, permissions, and staff administrator accounts"),
            new PermissionDef("AUDIT_READ", "SECURITY", "Inspect immutable administrative audit logs"),
            new PermissionDef("SETTINGS_MANAGE", "SYSTEM", "Manage platform configuration settings and admin alerts")
    );

    private static final Map<String, List<String>> DEFAULT_ROLE_PERMISSIONS = buildDefaultRoleMappings();

    private static Map<String, List<String>> buildDefaultRoleMappings() {
        Map<String, List<String>> m = new LinkedHashMap<>();
        m.put("USER", List.of());
        m.put("ADMIN", CANONICAL_PERMISSIONS.stream().map(PermissionDef::id).toList());
        m.put("CONTENT_MANAGER", List.of(
                "CONTENT_CREATE", "CONTENT_UPDATE", "CONTENT_PUBLISH",
                "CONTEST_CREATE", "CONTEST_UPDATE", "REPORT_READ"
        ));
        m.put("SUPPORT", List.of(
                "USER_READ", "USER_SUSPEND", "SUPPORT_MANAGE", "REPORT_READ"
        ));
        return m;
    }

    private final JdbcTemplate jdbc;

    public RbacService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostConstruct
    public void ensureRbacCatalogSeeded() {
        try {
            // 1. Ensure SUPPORT role exists alongside existing USER / ADMIN / CONTENT_MANAGER
            ensureRole("USER", "Standard registered learner (Student or Working Professional)");
            ensureRole("ADMIN", "Full authorized platform administrator");
            ensureRole("CONTENT_MANAGER", "Educational content, question bank, roadmap, and contest manager");
            ensureRole("SUPPORT", "User support desk and limited account operations specialist");

            // 2. Seed all canonical permissions idempotently
            Instant now = Instant.now();
            for (PermissionDef p : CANONICAL_PERMISSIONS) {
                Integer exists = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM permissions WHERE id = ?", Integer.class, p.id());
                if (exists == null || exists == 0) {
                    jdbc.update(
                            "INSERT INTO permissions (id, name, category, description, created_at) VALUES (?,?,?,?,?)",
                            p.id(), p.id(), p.category(), p.description(), Timestamp.from(now));
                }
            }

            // 3. Seed default role -> permission mappings idempotently
            for (Map.Entry<String, List<String>> entry : DEFAULT_ROLE_PERMISSIONS.entrySet()) {
                List<UUID> roleIds = jdbc.query(
                        "SELECT id FROM roles WHERE name = ?",
                        (rs, n) -> UUID.fromString(rs.getString("id")),
                        entry.getKey());
                if (roleIds.isEmpty()) continue;
                UUID roleId = roleIds.getFirst();
                for (String permId : entry.getValue()) {
                    Integer mapped = jdbc.queryForObject(
                            "SELECT COUNT(*) FROM role_permissions WHERE role_id = ? AND permission_id = ?",
                            Integer.class, roleId, permId);
                    if (mapped == null || mapped == 0) {
                        jdbc.update(
                                "INSERT INTO role_permissions (role_id, permission_id, assigned_at) VALUES (?,?,?)",
                                roleId, permId, Timestamp.from(now));
                    }
                }
            }

            // 4. Seed safe non-secret default platform settings
            seedSettingIfMissing("platform.maintenance_mode", "false", "SYSTEM",
                    "When true, displays a maintenance notice banner to learners.");
            seedSettingIfMissing("auth.admin_mfa_required", "false", "SECURITY",
                    "Enforce MFA verification for privileged administrator logins once TOTP/MFA provider is configured.");
            seedSettingIfMissing("contests.saturday_time_ist", "19:00", "CONTESTS",
                    "Fixed Saturday Weekly Contest start time in Asia/Kolkata (IST).");
            seedSettingIfMissing("contests.sunday_time_ist", "10:00", "CONTESTS",
                    "Fixed Sunday Weekly Contest start time in Asia/Kolkata (IST).");
            seedSettingIfMissing("support.auto_ack_enabled", "true", "SUPPORT",
                    "Automatically notify administrators when a new user support ticket arrives.");
            seedSettingIfMissing("analytics.event_retention_days", "180", "ANALYTICS",
                    "Number of days to retain granular platform_events rows before automated daily cleanup.");
        } catch (Exception ex) {
            log.warn("[RbacService] Deferred RBAC seed check: {}", ex.getMessage());
        }
    }

    /**
     * Resolves live user status, roles, and granular permissions from the database.
     * Used on authenticated requests so account suspension and role changes apply immediately.
     */
    public UserSecuritySnapshot resolveUserSecurity(UUID userId) {
        List<String> statuses = jdbc.query(
                "SELECT status FROM users WHERE id = ?",
                (rs, n) -> rs.getString("status"),
                userId);
        if (statuses.isEmpty()) {
            return null;
        }
        String status = statuses.getFirst();

        Set<String> roles = new LinkedHashSet<>(jdbc.query(
                """
                SELECT r.name
                FROM roles r
                JOIN user_roles ur ON ur.role_id = r.id
                WHERE ur.user_id = ?
                """,
                (rs, n) -> rs.getString("name"),
                userId));

        Set<String> permissions = new LinkedHashSet<>(jdbc.query(
                """
                SELECT DISTINCT rp.permission_id
                FROM role_permissions rp
                JOIN user_roles ur ON ur.role_id = rp.role_id
                WHERE ur.user_id = ?
                """,
                (rs, n) -> rs.getString("permission_id"),
                userId));

        return new UserSecuritySnapshot(userId, status, Set.copyOf(roles), Set.copyOf(permissions));
    }

    /**
     * Authoritatively computes which portals an authenticated account may access based on
     * database-verified roles and permissions (never email comparisons or frontend claims).
     * - Full Admins / Super Admins (with ADMIN_MANAGE): ["CUSTOMER", "ADMIN"]
     * - Operational Staff (CONTENT_MANAGER / SUPPORT): ["ADMIN"]
     * - Normal Customers (USER): ["CUSTOMER"]
     */
    public List<String> resolveAvailablePortals(Set<String> roles, Set<String> permissions) {
        if (roles == null || roles.isEmpty()) {
            return List.of("CUSTOMER");
        }
        boolean isFounderOrFullAdmin = roles.contains("SUPER_ADMIN")
                || (roles.contains("ADMIN") && (permissions == null || permissions.isEmpty() || permissions.contains("ADMIN_MANAGE")));
        if (isFounderOrFullAdmin) {
            return List.of("CUSTOMER", "ADMIN");
        }
        if (roles.contains("CONTENT_MANAGER") || roles.contains("SUPPORT")) {
            return List.of("ADMIN");
        }
        return List.of("CUSTOMER");
    }

    private void ensureRole(String name, String description) {
        Integer exists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM roles WHERE name = ?", Integer.class, name);
        if (exists == null || exists == 0) {
            jdbc.update(
                    "INSERT INTO roles (id, name, description, created_at) VALUES (?,?,?,?)",
                    UUID.randomUUID(), name, description, Timestamp.from(Instant.now()));
        }
    }

    private void seedSettingIfMissing(String key, String value, String category, String description) {
        Integer exists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM platform_settings WHERE setting_key = ?", Integer.class, key);
        if (exists == null || exists == 0) {
            jdbc.update(
                    "INSERT INTO platform_settings (setting_key, setting_value, category, description, updated_at) VALUES (?,?,?,?,?)",
                    key, value, category, description, Timestamp.from(Instant.now()));
        }
    }
}
