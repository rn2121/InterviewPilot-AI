package com.interviewpilot.activity;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.security.SecurityUtils;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/activity")
public class ActivityController {

    public record ActivityView(
            UUID id,
            String type,
            String title,
            String subtitle,
            String metric,
            int durationSec,
            String href,
            Instant timestamp
    ) {}

    private final ActivityService activityService;

    public ActivityController(ActivityService activityService) {
        this.activityService = activityService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<PageResponse<ActivityView>>> list(
            @RequestParam(required = false) String type,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "30") int size
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                activityService.list(SecurityUtils.currentUserId(), type, page, size),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
