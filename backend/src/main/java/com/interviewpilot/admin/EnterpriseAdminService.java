package com.interviewpilot.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.admin.EnterpriseAdminDtos.*;
import com.interviewpilot.assistant.AiProviderClient;
import com.interviewpilot.assistant.AiProviderClient.AiConfigDiagnostics;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.security.RbacService;
import com.interviewpilot.security.RbacService.UserSecuritySnapshot;
import com.interviewpilot.user.RoleEntity;
import com.interviewpilot.user.RoleRepository;
import com.interviewpilot.user.UserEntity;
import com.interviewpilot.user.UserPreferencesEntity;
import com.interviewpilot.user.UserPreferencesRepository;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import com.interviewpilot.user.UserRepository;
import jakarta.transaction.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * Enterprise Administration Service covering Dashboard Analytics, User & Staff Management,
 * RBAC Role/Permission Administration, Content Lifecycle, Contest Administration,
 * Billing/Coupons oversight, Support Desk, Immutable Audit Logs, Notifications, and Platform Settings.
 */
@Service
public class EnterpriseAdminService {

    private final JdbcTemplate jdbc;
    private final UserRepository userRepository;
    private final UserProfileRepository profileRepository;
    private final UserPreferencesRepository preferencesRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;
    private final RbacService rbacService;
    private final AuditLogService auditLogService;
    private final AdminBootstrapRunner bootstrapRunner;
    private final AiProviderClient aiClient;
    private final AppProperties properties;
    private final ObjectMapper objectMapper;

    public EnterpriseAdminService(
            JdbcTemplate jdbc,
            UserRepository userRepository,
            UserProfileRepository profileRepository,
            UserPreferencesRepository preferencesRepository,
            RoleRepository roleRepository,
            PasswordEncoder passwordEncoder,
            RbacService rbacService,
            AuditLogService auditLogService,
            AdminBootstrapRunner bootstrapRunner,
            AiProviderClient aiClient,
            AppProperties properties,
            ObjectMapper objectMapper
    ) {
        this.jdbc = jdbc;
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.preferencesRepository = preferencesRepository;
        this.roleRepository = roleRepository;
        this.passwordEncoder = passwordEncoder;
        this.rbacService = rbacService;
        this.auditLogService = auditLogService;
        this.bootstrapRunner = bootstrapRunner;
        this.aiClient = aiClient;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    // =========================================================================
    // 1. Admin Dashboard & Analytics (100% Real DB Aggregations)
    // =========================================================================

    public AdminDashboardResponse getDashboard(String range, String fromIso, String toIso) {
        DateWindow window = resolveWindow(range, fromIso, toIso);
        Timestamp fromTs = Timestamp.from(window.from());
        Timestamp toTs = Timestamp.from(window.to());
        Timestamp dayAgo = Timestamp.from(Instant.now().minus(1, ChronoUnit.DAYS));
        Timestamp monthAgo = Timestamp.from(Instant.now().minus(30, ChronoUnit.DAYS));

        PlatformOverviewStats platform = new PlatformOverviewStats(
                count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED'"),
                count("SELECT COUNT(*) FROM users WHERE status = 'ACTIVE'"),
                count("SELECT COUNT(*) FROM users WHERE created_at >= ? AND created_at <= ?", fromTs, toTs),
                count("SELECT COUNT(*) FROM users WHERE status IN ('SUSPENDED', 'LOCKED')"),
                count("SELECT COUNT(*) FROM user_profiles WHERE LOWER(COALESCE(profile_type,'')) LIKE '%student%'"),
                count("SELECT COUNT(*) FROM user_profiles WHERE LOWER(COALESCE(profile_type,'')) LIKE '%professional%'"),
                count("SELECT COUNT(*) FROM users WHERE last_login_at >= ?", dayAgo),
                count("SELECT COUNT(*) FROM users WHERE last_login_at >= ?", monthAgo)
        );

        RevenueOverviewStats revenue = new RevenueOverviewStats(
                sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'SUCCESS'"),
                sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'SUCCESS' AND created_at >= ? AND created_at <= ?", fromTs, toTs),
                count("SELECT COUNT(*) FROM payments WHERE status = 'SUCCESS' AND created_at >= ? AND created_at <= ?", fromTs, toTs),
                count("SELECT COUNT(*) FROM payments WHERE status = 'FAILED' AND created_at >= ? AND created_at <= ?", fromTs, toTs),
                count("SELECT COUNT(*) FROM subscriptions WHERE status IN ('ACTIVE', 'GRACE_PERIOD')"),
                count("SELECT COUNT(*) FROM subscriptions WHERE status IN ('EXPIRED', 'CANCELLED')"),
                count("SELECT COUNT(*) FROM payments WHERE status = 'REFUNDED'"),
                sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'REFUNDED'")
        );

        List<PopularTopicItem> popularSubjects = jdbc.query(
                """
                SELECT COALESCE(module_key, 'GENERAL') AS topic, COUNT(*) AS cnt
                FROM user_topic_learning_progress
                GROUP BY module_key
                ORDER BY cnt DESC
                LIMIT 6
                """,
                (rs, n) -> new PopularTopicItem(rs.getString("topic"), rs.getLong("cnt"))
        );

        LearningAnalyticsStats learning = new LearningAnalyticsStats(
                count("SELECT COUNT(*) FROM dsa_submissions"),
                count("SELECT COUNT(*) FROM dsa_submissions WHERE status = 'Accepted'"),
                count("SELECT COUNT(*) FROM aptitude_attempts"),
                count("SELECT COUNT(*) FROM interviews WHERE status = 'COMPLETED'"),
                count("SELECT COUNT(*) FROM resume_analyses"),
                count("SELECT COUNT(*) FROM contest_registrations"),
                popularSubjects
        );

        AiConfigDiagnostics aiDiag = aiClient.validateConfiguration();
        List<Map<String, Object>> recentEvents = jdbc.queryForList(
                """
                SELECT a.id, a.action, a.target_type, a.target_id, a.created_at,
                       COALESCE(u.email, 'system') AS actor_email
                FROM audit_logs a
                LEFT JOIN users u ON u.id = a.actor_user_id
                ORDER BY a.created_at DESC
                LIMIT 8
                """
        );

        PlatformHealthStats health = new PlatformHealthStats(
                "UP",
                true,
                aiDiag.liveAiConfigured(),
                aiDiag.activeProvider(),
                aiDiag.activeModel(),
                properties.getStorage().getProvider(),
                properties.getPayment().getProvider(),
                bootstrapRunner.isBootstrapCompleted(),
                count("SELECT COUNT(*) FROM admin_notifications WHERE read_flag = FALSE"),
                recentEvents
        );

        return new AdminDashboardResponse(window.label(), window.from(), window.to(), platform, revenue, learning, health);
    }

    public AdminAnalyticsReportView getAnalyticsReport(String range, String fromIso, String toIso) {
        AdminDashboardResponse dash = getDashboard(range, fromIso, toIso);
        DateWindow window = resolveWindow(range, fromIso, toIso);

        // Compute registration & revenue trend buckets cleanly in Java (PG + H2 compatible)
        List<Instant> regInstants = jdbc.query(
                "SELECT created_at FROM users WHERE created_at >= ? AND created_at <= ?",
                (rs, n) -> rs.getTimestamp("created_at").toInstant(),
                Timestamp.from(window.from()), Timestamp.from(window.to())
        );
        Map<String, Long> regByDay = new LinkedHashMap<>();
        for (Instant i : regInstants) {
            String day = LocalDate.ofInstant(i, ZoneOffset.UTC).toString();
            regByDay.merge(day, 1L, Long::sum);
        }
        List<TimeBucketMetric> regTrend = regByDay.entrySet().stream()
                .map(e -> new TimeBucketMetric(e.getKey(), e.getValue(), 0L))
                .toList();

        List<Map<String, Object>> payRows = jdbc.queryForList(
                "SELECT created_at, final_amount_inr AS amount_inr FROM payments WHERE status = 'SUCCESS' AND created_at >= ? AND created_at <= ?",
                Timestamp.from(window.from()), Timestamp.from(window.to())
        );
        Map<String, long[]> payByDay = new LinkedHashMap<>();
        for (Map<String, Object> r : payRows) {
            Instant i = toInstant(r.get("created_at"));
            String day = LocalDate.ofInstant(i, ZoneOffset.UTC).toString();
            long amt = ((Number) r.get("amount_inr")).longValue();
            payByDay.computeIfAbsent(day, k -> new long[2]);
            payByDay.get(day)[0] += 1;
            payByDay.get(day)[1] += amt;
        }
        List<TimeBucketMetric> revTrend = payByDay.entrySet().stream()
                .map(e -> new TimeBucketMetric(e.getKey(), e.getValue()[0], e.getValue()[1]))
                .toList();

        List<Map<String, Object>> couponPerf = jdbc.queryForList(
                """
                SELECT code, discount_type, discount_value, current_redemptions AS redeemed_count, max_redemptions, active, expires_at
                FROM coupons
                ORDER BY current_redemptions DESC, code ASC
                LIMIT 25
                """
        );

        return new AdminAnalyticsReportView(
                dash.range(), dash.from(), dash.to(),
                dash.platformOverview(), dash.revenueOverview(), dash.learningAnalytics(),
                regTrend, revTrend, couponPerf
        );
    }

    public String exportAnalyticsCsv(String range, String fromIso, String toIso) {
        AdminAnalyticsReportView report = getAnalyticsReport(range, fromIso, toIso);
        StringBuilder sb = new StringBuilder();
        sb.append("section,metric,value\n");
        sb.append("users,total_registered,").append(report.users().totalRegisteredUsers()).append('\n');
        sb.append("users,active,").append(report.users().activeUsers()).append('\n');
        sb.append("users,new_in_range,").append(report.users().newRegistrations()).append('\n');
        sb.append("users,suspended,").append(report.users().suspendedAccounts()).append('\n');
        sb.append("users,college_students,").append(report.users().collegeStudents()).append('\n');
        sb.append("users,working_professionals,").append(report.users().workingProfessionals()).append('\n');
        sb.append("revenue,total_revenue_inr,").append(report.revenue().totalRevenueInr()).append('\n');
        sb.append("revenue,period_revenue_inr,").append(report.revenue().periodRevenueInr()).append('\n');
        sb.append("revenue,successful_transactions,").append(report.revenue().successfulTransactions()).append('\n');
        sb.append("revenue,failed_transactions,").append(report.revenue().failedTransactions()).append('\n');
        sb.append("revenue,active_subscriptions,").append(report.revenue().activeSubscriptions()).append('\n');
        sb.append("learning,dsa_attempts,").append(report.learning().totalDsaAttempts()).append('\n');
        sb.append("learning,dsa_solved,").append(report.learning().problemsSolved()).append('\n');
        sb.append("learning,aptitude_attempts,").append(report.learning().aptitudeAttempts()).append('\n');
        sb.append("learning,mock_interviews_completed,").append(report.learning().mockInterviewsCompleted()).append('\n');
        sb.append("learning,resume_analyses,").append(report.learning().resumeAnalyses()).append('\n');
        sb.append("learning,contest_participations,").append(report.learning().contestParticipations()).append('\n');
        return sb.toString();
    }

    // =========================================================================
    // 2. Server-Side Filtered User Management & Detail View
    // =========================================================================

    public PageResponse<AdminUserRow> searchUsers(
            String q, String role, String userType, String status, String subscription, int page, int size
    ) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));

        List<UserEntity> all = userRepository.findAll();
        String query = q != null ? q.trim().toLowerCase(Locale.ROOT) : "";
        String normRole = role != null ? role.trim().toUpperCase(Locale.ROOT) : "";
        String normType = userType != null ? userType.trim().toLowerCase(Locale.ROOT) : "";
        String normStatus = status != null ? status.trim().toUpperCase(Locale.ROOT) : "";
        String normSub = subscription != null ? subscription.trim().toUpperCase(Locale.ROOT) : "";

        Map<UUID, UserProfileEntity> profiles = profileRepository.findAll().stream()
                .collect(Collectors.toMap(UserProfileEntity::getUserId, p -> p, (a, b) -> a));

        Map<UUID, String> activePlanByUser = new LinkedHashMap<>();
        jdbc.query(
                """
                SELECT s.user_id, COALESCE(sp.name, s.plan_id) AS plan_name
                FROM subscriptions s
                LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
                WHERE s.status IN ('ACTIVE', 'GRACE_PERIOD')
                """,
                rs -> {
                    activePlanByUser.put(UUID.fromString(rs.getString("user_id")), rs.getString("plan_name"));
                }
        );

        List<AdminUserRow> filtered = new ArrayList<>();
        all.sort((a, b) -> b.getCreatedAt().compareTo(a.getCreatedAt()));

        for (UserEntity u : all) {
            UserProfileEntity p = profiles.get(u.getId());
            String fullName = p != null && nonBlank(p.getFullName()) ? p.getFullName() : u.getEmail();
            String pType = p != null && nonBlank(p.getProfileType()) ? p.getProfileType() : "College Student";
            Set<String> roleNames = u.getRoles().stream().map(RoleEntity::getName).collect(Collectors.toSet());
            String planName = activePlanByUser.get(u.getId());
            String subStatus = planName != null ? "PRO" : "FREE";

            if (!query.isEmpty()
                    && !fullName.toLowerCase(Locale.ROOT).contains(query)
                    && !u.getEmail().toLowerCase(Locale.ROOT).contains(query)) {
                continue;
            }
            if (!normRole.isEmpty() && !"ALL".equals(normRole) && !roleNames.contains(normRole)) {
                continue;
            }
            if (!normType.isEmpty() && !"all".equals(normType) && !pType.toLowerCase(Locale.ROOT).contains(normType)) {
                continue;
            }
            if (!normStatus.isEmpty() && !"ALL".equals(normStatus) && !u.getStatus().equalsIgnoreCase(normStatus)) {
                continue;
            }
            if (!normSub.isEmpty() && !"ALL".equals(normSub) && !subStatus.equalsIgnoreCase(normSub)) {
                continue;
            }

            filtered.add(new AdminUserRow(
                    u.getId(), fullName, u.getEmail(), pType, roleNames, u.getStatus(),
                    subStatus, planName != null ? planName : "Free Tier",
                    u.getInterviewCredits(), u.getCreatedAt(), u.getLastLoginAt()
            ));
        }

        int total = filtered.size();
        int fromIdx = Math.min(safePage * safeSize, total);
        int toIdx = Math.min(fromIdx + safeSize, total);
        List<AdminUserRow> slice = filtered.subList(fromIdx, toIdx);
        int totalPages = Math.max(1, (int) Math.ceil((double) total / safeSize));

        return new PageResponse<>(slice, safePage, safeSize, total, totalPages, safePage == 0, safePage + 1 >= totalPages);
    }

    public AdminUserDetailView getUserDetail(UUID userId) {
        UserEntity u = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User not found"));
        UserProfileEntity p = profileRepository.findById(userId).orElse(null);
        UserSecuritySnapshot sec = rbacService.resolveUserSecurity(userId);

        List<Map<String, Object>> subRows = jdbc.queryForList(
                """
                SELECT s.status, COALESCE(sp.name, s.plan_id) AS plan_name, s.current_period_end
                FROM subscriptions s
                LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
                WHERE s.user_id = ?
                ORDER BY s.created_at DESC
                LIMIT 1
                """,
                userId
        );
        String subStatus = "FREE";
        String planName = "Free Tier";
        Instant subEnds = null;
        if (!subRows.isEmpty()) {
            Map<String, Object> sr = subRows.getFirst();
            subStatus = String.valueOf(sr.get("status"));
            planName = String.valueOf(sr.get("plan_name"));
            if (sr.get("current_period_end") != null) {
                subEnds = toInstant(sr.get("current_period_end"));
            }
        }

        List<Map<String, Object>> entitlements = jdbc.queryForList(
                "SELECT id, content_id, content_type, status, granted_at, expires_at FROM entitlements WHERE user_id = ? ORDER BY granted_at DESC LIMIT 20",
                userId
        );

        Integer latestAts = jdbc.query(
                "SELECT latest_ats_score FROM resume_documents WHERE user_id = ? AND latest_ats_score IS NOT NULL ORDER BY updated_at DESC LIMIT 1",
                (rs, n) -> rs.getInt("latest_ats_score"),
                userId
        ).stream().findFirst().orElse(null);

        return new AdminUserDetailView(
                u.getId(),
                p != null && nonBlank(p.getFullName()) ? p.getFullName() : u.getEmail(),
                u.getEmail(),
                u.getAuthProvider(),
                u.getStatus(),
                u.isEmailVerified(),
                sec != null ? sec.roles() : Set.of(),
                sec != null ? sec.permissions() : Set.of(),
                p != null ? p.getProfileType() : "College Student",
                p != null ? p.getEducation() : null,
                p != null ? p.getCollegeOrCompany() : null,
                p != null ? p.getTargetRole() : null,
                p != null ? p.getExperienceBand() : null,
                p != null ? p.getPreferredLanguage() : null,
                u.getInterviewCredits(),
                subStatus,
                planName,
                subEnds,
                entitlements,
                count("SELECT COUNT(*) FROM dsa_submissions WHERE user_id = ?", userId),
                count("SELECT COUNT(DISTINCT problem_id) FROM dsa_submissions WHERE user_id = ? AND status = 'Accepted'", userId),
                count("SELECT COUNT(*) FROM aptitude_attempts WHERE user_id = ?", userId),
                count("SELECT COUNT(*) FROM resume_documents WHERE user_id = ?", userId),
                latestAts,
                count("SELECT COUNT(*) FROM interviews WHERE user_id = ?", userId),
                count("SELECT COUNT(*) FROM contest_registrations WHERE user_id = ?", userId),
                u.getCreatedAt(),
                u.getLastLoginAt()
        );
    }

    /**
     * Immediately revokes all active sessions & refresh tokens when suspending/locking a user
     * so normal platform access is blocked immediately.
     */
    @Transactional
    public void revokeAllUserSessions(UUID userId) {
        jdbc.update("UPDATE user_sessions SET revoked = TRUE, revoked_reason = 'ADMIN_REVOKED' WHERE user_id = ? AND revoked = FALSE",
                userId);
        jdbc.update("UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = ? AND revoked = FALSE",
                userId);
    }

    @Transactional
    public AdminUserRow createStaffAccount(UUID actorId, CreateStaffUserRequest req, String ip) {
        String email = req.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw ApiException.conflict("An account with this email already exists.");
        }
        Set<RoleEntity> resolvedRoles = new HashSet<>();
        for (String rn : req.roles()) {
            RoleEntity role = roleRepository.findByName(rn.trim().toUpperCase(Locale.ROOT))
                    .orElseThrow(() -> ApiException.badRequest("Unknown role: " + rn));
            resolvedRoles.add(role);
        }

        UUID userId = UUID.randomUUID();
        UserEntity user = new UserEntity();
        user.setId(userId);
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setAuthProvider("EMAIL");
        user.setStatus("ACTIVE");
        user.setEmailVerified(true);
        user.setInterviewCredits(5);
        user.setRoles(resolvedRoles);
        userRepository.save(user);

        UserProfileEntity profile = new UserProfileEntity();
        profile.setUserId(userId);
        profile.setFullName(req.fullName().trim());
        profile.setProfileType("Working Professional");
        profile.setTargetRole("Platform Staff");
        profile.setOnboardingCompleted(true);
        profileRepository.save(profile);

        UserPreferencesEntity prefs = new UserPreferencesEntity();
        prefs.setUserId(userId);
        preferencesRepository.save(prefs);

        Set<String> roleNames = resolvedRoles.stream().map(RoleEntity::getName).collect(Collectors.toSet());
        auditLogService.record(actorId, "STAFF_ACCOUNT_CREATED", "USER", userId.toString(), ip,
                Map.of("email", email, "roles", roleNames));
        recordAdminNotification("STAFF_CREATED", "INFO", "New privileged account created",
                "Created account for " + email + " with roles " + roleNames, "USER", userId.toString());

        return new AdminUserRow(userId, profile.getFullName(), email, profile.getProfileType(), roleNames,
                "ACTIVE", "FREE", "Staff", user.getInterviewCredits(), user.getCreatedAt(), null);
    }

    @Transactional
    public Map<String, Object> executeAuthorizedDeletionWorkflow(
            UUID actorId, UUID targetUserId, DeleteUserWorkflowRequest req, String ip
    ) {
        if (!req.confirmed()) {
            throw ApiException.badRequest("Explicit confirmation is required for user deletion workflow.");
        }
        if (actorId.equals(targetUserId)) {
            throw ApiException.badRequest("Administrators cannot delete their own account.");
        }
        UserEntity target = userRepository.findById(targetUserId)
                .orElseThrow(() -> ApiException.notFound("User not found"));
        boolean targetIsAdmin = target.getRoles().stream().anyMatch(r -> "ADMIN".equals(r.getName()));
        if (targetIsAdmin && countActiveAdmins() <= 1) {
            throw ApiException.badRequest("Cannot delete the last active ADMIN account.");
        }

        target.setStatus("DELETED");
        target.setDeletedAt(Instant.now());
        userRepository.save(target);
        revokeAllUserSessions(targetUserId);

        auditLogService.record(actorId, "USER_DELETION_WORKFLOW_EXECUTED", "USER", targetUserId.toString(), ip,
                Map.of("reason", req.reason().trim()));
        return Map.of("deleted", true, "userId", targetUserId, "status", "DELETED");
    }

    // =========================================================================
    // 3. Roles & Permissions Administration (Self-Demotion & Last-Admin Guard)
    // =========================================================================

    public List<PermissionView> listPermissions() {
        return jdbc.query(
                "SELECT id, name, category, description FROM permissions ORDER BY category ASC, name ASC",
                (rs, n) -> new PermissionView(
                        rs.getString("id"), rs.getString("name"),
                        rs.getString("category"), rs.getString("description")
                )
        );
    }

    public List<RoleWithPermissionsView> listRolesWithPermissions() {
        return jdbc.query(
                "SELECT id, name, description FROM roles ORDER BY name ASC",
                (rs, n) -> {
                    UUID roleId = UUID.fromString(rs.getString("id"));
                    long userCount = count("SELECT COUNT(*) FROM user_roles WHERE role_id = ?", roleId);
                    List<String> perms = jdbc.query(
                            "SELECT permission_id FROM role_permissions WHERE role_id = ? ORDER BY permission_id ASC",
                            (prs, pn) -> prs.getString("permission_id"),
                            roleId
                    );
                    return new RoleWithPermissionsView(
                            roleId, rs.getString("name"), rs.getString("description"), userCount, perms
                    );
                }
        );
    }

    @Transactional
    public RoleWithPermissionsView updateRolePermissions(
            UUID actorId, UUID roleId, Set<String> permissionIds, String ip
    ) {
        RoleEntity role = roleRepository.findById(roleId)
                .orElseThrow(() -> ApiException.notFound("Role not found"));
        Set<String> normalized = permissionIds.stream()
                .map(s -> s.trim().toUpperCase(Locale.ROOT))
                .collect(Collectors.toSet());

        if ("ADMIN".equals(role.getName()) && !normalized.contains("ADMIN_MANAGE")) {
            throw ApiException.badRequest("ADMIN role must retain ADMIN_MANAGE permission to prevent lockout.");
        }
        for (String pid : normalized) {
            if (count("SELECT COUNT(*) FROM permissions WHERE id = ?", pid) == 0) {
                throw ApiException.badRequest("Unknown permission: " + pid);
            }
        }

        jdbc.update("DELETE FROM role_permissions WHERE role_id = ?", roleId);
        Instant now = Instant.now();
        for (String pid : normalized) {
            jdbc.update("INSERT INTO role_permissions (role_id, permission_id, assigned_at) VALUES (?,?,?)",
                    roleId, pid, Timestamp.from(now));
        }

        auditLogService.record(actorId, "ROLE_PERMISSIONS_UPDATED", "ROLE", role.getName(), ip,
                Map.of("permissions", normalized));
        return listRolesWithPermissions().stream()
                .filter(r -> r.id().equals(roleId))
                .findFirst()
                .orElseThrow();
    }

    public long countActiveAdmins() {
        return count(
                """
                SELECT COUNT(DISTINCT u.id)
                FROM users u
                JOIN user_roles ur ON ur.user_id = u.id
                JOIN roles r ON r.id = ur.role_id
                WHERE r.name = 'ADMIN' AND u.status = 'ACTIVE'
                """
        );
    }

    // =========================================================================
    // 4. Content Management (Aptitude, Core Subjects, DSA, Roadmaps, Templates)
    // =========================================================================

    public Map<String, Object> getContentOverview() {
        return Map.of(
                "aptitudeTests", count("SELECT COUNT(*) FROM aptitude_tests"),
                "aptitudeQuestions", count("SELECT COUNT(*) FROM aptitude_questions"),
                "coreSubjects", count("SELECT COUNT(*) FROM subjects"),
                "subjectTopics", count("SELECT COUNT(*) FROM subject_topics"),
                "dsaProblems", count("SELECT COUNT(*) FROM dsa_problems"),
                "dsaHiddenTestCases", count("SELECT COUNT(*) FROM dsa_test_cases WHERE is_hidden = TRUE"),
                "roadmapStages", count("SELECT COUNT(*) FROM roadmap_stages"),
                "resumeTemplates", count("SELECT COUNT(*) FROM resume_templates")
        );
    }

    public List<Map<String, Object>> listContentByDomain(String domain) {
        return switch (domain.trim().toLowerCase(Locale.ROOT)) {
            case "aptitude" -> jdbc.queryForList(
                    """
                    SELECT id, category_id, topic_id, COALESCE(topic_id, category_id) AS topic_name, title, difficulty, question_count,
                           duration_minutes, is_free, price_inr, COALESCE(content_status, 'PUBLISHED') AS content_status
                    FROM aptitude_tests
                    ORDER BY category_id ASC, test_number ASC
                    LIMIT 120
                    """);
            case "subjects" -> jdbc.queryForList(
                    """
                    SELECT t.id, t.subject_id, s.name AS subject_name, t.title, t.difficulty,
                           t.read_minutes, t.is_free, COALESCE(t.content_status, 'PUBLISHED') AS content_status
                    FROM subject_topics t
                    LEFT JOIN subjects s ON s.id = t.subject_id
                    ORDER BY t.subject_id ASC, t.sort_order ASC
                    LIMIT 150
                    """);
            case "dsa" -> jdbc.queryForList(
                    """
                    SELECT p.id, p.problem_number, p.title, p.slug, p.difficulty, p.active,
                           COALESCE(p.content_status, 'PUBLISHED') AS content_status,
                           (SELECT COUNT(*) FROM dsa_test_cases tc WHERE tc.problem_id = p.id AND tc.is_hidden = TRUE) AS hidden_test_count
                    FROM dsa_problems p
                    ORDER BY p.problem_number ASC
                    LIMIT 150
                    """);
            case "roadmaps" -> jdbc.queryForList(
                    """
                    SELECT id, roadmap_id, stage_number AS stage_order, title, estimated_duration AS estimated_weeks
                    FROM roadmap_stages
                    ORDER BY roadmap_id ASC, sort_order ASC
                    LIMIT 150
                    """);
            case "resume-templates" -> jdbc.queryForList(
                    """
                    SELECT id, name, short_description, category, candidate_level, layout_type,
                           ats_compatibility, ats_score_rating, ats_notes, is_premium,
                           COALESCE(enabled, TRUE) AS enabled,
                           COALESCE(content_status, 'PUBLISHED') AS content_status, sort_order
                    FROM resume_templates
                    ORDER BY sort_order ASC
                    """);
            default -> throw ApiException.badRequest("Unsupported content domain: " + domain);
        };
    }

    @Transactional
    public Map<String, Object> updateContentStatus(
            UUID actorId, String domain, String itemId, String status, String ip
    ) {
        String norm = status.trim().toUpperCase(Locale.ROOT);
        if (!Set.of("DRAFT", "PUBLISHED", "ARCHIVED").contains(norm)) {
            throw ApiException.badRequest("Content status must be DRAFT, PUBLISHED, or ARCHIVED.");
        }
        int updated = switch (domain.trim().toLowerCase(Locale.ROOT)) {
            case "aptitude" -> jdbc.update("UPDATE aptitude_tests SET content_status = ? WHERE id = ?", norm, itemId);
            case "subjects" -> jdbc.update("UPDATE subject_topics SET content_status = ? WHERE id = ?", norm, itemId);
            case "dsa" -> jdbc.update("UPDATE dsa_problems SET content_status = ?, active = ? WHERE id = ?",
                    norm, "PUBLISHED".equals(norm), itemId);
            case "resume-templates" -> jdbc.update("UPDATE resume_templates SET content_status = ?, enabled = ? WHERE id = ?",
                    norm, "PUBLISHED".equals(norm), itemId);
            default -> throw ApiException.badRequest("Unsupported content domain: " + domain);
        };
        if (updated == 0) {
            throw ApiException.notFound("Content item not found");
        }
        auditLogService.record(actorId, "CONTENT_STATUS_UPDATED", domain.toUpperCase(Locale.ROOT), itemId, ip,
                Map.of("contentStatus", norm));
        return Map.of("updated", true, "domain", domain, "id", itemId, "contentStatus", norm);
    }

    @Transactional
    public Map<String, Object> updateResumeTemplate(
            UUID actorId, String templateId, UpdateResumeTemplateAdminRequest req, String ip
    ) {
        if (count("SELECT COUNT(*) FROM resume_templates WHERE id = ?", templateId) == 0) {
            throw ApiException.notFound("Resume template not found");
        }
        if (nonBlank(req.name())) {
            jdbc.update("UPDATE resume_templates SET name = ? WHERE id = ?", req.name().trim(), templateId);
        }
        if (nonBlank(req.shortDescription())) {
            jdbc.update("UPDATE resume_templates SET short_description = ? WHERE id = ?", req.shortDescription().trim(), templateId);
        }
        if (req.isPremium() != null) {
            jdbc.update("UPDATE resume_templates SET is_premium = ? WHERE id = ?", req.isPremium(), templateId);
        }
        if (req.enabled() != null) {
            jdbc.update("UPDATE resume_templates SET enabled = ? WHERE id = ?", req.enabled(), templateId);
        }
        if (nonBlank(req.contentStatus())) {
            String st = req.contentStatus().trim().toUpperCase(Locale.ROOT);
            if (!Set.of("DRAFT", "PUBLISHED", "ARCHIVED").contains(st)) {
                throw ApiException.badRequest("Invalid contentStatus");
            }
            jdbc.update("UPDATE resume_templates SET content_status = ? WHERE id = ?", st, templateId);
        }
        auditLogService.record(actorId, "RESUME_TEMPLATE_UPDATED", "RESUME_TEMPLATE", templateId, ip,
                Map.of("enabled", req.enabled() != null ? req.enabled() : "unchanged"));
        return Map.of("updated", true, "id", templateId);
    }

    // =========================================================================
    // 5. Weekly Contest Administration
    // =========================================================================

    public List<Map<String, Object>> listContestsAdmin() {
        return jdbc.queryForList(
                """
                SELECT c.id, c.title, c.description, c.start_at AS start_time, c.end_at AS end_time,
                       CASE
                           WHEN c.preparation_status = 'CANCELLED' THEN 'CANCELLED'
                           WHEN CURRENT_TIMESTAMP < c.start_at THEN 'UPCOMING'
                           WHEN CURRENT_TIMESTAMP BETWEEN c.start_at AND c.end_at THEN 'LIVE'
                           ELSE 'COMPLETED'
                       END AS status,
                       c.recurring_slot, c.preparation_status,
                       (SELECT COUNT(*) FROM contest_registrations cp WHERE cp.contest_id = c.id) AS participants_count,
                       (SELECT COUNT(*) FROM contest_submissions cs WHERE cs.contest_id = c.id) AS submissions_count
                FROM coding_contests c
                ORDER BY c.start_at DESC
                LIMIT 50
                """
        );
    }

    @Transactional
    public Map<String, Object> createContestAdmin(UUID actorId, AdminContestRequest req, String ip) {
        Instant start = Instant.parse(req.startTimeIso().trim());
        Instant end = Instant.parse(req.endTimeIso().trim());
        if (!end.isAfter(start)) {
            throw ApiException.badRequest("Contest endTimeIso must be after startTimeIso.");
        }
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String id = "contest-admin-" + suffix;
        String slug = "admin-contest-" + suffix;
        String status = nonBlank(req.status()) ? req.status().trim().toUpperCase(Locale.ROOT) : "UPCOMING";
        jdbc.update(
                """
                INSERT INTO coding_contests (id, slug, title, description, start_at, end_at, registration_open_at, timezone, published, created_by, preparation_status)
                VALUES (?,?,?,?,?,?,?,'Asia/Kolkata',TRUE,?,'READY')
                """,
                id, slug, req.title().trim(), req.description().trim(),
                Timestamp.from(start), Timestamp.from(end), Timestamp.from(Instant.now()), actorId
        );
        auditLogService.record(actorId, "CONTEST_CREATED", "CODING_CONTEST", id, ip,
                Map.of("title", req.title().trim(), "status", status));
        return Map.of("created", true, "id", id, "status", status);
    }

    @Transactional
    public Map<String, Object> cancelContestAdmin(UUID actorId, String contestId, CancelContestRequest req, String ip) {
        int updated = jdbc.update(
                "UPDATE coding_contests SET published = FALSE, preparation_status = 'CANCELLED', preparation_error = ? WHERE id = ?",
                "Cancelled by administrator: " + req.reason().trim(), contestId
        );
        if (updated == 0) {
            throw ApiException.notFound("Contest not found");
        }
        auditLogService.record(actorId, "CONTEST_CANCELLED", "CODING_CONTEST", contestId, ip,
                Map.of("reason", req.reason().trim()));
        recordAdminNotification("CONTEST_CANCELLED", "WARNING", "Contest cancelled",
                "Contest " + contestId + " was cancelled: " + req.reason().trim(), "CODING_CONTEST", contestId);
        return Map.of("cancelled", true, "contestId", contestId);
    }

    // =========================================================================
    // 6. Billing, Plans & Coupons Overview
    // =========================================================================

    public List<Map<String, Object>> listPlansAdmin() {
        return jdbc.queryForList(
                "SELECT id, entitlement_id, name, badge, kind, billing_cycle, duration_days, interview_pack_credits, price_inr, highlighted, active FROM subscription_plans ORDER BY price_inr ASC"
        );
    }

    public List<Map<String, Object>> listCouponsAdmin() {
        return jdbc.queryForList(
                "SELECT id, code, description, discount_type, discount_value, min_purchase_amount, max_discount, max_redemptions, current_redemptions AS redeemed_count, expires_at, active FROM coupons ORDER BY active DESC, code ASC"
        );
    }

    @Transactional
    public Map<String, Object> toggleCouponActive(UUID actorId, UUID couponId, boolean active, String ip) {
        int updated = jdbc.update("UPDATE coupons SET active = ? WHERE id = ?", active, couponId);
        if (updated == 0) {
            throw ApiException.notFound("Coupon not found");
        }
        auditLogService.record(actorId, "COUPON_STATUS_TOGGLED", "COUPON", couponId.toString(), ip,
                Map.of("active", active));
        return Map.of("updated", true, "couponId", couponId, "active", active);
    }

    // =========================================================================
    // 7. Support Tickets & Internal-Only Notes (Strict Privacy Separation)
    // =========================================================================

    @Transactional
    public SupportTicketView createUserTicket(UUID userId, CreateSupportTicketRequest req) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User not found"));
        String fullName = profileRepository.findById(userId).map(UserProfileEntity::getFullName).orElse(user.getEmail());

        UUID ticketId = UUID.randomUUID();
        Instant now = Instant.now();
        String category = nonBlank(req.category()) ? req.category().trim().toUpperCase(Locale.ROOT) : "GENERAL";
        String priority = nonBlank(req.priority()) ? req.priority().trim().toUpperCase(Locale.ROOT) : "MEDIUM";
        if (!Set.of("LOW", "MEDIUM", "HIGH", "URGENT").contains(priority)) priority = "MEDIUM";

        jdbc.update(
                """
                INSERT INTO support_tickets (id, user_id, user_email, user_name, subject, category, priority, status, message, created_at, updated_at)
                VALUES (?,?,?,?,?,?,?,'OPEN',?,?,?)
                """,
                ticketId, userId, user.getEmail(), fullName, req.subject().trim(), category, priority,
                req.message().trim(), Timestamp.from(now), Timestamp.from(now)
        );

        recordAdminNotification("SUPPORT_TICKET_RECEIVED", "INFO", "New support request: " + req.subject().trim(),
                "Submitted by " + user.getEmail() + " (" + category + ")", "SUPPORT_TICKET", ticketId.toString());

        return getTicket(ticketId, false);
    }

    public List<SupportTicketView> listUserOwnTickets(UUID userId) {
        List<UUID> ids = jdbc.query(
                "SELECT id FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 30",
                (rs, n) -> UUID.fromString(rs.getString("id")),
                userId
        );
        // CRITICAL SECURITY: NEVER include internal-only notes in user-facing responses!
        return ids.stream().map(id -> getTicket(id, false)).toList();
    }

    public List<SupportTicketView> listTicketsAdmin(String statusFilter) {
        String norm = statusFilter != null ? statusFilter.trim().toUpperCase(Locale.ROOT) : "";
        List<UUID> ids = (!norm.isEmpty() && !"ALL".equals(norm))
                ? jdbc.query(
                        "SELECT id FROM support_tickets WHERE status = ? ORDER BY updated_at DESC LIMIT 100",
                        (rs, n) -> UUID.fromString(rs.getString("id")), norm)
                : jdbc.query(
                        "SELECT id FROM support_tickets ORDER BY updated_at DESC LIMIT 100",
                        (rs, n) -> UUID.fromString(rs.getString("id")));
        return ids.stream().map(id -> getTicket(id, true)).toList();
    }

    @Transactional
    public SupportTicketView updateTicketAdmin(UUID actorId, UUID ticketId, UpdateSupportTicketRequest req, String ip) {
        if (count("SELECT COUNT(*) FROM support_tickets WHERE id = ?", ticketId) == 0) {
            throw ApiException.notFound("Support ticket not found");
        }
        Instant now = Instant.now();
        if (nonBlank(req.status())) {
            String st = req.status().trim().toUpperCase(Locale.ROOT);
            if (!Set.of("OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED", "CLOSED").contains(st)) {
                throw ApiException.badRequest("Invalid support ticket status: " + req.status());
            }
            Timestamp resolvedTs = ("RESOLVED".equals(st) || "CLOSED".equals(st)) ? Timestamp.from(now) : null;
            jdbc.update("UPDATE support_tickets SET status = ?, resolved_at = COALESCE(?, resolved_at), updated_at = ? WHERE id = ?",
                    st, resolvedTs, Timestamp.from(now), ticketId);
        }
        if (nonBlank(req.priority())) {
            jdbc.update("UPDATE support_tickets SET priority = ?, updated_at = ? WHERE id = ?",
                    req.priority().trim().toUpperCase(Locale.ROOT), Timestamp.from(now), ticketId);
        }
        if (req.assignedToUserId() != null) {
            jdbc.update("UPDATE support_tickets SET assigned_to_user_id = ?, updated_at = ? WHERE id = ?",
                    req.assignedToUserId(), Timestamp.from(now), ticketId);
        }
        if (req.publicResponse() != null) {
            jdbc.update("UPDATE support_tickets SET public_response = ?, updated_at = ? WHERE id = ?",
                    req.publicResponse().trim(), Timestamp.from(now), ticketId);
        }

        auditLogService.record(actorId, "SUPPORT_TICKET_UPDATED", "SUPPORT_TICKET", ticketId.toString(), ip,
                Map.of("status", req.status() != null ? req.status() : "unchanged"));
        return getTicket(ticketId, true);
    }

    @Transactional
    public SupportTicketView addTicketNoteAdmin(UUID actorId, UUID ticketId, AddSupportNoteRequest req, String ip) {
        if (count("SELECT COUNT(*) FROM support_tickets WHERE id = ?", ticketId) == 0) {
            throw ApiException.notFound("Support ticket not found");
        }
        Instant now = Instant.now();
        jdbc.update(
                "INSERT INTO support_ticket_notes (id, ticket_id, author_user_id, internal_only, note, created_at) VALUES (?,?,?,?,?,?)",
                UUID.randomUUID(), ticketId, actorId, req.internalOnly(), req.note().trim(), Timestamp.from(now)
        );
        jdbc.update("UPDATE support_tickets SET updated_at = ? WHERE id = ?", Timestamp.from(now), ticketId);
        auditLogService.record(actorId, "SUPPORT_NOTE_ADDED", "SUPPORT_TICKET", ticketId.toString(), ip,
                Map.of("internalOnly", req.internalOnly()));
        return getTicket(ticketId, true);
    }

    private SupportTicketView getTicket(UUID ticketId, boolean includeInternalNotes) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT t.*, u.email AS assigned_email
                FROM support_tickets t
                LEFT JOIN users u ON u.id = t.assigned_to_user_id
                WHERE t.id = ?
                """,
                ticketId
        );
        if (rows.isEmpty()) throw ApiException.notFound("Support ticket not found");
        Map<String, Object> r = rows.getFirst();

        String notesSql = includeInternalNotes
                ? "SELECT n.*, u.email AS author_email FROM support_ticket_notes n LEFT JOIN users u ON u.id = n.author_user_id WHERE n.ticket_id = ? ORDER BY n.created_at ASC"
                : "SELECT n.*, u.email AS author_email FROM support_ticket_notes n LEFT JOIN users u ON u.id = n.author_user_id WHERE n.ticket_id = ? AND n.internal_only = FALSE ORDER BY n.created_at ASC";

        List<SupportNoteView> notes = jdbc.query(
                notesSql,
                (rs, n) -> new SupportNoteView(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("author_user_id") != null ? UUID.fromString(rs.getString("author_user_id")) : null,
                        rs.getString("author_email"),
                        rs.getBoolean("internal_only"),
                        rs.getString("note"),
                        rs.getTimestamp("created_at").toInstant()
                ),
                ticketId
        );

        return new SupportTicketView(
                ticketId,
                r.get("user_id") != null ? UUID.fromString(r.get("user_id").toString()) : null,
                (String) r.get("user_email"),
                (String) r.get("user_name"),
                (String) r.get("subject"),
                (String) r.get("category"),
                (String) r.get("priority"),
                (String) r.get("status"),
                (String) r.get("message"),
                r.get("assigned_to_user_id") != null ? UUID.fromString(r.get("assigned_to_user_id").toString()) : null,
                (String) r.get("assigned_email"),
                (String) r.get("public_response"),
                notes,
                toInstant(r.get("created_at")),
                toInstant(r.get("updated_at")),
                r.get("resolved_at") != null ? toInstant(r.get("resolved_at")) : null
        );
    }

    // =========================================================================
    // 8. Audit Logs, Platform Settings & Admin Notifications
    // =========================================================================

    public List<AdminAuditLogItem> searchAuditLogs(String action, String targetType, int limit) {
        int safeLimit = Math.min(200, Math.max(1, limit));
        String normAct = action != null ? action.trim().toUpperCase(Locale.ROOT) : "";
        String normTarget = targetType != null ? targetType.trim().toUpperCase(Locale.ROOT) : "";

        StringBuilder sql = new StringBuilder(
                """
                SELECT a.id, a.actor_user_id, u.email AS actor_email, a.action, a.target_type,
                       a.target_id, a.ip_address, a.correlation_id, a.details_json, a.created_at
                FROM audit_logs a
                LEFT JOIN users u ON u.id = a.actor_user_id
                WHERE 1=1
                """
        );
        List<Object> params = new ArrayList<>();
        if (!normAct.isEmpty()) {
            sql.append(" AND UPPER(a.action) LIKE ? ");
            params.add("%" + normAct + "%");
        }
        if (!normTarget.isEmpty()) {
            sql.append(" AND UPPER(a.target_type) = ? ");
            params.add(normTarget);
        }
        sql.append(" ORDER BY a.created_at DESC LIMIT ?");
        params.add(safeLimit);

        return jdbc.query(
                sql.toString(),
                (rs, n) -> new AdminAuditLogItem(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("actor_user_id") != null ? UUID.fromString(rs.getString("actor_user_id")) : null,
                        rs.getString("actor_email"),
                        rs.getString("action"),
                        rs.getString("target_type"),
                        rs.getString("target_id"),
                        rs.getString("ip_address"),
                        rs.getString("correlation_id"),
                        rs.getString("details_json"),
                        rs.getTimestamp("created_at").toInstant()
                ),
                params.toArray()
        );
    }

    public List<PlatformSettingView> listSettings() {
        return jdbc.query(
                "SELECT setting_key, setting_value, category, description, updated_at FROM platform_settings ORDER BY category ASC, setting_key ASC",
                (rs, n) -> new PlatformSettingView(
                        rs.getString("setting_key"), rs.getString("setting_value"),
                        rs.getString("category"), rs.getString("description"),
                        rs.getTimestamp("updated_at").toInstant()
                )
        );
    }

    @Transactional
    public PlatformSettingView updateSetting(UUID actorId, String key, String value, String ip) {
        if (AdminBootstrapRunner.BOOTSTRAP_LOCK_KEY.equals(key)) {
            throw ApiException.badRequest("The admin bootstrap lock cannot be reopened through the API.");
        }
        int updated = jdbc.update(
                "UPDATE platform_settings SET setting_value = ?, updated_by_user_id = ?, updated_at = ? WHERE setting_key = ?",
                value.trim(), actorId, Timestamp.from(Instant.now()), key
        );
        if (updated == 0) {
            throw ApiException.notFound("Platform setting not found: " + key);
        }
        auditLogService.record(actorId, "PLATFORM_SETTING_UPDATED", "PLATFORM_SETTING", key, ip,
                Map.of("newValue", value.trim()));
        return listSettings().stream().filter(s -> s.key().equals(key)).findFirst().orElseThrow();
    }

    public List<AdminNotificationView> listNotifications(int limit) {
        int safe = Math.min(100, Math.max(1, limit));
        return jdbc.query(
                "SELECT * FROM admin_notifications ORDER BY created_at DESC LIMIT ?",
                (rs, n) -> new AdminNotificationView(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("event_type"),
                        rs.getString("severity"),
                        rs.getString("title"),
                        rs.getString("message"),
                        rs.getString("target_type"),
                        rs.getString("target_id"),
                        rs.getBoolean("read_flag"),
                        rs.getTimestamp("created_at").toInstant()
                ),
                safe
        );
    }

    @Transactional
    public void markNotificationRead(UUID id) {
        jdbc.update("UPDATE admin_notifications SET read_flag = TRUE WHERE id = ?", id);
    }

    public void recordAdminNotification(
            String eventType, String severity, String title, String message, String targetType, String targetId
    ) {
        try {
            jdbc.update(
                    """
                    INSERT INTO admin_notifications (id, event_type, severity, title, message, target_type, target_id, read_flag, created_at)
                    VALUES (?,?,?,?,?,?,?,FALSE,?)
                    """,
                    UUID.randomUUID(), eventType, severity, title, message, targetType, targetId,
                    Timestamp.from(Instant.now())
            );
        } catch (Exception ignored) {
            // Non-blocking operational alert
        }
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    private record DateWindow(String label, Instant from, Instant to) {}

    private DateWindow resolveWindow(String range, String fromIso, String toIso) {
        Instant now = Instant.now();
        String norm = range != null ? range.trim().toLowerCase(Locale.ROOT) : "30d";
        if ("custom".equals(norm) && nonBlank(fromIso) && nonBlank(toIso)) {
            try {
                Instant f = parseDateOrInstant(fromIso, now.minus(30, ChronoUnit.DAYS));
                Instant t = parseDateOrInstant(toIso, now);
                return new DateWindow("custom", f, t.isAfter(f) ? t : now);
            } catch (Exception ignored) {}
        }
        return switch (norm) {
            case "today" -> new DateWindow("today", now.truncatedTo(ChronoUnit.DAYS), now);
            case "7d" -> new DateWindow("7d", now.minus(7, ChronoUnit.DAYS), now);
            case "90d" -> new DateWindow("90d", now.minus(90, ChronoUnit.DAYS), now);
            default -> new DateWindow("30d", now.minus(30, ChronoUnit.DAYS), now);
        };
    }

    private Instant parseDateOrInstant(String raw, Instant fallback) {
        try {
            if (raw.length() == 10) return LocalDate.parse(raw).atStartOfDay(ZoneOffset.UTC).toInstant();
            return Instant.parse(raw);
        } catch (Exception ex) {
            return fallback;
        }
    }

    private long count(String sql, Object... args) {
        Long val = jdbc.queryForObject(sql, Long.class, args);
        return val != null ? val : 0L;
    }

    private long sum(String sql, Object... args) {
        Long val = jdbc.queryForObject(sql, Long.class, args);
        return val != null ? val : 0L;
    }

    private Instant toInstant(Object v) {
        if (v instanceof Timestamp ts) return ts.toInstant();
        if (v instanceof OffsetDateTime odt) return odt.toInstant();
        if (v instanceof ZonedDateTime zdt) return zdt.toInstant();
        if (v instanceof LocalDateTime ldt) return ldt.toInstant(ZoneOffset.UTC);
        if (v instanceof Instant i) return i;
        return Instant.now();
    }

    private boolean nonBlank(String s) {
        return s != null && !s.isBlank();
    }
}
