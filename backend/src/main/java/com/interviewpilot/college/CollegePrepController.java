package com.interviewpilot.college;

import com.interviewpilot.college.CollegePrepService.CollegeDegreeView;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/college")
public class CollegePrepController {

    private final CollegePrepService collegeService;

    public CollegePrepController(CollegePrepService collegeService) {
        this.collegeService = collegeService;
    }

    @GetMapping("/degrees")
    public ResponseEntity<ApiResponse<List<CollegeDegreeView>>> degrees() {
        return ResponseEntity.ok(ApiResponse.ok(
                collegeService.listDegrees(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/units/{unitId}/progress")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markUnit(
            @PathVariable String unitId,
            @RequestParam(defaultValue = "true") boolean completed
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                collegeService.updateUnitProgress(SecurityUtils.currentUserId(), unitId, completed),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
