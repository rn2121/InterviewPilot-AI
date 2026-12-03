package com.interviewpilot.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import org.springframework.stereotype.Component;

public interface GoogleTokenVerifier {

    record VerifiedGoogleProfile(
            String subjectId,
            String email,
            String fullName,
            String avatarUrl,
            boolean emailVerified
    ) {}

    VerifiedGoogleProfile verify(String idToken, String accessToken);
}

/**
 * Hardened Google OIDC ID Token Verifier.
 *
 * Security Guarantees:
 * - Strictly requires a signed Google ID token (`idToken`). Arbitrary OAuth `accessToken`
 *   values are NEVER trusted as proof of user identity.
 * - Validates issuer (`iss` in {accounts.google.com, https://accounts.google.com}),
 *   expiration (`exp > now`), audience (`aud == GOOGLE_CLIENT_ID`), authorized party
 *   (`azp == GOOGLE_CLIENT_ID` when present), and verified email (`email_verified == true`).
 */
@Component
class GoogleOidcTokenVerifier implements GoogleTokenVerifier {

    private static final Set<String> VALID_ISSUERS = Set.of(
            "https://accounts.google.com",
            "accounts.google.com"
    );

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    GoogleOidcTokenVerifier(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    }

    @Override
    public VerifiedGoogleProfile verify(String idToken, String accessToken) {
        String configuredClientId = properties.getAuth().getGoogleClientId();
        if (configuredClientId == null || configuredClientId.isBlank()) {
            throw ApiException.serviceUnavailable(
                    ErrorCode.INVALID_REQUEST,
                    "Google OAuth is not configured on the backend (set GOOGLE_CLIENT_ID)."
            );
        }

        if (idToken == null || idToken.isBlank()) {
            if (accessToken != null && !accessToken.isBlank()) {
                throw ApiException.unauthorized(
                        ErrorCode.INVALID_CREDENTIALS,
                        "Arbitrary OAuth accessToken is not accepted as proof of identity; a verified Google ID token (idToken) is required."
                );
            }
            throw ApiException.badRequest("Provide a Google idToken for server-side OIDC verification");
        }

        try {
            String url = properties.getAuth().getGoogleTokenInfoUrl()
                    + "?id_token=" + URLEncoder.encode(idToken.trim(), StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(8))
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) {
                throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Google ID token verification failed");
            }
            JsonNode node = objectMapper.readTree(resp.body());
            return validateClaims(node, configuredClientId.trim(), Instant.now());
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Unable to verify Google identity token");
        }
    }

    /**
     * Authoritative OIDC claim validator (package-visible for deterministic positive/negative security unit tests).
     */
    VerifiedGoogleProfile validateClaims(JsonNode node, String configuredClientId, Instant now) {
        String iss = node.path("iss").asText("").trim();
        if (!VALID_ISSUERS.contains(iss)) {
            throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Invalid Google token issuer");
        }

        long exp = parseEpochSeconds(node.path("exp"));
        if (exp <= now.getEpochSecond()) {
            throw ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Google ID token has expired");
        }

        String aud = node.path("aud").asText("").trim();
        if (!configuredClientId.equals(aud)) {
            throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Google token audience mismatch");
        }

        String azp = node.path("azp").asText("").trim();
        if (!azp.isBlank() && !configuredClientId.equals(azp)) {
            throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Google token authorized party (azp) mismatch");
        }

        boolean emailVerified = "true".equalsIgnoreCase(node.path("email_verified").asText("false"))
                || node.path("email_verified").asBoolean(false);
        if (!emailVerified) {
            throw ApiException.unauthorized(ErrorCode.EMAIL_NOT_VERIFIED, "Google account email is not verified");
        }

        String sub = node.path("sub").asText("").trim();
        String email = node.path("email").asText("").trim();
        if (sub.isBlank() || email.isBlank()) {
            throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Incomplete Google identity claims");
        }

        String name = node.path("name").asText(email.split("@")[0]);
        String picture = node.path("picture").isTextual() ? node.path("picture").asText() : null;
        return new VerifiedGoogleProfile(sub, email.toLowerCase(), name, picture, true);
    }

    private long parseEpochSeconds(JsonNode expNode) {
        if (expNode == null || expNode.isMissingNode() || expNode.isNull()) return 0L;
        if (expNode.isNumber()) return expNode.asLong(0L);
        try {
            return Long.parseLong(expNode.asText("0").trim());
        } catch (NumberFormatException e) {
            return 0L;
        }
    }
}
