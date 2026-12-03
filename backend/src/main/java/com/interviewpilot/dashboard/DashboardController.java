package com.interviewpilot.dashboard;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.dashboard.DashboardDtos.DashboardOverviewResponse;
import com.interviewpilot.security.SecurityUtils;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/dashboard")
public class DashboardController {

    private final DashboardService dashboardService;

    public DashboardController(DashboardService dashboardService) {
        this.dashboardService = dashboardService;
    }

    @GetMapping("/overview")
    public ResponseEntity<ApiResponse<DashboardOverviewResponse>> overview() {
        return ResponseEntity.ok(ApiResponse.ok(
                dashboardService.getOverview(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
