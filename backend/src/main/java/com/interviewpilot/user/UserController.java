package com.interviewpilot.user;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import com.interviewpilot.user.UserDtos.ChangePasswordRequest;
import com.interviewpilot.user.UserDtos.PreferencesResponse;
import com.interviewpilot.user.UserDtos.SessionView;
import com.interviewpilot.user.UserDtos.UpdatePreferencesRequest;
import com.interviewpilot.user.UserDtos.UpdateProfileRequest;
import com.interviewpilot.user.UserDtos.UserProfileResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/users")
public class UserController {

    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<UserProfileResponse>> me() {
        return ResponseEntity.ok(ApiResponse.ok(
                userService.getProfile(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/me")
    public ResponseEntity<ApiResponse<UserProfileResponse>> updateMe(
            @Valid @RequestBody UpdateProfileRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                userService.updateProfile(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping(value = "/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<UserProfileResponse>> uploadAvatar(
            @RequestPart("file") MultipartFile file
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                userService.uploadAvatar(SecurityUtils.currentUserId(), file),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/me/preferences")
    public ResponseEntity<ApiResponse<PreferencesResponse>> getPreferences() {
        return ResponseEntity.ok(ApiResponse.ok(
                userService.getPreferences(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/me/preferences")
    public ResponseEntity<ApiResponse<PreferencesResponse>> updatePreferences(
            @Valid @RequestBody UpdatePreferencesRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                userService.updatePreferences(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/me/sessions")
    public ResponseEntity<ApiResponse<List<SessionView>>> listSessions() {
        return ResponseEntity.ok(ApiResponse.ok(
                userService.listSessions(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @DeleteMapping("/me/sessions/{sessionId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> revokeSession(@PathVariable UUID sessionId) {
        userService.revokeSession(SecurityUtils.currentUserId(), sessionId);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("revoked", true, "sessionId", sessionId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @DeleteMapping("/me/sessions/others")
    public ResponseEntity<ApiResponse<Map<String, Object>>> revokeOtherSessions(
            @RequestParam(required = false) UUID keepSessionId
    ) {
        int count = userService.revokeOtherSessions(SecurityUtils.currentUserId(), keepSessionId);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("revokedCount", count),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/me/password")
    public ResponseEntity<ApiResponse<Map<String, Object>>> changePassword(
            @Valid @RequestBody ChangePasswordRequest req
    ) {
        userService.changePassword(SecurityUtils.currentUserId(), req);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("passwordChanged", true, "message", "Password updated and other sessions revoked."),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
