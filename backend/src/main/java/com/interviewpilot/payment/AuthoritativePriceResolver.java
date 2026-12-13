package com.interviewpilot.payment;

import com.interviewpilot.exception.ApiException;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Authoritative Server-Side Catalog Price Resolver.
 * NEVER trusts client-provided prices — always looks up the configured price from PostgreSQL.
 */
@Service
public class AuthoritativePriceResolver {

    private static final Pattern APTITUDE_TEST_NUM = Pattern.compile("^apt-.+-test-(\\d{2})$");

    public record ResolvedCatalogItem(
            String contentId,
            String contentType,
            String itemTitle,
            String itemType,
            int priceInr,
            boolean free
    ) {}

    private final JdbcTemplate jdbc;

    public AuthoritativePriceResolver(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public ResolvedCatalogItem resolve(String contentId, String requestedContentType) {
        if (contentId == null || contentId.isBlank()) {
            throw ApiException.badRequest("contentId is required");
        }
        String cid = contentId.trim();

        // 1. Subscription plans / bundles / packs
        List<Map<String, Object>> plans = jdbc.queryForList(
                "SELECT id, entitlement_id, name, kind, price_inr FROM subscription_plans WHERE active = TRUE AND (entitlement_id = ? OR id = ?)",
                cid, cid
        );
        if (!plans.isEmpty()) {
            Map<String, Object> row = plans.getFirst();
            String kind = String.valueOf(row.get("kind"));
            String cType = switch (kind) {
                case "interview-pack" -> "interview_pack";
                case "test-bundle" -> "test_bundle";
                default -> "subscription";
            };
            String iType = switch (kind) {
                case "interview-pack" -> "Interview Pack";
                case "test-bundle" -> "Test Bundle";
                default -> "Subscription";
            };
            int price = ((Number) row.get("price_inr")).intValue();
            return new ResolvedCatalogItem(String.valueOf(row.get("entitlement_id")), cType, String.valueOf(row.get("name")), iType, price, price == 0);
        }

        // 2. Aptitude tests in DB
        List<Map<String, Object>> apt = jdbc.queryForList(
                "SELECT id, title, is_free, price_inr, module_kind FROM aptitude_tests WHERE id = ? AND active = TRUE",
                cid
        );
        if (!apt.isEmpty()) {
            Map<String, Object> row = apt.getFirst();
            boolean isFree = Boolean.TRUE.equals(row.get("is_free"));
            int price = isFree ? 0 : ((Number) row.get("price_inr")).intValue();
            boolean isCore = "CORE_SUBJECT".equalsIgnoreCase(String.valueOf(row.get("module_kind"))) || cid.startsWith("core-");
            return new ResolvedCatalogItem(cid, isCore ? "core_subject_mock" : "aptitude_test",
                    String.valueOf(row.get("title")), isCore ? "Core Subject Mock" : "Aptitude Test", price, isFree);
        }

        // 3. Deterministic pricing tier rule for full 940-test aptitude catalog (`apt-*-test-03..20`)
        Matcher m = APTITUDE_TEST_NUM.matcher(cid);
        if (m.matches()) {
            int testNum = Integer.parseInt(m.group(1));
            if (testNum <= 2) {
                return new ResolvedCatalogItem(cid, "aptitude_test", "Aptitude Test " + cid, "Aptitude Test", 0, true);
            }
            int tierPrice = testNum <= 8 ? 29 : (testNum <= 14 ? 39 : 49);
            return new ResolvedCatalogItem(cid, "aptitude_test", "Aptitude Test " + cid, "Aptitude Test", tierPrice, false);
        }

        // 3b. Core subject mock tests (`core-*-mock-1` free, `core-*-mock-2` paid ₹49)
        if (cid.startsWith("core-") && cid.contains("-mock-")) {
            boolean isFreeMock = cid.endsWith("-mock-1");
            String subjectLabel = cid.replaceFirst("^core-", "").replaceFirst("-mock-\\d+$", "").toUpperCase();
            return new ResolvedCatalogItem(
                    cid, "core_subject_mock", subjectLabel + " Interview Mock Test",
                    "Core Subject Mock", isFreeMock ? 0 : 49, isFreeMock);
        }

        // 4. Core subjects / topics
        List<Map<String, Object>> subTopic = jdbc.queryForList(
                "SELECT id, title, is_free, price_inr FROM subject_topics WHERE id = ?", cid);
        if (!subTopic.isEmpty()) {
            Map<String, Object> r = subTopic.getFirst();
            boolean isFree = Boolean.TRUE.equals(r.get("is_free"));
            return new ResolvedCatalogItem(cid, "core_subject_mock", String.valueOf(r.get("title")),
                    "Core Subject Mock", isFree ? 0 : ((Number) r.get("price_inr")).intValue(), isFree);
        }

        // 5. Learning courses / lessons
        List<Map<String, Object>> lesson = jdbc.queryForList(
                "SELECT id, title, is_free, price_inr FROM learning_lessons WHERE id = ?", cid);
        if (!lesson.isEmpty()) {
            Map<String, Object> r = lesson.getFirst();
            boolean isFree = Boolean.TRUE.equals(r.get("is_free"));
            return new ResolvedCatalogItem(cid, "learning_lesson", String.valueOf(r.get("title")),
                    "Learning Lesson", isFree ? 0 : ((Number) r.get("price_inr")).intValue(), isFree);
        }

        // 6. DSA problems
        List<Map<String, Object>> dsa = jdbc.queryForList(
                "SELECT id, title, is_free, price_inr FROM dsa_problems WHERE id = ?", cid);
        if (!dsa.isEmpty()) {
            Map<String, Object> r = dsa.getFirst();
            boolean isFree = Boolean.TRUE.equals(r.get("is_free"));
            return new ResolvedCatalogItem(cid, "dsa_problem", String.valueOf(r.get("title")),
                    "DSA Problem", isFree ? 0 : ((Number) r.get("price_inr")).intValue(), isFree);
        }

        // 7. System Design topics & problems
        List<Map<String, Object>> sdTopic = jdbc.queryForList(
                "SELECT id, category_id, title, is_free, price_inr FROM system_design_topics WHERE id = ?", cid);
        if (!sdTopic.isEmpty()) {
            Map<String, Object> r = sdTopic.getFirst();
            boolean isFree = Boolean.TRUE.equals(r.get("is_free"));
            String cType = "LLD".equalsIgnoreCase(String.valueOf(r.get("category_id"))) ? "system_design_lld" : "system_design_hld";
            return new ResolvedCatalogItem(cid, cType, String.valueOf(r.get("title")),
                    "System Design", isFree ? 0 : ((Number) r.get("price_inr")).intValue(), isFree);
        }
        List<Map<String, Object>> sdProb = jdbc.queryForList(
                "SELECT id, category_id, title, is_free, price_inr FROM system_design_problems WHERE id = ?", cid);
        if (!sdProb.isEmpty()) {
            Map<String, Object> r = sdProb.getFirst();
            boolean isFree = Boolean.TRUE.equals(r.get("is_free"));
            String cType = "LLD".equalsIgnoreCase(String.valueOf(r.get("category_id"))) ? "system_design_lld" : "system_design_hld";
            return new ResolvedCatalogItem(cid, cType, String.valueOf(r.get("title")),
                    "System Design", isFree ? 0 : ((Number) r.get("price_inr")).intValue(), isFree);
        }

        throw ApiException.notFound("Purchasable catalog item not found: " + cid);
    }
}
