package com.interviewpilot.admin;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

public final class AdminDtos {

        private AdminDtos() {
        }

        public record AdminUserView(
                        UUID id,
                        String email,
                        String fullName,
                        String status,
                        boolean emailVerified,
                        int interviewCredits,
                        Set<String> roles,
                        Instant lastLoginAt,
                        Instant createdAt) {
        }

        public record UpdateUserStatusRequest(
                        @NotBlank String status // ACTIVE | SUSPENDED | LOCKED
        ) {
        }

        public record UpdateUserRolesRequest(
                        @NotEmpty Set<String> roles // USER, ADMIN, CONTENT_MANAGER, INSTITUTION_ADMIN
        ) {
        }

        public record UpsertPlanRequest(
                        @NotBlank String id,
                        @NotBlank String entitlementId,
                        @NotBlank String name,
                        String badge,
                        @NotBlank String kind,
                        @NotBlank String billingCycle,
                        Integer durationDays,
                        @Min(0) int interviewPackCredits,
                        @Min(0) int priceInr,
                        @NotBlank String description,
                        @NotNull List<String> features,
                        boolean highlighted,
                        boolean active) {
        }

        public record UpsertCouponRequest(
                        @NotBlank String code,
                        @NotBlank String description,
                        @NotBlank String discountType, // PERCENTAGE | FIXED
                        @Min(1) int discountValue,
                        @Min(0) int minPurchaseAmount,
                        Integer maxDiscount,
                        Integer maxRedemptions,
                        @NotNull Instant expiresAt,
                        boolean active) {
        }

        public record CreateAptitudeQuestionRequest(
                        @NotBlank String id,
                        @NotBlank String topicId,
                        @NotBlank String topicName,
                        @NotBlank String testId,
                        @NotBlank String questionText,
                        @NotEmpty List<String> options,
                        @Min(0) int correctIndex,
                        @NotBlank String explanation,
                        String difficulty,
                        String shortcutTip) {
        }

        public record CreateSubjectTopicRequest(
                        @NotBlank String id,
                        @NotBlank String subjectId,
                        @NotBlank String title,
                        @NotBlank String summary,
                        int readMinutes,
                        String difficulty,
                        boolean isFree,
                        int priceInr,
                        List<Map<String, Object>> theorySections,
                        List<Map<String, Object>> interviewQas) {
        }

        public record CreateDsaProblemRequest(
                        @NotBlank String id,
                        int problemNumber,
                        @NotBlank String title,
                        @NotBlank String slug,
                        @NotBlank String difficulty,
                        List<String> topics,
                        List<String> companies,
                        @NotBlank String description,
                        List<String> constraints,
                        List<Map<String, Object>> examples,
                        List<String> hints,
                        Map<String, String> starterCode,
                        String approachSummary,
                        boolean isFree,
                        int priceInr,
                        List<DsaTestCaseInput> testCases) {
        }

        public record DsaTestCaseInput(
                        @NotBlank String id,
                        @NotBlank String inputData,
                        @NotBlank String expectedOutput,
                        String explanation,
                        boolean hidden) {
        }

        public record CreateSystemDesignTopicRequest(
                        @NotBlank String id,
                        @NotBlank String categoryId, // LLD | HLD
                        @NotBlank String title,
                        @NotBlank String shortDescription,
                        @NotBlank String difficulty,
                        int readMinutes,
                        List<String> tags,
                        Map<String, Object> concept,
                        Map<String, Object> diagram,
                        List<Map<String, Object>> interviewQas,
                        List<Map<String, Object>> howToExplain,
                        List<String> redFlags,
                        boolean isFree,
                        int priceInr) {
        }

        public record CreateSystemDesignProblemRequest(
                        @NotBlank String id,
                        @NotBlank String categoryId, // LLD | HLD
                        @NotBlank String title,
                        @NotBlank String subtitle,
                        @NotBlank String difficulty,
                        int estimatedMinutes,
                        List<String> tags,
                        @NotBlank String problemStatement,
                        Map<String, Object> details,
                        boolean isFree,
                        int priceInr) {
        }

        public record CreateLearningLessonRequest(
                        @NotBlank String id,
                        @NotBlank String courseId,
                        @NotBlank String moduleId,
                        @NotBlank String title,
                        @NotBlank String summary,
                        int readMinutes,
                        String difficulty,
                        boolean isFree,
                        int priceInr,
                        List<Map<String, Object>> sections,
                        List<String> keyTakeaways) {
        }

        public record CreateCollegeUnitRequest(
                        @NotBlank String id,
                        @NotBlank String trackId,
                        @Min(1) int semesterNumber,
                        @NotBlank String subjectCode,
                        @NotBlank String subjectName,
                        @Min(1) int unitNumber,
                        @NotBlank String title,
                        List<String> syllabusTopics,
                        List<Map<String, Object>> notes,
                        List<Map<String, Object>> practicals,
                        List<Map<String, Object>> vivaQuestions,
                        List<Map<String, Object>> previousYearPapers) {
        }

        public record BulkImportRequest(
                        @NotBlank String domain, // APTITUDE | SUBJECTS | DSA | SYSTEM_DESIGN | LEARNING | COLLEGE
                        @NotEmpty List<Map<String, Object>> items) {
        }

        public record AuditLogView(
                        UUID id,
                        UUID actorUserId,
                        String action,
                        String targetType,
                        String targetId,
                        String ipAddress,
                        String correlationId,
                        String detailsJson,
                        Instant createdAt) {
        }
}
