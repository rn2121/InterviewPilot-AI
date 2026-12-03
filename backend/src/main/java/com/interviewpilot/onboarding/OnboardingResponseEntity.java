package com.interviewpilot.onboarding;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "onboarding_responses")
public class OnboardingResponseEntity {
    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "profile_type", nullable = false, length = 60)
    private String profileType;

    @Column(name = "experience_band", nullable = false, length = 40)
    private String experienceBand;

    @Column(length = 150)
    private String designation;

    @Column(name = "preferred_language", nullable = false, length = 40)
    private String preferredLanguage;

    @Column(name = "target_role", nullable = false, length = 120)
    private String targetRole;

    @Column(name = "college_or_company", length = 200)
    private String collegeOrCompany;

    @Column(name = "learning_goals", columnDefinition = "TEXT")
    private String learningGoals;

    @Column(name = "completed_at", nullable = false)
    private Instant completedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getProfileType() { return profileType; }
    public void setProfileType(String profileType) { this.profileType = profileType; }
    public String getExperienceBand() { return experienceBand; }
    public void setExperienceBand(String experienceBand) { this.experienceBand = experienceBand; }
    public String getDesignation() { return designation; }
    public void setDesignation(String designation) { this.designation = designation; }
    public String getPreferredLanguage() { return preferredLanguage; }
    public void setPreferredLanguage(String preferredLanguage) { this.preferredLanguage = preferredLanguage; }
    public String getTargetRole() { return targetRole; }
    public void setTargetRole(String targetRole) { this.targetRole = targetRole; }
    public String getCollegeOrCompany() { return collegeOrCompany; }
    public void setCollegeOrCompany(String collegeOrCompany) { this.collegeOrCompany = collegeOrCompany; }
    public String getLearningGoals() { return learningGoals; }
    public void setLearningGoals(String learningGoals) { this.learningGoals = learningGoals; }
    public Instant getCompletedAt() { return completedAt; }
    public void setCompletedAt(Instant completedAt) { this.completedAt = completedAt; }
}
