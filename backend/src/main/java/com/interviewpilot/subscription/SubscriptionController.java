package com.interviewpilot.subscription;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import com.interviewpilot.subscription.SubscriptionService.ChangePlanRequest;
import com.interviewpilot.subscription.SubscriptionService.CurrentSubscriptionResponse;
import com.interviewpilot.subscription.SubscriptionService.PlanView;
import com.interviewpilot.subscription.SubscriptionService.SubscriptionHistoryView;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/subscriptions")
public class SubscriptionController {

    private final SubscriptionService subscriptionService;

    public SubscriptionController(SubscriptionService subscriptionService) {
        this.subscriptionService = subscriptionService;
    }

    @GetMapping("/plans")
    public ResponseEntity<ApiResponse<List<PlanView>>> listPlans() {
        return ResponseEntity.ok(ApiResponse.ok(
                subscriptionService.listActivePlans(),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/current")
    public ResponseEntity<ApiResponse<CurrentSubscriptionResponse>> current() {
        return ResponseEntity.ok(ApiResponse.ok(
                subscriptionService.getCurrentSubscription(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/cancel")
    public ResponseEntity<ApiResponse<CurrentSubscriptionResponse>> cancel(
            @RequestParam(defaultValue = "false") boolean immediate
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                subscriptionService.cancelSubscription(SecurityUtils.currentUserId(), immediate),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/history")
    public ResponseEntity<ApiResponse<List<SubscriptionHistoryView>>> history() {
        return ResponseEntity.ok(ApiResponse.ok(
                subscriptionService.listHistory(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/change-plan")
    public ResponseEntity<ApiResponse<Map<String, Object>>> changePlan(@RequestBody ChangePlanRequest req) {
        return ResponseEntity.ok(ApiResponse.ok(
                subscriptionService.requestPlanChange(SecurityUtils.currentUserId(), req != null ? req.targetPlanId() : null),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
