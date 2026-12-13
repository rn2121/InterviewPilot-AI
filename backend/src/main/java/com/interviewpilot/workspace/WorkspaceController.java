package com.interviewpilot.workspace;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import com.interviewpilot.workspace.WorkspaceDtos.ModuleDetailProgressResponse;
import com.interviewpilot.workspace.WorkspaceDtos.PersonalizedReportResponse;
import com.interviewpilot.workspace.WorkspaceDtos.PersonalizedWorkspaceResponse;
import com.interviewpilot.workspace.WorkspaceDtos.RecordTopicActionRequest;
import com.interviewpilot.workspace.WorkspaceDtos.SaveTopicNoteRequest;
import com.interviewpilot.workspace.WorkspaceDtos.TopicLearningProgressView;
import com.interviewpilot.workspace.WorkspaceDtos.TopicNoteView;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/workspace")
public class WorkspaceController {

    private final WorkspaceService workspaceService;
    private final LearningCompanionService companionService;

    public WorkspaceController(
            WorkspaceService workspaceService,
            LearningCompanionService companionService
    ) {
        this.workspaceService = workspaceService;
        this.companionService = companionService;
    }

    @GetMapping("/dashboard")
    public ResponseEntity<ApiResponse<PersonalizedWorkspaceResponse>> dashboard() {
        return ResponseEntity.ok(ApiResponse.ok(
                workspaceService.getPersonalizedDashboard(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/modules/{moduleKey}/progress")
    public ResponseEntity<ApiResponse<ModuleDetailProgressResponse>> moduleProgress(
            @PathVariable String moduleKey
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                workspaceService.getModuleProgress(SecurityUtils.currentUserId(), moduleKey),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/topics/progress")
    public ResponseEntity<ApiResponse<List<TopicLearningProgressView>>> topicProgress(
            @RequestParam(required = false) String moduleKey
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                workspaceService.listTopicProgress(SecurityUtils.currentUserId(), moduleKey),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/topics/action")
    public ResponseEntity<ApiResponse<TopicLearningProgressView>> recordTopicAction(
            @Valid @RequestBody RecordTopicActionRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                workspaceService.recordTopicAction(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/reports")
    public ResponseEntity<ApiResponse<PersonalizedReportResponse>> personalizedReport() {
        return ResponseEntity.ok(ApiResponse.ok(
                workspaceService.getPersonalizedReport(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/notes")
    public ResponseEntity<ApiResponse<List<TopicNoteView>>> listNotes(
            @RequestParam(required = false) String moduleKey,
            @RequestParam(required = false) String topicKey
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                workspaceService.listTopicNotes(SecurityUtils.currentUserId(), moduleKey, topicKey),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/notes")
    public ResponseEntity<ApiResponse<TopicNoteView>> saveNote(
            @Valid @RequestBody SaveTopicNoteRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                workspaceService.saveTopicNote(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @DeleteMapping("/notes")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteNote(
            @RequestParam String moduleKey,
            @RequestParam String topicKey
    ) {
        boolean deleted = workspaceService.deleteTopicNote(SecurityUtils.currentUserId(), moduleKey, topicKey);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("deleted", deleted, "moduleKey", moduleKey, "topicKey", topicKey),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/companion")
    public ResponseEntity<ApiResponse<LearningCompanionService.CompanionQueryResponse>> askCompanion(
            @RequestBody(required = false) LearningCompanionService.CompanionQueryRequest req
    ) {
        String prompt = req != null ? req.prompt() : "What should I learn next?";
        return ResponseEntity.ok(ApiResponse.ok(
                companionService.ask(SecurityUtils.currentUserId(), prompt),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
