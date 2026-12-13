package com.interviewpilot.security;

import com.interviewpilot.admin.AuditLogService;
import com.interviewpilot.auth.AuthDtos.MfaEnrollmentSetupView;
import com.interviewpilot.auth.AuthDtos.MfaStatusView;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import jakarta.transaction.Transactional;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * RFC 6238 TOTP Multi-Factor Authentication Service for Platform Administrators.
 *
 * Security Invariants:
 * - TOTP secrets are encrypted at rest with AES-256-GCM (never stored in plaintext).
 * - Recovery codes and login challenge tokens are stored solely as SHA-256 hashes.
 * - Replay protection tracks the last verified 30-second time step per user.
 * - Progressive lockout blocks repeated failed MFA attempts for 15 minutes.
 * - Secrets, OTP codes, and recovery codes are NEVER written to logs or audit details.
 */
@Service
public class TotpMfaService {

    public static final String MFA_POLICY_SETTING_KEY = "auth.admin_mfa_required";
    public static final String PURPOSE_LOGIN_VERIFY = "LOGIN_VERIFY";
    public static final String PURPOSE_ENROLL_REQUIRED = "ENROLL_REQUIRED";
    public static final long CHALLENGE_TTL_SECONDS = 300; // 5 minutes
    private static final int MAX_MFA_FAILURES = 5;
    private static final long MFA_LOCKOUT_SECONDS = 900; // 15 minutes
    private static final int TOTP_DIGITS = 6;
    private static final long TOTP_PERIOD_SECONDS = 30L;
    private static final int CLOCK_SKEW_STEPS = 1;
    private static final int RECOVERY_CODE_COUNT = 8;
    private static final String ISSUER = "InterviewPilot Admin";
    private static final String BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    private static final String RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final SecureRandom secureRandom = new SecureRandom();
    private final JdbcTemplate jdbc;
    private final AuditLogService auditLogService;
    private final SecretKeySpec aesKey;

    public TotpMfaService(JdbcTemplate jdbc, AuditLogService auditLogService, AppProperties properties) {
        this.jdbc = jdbc;
        this.auditLogService = auditLogService;
        this.aesKey = deriveAesKey(properties);
    }

    public record ChallengeCreated(String rawToken, long expiresInSeconds) {}

    public record ChallengeVerificationResult(
            UUID userId,
            boolean rememberMe,
            String method,
            List<String> newlyIssuedRecoveryCodes
    ) {}

    public boolean isAdminMfaPolicyRequired() {
        List<String> vals = jdbc.query(
                "SELECT setting_value FROM platform_settings WHERE setting_key = ?",
                (rs, n) -> rs.getString("setting_value"),
                MFA_POLICY_SETTING_KEY
        );
        return !vals.isEmpty() && "true".equalsIgnoreCase(vals.getFirst());
    }

    public boolean isMfaEnabled(UUID userId) {
        List<Boolean> vals = jdbc.query(
                "SELECT enabled FROM user_mfa_credentials WHERE user_id = ?",
                (rs, n) -> rs.getBoolean("enabled"),
                userId
        );
        return !vals.isEmpty() && Boolean.TRUE.equals(vals.getFirst());
    }

    public MfaStatusView getMfaStatus(UUID userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT enabled, enrolled_at FROM user_mfa_credentials WHERE user_id = ?",
                userId
        );
        boolean enabled = false;
        Instant enrolledAt = null;
        if (!rows.isEmpty()) {
            Object en = rows.getFirst().get("enabled");
            enabled = Boolean.TRUE.equals(en);
            Object ts = rows.getFirst().get("enrolled_at");
            if (ts instanceof Timestamp t) {
                enrolledAt = t.toInstant();
            } else if (ts instanceof Instant i) {
                enrolledAt = i;
            }
        }
        Integer remaining = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL",
                Integer.class, userId
        );
        return new MfaStatusView(enabled, isAdminMfaPolicyRequired(), enrolledAt, remaining != null ? remaining : 0);
    }

    /**
     * Generates a fresh 160-bit TOTP secret, encrypts it with AES-256-GCM, and saves it
     * in pending state (`enabled = FALSE`) until the administrator verifies a live TOTP code.
     */
    @Transactional
    public MfaEnrollmentSetupView beginEnrollment(UUID userId, String email) {
        String base32Secret = generateBase32Secret(20);
        String ciphertext = encryptSecret(base32Secret);
        Timestamp now = Timestamp.from(Instant.now());

        Integer exists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_mfa_credentials WHERE user_id = ?",
                Integer.class, userId
        );
        if (exists == null || exists == 0) {
            jdbc.update(
                    """
                    INSERT INTO user_mfa_credentials (user_id, secret_ciphertext, enabled, failed_attempts, created_at, updated_at)
                    VALUES (?,?,FALSE,0,?,?)
                    """,
                    userId, ciphertext, now, now
            );
        } else {
            jdbc.update(
                    """
                    UPDATE user_mfa_credentials
                    SET secret_ciphertext = ?, enabled = FALSE, enrolled_at = NULL,
                        last_verified_step = NULL, failed_attempts = 0, locked_until = NULL, updated_at = ?
                    WHERE user_id = ?
                    """,
                    ciphertext, now, userId
            );
        }

        String uri = buildOtpAuthUri(email, base32Secret);
        return new MfaEnrollmentSetupView(base32Secret, uri, ISSUER, email);
    }

    /**
     * Confirms TOTP enrollment by validating a live 6-digit code from the authenticator app,
     * enables MFA, and generates single-use recovery codes (stored only as SHA-256 hashes).
     */
    @Transactional
    public List<String> confirmEnrollment(UUID userId, String totpCode, String ipAddress) {
        MfaCredentialRow cred = loadCredential(userId);
        if (cred == null) {
            throw ApiException.badRequest("MFA enrollment has not been initiated. Start enrollment first.");
        }
        String secret = decryptSecret(cred.secretCiphertext());
        long matchedStep = verifyTotpCode(secret, totpCode, null);
        if (matchedStep < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.MFA_INVALID,
                    "Invalid authenticator verification code. Check your device clock and try again.");
        }

        Instant now = Instant.now();
        jdbc.update(
                """
                UPDATE user_mfa_credentials
                SET enabled = TRUE, enrolled_at = ?, last_verified_step = ?,
                    failed_attempts = 0, locked_until = NULL, updated_at = ?
                WHERE user_id = ?
                """,
                Timestamp.from(now), matchedStep, Timestamp.from(now), userId
        );

        List<String> recoveryCodes = replaceRecoveryCodes(userId);
        auditLogService.record(userId, "ADMIN_MFA_ENROLLED", "USER", userId.toString(), ipAddress,
                Map.of("recoveryCodesIssued", recoveryCodes.size()));
        return recoveryCodes;
    }

    @Transactional
    public void disableMfa(UUID userId, String totpCode, String recoveryCode, String ipAddress) {
        if (isAdminMfaPolicyRequired()) {
            throw ApiException.badRequest(
                    "Platform security policy currently requires administrator MFA (auth.admin_mfa_required = true).");
        }
        MfaCredentialRow cred = loadCredential(userId);
        if (cred == null || !cred.enabled()) {
            throw ApiException.badRequest("MFA is not currently enabled on this account.");
        }
        verifySecondFactorInternal(userId, cred, totpCode, recoveryCode, ipAddress);

        jdbc.update("DELETE FROM user_mfa_recovery_codes WHERE user_id = ?", userId);
        jdbc.update("DELETE FROM user_mfa_credentials WHERE user_id = ?", userId);
        auditLogService.record(userId, "ADMIN_MFA_DISABLED", "USER", userId.toString(), ipAddress,
                Map.of("mfaEnabled", false));
    }

    @Transactional
    public List<String> regenerateRecoveryCodes(UUID userId, String totpCode, String ipAddress) {
        MfaCredentialRow cred = loadCredential(userId);
        if (cred == null || !cred.enabled()) {
            throw ApiException.badRequest("Enable MFA before regenerating recovery codes.");
        }
        String secret = decryptSecret(cred.secretCiphertext());
        long matchedStep = verifyTotpCode(secret, totpCode, cred.lastVerifiedStep());
        if (matchedStep < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.MFA_INVALID,
                    "Current 6-digit authenticator code is required to regenerate recovery codes.");
        }
        jdbc.update(
                "UPDATE user_mfa_credentials SET last_verified_step = ?, updated_at = ? WHERE user_id = ?",
                matchedStep, Timestamp.from(Instant.now()), userId
        );
        List<String> codes = replaceRecoveryCodes(userId);
        auditLogService.record(userId, "ADMIN_MFA_RECOVERY_REGENERATED", "USER", userId.toString(), ipAddress,
                Map.of("recoveryCodesIssued", codes.size()));
        return codes;
    }

    @Transactional
    public ChallengeCreated createLoginChallenge(
            UUID userId,
            String purpose,
            boolean rememberMe,
            String ipAddress,
            String userAgent
    ) {
        String rawToken = generateOpaqueToken();
        String tokenHash = CryptoAndJsonUtils.sha256Hex(rawToken);
        Instant now = Instant.now();
        Instant expiresAt = now.plusSeconds(CHALLENGE_TTL_SECONDS);

        // Invalidate any prior unconsumed challenges for this user
        jdbc.update(
                "UPDATE admin_mfa_challenges SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL",
                Timestamp.from(now), userId
        );

        jdbc.update(
                """
                INSERT INTO admin_mfa_challenges
                  (id, user_id, token_hash, purpose, remember_me, ip_address, user_agent, attempts, expires_at, created_at)
                VALUES (?,?,?,?,?,?,?,0,?,?)
                """,
                UUID.randomUUID(), userId, tokenHash, purpose, rememberMe,
                truncate(ipAddress, 64), truncate(userAgent, 300),
                Timestamp.from(expiresAt), Timestamp.from(now)
        );
        return new ChallengeCreated(rawToken, CHALLENGE_TTL_SECONDS);
    }

    /**
     * Verifies a single-use admin MFA login challenge using a 6-digit TOTP code or a single-use recovery code.
     * Supports both standard LOGIN_VERIFY and policy-enforced ENROLL_REQUIRED flows.
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public ChallengeVerificationResult verifyLoginChallenge(
            String rawChallengeToken,
            String totpCode,
            String recoveryCode,
            String ipAddress
    ) {
        if (rawChallengeToken == null || rawChallengeToken.isBlank()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.MFA_INVALID,
                    "Missing MFA challenge token. Please sign in again.");
        }

        String tokenHash = CryptoAndJsonUtils.sha256Hex(rawChallengeToken.trim());
        List<ChallengeRow> challenges = jdbc.query(
                """
                SELECT id, user_id, purpose, remember_me, attempts, expires_at, consumed_at
                FROM admin_mfa_challenges
                WHERE token_hash = ?
                """,
                (rs, n) -> new ChallengeRow(
                        UUID.fromString(rs.getString("id")),
                        UUID.fromString(rs.getString("user_id")),
                        rs.getString("purpose"),
                        rs.getBoolean("remember_me"),
                        rs.getInt("attempts"),
                        rs.getTimestamp("expires_at").toInstant(),
                        rs.getTimestamp("consumed_at") != null ? rs.getTimestamp("consumed_at").toInstant() : null
                ),
                tokenHash
        );
        if (challenges.isEmpty()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.MFA_INVALID,
                    "Invalid or expired MFA verification session. Please sign in again.");
        }
        ChallengeRow ch = challenges.getFirst();
        if (ch.consumedAt() != null || Instant.now().isAfter(ch.expiresAt())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.TOKEN_EXPIRED,
                    "MFA verification session has expired. Please sign in again.");
        }
        if (ch.attempts() >= MAX_MFA_FAILURES) {
            jdbc.update("UPDATE admin_mfa_challenges SET consumed_at = ? WHERE id = ?",
                    Timestamp.from(Instant.now()), ch.id());
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED,
                    "Too many invalid verification attempts. Please start a new login.");
        }

        MfaCredentialRow cred = loadCredential(ch.userId());
        if (cred == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.MFA_INVALID,
                    "MFA configuration not found for this account.");
        }
        if (cred.lockedUntil() != null && Instant.now().isBefore(cred.lockedUntil())) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED,
                    "MFA verification temporarily locked due to repeated failed attempts. Try again later.");
        }

        try {
            if (PURPOSE_ENROLL_REQUIRED.equals(ch.purpose())) {
                String secret = decryptSecret(cred.secretCiphertext());
                long matchedStep = verifyTotpCode(secret, totpCode, null);
                if (matchedStep < 0) {
                    recordMfaFailure(ch, cred, ipAddress);
                    throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.MFA_INVALID,
                            "Invalid 6-digit authenticator code.");
                }
                Instant now = Instant.now();
                jdbc.update(
                        """
                        UPDATE user_mfa_credentials
                        SET enabled = TRUE, enrolled_at = ?, last_verified_step = ?,
                            failed_attempts = 0, locked_until = NULL, updated_at = ?
                        WHERE user_id = ?
                        """,
                        Timestamp.from(now), matchedStep, Timestamp.from(now), ch.userId()
                );
                List<String> recoveryCodes = replaceRecoveryCodes(ch.userId());
                jdbc.update("UPDATE admin_mfa_challenges SET consumed_at = ? WHERE id = ?",
                        Timestamp.from(now), ch.id());
                auditLogService.record(ch.userId(), "ADMIN_MFA_ENROLLED", "USER", ch.userId().toString(), ipAddress,
                        Map.of("enforcedAtLogin", true, "recoveryCodesIssued", recoveryCodes.size()));
                return new ChallengeVerificationResult(ch.userId(), ch.rememberMe(), "TOTP_ENROLL", recoveryCodes);
            }

            String method = verifySecondFactorInternal(ch.userId(), cred, totpCode, recoveryCode, ipAddress);
            jdbc.update("UPDATE admin_mfa_challenges SET consumed_at = ? WHERE id = ?",
                    Timestamp.from(Instant.now()), ch.id());
            return new ChallengeVerificationResult(ch.userId(), ch.rememberMe(), method, List.of());
        } catch (ApiException ex) {
            if (ex.getCode() == ErrorCode.MFA_INVALID && !PURPOSE_ENROLL_REQUIRED.equals(ch.purpose())) {
                recordMfaFailure(ch, cred, ipAddress);
            }
            throw ex;
        }
    }

    /**
     * Generates a valid RFC 6238 6-digit TOTP code for a Base32 secret at a given Instant.
     * Package/public deterministic helper (also used by automated security tests).
     */
    public static String generateTotpForSecret(String base32Secret, Instant instant) {
        long timeStep = Math.floorDiv(instant.getEpochSecond(), TOTP_PERIOD_SECONDS);
        return computeTotp(decodeBase32(base32Secret), timeStep);
    }

    private String verifySecondFactorInternal(
            UUID userId,
            MfaCredentialRow cred,
            String totpCode,
            String recoveryCode,
            String ipAddress
    ) {
        if (totpCode != null && !totpCode.isBlank()) {
            String secret = decryptSecret(cred.secretCiphertext());
            long matchedStep = verifyTotpCode(secret, totpCode, cred.lastVerifiedStep());
            if (matchedStep >= 0) {
                jdbc.update(
                        """
                        UPDATE user_mfa_credentials
                        SET last_verified_step = ?, failed_attempts = 0, locked_until = NULL, updated_at = ?
                        WHERE user_id = ?
                        """,
                        matchedStep, Timestamp.from(Instant.now()), userId
                );
                return "TOTP";
            }
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.MFA_INVALID,
                    "Invalid or already-used 6-digit authenticator code.");
        }

        if (recoveryCode != null && !recoveryCode.isBlank()) {
            String normalized = normalizeRecoveryCode(recoveryCode);
            String candidateHash = CryptoAndJsonUtils.sha256Hex(normalized);
            List<Map<String, Object>> unused = jdbc.queryForList(
                    "SELECT id, code_hash FROM user_mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL",
                    userId
            );
            for (Map<String, Object> row : unused) {
                String storedHash = String.valueOf(row.get("code_hash"));
                if (CryptoAndJsonUtils.constantTimeEquals(storedHash, candidateHash)) {
                    UUID codeId = row.get("id") instanceof UUID u ? u : UUID.fromString(String.valueOf(row.get("id")));
                    Instant now = Instant.now();
                    jdbc.update("UPDATE user_mfa_recovery_codes SET used_at = ? WHERE id = ?",
                            Timestamp.from(now), codeId);
                    jdbc.update(
                            "UPDATE user_mfa_credentials SET failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE user_id = ?",
                            Timestamp.from(now), userId
                    );
                    auditLogService.record(userId, "ADMIN_MFA_RECOVERY_USED", "USER", userId.toString(), ipAddress,
                            Map.of("recoveryCodeConsumed", true));
                    return "RECOVERY_CODE";
                }
            }
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.MFA_INVALID,
                    "Invalid or already-used recovery code.");
        }

        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.MFA_INVALID,
                "Provide a 6-digit authenticator code or a single-use recovery code.");
    }

    private void recordMfaFailure(ChallengeRow ch, MfaCredentialRow cred, String ipAddress) {
        int nextChallengeAttempts = ch.attempts() + 1;
        Instant now = Instant.now();
        if (nextChallengeAttempts >= MAX_MFA_FAILURES) {
            jdbc.update("UPDATE admin_mfa_challenges SET attempts = ?, consumed_at = ? WHERE id = ?",
                    nextChallengeAttempts, Timestamp.from(now), ch.id());
        } else {
            jdbc.update("UPDATE admin_mfa_challenges SET attempts = ? WHERE id = ?",
                    nextChallengeAttempts, ch.id());
        }

        int nextUserFailures = cred.failedAttempts() + 1;
        Timestamp lockedUntil = nextUserFailures >= MAX_MFA_FAILURES
                ? Timestamp.from(now.plusSeconds(MFA_LOCKOUT_SECONDS))
                : null;
        jdbc.update(
                "UPDATE user_mfa_credentials SET failed_attempts = ?, locked_until = COALESCE(?, locked_until), updated_at = ? WHERE user_id = ?",
                nextUserFailures, lockedUntil, Timestamp.from(now), ch.userId()
        );
        auditLogService.record(ch.userId(), "ADMIN_MFA_FAILED", "USER", ch.userId().toString(), ipAddress,
                Map.of("attemptCount", nextUserFailures, "locked", lockedUntil != null));
    }

    private List<String> replaceRecoveryCodes(UUID userId) {
        jdbc.update("DELETE FROM user_mfa_recovery_codes WHERE user_id = ?", userId);
        List<String> plaintextCodes = new ArrayList<>(RECOVERY_CODE_COUNT);
        Timestamp now = Timestamp.from(Instant.now());
        for (int i = 0; i < RECOVERY_CODE_COUNT; i++) {
            String raw = generateRecoveryCode();
            plaintextCodes.add(raw);
            String hash = CryptoAndJsonUtils.sha256Hex(normalizeRecoveryCode(raw));
            jdbc.update(
                    "INSERT INTO user_mfa_recovery_codes (id, user_id, code_hash, created_at) VALUES (?,?,?,?)",
                    UUID.randomUUID(), userId, hash, now
            );
        }
        return plaintextCodes;
    }

    private MfaCredentialRow loadCredential(UUID userId) {
        List<MfaCredentialRow> rows = jdbc.query(
                """
                SELECT secret_ciphertext, enabled, last_verified_step, failed_attempts, locked_until
                FROM user_mfa_credentials
                WHERE user_id = ?
                """,
                (rs, n) -> {
                    long stepVal = rs.getLong("last_verified_step");
                    Long lastStep = rs.wasNull() ? null : stepVal;
                    Timestamp lu = rs.getTimestamp("locked_until");
                    return new MfaCredentialRow(
                            rs.getString("secret_ciphertext"),
                            rs.getBoolean("enabled"),
                            lastStep,
                            rs.getInt("failed_attempts"),
                            lu != null ? lu.toInstant() : null
                    );
                },
                userId
        );
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private long verifyTotpCode(String base32Secret, String candidateCode, Long lastVerifiedStep) {
        if (candidateCode == null) return -1L;
        String clean = candidateCode.replaceAll("[\\s-]+", "");
        if (!clean.matches("\\d{" + TOTP_DIGITS + "}")) {
            return -1L;
        }
        byte[] key = decodeBase32(base32Secret);
        long currentStep = Math.floorDiv(Instant.now().getEpochSecond(), TOTP_PERIOD_SECONDS);
        for (long delta = -CLOCK_SKEW_STEPS; delta <= CLOCK_SKEW_STEPS; delta++) {
            long step = currentStep + delta;
            if (lastVerifiedStep != null && step <= lastVerifiedStep) {
                continue;
            }
            String expected = computeTotp(key, step);
            if (CryptoAndJsonUtils.constantTimeEquals(expected, clean)) {
                return step;
            }
        }
        return -1L;
    }

    private static String computeTotp(byte[] key, long timeStep) {
        try {
            byte[] counter = ByteBuffer.allocate(8).putLong(timeStep).array();
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(key, "HmacSHA1"));
            byte[] hash = mac.doFinal(counter);
            int offset = hash[hash.length - 1] & 0x0F;
            int binary = ((hash[offset] & 0x7F) << 24)
                    | ((hash[offset + 1] & 0xFF) << 16)
                    | ((hash[offset + 2] & 0xFF) << 8)
                    | (hash[offset + 3] & 0xFF);
            int otp = binary % 1_000_000;
            return String.format(Locale.ROOT, "%06d", otp);
        } catch (Exception ex) {
            throw new IllegalStateException("TOTP calculation failed", ex);
        }
    }

    private String encryptSecret(String plaintext) {
        try {
            byte[] iv = new byte[12];
            secureRandom.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, aesKey, new GCMParameterSpec(128, iv));
            byte[] ct = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            return "v1:" + Base64.getEncoder().encodeToString(iv) + ":" + Base64.getEncoder().encodeToString(ct);
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to encrypt MFA secret", ex);
        }
    }

    private String decryptSecret(String stored) {
        try {
            String[] parts = stored.split(":");
            if (parts.length != 3 || !"v1".equals(parts[0])) {
                throw new IllegalStateException("Unsupported MFA secret envelope");
            }
            byte[] iv = Base64.getDecoder().decode(parts[1]);
            byte[] ct = Base64.getDecoder().decode(parts[2]);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, aesKey, new GCMParameterSpec(128, iv));
            return new String(cipher.doFinal(ct), StandardCharsets.UTF_8);
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to decrypt MFA secret", ex);
        }
    }

    private static SecretKeySpec deriveAesKey(AppProperties properties) {
        try {
            String configured = properties.getAdmin().getMfaEncryptionKey();
            String material = (configured != null && !configured.isBlank())
                    ? configured.trim()
                    : "interviewpilot-admin-mfa-v1::" + properties.getJwt().getSecret();
            MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
            byte[] keyBytes = sha256.digest(material.getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(keyBytes, "AES");
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to initialize MFA encryption key", ex);
        }
    }

    private String generateBase32Secret(int byteLen) {
        byte[] bytes = new byte[byteLen];
        secureRandom.nextBytes(bytes);
        StringBuilder sb = new StringBuilder();
        int buffer = 0;
        int bitsLeft = 0;
        for (byte b : bytes) {
            buffer = (buffer << 8) | (b & 0xFF);
            bitsLeft += 8;
            while (bitsLeft >= 5) {
                int idx = (buffer >> (bitsLeft - 5)) & 0x1F;
                bitsLeft -= 5;
                sb.append(BASE32_ALPHABET.charAt(idx));
            }
        }
        if (bitsLeft > 0) {
            int idx = (buffer << (5 - bitsLeft)) & 0x1F;
            sb.append(BASE32_ALPHABET.charAt(idx));
        }
        return sb.toString();
    }

    private static byte[] decodeBase32(String base32) {
        String clean = base32.trim().toUpperCase(Locale.ROOT).replaceAll("[=\\s-]+", "");
        byte[] out = new byte[(clean.length() * 5) / 8];
        int buffer = 0;
        int bitsLeft = 0;
        int count = 0;
        for (int i = 0; i < clean.length(); i++) {
            int val = BASE32_ALPHABET.indexOf(clean.charAt(i));
            if (val < 0) {
                throw new IllegalArgumentException("Invalid Base32 character");
            }
            buffer = (buffer << 5) | val;
            bitsLeft += 5;
            if (bitsLeft >= 8) {
                out[count++] = (byte) ((buffer >> (bitsLeft - 8)) & 0xFF);
                bitsLeft -= 8;
            }
        }
        return out;
    }

    private String buildOtpAuthUri(String email, String base32Secret) {
        String encIssuer = URLEncoder.encode(ISSUER, StandardCharsets.UTF_8).replace("+", "%20");
        String encAccount = URLEncoder.encode(email, StandardCharsets.UTF_8).replace("+", "%20");
        return "otpauth://totp/" + encIssuer + ":" + encAccount
                + "?secret=" + base32Secret
                + "&issuer=" + encIssuer
                + "&algorithm=SHA1&digits=" + TOTP_DIGITS
                + "&period=" + TOTP_PERIOD_SECONDS;
    }

    private String generateRecoveryCode() {
        StringBuilder sb = new StringBuilder(12);
        for (int i = 0; i < 10; i++) {
            if (i == 4 || i == 8) sb.append('-');
            sb.append(RECOVERY_ALPHABET.charAt(secureRandom.nextInt(RECOVERY_ALPHABET.length())));
        }
        return sb.toString();
    }

    private static String normalizeRecoveryCode(String raw) {
        return raw.trim().toUpperCase(Locale.ROOT).replaceAll("[\\s-]+", "");
    }

    private String generateOpaqueToken() {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }

    private record MfaCredentialRow(
            String secretCiphertext,
            boolean enabled,
            Long lastVerifiedStep,
            int failedAttempts,
            Instant lockedUntil
    ) {}

    private record ChallengeRow(
            UUID id,
            UUID userId,
            String purpose,
            boolean rememberMe,
            int attempts,
            Instant expiresAt,
            Instant consumedAt
    ) {}
}
