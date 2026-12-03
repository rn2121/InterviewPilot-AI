package com.interviewpilot.security;

import java.util.Set;
import java.util.UUID;

public record AuthenticatedPrincipal(
        UUID userId,
        String email,
        Set<String> roles,
        UUID sessionId
) {
    public boolean hasRole(String role) {
        return roles != null && roles.contains(role);
    }
}
