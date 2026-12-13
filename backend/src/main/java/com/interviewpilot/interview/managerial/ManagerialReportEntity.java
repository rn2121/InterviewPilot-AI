package com.interviewpilot.interview.managerial;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "managerial_interview_reports")
public class ManagerialReportEntity {

    @Id
    @Column(name = "report_id")
    private UUID reportId;

    @Column(name = "interview_id", nullable = false, unique = true)
    private UUID interviewId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "resume_id")
    private UUID resumeId;

    @Column(name = "overall_score", nullable = false)
    private int overallScore;

    @Column(name = "engine_mode", nullable = false, length = 40)
    private String engineMode = "real_ai_backend";

    @Column(name = "report_payload_json", nullable = false, columnDefinition = "TEXT")
    private String reportPayloadJson;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    public UUID getReportId() { return reportId; }
    public void setReportId(UUID reportId) { this.reportId = reportId; }
    public UUID getInterviewId() { return interviewId; }
    public void setInterviewId(UUID interviewId) { this.interviewId = interviewId; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public UUID getResumeId() { return resumeId; }
    public void setResumeId(UUID resumeId) { this.resumeId = resumeId; }
    public int getOverallScore() { return overallScore; }
    public void setOverallScore(int overallScore) { this.overallScore = overallScore; }
    public String getEngineMode() { return engineMode; }
    public void setEngineMode(String engineMode) { this.engineMode = engineMode; }
    public String getReportPayloadJson() { return reportPayloadJson; }
    public void setReportPayloadJson(String reportPayloadJson) { this.reportPayloadJson = reportPayloadJson; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
