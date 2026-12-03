package com.interviewpilot.learning;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.learning.LearningHubService.CourseView;
import com.interviewpilot.security.SecurityUtils;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/learning")
public class LearningHubController {

    private final LearningHubService learningService;

    public LearningHubController(LearningHubService learningService) {
        this.learningService = learningService;
    }

    @GetMapping("/courses")
    public ResponseEntity<ApiResponse<List<CourseView>>> courses() {
        return ResponseEntity.ok(ApiResponse.ok(
                learningService.listCourses(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/courses/{courseId}")
    public ResponseEntity<ApiResponse<CourseView>> course(@PathVariable String courseId) {
        return ResponseEntity.ok(ApiResponse.ok(
                learningService.getCourse(SecurityUtils.currentUserId(), courseId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping({"/lessons/{lessonId}/complete", "/lessons/{lessonId}/progress"})
    public ResponseEntity<ApiResponse<Map<String, Object>>> complete(
            @PathVariable String lessonId,
            @RequestParam(defaultValue = "true") boolean completed
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                learningService.setLessonCompleted(SecurityUtils.currentUserId(), lessonId, completed),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
