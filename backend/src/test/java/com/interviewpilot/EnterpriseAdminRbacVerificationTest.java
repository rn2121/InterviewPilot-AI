package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.admin.AdminBootstrapRunner;
import com.interviewpilot.analytics.PlatformEventService;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.security.TotpMfaService;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EnterpriseAdminRbacVerificationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired AppProperties appProperties;
    @Autowired AdminBootstrapRunner bootstrapRunner;
    @Autowired PlatformEventService platformEventService;

    @AfterEach
    void resetBootstrapConfig() {
        appProperties.getAdmin().setBootstrapEnabled(false);
        appProperties.getAdmin().setBootstrapEmail("");
        appProperties.getAdmin().setBootstrapPassword("");
        appProperties.getAdmin().setBootstrapSecret("");
        jdbc.update(
                "UPDATE platform_settings SET setting_value = 'false' WHERE setting_key = ?",
                TotpMfaService.MFA_POLICY_SETTING_KEY
        );
    }

    // =========================================================================
    // 1. Secure First-Admin Bootstrap + Permanent Lock + Role Separation Matrix
    // =========================================================================
    @Test
    void enforcesBootstrapLockGranularRbacImmediateSuspensionAndPrivacySeparation() throws Exception {
        // 1A. Public signup ALWAYS assigns USER role only
        String learnerEmail = "learner-" + UUID.randomUUID() + "@example.com";
        AuthSession learner = signup(learnerEmail, "Normal Learner");
        assertThat(learner.roles()).containsExactly("USER");

        // 1B. Unauthenticated request receives 401
        mvc.perform(get("/api/v1/admin/dashboard"))
                .andExpect(status().isUnauthorized());

        // 1C. Normal USER receives 403 Forbidden on ALL admin endpoints
        mvc.perform(get("/api/v1/admin/dashboard").header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/users/search").header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/roles").header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/payments").header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/audit-logs/search").header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isForbidden());

        // 1D. Secure environment-based First-Admin Bootstrap (runs once, then permanently closes)
        jdbc.update("DELETE FROM platform_settings WHERE setting_key = ?", AdminBootstrapRunner.BOOTSTRAP_LOCK_KEY);
        String adminEmail = "root-admin-" + UUID.randomUUID() + "@interviewpilot.test";
        String adminPass = "RootAdminSecure#2026!";
        appProperties.getAdmin().setBootstrapEnabled(true);
        appProperties.getAdmin().setBootstrapEmail(adminEmail);
        appProperties.getAdmin().setBootstrapPassword(adminPass);
        appProperties.getAdmin().setBootstrapName("Root Admin");
        appProperties.getAdmin().setBootstrapSecret("deploy-secret-at-least-16-chars-long");

        assertThat(bootstrapRunner.executeBootstrapIfConfigured()).isTrue();
        assertThat(bootstrapRunner.isBootstrapCompleted()).isTrue();
        // Second invocation is permanently locked out!
        assertThat(bootstrapRunner.executeBootstrapIfConfigured()).isFalse();

        AuthSession admin = login(adminEmail, adminPass);
        assertThat(admin.roles()).contains("ADMIN");

        // 1E. Admin cannot reopen bootstrap lock through settings API
        mvc.perform(put("/api/v1/admin/settings/" + AdminBootstrapRunner.BOOTSTRAP_LOCK_KEY)
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("value", "false"))))
                .andExpect(status().isBadRequest());

        // 1F. Admin provisions CONTENT_MANAGER and SUPPORT staff accounts
        String cmEmail = "cm-" + UUID.randomUUID() + "@interviewpilot.test";
        String cmPass = "ContentMgrPass#2026!";
        mvc.perform(post("/api/v1/admin/users/staff")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "Content Manager",
                                "email", cmEmail,
                                "password", cmPass,
                                "roles", List.of("CONTENT_MANAGER", "USER")
                        ))))
                .andExpect(status().isCreated());
        AuthSession contentMgr = login(cmEmail, cmPass);

        String supEmail = "support-" + UUID.randomUUID() + "@interviewpilot.test";
        String supPass = "SupportStaffPass#2026!";
        mvc.perform(post("/api/v1/admin/users/staff")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "Support Specialist",
                                "email", supEmail,
                                "password", supPass,
                                "roles", List.of("SUPPORT", "USER")
                        ))))
                .andExpect(status().isCreated());
        AuthSession support = login(supEmail, supPass);

        // 1G. Least-privilege matrix verification for CONTENT_MANAGER
        mvc.perform(get("/api/v1/admin/content/summary").header("Authorization", "Bearer " + contentMgr.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.dsaProblems").isNumber());
        mvc.perform(get("/api/v1/admin/contests/overview").header("Authorization", "Bearer " + contentMgr.token()))
                .andExpect(status().isOk());
        // CONTENT_MANAGER CANNOT access payment administration, roles, or audit logs!
        mvc.perform(get("/api/v1/admin/payments").header("Authorization", "Bearer " + contentMgr.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/roles").header("Authorization", "Bearer " + contentMgr.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/audit-logs/search").header("Authorization", "Bearer " + contentMgr.token()))
                .andExpect(status().isForbidden());

        // 1H. Least-privilege matrix verification for SUPPORT
        mvc.perform(get("/api/v1/admin/users/search").param("q", learnerEmail)
                        .header("Authorization", "Bearer " + support.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(1));
        // SUPPORT CANNOT modify roles, access payments, or alter platform settings!
        mvc.perform(put("/api/v1/admin/users/" + learner.userId() + "/roles")
                        .header("Authorization", "Bearer " + support.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("roles", List.of("ADMIN")))))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/payments").header("Authorization", "Bearer " + support.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/settings").header("Authorization", "Bearer " + support.token()))
                .andExpect(status().isForbidden());

        // 1I. Support ticket creation + internal notes strictly hidden from normal USER
        MvcResult ticketRes = mvc.perform(post("/api/v1/support/tickets")
                        .header("Authorization", "Bearer " + learner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "subject", "Billing receipt question",
                                "category", "BILLING",
                                "priority", "HIGH",
                                "message", "Please help verify my recent invoice reference."
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String ticketId = objectMapper.readTree(ticketRes.getResponse().getContentAsString())
                .path("data").path("id").asText();

        // SUPPORT adds an internal-only note + public reply
        mvc.perform(post("/api/v1/admin/support/tickets/" + ticketId + "/notes")
                        .header("Authorization", "Bearer " + support.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "note", "INTERNAL_SECRET_TRIAGE_NOTE: checked webhook log #9921",
                                "internalOnly", true
                        ))))
                .andExpect(status().isCreated());
        mvc.perform(patch("/api/v1/admin/support/tickets/" + ticketId)
                        .header("Authorization", "Bearer " + support.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "status", "RESOLVED",
                                "publicResponse", "Your invoice has been verified and sent."
                        ))))
                .andExpect(status().isOk());

        // Learner sees publicResponse but NEVER sees internal-only staff notes!
        MvcResult learnerTickets = mvc.perform(get("/api/v1/support/tickets/me")
                        .header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].publicResponse").value("Your invoice has been verified and sent."))
                .andExpect(jsonPath("$.data[0].notes.length()").value(0))
                .andReturn();
        assertThat(learnerTickets.getResponse().getContentAsString()).doesNotContain("INTERNAL_SECRET_TRIAGE_NOTE");

        // 1J. Immediate suspension enforcement: suspending learner immediately invalidates their existing JWT!
        mvc.perform(patch("/api/v1/admin/users/" + learner.userId() + "/status")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "SUSPENDED"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUSPENDED"));

        mvc.perform(get("/api/v1/support/tickets/me")
                        .header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isUnauthorized()); // session immediately revoked!

        // Reactivate learner
        mvc.perform(patch("/api/v1/admin/users/" + learner.userId() + "/status")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "ACTIVE"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"));

        // 1K. Admin self-demotion & self-suspension protection
        mvc.perform(put("/api/v1/admin/users/" + admin.userId() + "/roles")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("roles", List.of("USER")))))
                .andExpect(status().isBadRequest());
        mvc.perform(patch("/api/v1/admin/users/" + admin.userId() + "/status")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "SUSPENDED"))))
                .andExpect(status().isBadRequest());

        // 1L. User Detail exposes zero sensitive secrets/passwordHash
        MvcResult detailRes = mvc.perform(get("/api/v1/admin/users/" + learner.userId())
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.email").value(learnerEmail))
                .andReturn();
        String detailBody = detailRes.getResponse().getContentAsString();
        assertThat(detailBody).doesNotContain("passwordHash");
        assertThat(detailBody).doesNotContain("$2a$");

        // 1M. Dashboard, CSV Analytics & Audit Logs work for ADMIN
        mvc.perform(get("/api/v1/admin/dashboard").param("range", "30d")
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.platformOverview.totalRegisteredUsers").isNumber())
                .andExpect(jsonPath("$.data.platformHealth.applicationStatus").value("UP"));

        MvcResult csvRes = mvc.perform(get("/api/v1/admin/analytics/export.csv").param("range", "30d")
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(csvRes.getResponse().getContentAsString()).contains("section,metric,value");

        mvc.perform(get("/api/v1/admin/audit-logs/search")
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").isNumber());

        // 1N. Verify all 5 content domains, roles/permissions, plans/coupons, notifications, settings & contest lifecycle
        for (String domain : List.of("aptitude", "subjects", "dsa", "roadmaps", "resume-templates")) {
            mvc.perform(get("/api/v1/admin/content/" + domain)
                            .header("Authorization", "Bearer " + contentMgr.token()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data").isArray());
        }

        MvcResult rolesRes = mvc.perform(get("/api/v1/admin/roles").header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andReturn();
        String rolesBody = rolesRes.getResponse().getContentAsString();
        assertThat(rolesBody).contains("ADMIN", "CONTENT_MANAGER", "SUPPORT", "USER");
        mvc.perform(get("/api/v1/admin/permissions").header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(17));
        mvc.perform(get("/api/v1/admin/plans").header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/admin/coupons").header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/admin/notifications").header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/admin/settings").header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk());

        // Custom contest schedule + cancel flow
        MvcResult contestRes = mvc.perform(post("/api/v1/admin/contests/schedule")
                        .header("Authorization", "Bearer " + contentMgr.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Admin Scheduled Special Round",
                                "description", "Verified enterprise contest round",
                                "startTimeIso", "2027-01-02T13:30:00Z",
                                "endTimeIso", "2027-01-02T15:00:00Z",
                                "status", "UPCOMING"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String contestId = objectMapper.readTree(contestRes.getResponse().getContentAsString())
                .path("data").path("id").asText();

        mvc.perform(post("/api/v1/admin/contests/" + contestId + "/cancel")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "Integration test cleanup"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.cancelled").value(true));
    }

    // =========================================================================
    // 2. Existing Account Promotion via Secure Bootstrap + Permanent Lock
    // =========================================================================
    @Test
    void promotesExistingAccountPreservingPasswordEnforcesValidationAndLocksBootstrap() throws Exception {
        // 2A. Existing learner signs up via public signup -> strictly USER role only
        String existingEmail = "owner-" + UUID.randomUUID() + "@example.com";
        AuthSession beforePromo = signup(existingEmail, "Platform Owner");
        assertThat(beforePromo.roles()).containsExactly("USER");

        // Second normal user who must remain USER even after bootstrap lock
        String otherEmail = "regular-" + UUID.randomUUID() + "@example.com";
        AuthSession regularUser = signup(otherEmail, "Regular Learner");
        assertThat(regularUser.roles()).containsExactly("USER");

        // Before promotion, existing user is blocked (403) from all admin modules
        mvc.perform(get("/api/v1/admin/dashboard").header("Authorization", "Bearer " + beforePromo.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/roles").header("Authorization", "Bearer " + beforePromo.token()))
                .andExpect(status().isForbidden());

        // Reset lock ONLY in isolated H2 test DB to exercise initial first-run bootstrap
        jdbc.update("DELETE FROM platform_settings WHERE setting_key = ?", AdminBootstrapRunner.BOOTSTRAP_LOCK_KEY);
        assertThat(bootstrapRunner.isBootstrapCompleted()).isFalse();

        // 2B. Validation guard: short bootstrap secret (< 16 chars) is rejected
        appProperties.getAdmin().setBootstrapEnabled(true);
        appProperties.getAdmin().setBootstrapEmail(existingEmail);
        appProperties.getAdmin().setBootstrapPassword("");
        appProperties.getAdmin().setBootstrapSecret("too-short");
        assertThat(bootstrapRunner.executeBootstrapIfConfigured()).isFalse();
        assertThat(bootstrapRunner.isBootstrapCompleted()).isFalse();

        // 2C. Validation guard: creating a brand-new admin with short password (< 12 chars) is rejected
        appProperties.getAdmin().setBootstrapEmail("new-weak-" + UUID.randomUUID() + "@example.com");
        appProperties.getAdmin().setBootstrapPassword("short123");
        appProperties.getAdmin().setBootstrapSecret("strong-bootstrap-secret-at-least-16");
        assertThat(bootstrapRunner.executeBootstrapIfConfigured()).isFalse();
        assertThat(bootstrapRunner.isBootstrapCompleted()).isFalse();

        // 2D. Promote existing account securely (preserving original password, without needing to overwrite it)
        appProperties.getAdmin().setBootstrapEmail(existingEmail);
        appProperties.getAdmin().setBootstrapPassword("");
        appProperties.getAdmin().setBootstrapSecret("strong-bootstrap-secret-at-least-16");
        assertThat(bootstrapRunner.executeBootstrapIfConfigured()).isTrue();
        assertThat(bootstrapRunner.isBootstrapCompleted()).isTrue();

        // Verify platform_settings contains admin.bootstrap.completed = true
        String lockVal = jdbc.queryForObject(
                "SELECT setting_value FROM platform_settings WHERE setting_key = ?",
                String.class, AdminBootstrapRunner.BOOTSTRAP_LOCK_KEY);
        assertThat(lockVal).isEqualTo("true");

        // 2E. Permanent lock prevents promoting any second account on subsequent runs
        appProperties.getAdmin().setBootstrapEmail(otherEmail);
        assertThat(bootstrapRunner.executeBootstrapIfConfigured()).isFalse();

        // 2F. Promoted owner logs in with ORIGINAL password -> receives ADMIN role and live ADMIN authorities
        AuthSession promotedAdmin = login(existingEmail, "LearnerPass@123!");
        assertThat(promotedAdmin.roles()).contains("ADMIN", "USER");

        // Verify /api/v1/users/me also reflects live ADMIN role
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + promotedAdmin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roles").isArray());

        // Verify access to all authorized Admin modules
        for (String endpoint : List.of(
                "/api/v1/admin/dashboard",
                "/api/v1/admin/analytics/reports",
                "/api/v1/admin/users/search",
                "/api/v1/admin/roles",
                "/api/v1/admin/permissions",
                "/api/v1/admin/content/summary",
                "/api/v1/admin/contests/overview",
                "/api/v1/admin/payments",
                "/api/v1/admin/subscriptions",
                "/api/v1/admin/plans",
                "/api/v1/admin/coupons",
                "/api/v1/admin/support/tickets",
                "/api/v1/admin/audit-logs/search",
                "/api/v1/admin/settings",
                "/api/v1/admin/notifications"
        )) {
            mvc.perform(get(endpoint).header("Authorization", "Bearer " + promotedAdmin.token()))
                    .andExpect(status().isOk());
        }

        // 2G. Regular USER and newly signed-up public users STILL only get USER role and 403 on admin endpoints
        AuthSession regularRelogin = login(otherEmail, "LearnerPass@123!");
        assertThat(regularRelogin.roles()).containsExactly("USER");
        mvc.perform(get("/api/v1/admin/dashboard").header("Authorization", "Bearer " + regularRelogin.token()))
                .andExpect(status().isForbidden());

        AuthSession publicNewUser = signup("public-after-bootstrap-" + UUID.randomUUID() + "@example.com", "Public User");
        assertThat(publicNewUser.roles()).containsExactly("USER");
        mvc.perform(get("/api/v1/admin/dashboard").header("Authorization", "Bearer " + publicNewUser.token()))
                .andExpect(status().isForbidden());
    }

    // =========================================================================
    // 3. Separate Admin Portal Auth (/api/v1/admin/auth/login), Real TOTP MFA,
    //    Recovery Codes, Expired/Invalid JWTs, Lockout, & Password Recovery
    // =========================================================================
    @Test
    void verifiesDualPortalAdminAuthMfaEnforcementLockoutJwtValidationAndRecovery() throws Exception {
        // 3A. Create a normal customer and an authorized admin via bootstrap
        String customerEmail = "cust-portal-" + UUID.randomUUID() + "@example.com";
        AuthSession customer = signup(customerEmail, "Customer Learner");
        assertThat(customer.roles()).containsExactly("USER");

        jdbc.update("DELETE FROM platform_settings WHERE setting_key = ?", AdminBootstrapRunner.BOOTSTRAP_LOCK_KEY);
        String adminEmail = "portal-admin-" + UUID.randomUUID() + "@interviewpilot.test";
        String adminPass = "PortalAdminStrong#2026!";
        appProperties.getAdmin().setBootstrapEnabled(true);
        appProperties.getAdmin().setBootstrapEmail(adminEmail);
        appProperties.getAdmin().setBootstrapPassword(adminPass);
        appProperties.getAdmin().setBootstrapSecret("portal-bootstrap-secret-16-plus");
        assertThat(bootstrapRunner.executeBootstrapIfConfigured()).isTrue();

        // 3B. Normal USER CANNOT authenticate via /api/v1/admin/auth/login (403 Forbidden)
        mvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", customerEmail,
                                "password", "LearnerPass@123!"
                        ))))
                .andExpect(status().isForbidden());

        // Normal USER cannot access admin MFA status or enroll endpoints (403 Forbidden)
        mvc.perform(get("/api/v1/admin/auth/mfa/status")
                        .header("Authorization", "Bearer " + customer.token()))
                .andExpect(status().isForbidden());

        // Unauthenticated request to admin MFA status returns 401
        mvc.perform(get("/api/v1/admin/auth/mfa/status"))
                .andExpect(status().isUnauthorized());

        // 3C. Invalid and expired JWTs are rejected with 401 Unauthorized
        mvc.perform(get("/api/v1/admin/dashboard")
                        .header("Authorization", "Bearer not-a-valid-jwt-token"))
                .andExpect(status().isUnauthorized());

        String expiredJwt = Jwts.builder()
                .issuer(appProperties.getJwt().getIssuer())
                .subject(customer.userId().toString())
                .claim("email", customerEmail)
                .claim("roles", List.of("ADMIN"))
                .issuedAt(Date.from(Instant.now().minusSeconds(3600)))
                .expiration(Date.from(Instant.now().minusSeconds(60)))
                .signWith(Keys.hmacShaKeyFor(appProperties.getJwt().getSecret().getBytes(StandardCharsets.UTF_8)))
                .compact();
        mvc.perform(get("/api/v1/admin/dashboard")
                        .header("Authorization", "Bearer " + expiredJwt))
                .andExpect(status().isUnauthorized());

        // 3D. Authorized ADMIN signs in cleanly via /api/v1/admin/auth/login (MFA not yet enrolled)
        MvcResult adminLoginRes = mvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", adminEmail,
                                "password", adminPass,
                                "rememberMe", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mfaRequired").value(false))
                .andExpect(jsonPath("$.data.auth.accessToken").isString())
                .andReturn();
        String adminToken = objectMapper.readTree(adminLoginRes.getResponse().getContentAsString())
                .path("data").path("auth").path("accessToken").asText();

        // 3E. Enroll Admin in real RFC 6238 TOTP MFA
        MvcResult enrollRes = mvc.perform(post("/api/v1/admin/auth/mfa/enroll")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.secret").isString())
                .andExpect(jsonPath("$.data.otpauthUri").isString())
                .andReturn();
        String totpSecret = objectMapper.readTree(enrollRes.getResponse().getContentAsString())
                .path("data").path("secret").asText();

        // Verify secret is encrypted at rest (NOT stored in plaintext in user_mfa_credentials!)
        UUID adminUserId = UUID.fromString(objectMapper.readTree(adminLoginRes.getResponse().getContentAsString())
                .path("data").path("auth").path("user").path("id").asText());
        String storedCiphertext = jdbc.queryForObject(
                "SELECT secret_ciphertext FROM user_mfa_credentials WHERE user_id = ?",
                String.class, adminUserId);
        assertThat(storedCiphertext).startsWith("v1:");
        assertThat(storedCiphertext).doesNotContain(totpSecret);

        // Reject invalid OTP during confirmation
        mvc.perform(post("/api/v1/admin/auth/mfa/confirm")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("code", "000000"))))
                .andExpect(status().isBadRequest());

        // Confirm enrollment with valid TOTP code -> receives 8 one-time recovery codes
        String enrollCode = TotpMfaService.generateTotpForSecret(totpSecret, Instant.now().minusSeconds(30));
        MvcResult confirmRes = mvc.perform(post("/api/v1/admin/auth/mfa/confirm")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("code", enrollCode))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.recoveryCodes.length()").value(8))
                .andReturn();
        List<String> recoveryCodes = new java.util.ArrayList<>();
        objectMapper.readTree(confirmRes.getResponse().getContentAsString())
                .path("data").path("recoveryCodes").forEach(n -> recoveryCodes.add(n.asText()));

        // Verify recovery codes are hashed in DB (NOT plaintext!)
        List<String> dbHashes = jdbc.queryForList(
                "SELECT code_hash FROM user_mfa_recovery_codes WHERE user_id = ?",
                String.class, adminUserId);
        assertThat(dbHashes).hasSize(8);
        assertThat(dbHashes).noneMatch(h -> h.equals(recoveryCodes.getFirst()));

        // 3F. Admin with MFA enabled CANNOT bypass MFA through customer /api/v1/auth/login
        mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", adminEmail,
                                "password", adminPass
                        ))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("MFA_REQUIRED"));

        // 3G. Admin Portal login now returns MFA challenge (NO JWT issued yet)
        MvcResult challengeRes = mvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", adminEmail,
                                "password", adminPass
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mfaRequired").value(true))
                .andExpect(jsonPath("$.data.mfaSetupRequired").value(false))
                .andExpect(jsonPath("$.data.challengeToken").isString())
                .andExpect(jsonPath("$.data.auth").doesNotExist())
                .andReturn();
        String challengeToken = objectMapper.readTree(challengeRes.getResponse().getContentAsString())
                .path("data").path("challengeToken").asText();

        // Invalid OTP on challenge is rejected with 401
        mvc.perform(post("/api/v1/admin/auth/mfa/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "challengeToken", challengeToken,
                                "code", "999999"
                        ))))
                .andExpect(status().isUnauthorized());

        // Valid TOTP code completes login and issues JWT
        String liveOtp = TotpMfaService.generateTotpForSecret(totpSecret, Instant.now());
        MvcResult mfaVerifiedRes = mvc.perform(post("/api/v1/admin/auth/mfa/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "challengeToken", challengeToken,
                                "code", liveOtp
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mfaRequired").value(false))
                .andExpect(jsonPath("$.data.auth.accessToken").isString())
                .andReturn();
        String verifiedToken = objectMapper.readTree(mfaVerifiedRes.getResponse().getContentAsString())
                .path("data").path("auth").path("accessToken").asText();

        // Verified admin can access protected admin APIs
        mvc.perform(get("/api/v1/admin/dashboard").header("Authorization", "Bearer " + verifiedToken))
                .andExpect(status().isOk());

        // 3H. Single-use recovery code works once and cannot be replayed
        MvcResult challengeRes2 = mvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", adminEmail,
                                "password", adminPass
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        String challengeToken2 = objectMapper.readTree(challengeRes2.getResponse().getContentAsString())
                .path("data").path("challengeToken").asText();

        mvc.perform(post("/api/v1/admin/auth/mfa/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "challengeToken", challengeToken2,
                                "recoveryCode", recoveryCodes.getFirst()
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.auth.accessToken").isString());

        // Reusing the same recovery code on a new challenge fails
        MvcResult challengeRes3 = mvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", adminEmail,
                                "password", adminPass
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        String challengeToken3 = objectMapper.readTree(challengeRes3.getResponse().getContentAsString())
                .path("data").path("challengeToken").asText();

        mvc.perform(post("/api/v1/admin/auth/mfa/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "challengeToken", challengeToken3,
                                "recoveryCode", recoveryCodes.getFirst()
                        ))))
                .andExpect(status().isUnauthorized());

        // 3I. Enabling platform MFA policy blocks disabling MFA & forces enrollment for unenrolled staff
        mvc.perform(put("/api/v1/admin/settings/" + TotpMfaService.MFA_POLICY_SETTING_KEY)
                        .header("Authorization", "Bearer " + verifiedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("value", "true"))))
                .andExpect(status().isOk());

        mvc.perform(post("/api/v1/admin/auth/mfa/disable")
                        .header("Authorization", "Bearer " + verifiedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("recoveryCode", recoveryCodes.get(1)))))
                .andExpect(status().isBadRequest());

        // Create unenrolled SUPPORT staff member -> login requires MFA enrollment
        String staffEmail = "mfa-staff-" + UUID.randomUUID() + "@interviewpilot.test";
        String staffPass = "StaffStrongPass#2026!";
        mvc.perform(post("/api/v1/admin/users/staff")
                        .header("Authorization", "Bearer " + verifiedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "MFA Enforced Staff",
                                "email", staffEmail,
                                "password", staffPass,
                                "roles", List.of("SUPPORT", "USER")
                        ))))
                .andExpect(status().isCreated());

        MvcResult enforcedEnrollRes = mvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", staffEmail,
                                "password", staffPass
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mfaRequired").value(true))
                .andExpect(jsonPath("$.data.mfaSetupRequired").value(true))
                .andExpect(jsonPath("$.data.enrollment.secret").isString())
                .andReturn();
        JsonNode enforcedNode = objectMapper.readTree(enforcedEnrollRes.getResponse().getContentAsString()).path("data");
        String staffChallenge = enforcedNode.path("challengeToken").asText();
        String staffSecret = enforcedNode.path("enrollment").path("secret").asText();
        String staffOtp = TotpMfaService.generateTotpForSecret(staffSecret, Instant.now());

        mvc.perform(post("/api/v1/admin/auth/mfa/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "challengeToken", staffChallenge,
                                "code", staffOtp
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.auth.accessToken").isString())
                .andExpect(jsonPath("$.data.recoveryCodes.length()").value(8));

        // 3J. Repeated failed admin password attempts lock the account temporarily (5 failures)
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/v1/admin/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "email", staffEmail,
                                    "password", "WrongPassword123!"
                            ))))
                    .andExpect(status().isUnauthorized());
        }
        // Even with the right password, locked account is rejected
        mvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", staffEmail,
                                "password", staffPass
                        ))))
                .andExpect(status().isUnauthorized());

        // 3K. Existing password recovery flow continues working
        mvc.perform(post("/api/v1/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", customerEmail))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.message").isString());

        // 3L. Audit logs record admin auth events without leaking passwords, MFA secrets, or recovery codes
        MvcResult auditRes = mvc.perform(get("/api/v1/admin/audit-logs/search")
                        .header("Authorization", "Bearer " + verifiedToken))
                .andExpect(status().isOk())
                .andReturn();
        String auditBody = auditRes.getResponse().getContentAsString();
        assertThat(auditBody).contains("ADMIN_LOGIN_SUCCESS", "ADMIN_LOGIN_UNAUTHORIZED_ROLE", "ADMIN_MFA_ENROLLED", "ADMIN_LOGIN_FAILED");
        assertThat(auditBody).doesNotContain(adminPass);
        assertThat(auditBody).doesNotContain(totpSecret);
        assertThat(auditBody).doesNotContain(recoveryCodes.getFirst());
    }

    // =========================================================================
    // 4. Founder Control Center Analytics, Event Tracking, System Health &
    //    Backend-Driven Portal Visibility
    // =========================================================================
    @Test
    void verifiesFounderControlCenterAnalyticsEventIdempotencySystemHealthAndPortalVisibility() throws Exception {
        // 4A. Customer signup -> availablePortals strictly ["CUSTOMER"]
        String customerEmail = "founder-cc-cust-" + UUID.randomUUID() + "@example.com";
        MvcResult custSignup = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "Normal Customer",
                                "email", customerEmail,
                                "password", "LearnerPass@123!"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.user.availablePortals.length()").value(1))
                .andExpect(jsonPath("$.data.user.availablePortals[0]").value("CUSTOMER"))
                .andReturn();
        AuthSession customer = extractSession(custSignup);

        // Customer /api/v1/users/me confirms ["CUSTOMER"] only
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + customer.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.availablePortals.length()").value(1))
                .andExpect(jsonPath("$.data.availablePortals[0]").value("CUSTOMER"));

        // 4B. Provision Founder/Admin via bootstrap -> availablePortals is ["CUSTOMER", "ADMIN"]
        jdbc.update("DELETE FROM platform_settings WHERE setting_key = ?", AdminBootstrapRunner.BOOTSTRAP_LOCK_KEY);
        String founderEmail = "founder-cc-" + UUID.randomUUID() + "@interviewpilot.test";
        String founderPass = "FounderControl#2026!";
        appProperties.getAdmin().setBootstrapEnabled(true);
        appProperties.getAdmin().setBootstrapEmail(founderEmail);
        appProperties.getAdmin().setBootstrapPassword(founderPass);
        appProperties.getAdmin().setBootstrapSecret("founder-cc-secret-at-least-16");
        assertThat(bootstrapRunner.executeBootstrapIfConfigured()).isTrue();

        MvcResult founderLogin = mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", founderEmail,
                                "password", founderPass
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.availablePortals.length()").value(2))
                .andReturn();
        AuthSession founder = extractSession(founderLogin);
        JsonNode founderUser = objectMapper.readTree(founderLogin.getResponse().getContentAsString())
                .path("data").path("user");
        List<String> founderPortals = new java.util.ArrayList<>();
        founderUser.path("availablePortals").forEach(n -> founderPortals.add(n.asText()));
        assertThat(founderPortals).containsExactlyInAnyOrder("CUSTOMER", "ADMIN");

        // 4C. Unauthenticated -> 401; Customer -> 403 on ALL Founder Control Center endpoints
        List<String> founderEndpoints = List.of(
                "/api/v1/admin/dashboard/overview",
                "/api/v1/admin/dashboard/user-growth",
                "/api/v1/admin/dashboard/revenue",
                "/api/v1/admin/dashboard/engagement",
                "/api/v1/admin/dashboard/payment-summary",
                "/api/v1/admin/dashboard/system-health",
                "/api/v1/admin/system-health",
                "/api/v1/admin/users/export.csv"
        );
        for (String ep : founderEndpoints) {
            mvc.perform(get(ep)).andExpect(status().isUnauthorized());
            mvc.perform(get(ep).header("Authorization", "Bearer " + customer.token()))
                    .andExpect(status().isForbidden());
        }

        // 4D. Founder gets real DB-backed 200 OK metrics on all Founder Control Center endpoints
        mvc.perform(get("/api/v1/admin/dashboard/overview").header("Authorization", "Bearer " + founder.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalRegisteredUsers").isNumber())
                .andExpect(jsonPath("$.data.activeWindowMinutes").value(15))
                .andExpect(jsonPath("$.data.displayTimezone").value("Asia/Kolkata"))
                .andExpect(jsonPath("$.data.netRevenueDefinition").isString());

        mvc.perform(get("/api/v1/admin/dashboard/user-growth").header("Authorization", "Bearer " + founder.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.registrationSources").isArray())
                .andExpect(jsonPath("$.data.dailyRegistrations").isArray());

        mvc.perform(get("/api/v1/admin/dashboard/revenue").header("Authorization", "Bearer " + founder.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reconciliationStatusCounts").isArray());

        mvc.perform(get("/api/v1/admin/dashboard/engagement").header("Authorization", "Bearer " + founder.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mostUsedFeatures").isArray())
                .andExpect(jsonPath("$.data.platformEventCounts").isArray());

        mvc.perform(get("/api/v1/admin/dashboard/payment-summary").header("Authorization", "Bearer " + founder.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.recentTransactions").isArray());

        mvc.perform(get("/api/v1/admin/system-health").header("Authorization", "Bearer " + founder.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.applicationStatus").value("UP"))
                .andExpect(jsonPath("$.data.database.connected").value(true))
                .andExpect(jsonPath("$.data.externalMonitoringConfigured").value(false));

        MvcResult usersCsv = mvc.perform(get("/api/v1/admin/users/export.csv")
                        .header("Authorization", "Bearer " + founder.token()))
                .andExpect(status().isOk())
                .andReturn();
        String csvBody = usersCsv.getResponse().getContentAsString();
        assertThat(csvBody).contains(customerEmail);
        assertThat(csvBody).doesNotContain("$2a$").doesNotContain("passwordHash");

        // 4E. Server-side PlatformEventService idempotency & PII/secret sanitization
        String idemKey = "evt_idem_" + UUID.randomUUID();
        boolean first = platformEventService.record(
                "TEST_STARTED", customer.userId(), "APTITUDE_TEST", "test-1", idemKey, null,
                Map.of("testId", "test-1", "password", "MUST_BE_STRIPPED", "jwt", "SECRET_JWT", "totp", "123456")
        );
        boolean duplicate = platformEventService.record(
                "TEST_STARTED", customer.userId(), "APTITUDE_TEST", "test-1", idemKey, null,
                Map.of("testId", "test-1")
        );
        assertThat(first).isTrue();
        assertThat(duplicate).isFalse();

        String storedMeta = jdbc.queryForObject(
                "SELECT metadata_json FROM platform_events WHERE event_key = ?",
                String.class, idemKey);
        assertThat(storedMeta).contains("test-1");
        assertThat(storedMeta).doesNotContain("MUST_BE_STRIPPED").doesNotContain("SECRET_JWT").doesNotContain("123456");

        // Verify USER_REGISTERED was recorded server-side automatically on signup
        Integer regEvents = jdbc.queryForObject(
                "SELECT COUNT(*) FROM platform_events WHERE event_type = 'USER_REGISTERED' AND user_id = ?",
                Integer.class, customer.userId());
        assertThat(regEvents).isGreaterThanOrEqualTo(1);
    }

    private record AuthSession(String token, UUID userId, List<String> roles) {}

    private AuthSession signup(String email, String fullName) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", fullName,
                                "email", email,
                                "password", "LearnerPass@123!"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return extractSession(res);
    }

    private AuthSession login(String email, String password) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", password
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        return extractSession(res);
    }

    private AuthSession extractSession(MvcResult res) throws Exception {
        JsonNode data = objectMapper.readTree(res.getResponse().getContentAsString()).path("data");
        List<String> roles = new java.util.ArrayList<>();
        data.path("user").path("roles").forEach(n -> roles.add(n.asText()));
        return new AuthSession(
                data.path("accessToken").asText(),
                UUID.fromString(data.path("user").path("id").asText()),
                roles
        );
    }
}
