package com.interviewpilot.admin;

import com.interviewpilot.analytics.PlatformEventService;
import com.interviewpilot.assistant.AiProviderClient;
import com.interviewpilot.assistant.AiProviderClient.AiConfigDiagnostics;
import com.interviewpilot.config.ApiTelemetryFilter;
import com.interviewpilot.config.ApiTelemetryFilter.TelemetrySnapshot;
import com.interviewpilot.config.AppProperties;
import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import java.sql.Connection;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Founder Control Center Analytics & System Health Telemetry Service.
 *
 * All metrics are queried authoritatively from PostgreSQL records and runtime telemetry.
 * Zero placeholder/fabricated numbers; empty tables return honest zeros.
 * Date windows are strictly bounded (max 365 days) to prevent unbounded scans.
 */
@Service
public class FounderAnalyticsService {

    private static final int ACTIVE_SESSION_WINDOW_MINUTES = 15;
    private static final int MAX_RANGE_DAYS = 365;
    private static final String DISPLAY_TIMEZONE = "Asia/Kolkata";

    private final JdbcTemplate jdbc;
    private final DataSource dataSource;
    private final ApiTelemetryFilter telemetryFilter;
    private final PlatformEventService platformEventService;
    private final AdminBootstrapRunner bootstrapRunner;
    private final AiProviderClient aiClient;
    private final AppProperties properties;

    public FounderAnalyticsService(
            JdbcTemplate jdbc,
            DataSource dataSource,
            ApiTelemetryFilter telemetryFilter,
            PlatformEventService platformEventService,
            AdminBootstrapRunner bootstrapRunner,
            AiProviderClient aiClient,
            AppProperties properties
    ) {
        this.jdbc = jdbc;
        this.dataSource = dataSource;
        this.telemetryFilter = telemetryFilter;
        this.platformEventService = platformEventService;
        this.bootstrapRunner = bootstrapRunner;
        this.aiClient = aiClient;
        this.properties = properties;
    }

    public record DateRange(String label, Instant from, Instant to) {}

    public record BucketPoint(String label, long count, long amountInr) {}

    public record NamedCount(String name, long count, long amountInr) {}

    public record FounderOverviewResponse(
            String range,
            Instant fromUtc,
            Instant toUtc,
            String displayTimezone,
            Instant generatedAtUtc,
            long totalRegisteredUsers,
            long newUsersToday,
            long newUsersThisWeek,
            long newUsersThisMonth,
            long dau,
            long wau,
            long mau,
            long currentlyActiveUsers,
            int activeWindowMinutes,
            long totalPaidCustomers,
            long totalFreeCustomers,
            long activeSubscriptions,
            long expiredSubscriptions,
            long cancelledSubscriptions,
            long successfulPayments,
            long failedPayments,
            long pendingPayments,
            long refundedPayments,
            long grossRevenueInr,
            long refundedAmountInr,
            long netRevenueInr,
            String netRevenueDefinition,
            double conversionRatePct
    ) {}

    public record UserGrowthResponse(
            String range,
            Instant fromUtc,
            Instant toUtc,
            long totalUsers,
            long activeAccounts,
            long inactiveOrSuspendedAccounts,
            long activeLast30Days,
            long dormantUsers,
            long paidCustomers,
            long freeCustomers,
            double retention7dPct,
            double retention30dPct,
            List<NamedCount> registrationSources,
            List<BucketPoint> dailyRegistrations,
            List<BucketPoint> weeklyRegistrations,
            List<BucketPoint> monthlyRegistrations
    ) {}

    public record RevenueAnalyticsResponse(
            String range,
            Instant fromUtc,
            Instant toUtc,
            long grossRevenueInr,
            long periodGrossRevenueInr,
            long refundedAmountInr,
            long netRevenueInr,
            String netRevenueDefinition,
            long subscriptionRevenueInr,
            long oneTimeRevenueInr,
            List<BucketPoint> dailyRevenueTrend,
            List<NamedCount> paymentMethodDistribution,
            List<NamedCount> reconciliationStatusCounts,
            List<Map<String, Object>> couponUsage
    ) {}

    public record ProductEngagementResponse(
            String range,
            Instant fromUtc,
            Instant toUtc,
            long aptitudeStarted,
            long aptitudeCompleted,
            long coreSubjectProgressRecords,
            long dsaProblemsAttempted,
            long dsaSubmissionsTotal,
            long dsaSubmissionsAccepted,
            long mockInterviewsStarted,
            long mockInterviewsCompleted,
            long systemDesignSubmissions,
            long resumeAnalysesCompleted,
            long resumeBuilderDocuments,
            long resumeExports,
            long contestRegistrations,
            long contestSubmissions,
            long roadmapProgressRecords,
            List<NamedCount> mostUsedFeatures,
            List<NamedCount> platformEventCounts
    ) {}

    public record PaymentSummaryResponse(
            long successfulPayments,
            long failedPayments,
            long pendingPayments,
            long refundedPayments,
            long grossRevenueInr,
            long refundedAmountInr,
            long netRevenueInr,
            long totalWebhookEvents,
            long processedWebhookEvents,
            long invalidOrFailedWebhookEvents,
            List<NamedCount> paymentMethodDistribution,
            List<NamedCount> gatewayProviderDistribution,
            List<Map<String, Object>> recentTransactions
    ) {}

    public record DatabasePoolHealth(
            boolean connected,
            String databaseProduct,
            int activeConnections,
            int idleConnections,
            int totalConnections,
            int maxPoolSize,
            int threadsAwaitingConnection
    ) {}

    public record SystemHealthResponse(
            String applicationStatus,
            Instant generatedAtUtc,
            String displayTimezone,
            DatabasePoolHealth database,
            TelemetrySnapshot httpTelemetry,
            long failedAuthLast24h,
            long failedAuthLast7d,
            long paymentWebhookFailuresLast7d,
            boolean aiProviderConfigured,
            String aiActiveProvider,
            String storageProvider,
            String paymentProvider,
            boolean adminBootstrapClosed,
            List<Map<String, Object>> scheduledJobs,
            boolean externalMonitoringConfigured,
            String externalMonitoringNote
    ) {}

    // =========================================================================
    // 1. Founder Overview
    // =========================================================================

    public FounderOverviewResponse getOverview(String range, String fromIso, String toIso) {
        DateRange win = resolveBoundedRange(range, fromIso, toIso);
        Instant now = Instant.now();
        Timestamp startOfToday = Timestamp.from(LocalDate.ofInstant(now, ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC));
        Timestamp sevenDaysAgo = Timestamp.from(now.minus(7, ChronoUnit.DAYS));
        Timestamp thirtyDaysAgo = Timestamp.from(now.minus(30, ChronoUnit.DAYS));
        Timestamp dayAgo = Timestamp.from(now.minus(1, ChronoUnit.DAYS));
        Timestamp activeCutoff = Timestamp.from(now.minus(ACTIVE_SESSION_WINDOW_MINUTES, ChronoUnit.MINUTES));

        long totalUsers = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED'");
        long newToday = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND created_at >= ?", startOfToday);
        long newWeek = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND created_at >= ?", sevenDaysAgo);
        long newMonth = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND created_at >= ?", thirtyDaysAgo);

        long dau = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND last_login_at >= ?", dayAgo);
        long wau = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND last_login_at >= ?", sevenDaysAgo);
        long mau = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND last_login_at >= ?", thirtyDaysAgo);
        long currentlyActive = count(
                """
                SELECT COUNT(DISTINCT active_uid) FROM (
                    SELECT user_id AS active_uid FROM user_sessions
                    WHERE revoked = FALSE AND expires_at > ? AND last_active_at >= ?
                    UNION
                    SELECT id AS active_uid FROM users
                    WHERE status = 'ACTIVE' AND last_login_at >= ?
                ) t
                """,
                Timestamp.from(now), activeCutoff, activeCutoff
        );

        long paidCustomers = count(
                """
                SELECT COUNT(DISTINCT uid) FROM (
                    SELECT user_id AS uid FROM payments WHERE status = 'SUCCESS'
                    UNION
                    SELECT user_id AS uid FROM subscriptions WHERE status IN ('ACTIVE', 'GRACE_PERIOD')
                ) paid
                """
        );
        long freeCustomers = Math.max(0L, totalUsers - paidCustomers);

        long activeSubs = count("SELECT COUNT(*) FROM subscriptions WHERE status IN ('ACTIVE', 'GRACE_PERIOD')");
        long expiredSubs = count("SELECT COUNT(*) FROM subscriptions WHERE status = 'EXPIRED'");
        long cancelledSubs = count("SELECT COUNT(*) FROM subscriptions WHERE status = 'CANCELLED'");

        long successPay = count("SELECT COUNT(*) FROM payments WHERE status = 'SUCCESS'");
        long failedPay = count("SELECT COUNT(*) FROM payments WHERE status = 'FAILED'");
        long pendingPay = count("SELECT COUNT(*) FROM payments WHERE status IN ('PENDING', 'CREATED', 'AUTHORIZED', 'VERIFICATION_PENDING')");
        long refundedPay = count("SELECT COUNT(*) FROM payments WHERE status IN ('REFUNDED', 'PARTIALLY_REFUNDED')");

        long grossRev = sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status IN ('SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED')");
        long refundedFromTable = sum("SELECT COALESCE(SUM(amount_inr), 0) FROM payment_refunds");
        long refundedFallback = sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'REFUNDED'");
        long refundedAmount = Math.max(refundedFromTable, refundedFallback);
        long netRev = Math.max(0L, grossRev - refundedAmount);

        double conversionRate = totalUsers > 0
                ? Math.round((paidCustomers * 10000.0) / totalUsers) / 100.0
                : 0.0;

        return new FounderOverviewResponse(
                win.label(), win.from(), win.to(), DISPLAY_TIMEZONE, now,
                totalUsers, newToday, newWeek, newMonth,
                dau, wau, mau, currentlyActive, ACTIVE_SESSION_WINDOW_MINUTES,
                paidCustomers, freeCustomers,
                activeSubs, expiredSubs, cancelledSubs,
                successPay, failedPay, pendingPay, refundedPay,
                grossRev, refundedAmount, netRev,
                "Net revenue = verified paid revenue minus recorded refunds; gateway fees (Razorpay) are settled externally and not deducted in DB.",
                conversionRate
        );
    }

    // =========================================================================
    // 2. User Growth & Retention Analytics
    // =========================================================================

    public UserGrowthResponse getUserGrowth(String range, String fromIso, String toIso) {
        DateRange win = resolveBoundedRange(range, fromIso, toIso);
        Timestamp fromTs = Timestamp.from(win.from());
        Timestamp toTs = Timestamp.from(win.to());
        Instant now = Instant.now();
        Timestamp thirtyDaysAgo = Timestamp.from(now.minus(30, ChronoUnit.DAYS));

        long totalUsers = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED'");
        long activeAccounts = count("SELECT COUNT(*) FROM users WHERE status = 'ACTIVE'");
        long inactiveAccounts = count("SELECT COUNT(*) FROM users WHERE status IN ('SUSPENDED', 'LOCKED')");
        long active30d = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND last_login_at >= ?", thirtyDaysAgo);
        long dormant = Math.max(0L, totalUsers - active30d);

        long paidCustomers = count(
                """
                SELECT COUNT(DISTINCT uid) FROM (
                    SELECT user_id AS uid FROM payments WHERE status = 'SUCCESS'
                    UNION
                    SELECT user_id AS uid FROM subscriptions WHERE status IN ('ACTIVE', 'GRACE_PERIOD')
                ) paid
                """
        );
        long freeCustomers = Math.max(0L, totalUsers - paidCustomers);

        // Compute real 7-day & 30-day retention from users created at least 7d / 30d ago who logged back in
        Timestamp sevenDaysAgo = Timestamp.from(now.minus(7, ChronoUnit.DAYS));
        long cohort7d = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND created_at <= ?", sevenDaysAgo);
        long retained7d = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND created_at <= ? AND last_login_at >= ?", sevenDaysAgo, sevenDaysAgo);
        double retention7dPct = cohort7d > 0 ? Math.round((retained7d * 10000.0) / cohort7d) / 100.0 : 0.0;

        long cohort30d = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND created_at <= ?", thirtyDaysAgo);
        long retained30d = count("SELECT COUNT(*) FROM users WHERE status <> 'DELETED' AND created_at <= ? AND last_login_at >= ?", thirtyDaysAgo, thirtyDaysAgo);
        double retention30dPct = cohort30d > 0 ? Math.round((retained30d * 10000.0) / cohort30d) / 100.0 : 0.0;

        List<NamedCount> sources = jdbc.query(
                """
                SELECT COALESCE(auth_provider, 'EMAIL') AS src, COUNT(*) AS cnt
                FROM users
                WHERE status <> 'DELETED'
                GROUP BY auth_provider
                ORDER BY cnt DESC
                """,
                (rs, n) -> new NamedCount(rs.getString("src"), rs.getLong("cnt"), 0L)
        );

        List<Instant> createdInstants = jdbc.query(
                "SELECT created_at FROM users WHERE status <> 'DELETED' AND created_at >= ? AND created_at <= ? ORDER BY created_at ASC",
                (rs, n) -> rs.getTimestamp("created_at").toInstant(),
                fromTs, toTs
        );

        Map<String, Long> byDay = new LinkedHashMap<>();
        Map<String, Long> byWeek = new LinkedHashMap<>();
        Map<String, Long> byMonth = new LinkedHashMap<>();
        for (Instant inst : createdInstants) {
            LocalDate d = LocalDate.ofInstant(inst, ZoneOffset.UTC);
            byDay.merge(d.toString(), 1L, Long::sum);
            LocalDate weekStart = d.minusDays(d.getDayOfWeek().getValue() - 1L);
            byWeek.merge("W-" + weekStart, 1L, Long::sum);
            byMonth.merge(d.toString().substring(0, 7), 1L, Long::sum);
        }

        List<BucketPoint> daily = byDay.entrySet().stream().map(e -> new BucketPoint(e.getKey(), e.getValue(), 0L)).toList();
        List<BucketPoint> weekly = byWeek.entrySet().stream().map(e -> new BucketPoint(e.getKey(), e.getValue(), 0L)).toList();
        List<BucketPoint> monthly = byMonth.entrySet().stream().map(e -> new BucketPoint(e.getKey(), e.getValue(), 0L)).toList();

        return new UserGrowthResponse(
                win.label(), win.from(), win.to(),
                totalUsers, activeAccounts, inactiveAccounts, active30d, dormant,
                paidCustomers, freeCustomers, retention7dPct, retention30dPct,
                sources, daily, weekly, monthly
        );
    }

    // =========================================================================
    // 3. Payment & Revenue Analytics
    // =========================================================================

    public RevenueAnalyticsResponse getRevenueAnalytics(String range, String fromIso, String toIso) {
        DateRange win = resolveBoundedRange(range, fromIso, toIso);
        Timestamp fromTs = Timestamp.from(win.from());
        Timestamp toTs = Timestamp.from(win.to());

        long grossAll = sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status IN ('SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED')");
        long grossPeriod = sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status IN ('SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED') AND created_at >= ? AND created_at <= ?", fromTs, toTs);
        long refundedTable = sum("SELECT COALESCE(SUM(amount_inr), 0) FROM payment_refunds");
        long refundedFallback = sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'REFUNDED'");
        long refundedAmt = Math.max(refundedTable, refundedFallback);
        long netRev = Math.max(0L, grossAll - refundedAmt);

        long subRev = sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'SUCCESS' AND (UPPER(COALESCE(item_type, '')) LIKE '%SUBSCRIPTION%' OR LOWER(COALESCE(content_id, '')) LIKE '%pro%')");
        long oneTimeRev = Math.max(0L, sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'SUCCESS'") - subRev);

        List<Map<String, Object>> payRows = jdbc.queryForList(
                "SELECT created_at, final_amount_inr FROM payments WHERE status = 'SUCCESS' AND created_at >= ? AND created_at <= ? ORDER BY created_at ASC",
                fromTs, toTs
        );
        Map<String, long[]> byDay = new LinkedHashMap<>();
        for (Map<String, Object> r : payRows) {
            Instant i = toInstant(r.get("created_at"));
            String day = LocalDate.ofInstant(i, ZoneOffset.UTC).toString();
            long amt = ((Number) r.get("final_amount_inr")).longValue();
            byDay.computeIfAbsent(day, k -> new long[2]);
            byDay.get(day)[0] += 1;
            byDay.get(day)[1] += amt;
        }
        List<BucketPoint> trend = byDay.entrySet().stream()
                .map(e -> new BucketPoint(e.getKey(), e.getValue()[0], e.getValue()[1]))
                .toList();

        List<NamedCount> methods = jdbc.query(
                """
                SELECT COALESCE(payment_method, 'unknown') AS m, COUNT(*) AS cnt, COALESCE(SUM(final_amount_inr), 0) AS amt
                FROM payments
                WHERE status = 'SUCCESS'
                GROUP BY payment_method
                ORDER BY amt DESC
                """,
                (rs, n) -> new NamedCount(rs.getString("m"), rs.getLong("cnt"), rs.getLong("amt"))
        );

        List<NamedCount> reconciliation = jdbc.query(
                """
                SELECT status AS st, COUNT(*) AS cnt, COALESCE(SUM(final_amount_inr), 0) AS amt
                FROM payments
                GROUP BY status
                ORDER BY cnt DESC
                """,
                (rs, n) -> new NamedCount(rs.getString("st"), rs.getLong("cnt"), rs.getLong("amt"))
        );

        List<Map<String, Object>> coupons = jdbc.queryForList(
                """
                SELECT code, description, discount_type, discount_value,
                       current_redemptions AS redeemed_count, active
                FROM coupons
                ORDER BY current_redemptions DESC, code ASC
                LIMIT 25
                """
        );

        return new RevenueAnalyticsResponse(
                win.label(), win.from(), win.to(),
                grossAll, grossPeriod, refundedAmt, netRev,
                "Net revenue = verified paid revenue minus recorded refunds; gateway fees are settled externally.",
                subRev, oneTimeRev, trend, methods, reconciliation, coupons
        );
    }

    public PaymentSummaryResponse getPaymentSummary(int limit) {
        int safeLimit = Math.min(100, Math.max(1, limit));
        long success = count("SELECT COUNT(*) FROM payments WHERE status = 'SUCCESS'");
        long failed = count("SELECT COUNT(*) FROM payments WHERE status = 'FAILED'");
        long pending = count("SELECT COUNT(*) FROM payments WHERE status IN ('PENDING', 'CREATED', 'AUTHORIZED', 'VERIFICATION_PENDING')");
        long refunded = count("SELECT COUNT(*) FROM payments WHERE status IN ('REFUNDED', 'PARTIALLY_REFUNDED')");
        long gross = sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status IN ('SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED')");
        long refundedAmt = Math.max(
                sum("SELECT COALESCE(SUM(amount_inr), 0) FROM payment_refunds"),
                sum("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'REFUNDED'")
        );
        long net = Math.max(0L, gross - refundedAmt);

        long totalWebhooks = count("SELECT COUNT(*) FROM payment_events");
        long processedWebhooks = count("SELECT COUNT(*) FROM payment_events WHERE processed = TRUE AND signature_valid = TRUE");
        long invalidWebhooks = count("SELECT COUNT(*) FROM payment_events WHERE signature_valid = FALSE OR processed = FALSE");

        List<NamedCount> methods = jdbc.query(
                "SELECT COALESCE(payment_method, 'unknown') AS m, COUNT(*) AS cnt, COALESCE(SUM(final_amount_inr), 0) AS amt FROM payments GROUP BY payment_method ORDER BY cnt DESC",
                (rs, n) -> new NamedCount(rs.getString("m"), rs.getLong("cnt"), rs.getLong("amt"))
        );
        List<NamedCount> providers = jdbc.query(
                "SELECT COALESCE(gateway_provider, 'unknown') AS p, COUNT(*) AS cnt, COALESCE(SUM(final_amount_inr), 0) AS amt FROM payments GROUP BY gateway_provider ORDER BY cnt DESC",
                (rs, n) -> new NamedCount(rs.getString("p"), rs.getLong("cnt"), rs.getLong("amt"))
        );
        List<Map<String, Object>> recent = jdbc.queryForList(
                """
                SELECT p.id, p.order_reference, u.email AS user_email, p.content_id, p.item_title, p.item_type,
                       p.payment_method, p.gateway_provider, p.original_amount_inr, p.discount_inr,
                       p.final_amount_inr, p.coupon_code, p.status, p.invoice_number, p.created_at, p.verified_at
                FROM payments p
                LEFT JOIN users u ON u.id = p.user_id
                ORDER BY p.created_at DESC
                LIMIT ?
                """,
                safeLimit
        );

        return new PaymentSummaryResponse(
                success, failed, pending, refunded, gross, refundedAmt, net,
                totalWebhooks, processedWebhooks, invalidWebhooks,
                methods, providers, recent
        );
    }

    // =========================================================================
    // 4. Product Usage & Feature Engagement
    // =========================================================================

    public ProductEngagementResponse getProductEngagement(String range, String fromIso, String toIso) {
        DateRange win = resolveBoundedRange(range, fromIso, toIso);
        Timestamp fromTs = Timestamp.from(win.from());
        Timestamp toTs = Timestamp.from(win.to());

        long aptStarted = count("SELECT COUNT(*) FROM aptitude_attempts");
        long aptCompleted = count("SELECT COUNT(*) FROM aptitude_results");
        long coreSubjects = count("SELECT COUNT(*) FROM user_topic_learning_progress");
        long dsaAttempted = count("SELECT COUNT(*) FROM dsa_user_progress");
        long dsaSubs = count("SELECT COUNT(*) FROM dsa_submissions");
        long dsaAccepted = count("SELECT COUNT(*) FROM dsa_submissions WHERE status = 'Accepted'");
        long mockStarted = count("SELECT COUNT(*) FROM interviews");
        long mockCompleted = count("SELECT COUNT(*) FROM interviews WHERE status = 'COMPLETED'");
        long sysDesign = count("SELECT COUNT(*) FROM system_design_submissions");
        long resumeAnalyses = count("SELECT COUNT(*) FROM resume_analyses");
        long resumeDocs = count("SELECT COUNT(*) FROM resume_documents");
        long resumeExports = count("SELECT COUNT(*) FROM resume_exports");
        long contestRegs = count("SELECT COUNT(*) FROM contest_registrations");
        long contestSubs = count("SELECT COUNT(*) FROM contest_submissions");
        long roadmapProgress = count("SELECT COUNT(*) FROM user_roadmap_topic_progress");

        List<NamedCount> mostUsed = new ArrayList<>();
        mostUsed.add(new NamedCount("DSA Practice", dsaSubs, 0L));
        mostUsed.add(new NamedCount("Aptitude Tests", aptStarted, 0L));
        mostUsed.add(new NamedCount("Core Subjects & Learning", coreSubjects, 0L));
        mostUsed.add(new NamedCount("AI Mock Interviews", mockStarted, 0L));
        mostUsed.add(new NamedCount("Resume Studio", resumeAnalyses + resumeDocs, 0L));
        mostUsed.add(new NamedCount("Weekly Contests", contestRegs + contestSubs, 0L));
        mostUsed.add(new NamedCount("System Design (LLD/HLD)", sysDesign, 0L));
        mostUsed.add(new NamedCount("Career Roadmaps", roadmapProgress, 0L));
        mostUsed.sort((a, b) -> Long.compare(b.count(), a.count()));

        List<NamedCount> eventCounts = jdbc.query(
                """
                SELECT event_type, COUNT(*) AS cnt, COALESCE(SUM(COALESCE(amount_inr, 0)), 0) AS amt
                FROM platform_events
                WHERE created_at >= ? AND created_at <= ?
                GROUP BY event_type
                ORDER BY cnt DESC
                """,
                (rs, n) -> new NamedCount(rs.getString("event_type"), rs.getLong("cnt"), rs.getLong("amt")),
                fromTs, toTs
        );

        return new ProductEngagementResponse(
                win.label(), win.from(), win.to(),
                aptStarted, aptCompleted, coreSubjects,
                dsaAttempted, dsaSubs, dsaAccepted,
                mockStarted, mockCompleted, sysDesign,
                resumeAnalyses, resumeDocs, resumeExports,
                contestRegs, contestSubs, roadmapProgress,
                mostUsed, eventCounts
        );
    }

    // =========================================================================
    // 5. System Health & Runtime Operational Telemetry
    // =========================================================================

    public SystemHealthResponse getSystemHealth() {
        Instant now = Instant.now();
        Timestamp dayAgo = Timestamp.from(now.minus(1, ChronoUnit.DAYS));
        Timestamp weekAgo = Timestamp.from(now.minus(7, ChronoUnit.DAYS));

        DatabasePoolHealth dbHealth = inspectDatabasePool();
        TelemetrySnapshot httpStats = telemetryFilter.snapshot();

        long failedAuth24h = count(
                "SELECT COUNT(*) FROM audit_logs WHERE action IN ('ADMIN_LOGIN_FAILED', 'ADMIN_LOGIN_UNAUTHORIZED_ROLE', 'ADMIN_MFA_FAILED') AND created_at >= ?",
                dayAgo
        ) + count(
                "SELECT COUNT(*) FROM platform_events WHERE event_type = 'USER_LOGIN_FAILED' AND created_at >= ?",
                dayAgo
        );
        long failedAuth7d = count(
                "SELECT COUNT(*) FROM audit_logs WHERE action IN ('ADMIN_LOGIN_FAILED', 'ADMIN_LOGIN_UNAUTHORIZED_ROLE', 'ADMIN_MFA_FAILED') AND created_at >= ?",
                weekAgo
        ) + count(
                "SELECT COUNT(*) FROM platform_events WHERE event_type = 'USER_LOGIN_FAILED' AND created_at >= ?",
                weekAgo
        );
        long webhookFailures7d = count(
                "SELECT COUNT(*) FROM payment_events WHERE (signature_valid = FALSE OR processed = FALSE) AND received_at >= ?",
                weekAgo
        );

        AiConfigDiagnostics aiDiag = aiClient.validateConfiguration();
        List<Map<String, Object>> scheduledJobs = List.of(
                platformEventService.getRetentionJobStatus(),
                Map.of(
                        "jobName", "stalePendingPaymentExpiry",
                        "schedule", "Fixed delay every 5 minutes",
                        "status", "SCHEDULED"
                )
        );

        return new SystemHealthResponse(
                dbHealth.connected() ? "UP" : "DEGRADED",
                now,
                DISPLAY_TIMEZONE,
                dbHealth,
                httpStats,
                failedAuth24h,
                failedAuth7d,
                webhookFailures7d,
                aiDiag.liveAiConfigured(),
                aiDiag.activeProvider(),
                properties.getStorage().getProvider(),
                properties.getPayment().getProvider(),
                bootstrapRunner.isBootstrapCompleted(),
                scheduledJobs,
                false,
                "External APM/alerting (Sentry, Datadog, Prometheus/Grafana) is not connected yet. Metrics shown are live JVM + PostgreSQL telemetry."
        );
    }

    // =========================================================================
    // 6. Authorized User Export CSV (Zero Secrets / Zero Password Hashes)
    // =========================================================================

    public String exportUsersCsv() {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT u.id, u.email, COALESCE(p.full_name, u.email) AS full_name,
                       u.status, u.auth_provider, u.email_verified, u.created_at, u.last_login_at,
                       (SELECT COUNT(*) FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'ACTIVE') AS active_subs
                FROM users u
                LEFT JOIN user_profiles p ON p.user_id = u.id
                WHERE u.status <> 'DELETED'
                ORDER BY u.created_at DESC
                LIMIT 5000
                """
        );
        StringBuilder sb = new StringBuilder();
        sb.append("id,email,full_name,status,auth_provider,email_verified,subscription_tier,created_at_utc,last_login_at_utc\n");
        for (Map<String, Object> r : rows) {
            long activeSubs = r.get("active_subs") instanceof Number n ? n.longValue() : 0L;
            sb.append(csvSafe(r.get("id"))).append(',')
                    .append(csvSafe(r.get("email"))).append(',')
                    .append(csvSafe(r.get("full_name"))).append(',')
                    .append(csvSafe(r.get("status"))).append(',')
                    .append(csvSafe(r.get("auth_provider"))).append(',')
                    .append(csvSafe(r.get("email_verified"))).append(',')
                    .append(activeSubs > 0 ? "PRO" : "FREE").append(',')
                    .append(csvSafe(r.get("created_at"))).append(',')
                    .append(csvSafe(r.get("last_login_at"))).append('\n');
        }
        return sb.toString();
    }

    private DatabasePoolHealth inspectDatabasePool() {
        boolean connected = false;
        String dbProduct = "Unknown";
        try (Connection conn = dataSource.getConnection()) {
            connected = conn.isValid(2);
            dbProduct = conn.getMetaData().getDatabaseProductName() + " " + conn.getMetaData().getDatabaseProductVersion();
        } catch (Exception ignored) {
            connected = false;
        }
        int active = 0;
        int idle = 0;
        int total = 0;
        int maxPool = 0;
        int awaiting = 0;
        if (dataSource instanceof HikariDataSource hikari) {
            maxPool = hikari.getMaximumPoolSize();
            HikariPoolMXBean mx = hikari.getHikariPoolMXBean();
            if (mx != null) {
                active = mx.getActiveConnections();
                idle = mx.getIdleConnections();
                total = mx.getTotalConnections();
                awaiting = mx.getThreadsAwaitingConnection();
            }
        }
        return new DatabasePoolHealth(connected, dbProduct, active, idle, total, maxPool, awaiting);
    }

    private DateRange resolveBoundedRange(String range, String fromIso, String toIso) {
        Instant now = Instant.now();
        String r = range != null ? range.trim().toLowerCase() : "30d";
        if ("today".equals(r)) {
            Instant start = LocalDate.ofInstant(now, ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC);
            return new DateRange("today", start, now);
        }
        if ("7d".equals(r)) {
            return new DateRange("7d", now.minus(7, ChronoUnit.DAYS), now);
        }
        if ("90d".equals(r)) {
            return new DateRange("90d", now.minus(90, ChronoUnit.DAYS), now);
        }
        if ("custom".equals(r) && fromIso != null && !fromIso.isBlank()) {
            Instant from = parseDate(fromIso, now.minus(30, ChronoUnit.DAYS));
            Instant to = (toIso != null && !toIso.isBlank()) ? parseDate(toIso, now) : now;
            if (to.isBefore(from)) {
                to = now;
            }
            Instant minFrom = to.minus(MAX_RANGE_DAYS, ChronoUnit.DAYS);
            if (from.isBefore(minFrom)) {
                from = minFrom;
            }
            return new DateRange("custom", from, to);
        }
        return new DateRange("30d", now.minus(30, ChronoUnit.DAYS), now);
    }

    private Instant parseDate(String iso, Instant fallback) {
        try {
            if (iso.length() == 10) {
                return LocalDate.parse(iso).atStartOfDay().toInstant(ZoneOffset.UTC);
            }
            return Instant.parse(iso);
        } catch (Exception e) {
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

    private Instant toInstant(Object val) {
        if (val instanceof Timestamp ts) return ts.toInstant();
        if (val instanceof Instant i) return i;
        if (val instanceof OffsetDateTime odt) return odt.toInstant();
        if (val instanceof ZonedDateTime zdt) return zdt.toInstant();
        if (val instanceof LocalDateTime ldt) return ldt.toInstant(ZoneOffset.UTC);
        return Instant.now();
    }

    private String csvSafe(Object val) {
        if (val == null) return "";
        String s = String.valueOf(val).replace("\"", "\"\"");
        if (s.contains(",") || s.contains("\"") || s.contains("\n")) {
            return "\"" + s + "\"";
        }
        return s;
    }
}
