package com.interviewpilot.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "user_preferences")
public class UserPreferencesEntity {
    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(nullable = false, length = 20)
    private String theme = "dark";

    @Column(name = "daily_streak_reminders", nullable = false)
    private boolean dailyStreakReminders = true;

    @Column(name = "interview_report_alerts", nullable = false)
    private boolean interviewReportAlerts = true;

    @Column(name = "new_test_releases", nullable = false)
    private boolean newTestReleases = true;

    @Column(name = "weekly_progress_digest", nullable = false)
    private boolean weeklyProgressDigest = false;

    @Column(name = "email_notifications", nullable = false)
    private boolean emailNotifications = true;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PreUpdate
    public void onUpdate() { this.updatedAt = Instant.now(); }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getTheme() { return theme; }
    public void setTheme(String theme) { this.theme = theme; }
    public boolean isDailyStreakReminders() { return dailyStreakReminders; }
    public void setDailyStreakReminders(boolean dailyStreakReminders) { this.dailyStreakReminders = dailyStreakReminders; }
    public boolean isInterviewReportAlerts() { return interviewReportAlerts; }
    public void setInterviewReportAlerts(boolean interviewReportAlerts) { this.interviewReportAlerts = interviewReportAlerts; }
    public boolean isNewTestReleases() { return newTestReleases; }
    public void setNewTestReleases(boolean newTestReleases) { this.newTestReleases = newTestReleases; }
    public boolean isWeeklyProgressDigest() { return weeklyProgressDigest; }
    public void setWeeklyProgressDigest(boolean weeklyProgressDigest) { this.weeklyProgressDigest = weeklyProgressDigest; }
    public boolean isEmailNotifications() { return emailNotifications; }
    public void setEmailNotifications(boolean emailNotifications) { this.emailNotifications = emailNotifications; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
