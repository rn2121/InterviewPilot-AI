package com.interviewpilot.subject;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import com.interviewpilot.subject.CoreSubjectService.SubjectDetailResponse;
import com.interviewpilot.subject.CoreSubjectService.SubjectSummary;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/subjects")
public class CoreSubjectController {

    private final CoreSubjectService subjectService;

    public CoreSubjectController(CoreSubjectService subjectService) {
        this.subjectService = subjectService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<SubjectSummary>>> list() {
        return ResponseEntity.ok(ApiResponse.ok(
                subjectService.listSubjects(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/{subjectId}")
    public ResponseEntity<ApiResponse<SubjectDetailResponse>> detail(@PathVariable String subjectId) {
        return ResponseEntity.ok(ApiResponse.ok(
                subjectService.getSubjectDetail(SecurityUtils.currentUserId(), subjectId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/topics/{topicId}/progress")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markProgress(
            @PathVariable String topicId,
            @RequestParam(defaultValue = "true") boolean completed
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                subjectService.toggleTopicProgress(SecurityUtils.currentUserId(), topicId, completed),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
