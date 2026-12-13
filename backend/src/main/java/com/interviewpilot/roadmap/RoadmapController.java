package com.interviewpilot.roadmap;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.roadmap.RoadmapDtos.*;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/roadmaps")
public class RoadmapController {

    private final RoadmapService roadmapService;

    public RoadmapController(RoadmapService roadmapService) {
        this.roadmapService = roadmapService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<RoadmapSummaryView>>> listRoadmaps() {
        return ResponseEntity.ok(ApiResponse.ok(
                roadmapService.listRoadmaps(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/selection")
    public ResponseEntity<ApiResponse<RoadmapSelectionView>> getSelection() {
        return ResponseEntity.ok(ApiResponse.ok(
                roadmapService.getSelection(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/selection")
    public ResponseEntity<ApiResponse<RoadmapSelectionView>> saveSelection(
            @Valid @RequestBody RoadmapSelectionRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                roadmapService.saveSelection(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/{roadmapId}")
    public ResponseEntity<ApiResponse<RoadmapDetailView>> getRoadmapDetail(@PathVariable String roadmapId) {
        return ResponseEntity.ok(ApiResponse.ok(
                roadmapService.getRoadmapDetail(SecurityUtils.currentUserId(), roadmapId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{roadmapId}/stages/{stageId}/progress")
    public ResponseEntity<ApiResponse<StageProgressResponse>> updateStageProgress(
            @PathVariable String roadmapId,
            @PathVariable String stageId,
            @RequestBody StageProgressRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                roadmapService.updateStageProgress(SecurityUtils.currentUserId(), roadmapId, stageId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{roadmapId}/stages/{stageId}/topics/{topicId}")
    public ResponseEntity<ApiResponse<TopicProgressResponse>> updateTopicProgress(
            @PathVariable String roadmapId,
            @PathVariable String stageId,
            @PathVariable String topicId,
            @Valid @RequestBody TopicProgressRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                roadmapService.updateTopicProgress(SecurityUtils.currentUserId(), roadmapId, stageId, topicId, req.completed()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{roadmapId}/stages/{stageId}/assessment")
    public ResponseEntity<ApiResponse<SubmitStageAssessmentResponse>> submitStageAssessment(
            @PathVariable String roadmapId,
            @PathVariable String stageId,
            @Valid @RequestBody SubmitStageAssessmentRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                roadmapService.submitStageAssessment(SecurityUtils.currentUserId(), roadmapId, stageId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
