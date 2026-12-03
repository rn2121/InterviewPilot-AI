package com.interviewpilot.security;

import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.exception.ApiException;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

public final class SecurityUtils {
    private SecurityUtils() {}

    public static AuthenticatedPrincipal currentPrincipal() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AuthenticatedPrincipal principal)) {
            throw ApiException.unauthorized(ErrorCode.AUTH_REQUIRED, "Authentication required");
        }
        return principal;
    }

    public static UUID currentUserId() {
        return currentPrincipal().userId();
    }

    public static boolean isAdmin() {
        return currentPrincipal().hasRole("ADMIN");
    }
}
