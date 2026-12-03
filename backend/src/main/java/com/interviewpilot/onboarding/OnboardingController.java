package com.interviewpilot.onboarding;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import com.interviewpilot.user.UserDtos.OnboardingSubmitRequest;
import com.interviewpilot.user.UserDtos.UserProfileResponse;
import com.interviewpilot.user.UserService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/onboarding")
public class OnboardingController {

    private final UserService userService;

    public OnboardingController(UserService userService) {
        this.userService = userService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<UserProfileResponse>> status() {
        return ResponseEntity.ok(ApiResponse.ok(
                userService.getProfile(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<UserProfileResponse>> complete(
            @Valid @RequestBody OnboardingSubmitRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                userService.completeOnboarding(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
