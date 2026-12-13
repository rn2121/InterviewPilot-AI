package com.interviewpilot.admin;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.admin.AdminDtos.*;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.payment.CouponEntity;
import com.interviewpilot.payment.CouponRepository;
import com.interviewpilot.subscription.SubscriptionPlanEntity;
import com.interviewpilot.subscription.SubscriptionPlanRepository;
import com.interviewpilot.user.RoleEntity;
import com.interviewpilot.user.RoleRepository;
import com.interviewpilot.user.UserEntity;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import com.interviewpilot.user.UserRepository;
import jakarta.transaction.Transactional;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class AdminService {

    private final JdbcTemplate jdbc;
    private final UserRepository userRepository;
    private final UserProfileRepository profileRepository;
    private final RoleRepository roleRepository;
    private final SubscriptionPlanRepository planRepository;
    private final CouponRepository couponRepository;
    private final AuditLogService auditLogService;
    private final CryptoAndJsonUtils jsonUtils;

    public AdminService(
            JdbcTemplate jdbc,
            UserRepository userRepository,
            UserProfileRepository profileRepository,
            RoleRepository roleRepository,
            SubscriptionPlanRepository planRepository,
            CouponRepository couponRepository,
            AuditLogService auditLogService,
            CryptoAndJsonUtils jsonUtils) {
        this.jdbc = jdbc;
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.roleRepository = roleRepository;
        this.planRepository = planRepository;
        this.couponRepository = couponRepository;
        this.auditLogService = auditLogService;
        this.jsonUtils = jsonUtils;
    }

    public PageResponse<AdminUserView> listUsers(int page, int size) {
        Page<UserEntity> users = userRepository.findAll(
                PageRequest.of(Math.max(0, page), Math.min(100, Math.max(1, size)),
                        Sort.by(Sort.Direction.DESC, "createdAt")));
        Page<AdminUserView> mapped = users.map(u -> {
            String fullName = profileRepository.findById(u.getId()).map(UserProfileEntity::getFullName)
                    .orElse(u.getEmail());
            Set<String> roleNames = u.getRoles().stream().map(RoleEntity::getName).collect(Collectors.toSet());
            return new AdminUserView(
                    u.getId(), u.getEmail(), fullName, u.getStatus(), u.isEmailVerified(),
                    u.getInterviewCredits(), roleNames, u.getLastLoginAt(), u.getCreatedAt());
        });
        return PageResponse.from(mapped);
    }

    @Transactional
    public AdminUserView updateUserStatus(UUID actorId, UUID targetUserId, String status, String ip) {
        String normalized = status.trim().toUpperCase();
        if (!Set.of("ACTIVE", "SUSPENDED", "LOCKED").contains(normalized)) {
            throw ApiException.badRequest("Status must be ACTIVE, SUSPENDED, or LOCKED");
        }
        UserEntity user = userRepository.findById(targetUserId)
                .orElseThrow(() -> ApiException.notFound("User not found"));
        boolean disabling = !"ACTIVE".equals(normalized);
        if (disabling && actorId.equals(targetUserId)) {
            throw ApiException.badRequest("Administrators cannot suspend or lock their own account.");
        }
        boolean targetIsAdmin = user.getRoles().stream().anyMatch(r -> "ADMIN".equals(r.getName()));
        if (disabling && targetIsAdmin) {
            Long activeAdmins = jdbc.queryForObject(
                    "SELECT COUNT(DISTINCT u.id) FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE r.name = 'ADMIN' AND u.status = 'ACTIVE'",
                    Long.class);
            if (activeAdmins != null && activeAdmins <= 1) {
                throw ApiException.badRequest("Cannot suspend the last active ADMIN account.");
            }
        }
        String prev = user.getStatus();
        user.setStatus(normalized);
        userRepository.save(user);

        if (disabling) {
            jdbc.update("UPDATE user_sessions SET revoked = TRUE, revoked_reason = ? WHERE user_id = ? AND revoked = FALSE",
                    "ACCOUNT_" + normalized, targetUserId);
            jdbc.update("UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = ? AND revoked = FALSE",
                    targetUserId);
        }

        auditLogService.record(actorId, "USER_STATUS_UPDATED", "USER", targetUserId.toString(), ip,
                Map.of("previousStatus", prev, "newStatus", normalized));

        String fullName = profileRepository.findById(user.getId()).map(UserProfileEntity::getFullName)
                .orElse(user.getEmail());
        return new AdminUserView(
                user.getId(), user.getEmail(), fullName, user.getStatus(), user.isEmailVerified(),
                user.getInterviewCredits(),
                user.getRoles().stream().map(RoleEntity::getName).collect(Collectors.toSet()),
                user.getLastLoginAt(), user.getCreatedAt());
    }

    @Transactional
    public AdminUserView updateUserRoles(UUID actorId, UUID targetUserId, Set<String> roleNames, String ip) {
        UserEntity user = userRepository.findById(targetUserId)
                .orElseThrow(() -> ApiException.notFound("User not found"));
        Set<RoleEntity> nextRoles = new HashSet<>();
        for (String rn : roleNames) {
            RoleEntity role = roleRepository.findByName(rn.trim().toUpperCase())
                    .orElseThrow(() -> ApiException.badRequest("Unknown role: " + rn));
            nextRoles.add(role);
        }
        boolean currentlyAdmin = user.getRoles().stream().anyMatch(r -> "ADMIN".equals(r.getName()));
        boolean willBeAdmin = nextRoles.stream().anyMatch(r -> "ADMIN".equals(r.getName()));
        if (currentlyAdmin && !willBeAdmin) {
            if (actorId.equals(targetUserId)) {
                throw ApiException.badRequest("Administrators cannot remove their own ADMIN role.");
            }
            Long activeAdmins = jdbc.queryForObject(
                    "SELECT COUNT(DISTINCT u.id) FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE r.name = 'ADMIN' AND u.status = 'ACTIVE'",
                    Long.class);
            if (activeAdmins != null && activeAdmins <= 1) {
                throw ApiException.badRequest("Cannot revoke ADMIN role from the last active platform administrator.");
            }
        }
        user.setRoles(nextRoles);
        userRepository.save(user);

        Set<String> assigned = nextRoles.stream().map(RoleEntity::getName).collect(Collectors.toSet());
        auditLogService.record(actorId, "USER_ROLES_UPDATED", "USER", targetUserId.toString(), ip,
                Map.of("roles", assigned));

        String fullName = profileRepository.findById(user.getId()).map(UserProfileEntity::getFullName)
                .orElse(user.getEmail());
        return new AdminUserView(
                user.getId(), user.getEmail(), fullName, user.getStatus(), user.isEmailVerified(),
                user.getInterviewCredits(), assigned, user.getLastLoginAt(), user.getCreatedAt());
    }

    @CacheEvict(value = "subscriptionPlans", allEntries = true)
    @Transactional
    public Map<String, Object> upsertPlan(UUID actorId, UpsertPlanRequest req, String ip) {
        SubscriptionPlanEntity plan = planRepository.findById(req.id().trim()).orElseGet(SubscriptionPlanEntity::new);
        plan.setId(req.id().trim());
        plan.setEntitlementId(req.entitlementId().trim());
        plan.setName(req.name().trim());
        plan.setBadge(req.badge());
        plan.setKind(req.kind().trim());
        plan.setBillingCycle(req.billingCycle().trim());
        plan.setDurationDays(req.durationDays());
        plan.setInterviewPackCredits(req.interviewPackCredits());
        plan.setPriceInr(req.priceInr());
        plan.setDescription(req.description().trim());
        plan.setFeaturesJson(jsonUtils.toJson(req.features()));
        plan.setHighlighted(req.highlighted());
        plan.setActive(req.active());
        planRepository.save(plan);

        auditLogService.record(actorId, "PLAN_UPSERTED", "SUBSCRIPTION_PLAN", plan.getId(), ip,
                Map.of("priceInr", plan.getPriceInr(), "active", plan.isActive()));
        return Map.of("id", plan.getId(), "entitlementId", plan.getEntitlementId(), "priceInr", plan.getPriceInr(),
                "active", plan.isActive());
    }

    @Transactional
    public Map<String, Object> upsertCoupon(UUID actorId, UpsertCouponRequest req, String ip) {
        String code = req.code().trim().toUpperCase();
        CouponEntity coupon = couponRepository.findByCodeIgnoreCase(code).orElseGet(() -> {
            CouponEntity c = new CouponEntity();
            c.setId(UUID.randomUUID());
            return c;
        });
        String discountType = req.discountType().trim().toUpperCase();
        if ("FLAT".equals(discountType)) {
            discountType = "FIXED";
        }
        if (!Set.of("PERCENTAGE", "FIXED").contains(discountType)) {
            throw ApiException.badRequest("discountType must be PERCENTAGE or FIXED");
        }
        coupon.setCode(code);
        coupon.setDescription(req.description().trim());
        coupon.setDiscountType(discountType);
        coupon.setDiscountValue(req.discountValue());
        coupon.setMinPurchaseAmount(req.minPurchaseAmount());
        coupon.setMaxDiscount(req.maxDiscount());
        coupon.setMaxRedemptions(req.maxRedemptions());
        coupon.setExpiresAt(req.expiresAt());
        coupon.setActive(req.active());
        couponRepository.save(coupon);

        auditLogService.record(actorId, "COUPON_UPSERTED", "COUPON", code, ip,
                Map.of("discountType", coupon.getDiscountType(), "discountValue", coupon.getDiscountValue(), "active",
                        coupon.isActive()));
        return Map.of("id", coupon.getId(), "code", coupon.getCode(), "active", coupon.isActive());
    }

    @Transactional
    public Map<String, Object> createAptitudeQuestion(UUID actorId, CreateAptitudeQuestionRequest req, String ip) {
        if (req.correctIndex() < 0 || req.correctIndex() >= req.options().size()) {
            throw ApiException.badRequest("correctIndex out of bounds for provided options");
        }
        jdbc.update(
                """
                        INSERT INTO aptitude_questions (id, topic_id, topic_name, question_text, correct_index, explanation, difficulty, shortcut_tip)
                        VALUES (?,?,?,?,?,?,?,?)
                        """,
                req.id().trim(), req.topicId().trim(), req.topicName().trim(), req.questionText().trim(),
                req.correctIndex(), req.explanation().trim(),
                req.difficulty() != null ? req.difficulty() : "Medium", req.shortcutTip());
        for (int i = 0; i < req.options().size(); i++) {
            jdbc.update(
                    "INSERT INTO aptitude_options (id, question_id, option_index, option_text) VALUES (?,?,?,?)",
                    UUID.randomUUID(), req.id().trim(), i, req.options().get(i));
        }
        Integer maxOrder = jdbc.queryForObject(
                "SELECT COALESCE(MAX(question_order), 0) FROM aptitude_test_questions WHERE test_id = ?",
                Integer.class, req.testId().trim());
        jdbc.update(
                "INSERT INTO aptitude_test_questions (test_id, question_id, question_order) VALUES (?,?,?)",
                req.testId().trim(), req.id().trim(), (maxOrder != null ? maxOrder : 0) + 1);
        jdbc.update(
                "UPDATE aptitude_tests SET question_count = (SELECT COUNT(*) FROM aptitude_test_questions WHERE test_id = ?) WHERE id = ?",
                req.testId().trim(), req.testId().trim());

        auditLogService.record(actorId, "APTITUDE_QUESTION_CREATED", "APTITUDE_QUESTION", req.id().trim(), ip,
                Map.of("testId", req.testId().trim()));
        return Map.of("created", true, "questionId", req.id().trim(), "testId", req.testId().trim());
    }

    @Transactional
    public Map<String, Object> createSubjectTopic(UUID actorId, CreateSubjectTopicRequest req, String ip) {
        jdbc.update(
                """
                        INSERT INTO subject_topics (id, subject_id, title, summary, read_minutes, difficulty, is_free, price_inr, theory_sections_json, interview_qas_json, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?)
                        """,
                req.id().trim(), req.subjectId().trim(), req.title().trim(), req.summary().trim(),
                req.readMinutes() > 0 ? req.readMinutes() : 10,
                req.difficulty() != null ? req.difficulty() : "Medium",
                req.isFree(), req.priceInr(),
                jsonUtils.toJson(req.theorySections() != null ? req.theorySections() : List.of()),
                jsonUtils.toJson(req.interviewQas() != null ? req.interviewQas() : List.of()),
                99);
        auditLogService.record(actorId, "SUBJECT_TOPIC_CREATED", "SUBJECT_TOPIC", req.id().trim(), ip,
                Map.of("subjectId", req.subjectId().trim()));
        return Map.of("created", true, "topicId", req.id().trim());
    }

    @Transactional
    public Map<String, Object> createDsaProblem(UUID actorId, CreateDsaProblemRequest req, String ip) {
        jdbc.update("""
                INSERT INTO dsa_problems (id, problem_number, title, slug, difficulty, topics_json, companies_json,
                                          description, constraints_json, examples_json, hints_json, starter_code_json,
                                          approach_summary, is_free, price_inr, active)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,TRUE)
                """,
                req.id().trim(), req.problemNumber(), req.title().trim(), req.slug().trim(), req.difficulty().trim(),
                jsonUtils.toJson(req.topics() != null ? req.topics() : List.of()),
                jsonUtils.toJson(req.companies() != null ? req.companies() : List.of()),
                req.description().trim(),
                jsonUtils.toJson(req.constraints() != null ? req.constraints() : List.of()),
                jsonUtils.toJson(req.examples() != null ? req.examples() : List.of()),
                jsonUtils.toJson(req.hints() != null ? req.hints() : List.of()),
                jsonUtils.toJson(req.starterCode() != null ? req.starterCode() : Map.of()),
                req.approachSummary(), req.isFree(), req.priceInr());
        if (req.testCases() != null) {
            int order = 1;
            for (DsaTestCaseInput tc : req.testCases()) {
                jdbc.update(
                        """
                                INSERT INTO dsa_test_cases (id, problem_id, input_data, expected_output, explanation, is_hidden, sort_order)
                                VALUES (?,?,?,?,?,?,?)
                                """,
                        tc.id().trim(), req.id().trim(), tc.inputData(), tc.expectedOutput(),
                        tc.explanation(), tc.hidden(), order++);
            }
        }
        auditLogService.record(actorId, "DSA_PROBLEM_CREATED", "DSA_PROBLEM", req.id().trim(), ip,
                Map.of("slug", req.slug().trim(), "isFree", req.isFree()));
        return Map.of("created", true, "problemId", req.id().trim());
    }

    @Transactional
    public Map<String, Object> createSystemDesignTopic(UUID actorId, CreateSystemDesignTopicRequest req, String ip) {
        jdbc.update(
                """
                        INSERT INTO system_design_topics (id, category_id, title, short_description, difficulty, read_minutes, tags_json,
                                                          concept_json, diagram_json, interview_qas_json, how_to_explain_json, red_flags_json,
                                                          is_free, price_inr, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                req.id().trim(), req.categoryId().trim().toUpperCase(), req.title().trim(),
                req.shortDescription().trim(),
                req.difficulty().trim(), req.readMinutes() > 0 ? req.readMinutes() : 15,
                jsonUtils.toJson(req.tags() != null ? req.tags() : List.of()),
                jsonUtils.toJson(req.concept() != null ? req.concept() : Map.of()),
                jsonUtils.toJson(req.diagram() != null ? req.diagram() : Map.of()),
                jsonUtils.toJson(req.interviewQas() != null ? req.interviewQas() : List.of()),
                jsonUtils.toJson(req.howToExplain() != null ? req.howToExplain() : List.of()),
                jsonUtils.toJson(req.redFlags() != null ? req.redFlags() : List.of()),
                req.isFree(), req.priceInr(), 99);
        auditLogService.record(actorId, "SYSTEM_DESIGN_TOPIC_CREATED", "SYSTEM_DESIGN_TOPIC", req.id().trim(), ip,
                Map.of("categoryId", req.categoryId().trim().toUpperCase()));
        return Map.of("created", true, "topicId", req.id().trim());
    }

    @CacheEvict(value = { "systemDesignCatalog" }, allEntries = true)
    @Transactional
    public Map<String, Object> createSystemDesignProblem(UUID actorId, CreateSystemDesignProblemRequest req,
            String ip) {
        jdbc.update(
                """
                        INSERT INTO system_design_problems (id, category_id, title, subtitle, difficulty, estimated_minutes,
                                                            tags_json, problem_statement, details_json, is_free, price_inr, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                req.id().trim(), req.categoryId().trim().toUpperCase(), req.title().trim(), req.subtitle().trim(),
                req.difficulty().trim(), req.estimatedMinutes() > 0 ? req.estimatedMinutes() : 45,
                jsonUtils.toJson(req.tags() != null ? req.tags() : List.of()),
                req.problemStatement().trim(),
                jsonUtils.toJson(req.details() != null ? req.details() : Map.of()),
                req.isFree(), req.priceInr(), 99);
        auditLogService.record(actorId, "SYSTEM_DESIGN_PROBLEM_CREATED", "SYSTEM_DESIGN_PROBLEM", req.id().trim(), ip,
                Map.of("categoryId", req.categoryId().trim().toUpperCase()));
        return Map.of("created", true, "problemId", req.id().trim());
    }

    @CacheEvict(value = { "learningCatalog" }, allEntries = true)
    @Transactional
    public Map<String, Object> createLearningLesson(UUID actorId, CreateLearningLessonRequest req, String ip) {
        jdbc.update("""
                INSERT INTO learning_lessons (id, course_id, module_id, title, summary, read_minutes, difficulty,
                                              is_free, price_inr, sections_json, key_takeaways_json, sort_order)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                req.id().trim(), req.courseId().trim(), req.moduleId().trim(), req.title().trim(), req.summary().trim(),
                req.readMinutes() > 0 ? req.readMinutes() : 12,
                req.difficulty() != null ? req.difficulty() : "Medium",
                req.isFree(), req.priceInr(),
                jsonUtils.toJson(req.sections() != null ? req.sections() : List.of()),
                jsonUtils.toJson(req.keyTakeaways() != null ? req.keyTakeaways() : List.of()),
                99);
        auditLogService.record(actorId, "LEARNING_LESSON_CREATED", "LEARNING_LESSON", req.id().trim(), ip,
                Map.of("courseId", req.courseId().trim()));
        return Map.of("created", true, "lessonId", req.id().trim());
    }

    /**
     * Real Bulk Import Processor: validates every item, skips existing duplicate
     * IDs safely,
     * persists valid records to PostgreSQL, reports exact per-row errors, and
     * tracks full job status.
     */
    @CacheEvict(value = { "aptitudeCatalog", "dsaTopics", "subjectsCatalog", "learningCatalog",
            "systemDesignCatalog" }, allEntries = true)
    @Transactional
    public Map<String, Object> recordBulkImportJob(UUID actorId, BulkImportRequest req, String ip) {
        String domain = req.domain().trim().toUpperCase();
        if (!Set.of("APTITUDE", "SUBJECTS", "DSA", "SYSTEM_DESIGN", "LEARNING").contains(domain)) {
            throw ApiException.badRequest("Unsupported bulk import domain: " + domain);
        }

        int imported = 0;
        int skipped = 0;
        int failed = 0;
        List<Map<String, Object>> errors = new ArrayList<>();

        for (int i = 0; i < req.items().size(); i++) {
            Map<String, Object> item = req.items().get(i);
            String rowId = strVal(item.get("id"));
            try {
                if (rowId.isBlank()) {
                    throw new IllegalArgumentException("Missing required field 'id'");
                }
                ImportRowOutcome outcome = switch (domain) {
                    case "APTITUDE" -> importAptitudeRow(item, rowId);
                    case "SUBJECTS" -> importSubjectTopicRow(item, rowId);
                    case "DSA" -> importDsaRow(item, rowId);
                    case "SYSTEM_DESIGN" -> importSystemDesignRow(item, rowId);
                    case "LEARNING" -> importLearningLessonRow(item, rowId);
                    default -> throw new IllegalArgumentException("Unsupported domain");
                };
                if (outcome == ImportRowOutcome.IMPORTED)
                    imported++;
                else
                    skipped++;
            } catch (Exception ex) {
                failed++;
                errors.add(Map.of(
                        "rowIndex", i,
                        "id", rowId.isBlank() ? "(missing)" : rowId,
                        "error", ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName()));
            }
        }

        String status = failed == 0 ? "COMPLETED" : (imported > 0 ? "PARTIAL_SUCCESS" : "FAILED");
        String summary = "Imported " + imported + ", skipped duplicates " + skipped + ", failed " + failed + " for "
                + domain;
        UUID jobId = UUID.randomUUID();
        jdbc.update(
                """
                        INSERT INTO content_import_jobs (id, actor_user_id, domain, status, items_imported, items_skipped, items_failed, summary, errors_json, created_at)
                        VALUES (?,?,?,?,?,?,?,?,?,?)
                        """,
                jobId, actorId, domain, status, imported, skipped, failed, summary,
                jsonUtils.toJson(errors), Timestamp.from(Instant.now()));
        auditLogService.record(actorId, "CONTENT_BULK_IMPORT", "CONTENT_IMPORT_JOB", jobId.toString(), ip,
                Map.of("domain", domain, "imported", imported, "skipped", skipped, "failed", failed, "status", status));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("jobId", jobId);
        result.put("domain", domain);
        result.put("status", status);
        result.put("itemsProcessed", req.items().size());
        result.put("itemsImported", imported);
        result.put("itemsSkipped", skipped);
        result.put("itemsFailed", failed);
        result.put("summary", summary);
        result.put("errors", errors);
        return result;
    }

    @Transactional
    public Map<String, Object> processBulkImportFile(UUID actorId, String domain, MultipartFile file, String ip) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("Uploaded import file must not be empty");
        }
        if (file.getSize() > 2 * 1024 * 1024L) {
            throw ApiException.badRequest("Import file exceeds 2 MB limit");
        }
        String name = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase() : "";
        List<Map<String, Object>> parsedItems;
        try {
            if (name.endsWith(".json") || "application/json".equalsIgnoreCase(file.getContentType())) {
                String content = new String(file.getBytes(), StandardCharsets.UTF_8);
                parsedItems = jsonUtils.fromJson(content, new TypeReference<>() {
                }, List.of());
            } else if (name.endsWith(".csv") || "text/csv".equalsIgnoreCase(file.getContentType())) {
                parsedItems = parseSimpleCsv(file);
            } else {
                throw ApiException.badRequest("Only .json or .csv bulk import files are supported");
            }
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.badRequest("Unable to parse uploaded import file: " + ex.getMessage());
        }
        if (parsedItems.isEmpty()) {
            throw ApiException.badRequest("Uploaded import file contains zero records");
        }
        return recordBulkImportJob(actorId, new BulkImportRequest(domain, parsedItems), ip);
    }

    public List<Map<String, Object>> listImportJobs(int limit) {
        return jdbc.queryForList(
                """
                        SELECT id, actor_user_id, domain, status, items_imported, items_skipped, items_failed, summary, errors_json, created_at
                        FROM content_import_jobs
                        ORDER BY created_at DESC
                        LIMIT ?
                        """,
                Math.min(100, Math.max(1, limit)));
    }

    private enum ImportRowOutcome {
        IMPORTED, SKIPPED_DUPLICATE
    }

    private ImportRowOutcome importAptitudeRow(Map<String, Object> item, String id) {
        if (existsById("aptitude_questions", id))
            return ImportRowOutcome.SKIPPED_DUPLICATE;
        String topicId = requireStr(item, "topicId");
        String topicName = requireStr(item, "topicName");
        String testId = requireStr(item, "testId");
        String questionText = requireStr(item, "questionText");
        String explanation = requireStr(item, "explanation");
        @SuppressWarnings("unchecked")
        List<String> options = item.get("options") instanceof List<?> l
                ? l.stream().map(String::valueOf).toList()
                : splitPipeOptions(strVal(item.get("options")));
        if (options.size() < 2)
            throw new IllegalArgumentException("At least 2 options are required");
        int correctIndex = intVal(item.get("correctIndex"), -1);
        if (correctIndex < 0 || correctIndex >= options.size()) {
            throw new IllegalArgumentException("correctIndex out of bounds");
        }
        if (!existsById("aptitude_tests", testId)) {
            throw new IllegalArgumentException("Target aptitude test not found: " + testId);
        }
        jdbc.update(
                """
                        INSERT INTO aptitude_questions (id, topic_id, topic_name, question_text, correct_index, explanation, difficulty, shortcut_tip)
                        VALUES (?,?,?,?,?,?,?,?)
                        """,
                id, topicId, topicName, questionText, correctIndex, explanation,
                strVal(item.get("difficulty")).isBlank() ? "Medium" : strVal(item.get("difficulty")),
                strVal(item.get("shortcutTip")));
        for (int idx = 0; idx < options.size(); idx++) {
            jdbc.update("INSERT INTO aptitude_options (id, question_id, option_index, option_text) VALUES (?,?,?,?)",
                    UUID.randomUUID(), id, idx, options.get(idx));
        }
        Integer maxOrder = jdbc.queryForObject(
                "SELECT COALESCE(MAX(question_order), 0) FROM aptitude_test_questions WHERE test_id = ?", Integer.class,
                testId);
        jdbc.update("INSERT INTO aptitude_test_questions (test_id, question_id, question_order) VALUES (?,?,?)",
                testId, id, (maxOrder != null ? maxOrder : 0) + 1);
        jdbc.update(
                "UPDATE aptitude_tests SET question_count = (SELECT COUNT(*) FROM aptitude_test_questions WHERE test_id = ?) WHERE id = ?",
                testId, testId);
        return ImportRowOutcome.IMPORTED;
    }

    private ImportRowOutcome importSubjectTopicRow(Map<String, Object> item, String id) {
        if (existsById("subject_topics", id))
            return ImportRowOutcome.SKIPPED_DUPLICATE;
        String subjectId = requireStr(item, "subjectId");
        if (!existsById("subjects", subjectId))
            throw new IllegalArgumentException("Unknown subjectId: " + subjectId);
        String title = requireStr(item, "title");
        String summary = requireStr(item, "summary");
        jdbc.update(
                """
                        INSERT INTO subject_topics (id, subject_id, title, summary, read_minutes, difficulty, is_free, price_inr, theory_sections_json, interview_qas_json, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?)
                        """,
                id, subjectId, title, summary,
                Math.max(5, intVal(item.get("readMinutes"), 10)),
                strVal(item.get("difficulty")).isBlank() ? "Medium" : strVal(item.get("difficulty")),
                boolVal(item.get("isFree"), true),
                intVal(item.get("priceInr"), 0),
                jsonUtils.toJson(item.get("theorySections") != null ? item.get("theorySections") : List.of()),
                jsonUtils.toJson(item.get("interviewQas") != null ? item.get("interviewQas") : List.of()),
                99);
        return ImportRowOutcome.IMPORTED;
    }

    private ImportRowOutcome importDsaRow(Map<String, Object> item, String id) {
        if (existsById("dsa_problems", id))
            return ImportRowOutcome.SKIPPED_DUPLICATE;
        String title = requireStr(item, "title");
        String slug = requireStr(item, "slug");
        String difficulty = requireStr(item, "difficulty");
        String description = requireStr(item, "description");
        int num = intVal(item.get("problemNumber"), 0);
        if (num <= 0) {
            Integer maxNum = jdbc.queryForObject("SELECT COALESCE(MAX(problem_number), 0) FROM dsa_problems",
                    Integer.class);
            num = (maxNum != null ? maxNum : 0) + 1;
        }
        jdbc.update("""
                INSERT INTO dsa_problems (id, problem_number, title, slug, difficulty, topics_json, companies_json,
                                          description, constraints_json, examples_json, hints_json, starter_code_json,
                                          approach_summary, is_free, price_inr, active)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,TRUE)
                """,
                id, num, title, slug, difficulty,
                jsonUtils.toJson(item.get("topics") != null ? item.get("topics") : List.of()),
                jsonUtils.toJson(item.get("companies") != null ? item.get("companies") : List.of()),
                description,
                jsonUtils.toJson(item.get("constraints") != null ? item.get("constraints") : List.of()),
                jsonUtils.toJson(item.get("examples") != null ? item.get("examples") : List.of()),
                jsonUtils.toJson(item.get("hints") != null ? item.get("hints") : List.of()),
                jsonUtils.toJson(item.get("starterCode") != null ? item.get("starterCode") : Map.of()),
                strVal(item.get("approachSummary")),
                boolVal(item.get("isFree"), true),
                intVal(item.get("priceInr"), 0));
        return ImportRowOutcome.IMPORTED;
    }

    private ImportRowOutcome importSystemDesignRow(Map<String, Object> item, String id) {
        if (existsById("system_design_topics", id))
            return ImportRowOutcome.SKIPPED_DUPLICATE;
        String catId = requireStr(item, "categoryId").toUpperCase();
        if (!Set.of("LLD", "HLD").contains(catId))
            throw new IllegalArgumentException("categoryId must be LLD or HLD");
        jdbc.update(
                """
                        INSERT INTO system_design_topics (id, category_id, title, short_description, difficulty, read_minutes, tags_json,
                                                          concept_json, diagram_json, interview_qas_json, how_to_explain_json, red_flags_json,
                                                          is_free, price_inr, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                id, catId, requireStr(item, "title"), requireStr(item, "shortDescription"),
                strVal(item.get("difficulty")).isBlank() ? "Medium" : strVal(item.get("difficulty")),
                Math.max(5, intVal(item.get("readMinutes"), 15)),
                jsonUtils.toJson(item.get("tags") != null ? item.get("tags") : List.of()),
                jsonUtils.toJson(item.get("concept") != null ? item.get("concept") : Map.of()),
                jsonUtils.toJson(item.get("diagram") != null ? item.get("diagram") : Map.of()),
                jsonUtils.toJson(item.get("interviewQas") != null ? item.get("interviewQas") : List.of()),
                jsonUtils.toJson(item.get("howToExplain") != null ? item.get("howToExplain") : List.of()),
                jsonUtils.toJson(item.get("redFlags") != null ? item.get("redFlags") : List.of()),
                boolVal(item.get("isFree"), true),
                intVal(item.get("priceInr"), 0),
                99);
        return ImportRowOutcome.IMPORTED;
    }

    private ImportRowOutcome importLearningLessonRow(Map<String, Object> item, String id) {
        if (existsById("learning_lessons", id))
            return ImportRowOutcome.SKIPPED_DUPLICATE;
        String courseId = requireStr(item, "courseId");
        String moduleId = requireStr(item, "moduleId");
        if (!existsById("learning_courses", courseId))
            throw new IllegalArgumentException("Unknown courseId: " + courseId);
        if (!existsById("learning_modules", moduleId))
            throw new IllegalArgumentException("Unknown moduleId: " + moduleId);
        jdbc.update("""
                INSERT INTO learning_lessons (id, course_id, module_id, title, summary, read_minutes, difficulty,
                                              is_free, price_inr, sections_json, key_takeaways_json, sort_order)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                id, courseId, moduleId, requireStr(item, "title"), requireStr(item, "summary"),
                Math.max(5, intVal(item.get("readMinutes"), 12)),
                strVal(item.get("difficulty")).isBlank() ? "Medium" : strVal(item.get("difficulty")),
                boolVal(item.get("isFree"), true),
                intVal(item.get("priceInr"), 0),
                jsonUtils.toJson(item.get("sections") != null ? item.get("sections") : List.of()),
                jsonUtils.toJson(item.get("keyTakeaways") != null ? item.get("keyTakeaways") : List.of()),
                99);
        return ImportRowOutcome.IMPORTED;
    }

    private boolean existsById(String table, String id) {
        Integer cnt = jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE id = ?", Integer.class, id);
        return cnt != null && cnt > 0;
    }

    private String strVal(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private String requireStr(Map<String, Object> map, String key) {
        String val = strVal(map.get(key));
        if (val.isBlank())
            throw new IllegalArgumentException("Missing required field '" + key + "'");
        return val;
    }

    private int intVal(Object v, int def) {
        if (v instanceof Number n)
            return n.intValue();
        try {
            return v != null ? Integer.parseInt(String.valueOf(v).trim()) : def;
        } catch (Exception e) {
            return def;
        }
    }

    private boolean boolVal(Object v, boolean def) {
        if (v instanceof Boolean b)
            return b;
        if (v == null)
            return def;
        return Boolean.parseBoolean(String.valueOf(v).trim());
    }

    private List<String> splitPipeOptions(String raw) {
        if (raw.isBlank())
            return List.of();
        return List.of(raw.split("\\|")).stream().map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private List<Map<String, Object>> parseSimpleCsv(MultipartFile file) throws Exception {
        List<Map<String, Object>> rows = new ArrayList<>();
        try (BufferedReader br = new BufferedReader(
                new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String headerLine = br.readLine();
            if (headerLine == null || headerLine.isBlank())
                return rows;
            String[] headers = headerLine.split(",");
            String line;
            while ((line = br.readLine()) != null) {
                if (line.trim().isEmpty())
                    continue;
                String[] cols = line.split(",", -1);
                Map<String, Object> row = new LinkedHashMap<>();
                for (int i = 0; i < headers.length && i < cols.length; i++) {
                    row.put(headers[i].trim(), cols[i].trim());
                }
                rows.add(row);
            }
        }
        return rows;
    }

    public List<Map<String, Object>> listRecentPayments(int limit) {
        return jdbc.queryForList("""
                SELECT id, order_reference, user_id, content_id, item_title, payment_method,
                       final_amount_inr, status, gateway_provider, invoice_number, created_at, verified_at
                FROM payments
                ORDER BY created_at DESC
                LIMIT ?
                """, Math.min(200, Math.max(1, limit)));
    }

    public List<Map<String, Object>> listSubscriptions(int limit) {
        return jdbc.queryForList(
                """
                        SELECT s.id, s.user_id, u.email, s.plan_id, s.status, s.current_period_start, s.current_period_end, s.created_at
                        FROM subscriptions s
                        JOIN users u ON u.id = s.user_id
                        ORDER BY s.created_at DESC
                        LIMIT ?
                        """,
                Math.min(200, Math.max(1, limit)));
    }

    public Map<String, Object> platformAnalyticsOverview() {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("totalUsers", queryLong("SELECT COUNT(*) FROM users"));
        res.put("activeUsers", queryLong("SELECT COUNT(*) FROM users WHERE status = 'ACTIVE'"));
        res.put("activeSubscriptions", queryLong("SELECT COUNT(*) FROM subscriptions WHERE status = 'ACTIVE'"));
        res.put("verifiedPaymentsCount", queryLong("SELECT COUNT(*) FROM payments WHERE status = 'SUCCESS'"));
        res.put("totalVerifiedRevenueInr",
                queryLong("SELECT COALESCE(SUM(final_amount_inr), 0) FROM payments WHERE status = 'SUCCESS'"));
        res.put("totalAptitudeAttempts", queryLong("SELECT COUNT(*) FROM aptitude_attempts"));
        res.put("totalDsaSubmissions", queryLong("SELECT COUNT(*) FROM dsa_submissions"));
        res.put("totalMockInterviews", queryLong("SELECT COUNT(*) FROM interviews"));
        res.put("completedMockInterviews", queryLong("SELECT COUNT(*) FROM interviews WHERE status = 'COMPLETED'"));
        return res;
    }

    public List<AuditLogView> listAuditLogs(int limit) {
        return jdbc.query(
                """
                        SELECT id, actor_user_id, action, target_type, target_id, ip_address, correlation_id, details_json, created_at
                        FROM audit_logs
                        ORDER BY created_at DESC
                        LIMIT ?
                        """,
                (rs, idx) -> new AuditLogView(
                        rs.getObject("id", UUID.class),
                        rs.getObject("actor_user_id", UUID.class),
                        rs.getString("action"),
                        rs.getString("target_type"),
                        rs.getString("target_id"),
                        rs.getString("ip_address"),
                        rs.getString("correlation_id"),
                        rs.getString("details_json"),
                        rs.getTimestamp("created_at").toInstant()),
                Math.min(200, Math.max(1, limit)));
    }

    private long queryLong(String sql) {
        Long val = jdbc.queryForObject(sql, Long.class);
        return val != null ? val : 0L;
    }
}
