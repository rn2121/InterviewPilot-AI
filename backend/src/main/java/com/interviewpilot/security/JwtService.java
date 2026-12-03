package com.interviewpilot.security;

import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.Collection;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

@Service
public class JwtService {

    private final AppProperties properties;
    private final SecretKey signingKey;

    public JwtService(AppProperties properties, Environment environment) {
        this.properties = properties;
        String secret = properties.getJwt().getSecret();
        boolean isProd = Arrays.asList(environment.getActiveProfiles()).contains("prod");
        if (isProd && (secret == null || secret.contains("change-me-in-production") || secret.length() < 32)) {
            throw new IllegalStateException("Production profile requires a strong non-default JWT_SECRET (min 32 bytes)");
        }
        byte[] keyBytes = secret.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < 32) {
            throw new IllegalStateException("JWT secret must be at least 32 bytes (256 bits)");
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
    }

    public String generateAccessToken(UUID userId, String email, Collection<String> roles, UUID sessionId) {
        Instant now = Instant.now();
        Instant exp = now.plusSeconds(properties.getJwt().getAccessTokenTtlSeconds());
        return Jwts.builder()
                .issuer(properties.getJwt().getIssuer())
                .subject(userId.toString())
                .claim("email", email)
                .claim("roles", List.copyOf(roles))
                .claim("sid", sessionId.toString())
                .issuedAt(Date.from(now))
                .expiration(Date.from(exp))
                .signWith(signingKey)
                .compact();
    }

    public AuthenticatedPrincipal parseAccessToken(String token) {
        try {
            Claims claims = Jwts.parser()
                    .verifyWith(signingKey)
                    .requireIssuer(properties.getJwt().getIssuer())
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();

            UUID userId = UUID.fromString(claims.getSubject());
            String email = claims.get("email", String.class);
            String sid = claims.get("sid", String.class);
            Object rawRoles = claims.get("roles");
            Set<String> roles = new HashSet<>();
            if (rawRoles instanceof Collection<?> col) {
                for (Object item : col) {
                    if (item != null) roles.add(String.valueOf(item));
                }
            }
            return new AuthenticatedPrincipal(
                    userId,
                    email != null ? email : "",
                    Set.copyOf(roles),
                    sid != null ? UUID.fromString(sid) : null
            );
        } catch (ExpiredJwtException e) {
            throw ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Access token has expired");
        } catch (JwtException | IllegalArgumentException e) {
            throw ApiException.unauthorized(ErrorCode.AUTH_REQUIRED, "Invalid authentication token");
        }
    }

    public long getAccessTokenTtlSeconds() {
        return properties.getJwt().getAccessTokenTtlSeconds();
    }
}
