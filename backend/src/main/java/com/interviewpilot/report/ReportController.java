package com.interviewpilot.report;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.dashboard.DashboardDtos;
import com.interviewpilot.dashboard.DashboardService;
import com.interviewpilot.interview.InterviewOrchestratorService;
import com.interviewpilot.security.SecurityUtils;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/reports")
public class ReportController {

    private final InterviewOrchestratorService interviewOrchestrator;
    private final DashboardService dashboardService;
    private final JdbcTemplate jdbc;

    public ReportController(
            InterviewOrchestratorService interviewOrchestrator,
            DashboardService dashboardService,
            JdbcTemplate jdbc
    ) {
        this.interviewOrchestrator = interviewOrchestrator;
        this.dashboardService = dashboardService;
        this.jdbc = jdbc;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listInterviewReports() {
        return ResponseEntity.ok(ApiResponse.ok(
                interviewOrchestrator.listUserReports(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/{reportId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getInterviewReport(@PathVariable UUID reportId) {
        return ResponseEntity.ok(ApiResponse.ok(
                interviewOrchestrator.getReportById(SecurityUtils.currentUserId(), reportId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/summary")
    public ResponseEntity<ApiResponse<Map<String, Object>>> analyticsSummary() {
        UUID userId = SecurityUtils.currentUserId();
        DashboardDtos.DashboardOverviewResponse overview = dashboardService.getOverview(userId);
        List<Map<String, Object>> interviews = interviewOrchestrator.listUserReports(userId);

        List<Map<String, Object>> aptitudeTrend = jdbc.queryForList("""
                SELECT r.attempt_id, r.test_id, t.title AS test_title, r.accuracy_percent, r.score, r.max_score, r.completed_at
                FROM aptitude_results r
                JOIN aptitude_tests t ON t.id = r.test_id
                WHERE r.user_id = ?
                ORDER BY r.completed_at DESC
                LIMIT 20
                """, userId);

        List<Map<String, Object>> dsaDifficultyBreakdown = jdbc.queryForList("""
                SELECT p.difficulty, COUNT(*) AS solved_count
                FROM dsa_user_progress up
                JOIN dsa_problems p ON p.id = up.problem_id
                WHERE up.user_id = ? AND up.status = 'SOLVED'
                GROUP BY p.difficulty
                """, userId);

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("stats", overview.stats());
        summary.put("aptitudeHistory", aptitudeTrend);
        summary.put("dsaSolvedByDifficulty", dsaDifficultyBreakdown);
        summary.put("interviewReports", interviews);
        summary.put("studyCalendar", overview.studyCalendar());

        return ResponseEntity.ok(ApiResponse.ok(summary, CryptoAndJsonUtils.correlationId()));
    }
}
