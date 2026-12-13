package com.interviewpilot.interview.managerial;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "user_resumes")
public class UserResumeEntity {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "original_filename", nullable = false, length = 255)
    private String originalFilename;

    @Column(name = "content_type", nullable = false, length = 120)
    private String contentType;

    @Column(name = "file_extension", nullable = false, length = 16)
    private String fileExtension;

    @Column(name = "file_size_bytes", nullable = false)
    private long fileSizeBytes;

    @Column(name = "sha256_hash", nullable = false, length = 64)
    private String sha256Hash;

    @Column(name = "storage_provider", nullable = false, length = 20)
    private String storageProvider = "LOCAL";

    @Column(name = "storage_key", nullable = false, length = 512)
    private String storageKey;

    @Column(name = "extracted_char_count", nullable = false)
    private int extractedCharCount;

    @Column(name = "extracted_text_summary", columnDefinition = "TEXT")
    private String extractedTextSummary;

    @Column(name = "parsed_profile_json", nullable = false, columnDefinition = "TEXT")
    private String parsedProfileJson;

    @Column(name = "confirmed_profile_json", columnDefinition = "TEXT")
    private String confirmedProfileJson;

    @Column(nullable = false, length = 32)
    private String status = "PARSED";

    @Column(name = "is_active", nullable = false)
    private boolean active = true;

    @Column(name = "confirmed_at")
    private OffsetDateTime confirmedAt;

    @Column(name = "expires_at")
    private OffsetDateTime expiresAt;

    @Column(name = "deleted_at")
    private OffsetDateTime deletedAt;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getOriginalFilename() { return originalFilename; }
    public void setOriginalFilename(String originalFilename) { this.originalFilename = originalFilename; }
    public String getContentType() { return contentType; }
    public void setContentType(String contentType) { this.contentType = contentType; }
    public String getFileExtension() { return fileExtension; }
    public void setFileExtension(String fileExtension) { this.fileExtension = fileExtension; }
    public long getFileSizeBytes() { return fileSizeBytes; }
    public void setFileSizeBytes(long fileSizeBytes) { this.fileSizeBytes = fileSizeBytes; }
    public String getSha256Hash() { return sha256Hash; }
    public void setSha256Hash(String sha256Hash) { this.sha256Hash = sha256Hash; }
    public String getStorageProvider() { return storageProvider; }
    public void setStorageProvider(String storageProvider) { this.storageProvider = storageProvider; }
    public String getStorageKey() { return storageKey; }
    public void setStorageKey(String storageKey) { this.storageKey = storageKey; }
    public int getExtractedCharCount() { return extractedCharCount; }
    public void setExtractedCharCount(int extractedCharCount) { this.extractedCharCount = extractedCharCount; }
    public String getExtractedTextSummary() { return extractedTextSummary; }
    public void setExtractedTextSummary(String extractedTextSummary) { this.extractedTextSummary = extractedTextSummary; }
    public String getParsedProfileJson() { return parsedProfileJson; }
    public void setParsedProfileJson(String parsedProfileJson) { this.parsedProfileJson = parsedProfileJson; }
    public String getConfirmedProfileJson() { return confirmedProfileJson; }
    public void setConfirmedProfileJson(String confirmedProfileJson) { this.confirmedProfileJson = confirmedProfileJson; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public OffsetDateTime getConfirmedAt() { return confirmedAt; }
    public void setConfirmedAt(OffsetDateTime confirmedAt) { this.confirmedAt = confirmedAt; }
    public OffsetDateTime getExpiresAt() { return expiresAt; }
    public void setExpiresAt(OffsetDateTime expiresAt) { this.expiresAt = expiresAt; }
    public OffsetDateTime getDeletedAt() { return deletedAt; }
    public void setDeletedAt(OffsetDateTime deletedAt) { this.deletedAt = deletedAt; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
