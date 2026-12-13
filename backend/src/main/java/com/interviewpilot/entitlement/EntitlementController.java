package com.interviewpilot.entitlement;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.entitlement.EntitlementService.AccessCheckResult;
import com.interviewpilot.entitlement.EntitlementService.EntitlementView;
import com.interviewpilot.security.SecurityUtils;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/entitlements")
public class EntitlementController {

    private final EntitlementService entitlementService;

    public EntitlementController(EntitlementService entitlementService) {
        this.entitlementService = entitlementService;
    }

    @GetMapping({"", "/me"})
    public ResponseEntity<ApiResponse<List<EntitlementView>>> myEntitlements() {
        return ResponseEntity.ok(ApiResponse.ok(
                entitlementService.listUserEntitlements(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/check")
    public ResponseEntity<ApiResponse<AccessCheckResult>> checkAccess(
            @RequestParam String contentId,
            @RequestParam(defaultValue = "aptitude_test") String contentType,
            @RequestParam(defaultValue = "false") boolean isFree
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                entitlementService.checkAccess(SecurityUtils.currentUserId(), contentId, contentType, isFree),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
