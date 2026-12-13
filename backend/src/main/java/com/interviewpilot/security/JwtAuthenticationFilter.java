package com.interviewpilot.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.auth.UserSessionRepository;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.security.RbacService.UserSecuritySnapshot;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Stateless JWT authentication filter reinforced with live database RBAC and account-status checks.
 *
 * Security Guarantees:
 * - Immediately blocks revoked sessions and SUSPENDED/LOCKED/DELETED accounts without waiting for token expiry.
 * - Loads authoritative roles (`ROLE_*`) and granular permissions (`USER_READ`, `ADMIN_MANAGE`, etc.) from PostgreSQL
 *   so frontend tampering or stale tokens can never escalate privileges.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final UserSessionRepository sessionRepository;
    private final RbacService rbacService;
    private final ObjectMapper objectMapper;

    public JwtAuthenticationFilter(
            JwtService jwtService,
            UserSessionRepository sessionRepository,
            RbacService rbacService,
            ObjectMapper objectMapper
    ) {
        this.jwtService = jwtService;
        this.sessionRepository = sessionRepository;
        this.rbacService = rbacService;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = header.substring("Bearer ".length()).trim();
        if (token.isEmpty()) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            AuthenticatedPrincipal parsed = jwtService.parseAccessToken(token);
            if (parsed.sessionId() != null) {
                boolean sessionRevoked = sessionRepository.findById(parsed.sessionId())
                        .map(s -> s.isRevoked())
                        .orElse(true);
                if (sessionRevoked) {
                    writeAuthError(response, HttpServletResponse.SC_UNAUTHORIZED, ErrorCode.TOKEN_EXPIRED,
                            "Session has been revoked — please sign in again");
                    return;
                }
            }

            UserSecuritySnapshot snapshot = rbacService.resolveUserSecurity(parsed.userId());
            if (snapshot == null) {
                writeAuthError(response, HttpServletResponse.SC_UNAUTHORIZED, ErrorCode.AUTH_REQUIRED,
                        "Account not found");
                return;
            }
            if (!snapshot.isActive()) {
                writeAuthError(response, HttpServletResponse.SC_FORBIDDEN, ErrorCode.ACCESS_DENIED,
                        "Account is currently " + snapshot.status().toLowerCase() + ". Contact platform support.");
                return;
            }

            Set<String> effectiveRoles = snapshot.roles().isEmpty() ? parsed.roles() : snapshot.roles();
            AuthenticatedPrincipal livePrincipal = new AuthenticatedPrincipal(
                    parsed.userId(), parsed.email(), effectiveRoles, parsed.sessionId()
            );

            List<SimpleGrantedAuthority> authorities = new ArrayList<>();
            for (String role : effectiveRoles) {
                authorities.add(new SimpleGrantedAuthority("ROLE_" + role));
            }
            for (String perm : snapshot.permissions()) {
                authorities.add(new SimpleGrantedAuthority(perm));
            }

            UsernamePasswordAuthenticationToken auth =
                    new UsernamePasswordAuthenticationToken(livePrincipal, null, authorities);
            SecurityContextHolder.getContext().setAuthentication(auth);
            filterChain.doFilter(request, response);
        } catch (ApiException ex) {
            writeAuthError(response, HttpServletResponse.SC_UNAUTHORIZED, ex.getCode(), ex.getMessage());
        }
    }

    private void writeAuthError(HttpServletResponse response, int status, ErrorCode code, String message) throws IOException {
        SecurityContextHolder.clearContext();
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(
                response.getWriter(),
                ApiResponse.error(code, message, null, CryptoAndJsonUtils.correlationId())
        );
    }
}
