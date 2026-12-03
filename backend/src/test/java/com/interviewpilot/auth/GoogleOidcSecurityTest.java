package com.interviewpilot.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class GoogleOidcSecurityTest {

    private final ObjectMapper mapper = new ObjectMapper();
    private final String clientId = "123456789-testclient.apps.googleusercontent.com";

    private GoogleOidcTokenVerifier verifier() {
        AppProperties props = new AppProperties();
        props.getAuth().setGoogleClientId(clientId);
        return new GoogleOidcTokenVerifier(props, mapper);
    }

    @Test
    void acceptsValidGoogleIdTokenClaims() throws Exception {
        Instant now = Instant.ofEpochSecond(1_800_000_000L);
        JsonNode claims = mapper.readTree("""
                {
                  "iss": "https://accounts.google.com",
                  "aud": "123456789-testclient.apps.googleusercontent.com",
                  "azp": "123456789-testclient.apps.googleusercontent.com",
                  "sub": "google-sub-1001",
                  "email": "verified.user@example.com",
                  "email_verified": "true",
                  "name": "Verified User",
                  "picture": "https://lh3.googleusercontent.com/avatar.png",
                  "exp": "1800003600"
                }
                """);

        GoogleTokenVerifier.VerifiedGoogleProfile profile = verifier().validateClaims(claims, clientId, now);
        assertThat(profile.subjectId()).isEqualTo("google-sub-1001");
        assertThat(profile.email()).isEqualTo("verified.user@example.com");
        assertThat(profile.emailVerified()).isTrue();
    }

    @Test
    void rejectsArbitraryAccessTokenWithoutIdToken() {
        GoogleOidcTokenVerifier v = verifier();
        assertThatThrownBy(() -> v.verify(null, "ya29.arbitrary_access_token_only"))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
                    assertThat(api.getMessage()).containsIgnoringCase("accessToken is not accepted");
                });
    }

    @Test
    void rejectsInvalidIssuerExpiredTokenAudienceMismatchAzpMismatchAndUnverifiedEmail() throws Exception {
        GoogleOidcTokenVerifier v = verifier();
        Instant now = Instant.ofEpochSecond(1_800_000_000L);

        JsonNode badIss = mapper.readTree("""
                {"iss":"https://evil.example.com","aud":"123456789-testclient.apps.googleusercontent.com","sub":"1","email":"a@b.com","email_verified":true,"exp":1800003600}
                """);
        assertThatThrownBy(() -> v.validateClaims(badIss, clientId, now))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("issuer");

        JsonNode expired = mapper.readTree("""
                {"iss":"accounts.google.com","aud":"123456789-testclient.apps.googleusercontent.com","sub":"1","email":"a@b.com","email_verified":true,"exp":1799999000}
                """);
        assertThatThrownBy(() -> v.validateClaims(expired, clientId, now))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("expired");

        JsonNode badAud = mapper.readTree("""
                {"iss":"accounts.google.com","aud":"other-client.apps.googleusercontent.com","sub":"1","email":"a@b.com","email_verified":true,"exp":1800003600}
                """);
        assertThatThrownBy(() -> v.validateClaims(badAud, clientId, now))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("audience");

        JsonNode badAzp = mapper.readTree("""
                {"iss":"accounts.google.com","aud":"123456789-testclient.apps.googleusercontent.com","azp":"hijacked-azp.apps.googleusercontent.com","sub":"1","email":"a@b.com","email_verified":true,"exp":1800003600}
                """);
        assertThatThrownBy(() -> v.validateClaims(badAzp, clientId, now))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("azp");

        JsonNode unverifiedEmail = mapper.readTree("""
                {"iss":"accounts.google.com","aud":"123456789-testclient.apps.googleusercontent.com","sub":"1","email":"a@b.com","email_verified":"false","exp":1800003600}
                """);
        assertThatThrownBy(() -> v.validateClaims(unverifiedEmail, clientId, now))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("not verified");
    }
}
