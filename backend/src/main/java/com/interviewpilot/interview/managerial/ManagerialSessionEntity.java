package com.interviewpilot.interview.managerial;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "managerial_interview_sessions")
public class ManagerialSessionEntity {

    @Id
    @Column(name = "interview_id")
    private UUID interviewId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "resume_id")
    private UUID resumeId;

    @Column(name = "verified_profile_type", nullable = false, length = 60)
    private String verifiedProfileType;

    @Column(name = "verified_experience_band", nullable = false, length = 60)
    private String verifiedExperienceBand;

    @Column(name = "target_role", nullable = false, length = 120)
    private String targetRole;

    @Column(nullable = false, length = 30)
    private String difficulty = "Moderate";

    @Column(name = "duration_minutes", nullable = false)
    private int durationMinutes = 30;

    @Column(name = "has_people_management_signals", nullable = false)
    private boolean hasPeopleManagementSignals = false;

    @Column(name = "engine_mode", nullable = false, length = 40)
    private String engineMode = "real_ai_backend";

    @Column(name = "ai_provider_label", nullable = false, length = 60)
    private String aiProviderLabel = "deterministic";

    @Column(name = "confirmed_profile_snapshot", nullable = false, columnDefinition = "TEXT")
    private String confirmedProfileSnapshot;

    @Column(name = "interview_state_json", nullable = false, columnDefinition = "TEXT")
    private String interviewStateJson;

    @Column(name = "current_category", nullable = false, length = 80)
    private String currentCategory = "Professional Introduction";

    @Column(name = "questions_asked", nullable = false)
    private int questionsAsked = 1;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    public UUID getInterviewId() { return interviewId; }
    public void setInterviewId(UUID interviewId) { this.interviewId = interviewId; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public UUID getResumeId() { return resumeId; }
    public void setResumeId(UUID resumeId) { this.resumeId = resumeId; }
    public String getVerifiedProfileType() { return verifiedProfileType; }
    public void setVerifiedProfileType(String verifiedProfileType) { this.verifiedProfileType = verifiedProfileType; }
    public String getVerifiedExperienceBand() { return verifiedExperienceBand; }
    public void setVerifiedExperienceBand(String verifiedExperienceBand) { this.verifiedExperienceBand = verifiedExperienceBand; }
    public String getTargetRole() { return targetRole; }
    public void setTargetRole(String targetRole) { this.targetRole = targetRole; }
    public String getDifficulty() { return difficulty; }
    public void setDifficulty(String difficulty) { this.difficulty = difficulty; }
    public int getDurationMinutes() { return durationMinutes; }
    public void setDurationMinutes(int durationMinutes) { this.durationMinutes = durationMinutes; }
    public boolean isHasPeopleManagementSignals() { return hasPeopleManagementSignals; }
    public void setHasPeopleManagementSignals(boolean hasPeopleManagementSignals) { this.hasPeopleManagementSignals = hasPeopleManagementSignals; }
    public String getEngineMode() { return engineMode; }
    public void setEngineMode(String engineMode) { this.engineMode = engineMode; }
    public String getAiProviderLabel() { return aiProviderLabel; }
    public void setAiProviderLabel(String aiProviderLabel) { this.aiProviderLabel = aiProviderLabel; }
    public String getConfirmedProfileSnapshot() { return confirmedProfileSnapshot; }
    public void setConfirmedProfileSnapshot(String confirmedProfileSnapshot) { this.confirmedProfileSnapshot = confirmedProfileSnapshot; }
    public String getInterviewStateJson() { return interviewStateJson; }
    public void setInterviewStateJson(String interviewStateJson) { this.interviewStateJson = interviewStateJson; }
    public String getCurrentCategory() { return currentCategory; }
    public void setCurrentCategory(String currentCategory) { this.currentCategory = currentCategory; }
    public int getQuestionsAsked() { return questionsAsked; }
    public void setQuestionsAsked(int questionsAsked) { this.questionsAsked = questionsAsked; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
