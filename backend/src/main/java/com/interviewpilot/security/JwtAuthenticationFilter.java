package com.interviewpilot.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.auth.UserSessionRepository;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.exception.ApiException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final UserSessionRepository sessionRepository;
    private final ObjectMapper objectMapper;

    public JwtAuthenticationFilter(
            JwtService jwtService,
            UserSessionRepository sessionRepository,
            ObjectMapper objectMapper
    ) {
        this.jwtService = jwtService;
        this.sessionRepository = sessionRepository;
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
            AuthenticatedPrincipal principal = jwtService.parseAccessToken(token);
            if (principal.sessionId() != null) {
                boolean sessionRevoked = sessionRepository.findById(principal.sessionId())
                        .map(s -> s.isRevoked())
                        .orElse(true);
                if (sessionRevoked) {
                    writeUnauthorized(response, ErrorCode.TOKEN_EXPIRED, "Session has been revoked — please sign in again");
                    return;
                }
            }

            List<SimpleGrantedAuthority> authorities = principal.roles().stream()
                    .map(r -> new SimpleGrantedAuthority("ROLE_" + r))
                    .toList();

            UsernamePasswordAuthenticationToken auth =
                    new UsernamePasswordAuthenticationToken(principal, null, authorities);
            SecurityContextHolder.getContext().setAuthentication(auth);
            filterChain.doFilter(request, response);
        } catch (ApiException ex) {
            writeUnauthorized(response, ex.getCode(), ex.getMessage());
        }
    }

    private void writeUnauthorized(HttpServletResponse response, ErrorCode code, String message) throws IOException {
        SecurityContextHolder.clearContext();
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(
                response.getWriter(),
                ApiResponse.error(code, message, null, CryptoAndJsonUtils.correlationId())
        );
    }
}
