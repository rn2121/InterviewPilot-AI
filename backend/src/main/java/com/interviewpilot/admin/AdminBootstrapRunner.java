package com.interviewpilot.admin;

import com.interviewpilot.config.AppProperties;
import com.interviewpilot.security.RbacService;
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
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Secure, idempotent First-Admin Provisioning Runner.
 *
 * Security Guarantees:
 * - ZERO hardcoded default admin credentials in source code.
 * - Inactive by default (`app.admin.bootstrap-enabled=false`).
 * - Requires explicit environment variables (`ADMIN_BOOTSTRAP_ENABLED=true`,
 *   `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` >= 12 chars, `ADMIN_BOOTSTRAP_SECRET` >= 16 chars).
 * - Permanently closes itself after initial provisioning via `platform_settings` key
 *   `admin.bootstrap.completed = true` so subsequent restarts never re-open bootstrap.
 * - Hashes password with BCrypt via PasswordEncoder and records an immutable audit event.
 */
@Component
public class AdminBootstrapRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrapRunner.class);
    public static final String BOOTSTRAP_LOCK_KEY = "admin.bootstrap.completed";

    private final AppProperties properties;
    private final RbacService rbacService;
    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final UserProfileRepository profileRepository;
    private final UserPreferencesRepository preferencesRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditLogService auditLogService;
    private final JdbcTemplate jdbc;

    public AdminBootstrapRunner(
            AppProperties properties,
            RbacService rbacService,
            UserRepository userRepository,
            RoleRepository roleRepository,
            UserProfileRepository profileRepository,
            UserPreferencesRepository preferencesRepository,
            PasswordEncoder passwordEncoder,
            AuditLogService auditLogService,
            JdbcTemplate jdbc
    ) {
        this.properties = properties;
        this.rbacService = rbacService;
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.profileRepository = profileRepository;
        this.preferencesRepository = preferencesRepository;
        this.passwordEncoder = passwordEncoder;
        this.auditLogService = auditLogService;
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        rbacService.ensureRbacCatalogSeeded();
        executeBootstrapIfConfigured();
    }

    @Transactional
    public boolean executeBootstrapIfConfigured() {
        AppProperties.AdminBootstrap cfg = properties.getAdmin();
        if (!cfg.isBootstrapEnabled()) {
            return false;
        }
        if (isBootstrapCompleted()) {
            log.info("[AdminBootstrap] Initial admin bootstrap is permanently closed (already completed).");
            return false;
        }

        String email = cfg.getBootstrapEmail() != null ? cfg.getBootstrapEmail().trim().toLowerCase() : "";
        String password = cfg.getBootstrapPassword() != null ? cfg.getBootstrapPassword() : "";
        String secret = cfg.getBootstrapSecret() != null ? cfg.getBootstrapSecret().trim() : "";
        String fullName = cfg.getBootstrapName() != null && !cfg.getBootstrapName().isBlank()
                ? cfg.getBootstrapName().trim() : "Platform Administrator";

        if (email.isBlank() || !email.contains("@") || secret.length() < 16) {
            log.warn("[AdminBootstrap] Skipped: ADMIN_BOOTSTRAP_ENABLED=true requires valid ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_SECRET (min 16 chars).");
            return false;
        }

        RoleEntity adminRole = roleRepository.findByName("ADMIN")
                .orElseThrow(() -> new IllegalStateException("ADMIN role missing"));
        RoleEntity userRole = roleRepository.findByName("USER")
                .orElseThrow(() -> new IllegalStateException("USER role missing"));

        UserEntity adminUser = userRepository.findByEmailIgnoreCase(email).orElse(null);
        boolean promotedExistingUser = false;
        if (adminUser == null) {
            if (password.length() < 12) {
                log.warn("[AdminBootstrap] Skipped: creating a new initial ADMIN account requires ADMIN_BOOTSTRAP_PASSWORD (min 12 chars).");
                return false;
            }
            UUID userId = UUID.randomUUID();
            adminUser = new UserEntity();
            adminUser.setId(userId);
            adminUser.setEmail(email);
            adminUser.setPasswordHash(passwordEncoder.encode(password));
            adminUser.setAuthProvider("EMAIL");
            adminUser.setStatus("ACTIVE");
            adminUser.setEmailVerified(true);
            adminUser.setInterviewCredits(10);
            adminUser.setRoles(new HashSet<>(Set.of(adminRole, userRole)));
            userRepository.saveAndFlush(adminUser);

            UserProfileEntity profile = new UserProfileEntity();
            profile.setUserId(userId);
            profile.setFullName(fullName);
            profile.setProfileType("Working Professional");
            profile.setTargetRole("Platform Administrator");
            profile.setOnboardingCompleted(true);
            profileRepository.save(profile);

            UserPreferencesEntity prefs = new UserPreferencesEntity();
            prefs.setUserId(userId);
            preferencesRepository.save(prefs);
        } else {
            promotedExistingUser = true;
            Set<RoleEntity> roles = new HashSet<>(adminUser.getRoles());
            if (roles.stream().noneMatch(r -> "ADMIN".equals(r.getName()))) {
                roles.add(adminRole);
            }
            adminUser.setRoles(roles);
            adminUser.setStatus("ACTIVE");
            adminUser.setEmailVerified(true);
            userRepository.saveAndFlush(adminUser);
        }

        markBootstrapCompleted(adminUser.getId());
        auditLogService.record(
                adminUser.getId(),
                "ADMIN_BOOTSTRAP_COMPLETED",
                "USER",
                adminUser.getId().toString(),
                "127.0.0.1",
                Map.of(
                        "email", email,
                        "promotedExistingUser", promotedExistingUser,
                        "bootstrapClosed", true
                )
        );
        log.info(
                "[AdminBootstrap] First administrator {} securely and bootstrap mechanism permanently closed.",
                promotedExistingUser ? "promoted from existing account (existing password preserved)" : "provisioned"
        );
        return true;
    }

    public boolean isBootstrapCompleted() {
        List<String> vals = jdbc.query(
                "SELECT setting_value FROM platform_settings WHERE setting_key = ?",
                (rs, n) -> rs.getString("setting_value"),
                BOOTSTRAP_LOCK_KEY
        );
        return !vals.isEmpty() && "true".equalsIgnoreCase(vals.getFirst());
    }

    private void markBootstrapCompleted(UUID adminUserId) {
        Integer exists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM platform_settings WHERE setting_key = ?",
                Integer.class, BOOTSTRAP_LOCK_KEY);
        if (exists == null || exists == 0) {
            jdbc.update(
                    "INSERT INTO platform_settings (setting_key, setting_value, category, description, updated_by_user_id, updated_at) VALUES (?,?,?,?,?,?)",
                    BOOTSTRAP_LOCK_KEY, "true", "SECURITY",
                    "Permanently locks the first-admin environment bootstrap after initial provisioning.",
                    adminUserId, Timestamp.from(Instant.now()));
        } else {
            jdbc.update(
                    "UPDATE platform_settings SET setting_value = 'true', updated_by_user_id = ?, updated_at = ? WHERE setting_key = ?",
                    adminUserId, Timestamp.from(Instant.now()), BOOTSTRAP_LOCK_KEY);
        }
    }
}
