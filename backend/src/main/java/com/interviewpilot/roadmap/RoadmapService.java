package com.interviewpilot.roadmap;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.activity.ActivityService;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.roadmap.RoadmapDtos.*;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import jakarta.transaction.Transactional;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class RoadmapService {

    private final JdbcTemplate jdbc;
    private final CryptoAndJsonUtils jsonUtils;
    private final UserProfileRepository profileRepository;
    private final ActivityService activityService;

    public RoadmapService(
            JdbcTemplate jdbc,
            CryptoAndJsonUtils jsonUtils,
            UserProfileRepository profileRepository,
            ActivityService activityService
    ) {
        this.jdbc = jdbc;
        this.jsonUtils = jsonUtils;
        this.profileRepository = profileRepository;
        this.activityService = activityService;
    }

    public List<RoadmapSummaryView> listRoadmaps(UUID userId) {
        String selectedRoadmapId = findSelectedRoadmapId(userId);
        Map<String, Integer> completedByRoadmap = new HashMap<>();
        for (Map<String, Object> row : jdbc.queryForList(
                "SELECT roadmap_id, COUNT(*) AS cnt FROM user_roadmap_progress WHERE user_id = ? AND completed = TRUE GROUP BY roadmap_id",
                userId
        )) {
            completedByRoadmap.put(String.valueOf(row.get("roadmap_id")), ((Number) row.get("cnt")).intValue());
        }

        return jdbc.query("""
                SELECT r.*, (SELECT COUNT(*) FROM roadmap_stages s WHERE s.roadmap_id = r.id) AS total_stages
                FROM career_roadmaps r
                WHERE r.active = TRUE
                ORDER BY r.sort_order ASC
                """, (rs, idx) -> {
            String rid = rs.getString("id");
            int total = rs.getInt("total_stages");
            int done = completedByRoadmap.getOrDefault(rid, 0);
            int pct = total > 0 ? (int) Math.round((done * 100.0) / total) : 0;
            return new RoadmapSummaryView(
                    rid, rs.getString("slug"), rs.getString("profile_type"), rs.getString("experience_level"),
                    rs.getString("title"), rs.getString("subtitle"), rs.getString("description"),
                    rs.getInt("estimated_weeks"), total, done, pct, rid.equals(selectedRoadmapId)
            );
        });
    }

    public RoadmapSelectionView getSelection(UUID userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM user_roadmap_selection WHERE user_id = ?", userId
        );
        if (rows.isEmpty()) {
            return null;
        }
        Map<String, Object> row = rows.getFirst();
        String roadmapId = String.valueOf(row.get("roadmap_id"));
        RoadmapDetailView detail = getRoadmapDetail(userId, roadmapId);
        Instant updatedAt = row.get("updated_at") instanceof Timestamp ts ? ts.toInstant() : Instant.now();
        return new RoadmapSelectionView(
                String.valueOf(row.get("profile_type")),
                row.get("experience_level") != null ? String.valueOf(row.get("experience_level")) : null,
                roadmapId,
                detail.title(),
                detail.completedStages(),
                detail.totalStages(),
                detail.progressPercent(),
                detail.resumeStageId(),
                detail.resumeStageTitle(),
                updatedAt
        );
    }

    @Transactional
    public RoadmapSelectionView saveSelection(UUID userId, RoadmapSelectionRequest req) {
        String rawProfile = req.profileType().trim();
        String normalizedProfile;
        String normalizedExp;
        String roadmapId;

        if ("College Student".equalsIgnoreCase(rawProfile) || "Fresher".equalsIgnoreCase(rawProfile)) {
            normalizedProfile = "College Student";
            normalizedExp = null;
            roadmapId = "roadmap-college-student";
        } else if ("Working Professional".equalsIgnoreCase(rawProfile)
                || "Experienced Engineer".equalsIgnoreCase(rawProfile)) {
            normalizedProfile = "Working Professional";
            String exp = req.experienceLevel() != null ? req.experienceLevel().trim() : "";
            String compact = exp.replace("–", "-").replace("—", "-").toLowerCase();
            if (compact.contains("1-2") || compact.contains("0-2")) {
                normalizedExp = "1-2 Years";
                roadmapId = "roadmap-pro-1-2";
            } else if (compact.contains("2-4") || compact.contains("4-6")) {
                normalizedExp = "2-4 Years";
                roadmapId = "roadmap-pro-2-4";
            } else if (compact.contains("6+") || compact.contains("senior") || compact.contains("staff")) {
                normalizedExp = "6+ Years";
                roadmapId = "roadmap-pro-6-plus";
            } else {
                throw ApiException.badRequest(
                        "Working professionals must select an experience level: 1-2 Years, 2-4 Years, or 6+ Years"
                );
            }
        } else {
            throw ApiException.badRequest("Profile type must be 'College Student' or 'Working Professional'");
        }

        Instant now = Instant.now();
        Integer exists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_roadmap_selection WHERE user_id = ?", Integer.class, userId
        );
        if (exists != null && exists > 0) {
            jdbc.update("""
                    UPDATE user_roadmap_selection
                    SET profile_type = ?, experience_level = ?, roadmap_id = ?, updated_at = ?
                    WHERE user_id = ?
                    """, normalizedProfile, normalizedExp, roadmapId, Timestamp.from(now), userId);
        } else {
            jdbc.update("""
                    INSERT INTO user_roadmap_selection (user_id, profile_type, experience_level, roadmap_id, updated_at)
                    VALUES (?,?,?,?,?)
                    """, userId, normalizedProfile, normalizedExp, roadmapId, Timestamp.from(now));
        }

        profileRepository.findById(userId).ifPresent(profile -> {
            profile.setProfileType(normalizedProfile);
            if (normalizedExp != null) {
                profile.setExperienceBand(normalizedExp.replace("-", "–").toLowerCase().replace("years", "years"));
            } else {
                profile.setExperienceBand("Fresher");
            }
            profileRepository.save(profile);
        });

        activityService.record(userId, "ROADMAP", "Selected Career Roadmap: " + roadmapId,
                normalizedProfile + (normalizedExp != null ? " (" + normalizedExp + ")" : ""),
                "Selected", 0, "/career-roadmap");

        return getSelection(userId);
    }

    public RoadmapDetailView getRoadmapDetail(UUID userId, String roadmapId) {
        List<Map<String, Object>> rRows = jdbc.queryForList(
                "SELECT * FROM career_roadmaps WHERE (id = ? OR slug = ?) AND active = TRUE",
                roadmapId, roadmapId
        );
        if (rRows.isEmpty()) {
            throw ApiException.notFound("Career roadmap not found: " + roadmapId);
        }
        Map<String, Object> r = rRows.getFirst();
        String resolvedId = String.valueOf(r.get("id"));

        List<Map<String, Object>> stageRows = jdbc.queryForList(
                "SELECT * FROM roadmap_stages WHERE roadmap_id = ? ORDER BY sort_order ASC, stage_number ASC",
                resolvedId
        );

        Map<String, List<RoadmapResourceView>> resourcesByStage = new LinkedHashMap<>();
        for (Map<String, Object> res : jdbc.queryForList("""
                SELECT rr.*
                FROM roadmap_resources rr
                JOIN roadmap_stages rs ON rs.id = rr.stage_id
                WHERE rs.roadmap_id = ?
                ORDER BY rr.stage_id, rr.sort_order ASC
                """, resolvedId)) {
            String sid = String.valueOf(res.get("stage_id"));
            resourcesByStage.computeIfAbsent(sid, k -> new ArrayList<>()).add(new RoadmapResourceView(
                    String.valueOf(res.get("id")),
                    String.valueOf(res.get("title")),
                    String.valueOf(res.get("source_name")),
                    String.valueOf(res.get("original_url")),
                    String.valueOf(res.get("resource_type"))
            ));
        }

        Map<String, Map<String, Object>> progressByStage = new HashMap<>();
        for (Map<String, Object> prog : jdbc.queryForList(
                "SELECT * FROM user_roadmap_progress WHERE user_id = ? AND roadmap_id = ?",
                userId, resolvedId
        )) {
            progressByStage.put(String.valueOf(prog.get("stage_id")), prog);
        }

        // Batch-load verified topic completion records
        Map<String, Map<String, Instant>> topicDoneByStage = new HashMap<>();
        Instant sevenDaysAgo = Instant.now().minus(Duration.ofDays(7));
        int topicsCompletedThisWeek = 0;
        for (Map<String, Object> tp : jdbc.queryForList(
                "SELECT stage_id, topic_id, completed, completed_at FROM user_roadmap_topic_progress WHERE user_id = ? AND roadmap_id = ? AND completed = TRUE",
                userId, resolvedId
        )) {
            String sid = String.valueOf(tp.get("stage_id"));
            String tid = String.valueOf(tp.get("topic_id"));
            Instant cat = tp.get("completed_at") instanceof Timestamp ts ? ts.toInstant() : Instant.now();
            topicDoneByStage.computeIfAbsent(sid, k -> new HashMap<>()).put(tid, cat);
            if (cat.isAfter(sevenDaysAgo)) {
                topicsCompletedThisWeek++;
            }
        }

        // Batch-load stage assessment scores
        Map<String, Map<String, Object>> assessmentByStage = new HashMap<>();
        for (Map<String, Object> ar : jdbc.queryForList(
                "SELECT * FROM user_roadmap_stage_assessments WHERE user_id = ? AND roadmap_id = ?",
                userId, resolvedId
        )) {
            assessmentByStage.put(String.valueOf(ar.get("stage_id")), ar);
        }

        // Batch-load verified solved DSA problems so roadmap linked DSA questions reflect real progress
        Set<String> solvedDsaIds = new HashSet<>(jdbc.queryForList(
                "SELECT problem_id FROM dsa_user_progress WHERE user_id = ? AND status = 'SOLVED'",
                String.class, userId
        ));

        int completedCount = 0;
        int totalTopicsAll = 0;
        int completedTopicsAll = 0;
        String resumeStageId = null;
        String resumeStageTitle = null;
        boolean foundActive = false;
        List<RoadmapStageView> stages = new ArrayList<>();
        List<String> upcomingMilestones = new ArrayList<>();
        List<String> revisionReminders = new ArrayList<>();

        for (Map<String, Object> s : stageRows) {
            String sid = String.valueOf(s.get("id"));
            int stageNum = ((Number) s.get("stage_number")).intValue();
            String title = String.valueOf(s.get("title"));
            Map<String, Object> prog = progressByStage.get(sid);
            boolean completed = prog != null && Boolean.TRUE.equals(prog.get("completed"));
            List<String> completedChecklist = prog != null
                    ? jsonUtils.fromJson(String.valueOf(prog.get("completed_checklist_json")), new TypeReference<>() {}, List.of())
                    : List.of();
            Instant completedAt = (prog != null && prog.get("completed_at") instanceof Timestamp ts) ? ts.toInstant() : null;

            String state;
            if (completed) {
                completedCount++;
                state = "COMPLETED";
                if (completedAt != null && completedAt.isBefore(Instant.now().minus(Duration.ofDays(7)))) {
                    revisionReminders.add("Stage " + stageNum + " (" + title + ") — due for spaced-repetition revision.");
                }
            } else if (!foundActive) {
                foundActive = true;
                state = "ACTIVE";
                resumeStageId = sid;
                resumeStageTitle = title;
                upcomingMilestones.add("Complete Stage " + stageNum + ": " + title);
            } else {
                state = "UPCOMING";
                if (upcomingMilestones.size() < 3) {
                    upcomingMilestones.add("Stage " + stageNum + ": " + title);
                }
            }

            // Parse enriched topics and merge user's verified topic completions
            Map<String, Instant> doneTopics = topicDoneByStage.getOrDefault(sid, Map.of());
            List<Map<String, Object>> rawTopics = jsonUtils.fromJson(
                    s.get("topic_details_json") != null ? String.valueOf(s.get("topic_details_json")) : "[]",
                    new TypeReference<>() {}, List.of()
            );
            List<RoadmapTopicDetailView> topicViews = new ArrayList<>();
            int stageDoneTopics = 0;
            for (Map<String, Object> t : rawTopics) {
                String tid = String.valueOf(t.getOrDefault("id", ""));
                boolean tDone = completed || doneTopics.containsKey(tid);
                if (tDone) stageDoneTopics++;
                topicViews.add(new RoadmapTopicDetailView(
                        tid,
                        String.valueOf(t.getOrDefault("title", "")),
                        String.valueOf(t.getOrDefault("whatItIs", "")),
                        String.valueOf(t.getOrDefault("whyImportant", "")),
                        String.valueOf(t.getOrDefault("whatToUnderstand", "")),
                        toStringList(t.get("subtopics")),
                        String.valueOf(t.getOrDefault("whatToPractice", "")),
                        toStringList(t.get("commonMistakes")),
                        String.valueOf(t.getOrDefault("targetDepth", "")),
                        toStringList(t.get("interviewQuestions")),
                        tDone,
                        doneTopics.get(tid)
                ));
            }
            totalTopicsAll += topicViews.size();
            completedTopicsAll += stageDoneTopics;

            // Parse linked DSA questions with real verified solved state
            List<Map<String, Object>> rawDsa = jsonUtils.fromJson(
                    s.get("dsa_questions_json") != null ? String.valueOf(s.get("dsa_questions_json")) : "[]",
                    new TypeReference<>() {}, List.of()
            );
            List<RoadmapDsaLinkView> dsaViews = rawDsa.stream().map(d -> {
                String dId = String.valueOf(d.getOrDefault("id", ""));
                return new RoadmapDsaLinkView(
                        dId,
                        String.valueOf(d.getOrDefault("title", dId)),
                        String.valueOf(d.getOrDefault("difficulty", "Medium")),
                        solvedDsaIds.contains(dId)
                );
            }).toList();

            // Parse mini-project
            RoadmapMiniProjectView miniProject = null;
            if (s.get("mini_project_json") != null && !String.valueOf(s.get("mini_project_json")).isBlank()
                    && !"null".equals(String.valueOf(s.get("mini_project_json")))) {
                Map<String, Object> mp = jsonUtils.fromJson(
                        String.valueOf(s.get("mini_project_json")), new TypeReference<>() {}, null);
                if (mp != null) {
                    miniProject = new RoadmapMiniProjectView(
                            String.valueOf(mp.getOrDefault("title", "")),
                            String.valueOf(mp.getOrDefault("scope", "")),
                            toStringList(mp.get("deliverables"))
                    );
                }
            }

            // Parse assessment (strictly hide correctIndex in GET view so users earn real checkpoint scores!)
            StageAssessmentView assessmentView = null;
            if (s.get("assessment_json") != null && !String.valueOf(s.get("assessment_json")).isBlank()
                    && !"null".equals(String.valueOf(s.get("assessment_json")))) {
                Map<String, Object> rawAssess = jsonUtils.fromJson(
                        String.valueOf(s.get("assessment_json")), new TypeReference<>() {}, null);
                if (rawAssess != null) {
                    int passPct = rawAssess.get("passingScorePercent") instanceof Number n ? n.intValue() : 67;
                    List<Map<String, Object>> rawQs = rawAssess.get("questions") instanceof List<?> l
                            ? (List<Map<String, Object>>) l : List.of();
                    List<AssessmentQuestionPublicView> publicQs = rawQs.stream().map(q -> new AssessmentQuestionPublicView(
                            String.valueOf(q.getOrDefault("id", "")),
                            String.valueOf(q.getOrDefault("prompt", "")),
                            toStringList(q.get("options"))
                    )).toList();
                    Map<String, Object> userAssess = assessmentByStage.get(sid);
                    assessmentView = new StageAssessmentView(
                            passPct,
                            publicQs,
                            userAssess != null ? ((Number) userAssess.get("score_percent")).intValue() : null,
                            userAssess != null ? Boolean.TRUE.equals(userAssess.get("passed")) : null,
                            userAssess != null ? ((Number) userAssess.get("attempts_count")).intValue() : 0,
                            userAssess != null && userAssess.get("completed_at") instanceof Timestamp ts ? ts.toInstant() : null
                    );
                }
            }

            stages.add(new RoadmapStageView(
                    sid,
                    stageNum,
                    title,
                    s.get("learning_objective") != null ? String.valueOf(s.get("learning_objective")) : String.valueOf(s.get("what_to_learn")),
                    String.valueOf(s.get("what_to_learn")),
                    String.valueOf(s.get("why_it_matters")),
                    jsonUtils.fromJson(strOrDefault(s.get("prerequisites_json"), "[]"), new TypeReference<>() {}, List.of()),
                    jsonUtils.fromJson(strOrDefault(s.get("recommended_order_json"), "[]"), new TypeReference<>() {}, List.of()),
                    String.valueOf(s.get("estimated_duration")),
                    s.get("daily_target") != null ? String.valueOf(s.get("daily_target")) : "",
                    s.get("weekly_target") != null ? String.valueOf(s.get("weekly_target")) : "",
                    jsonUtils.fromJson(String.valueOf(s.get("practice_tasks_json")), new TypeReference<>() {}, List.of()),
                    dsaViews,
                    miniProject,
                    s.get("revision_plan") != null ? String.valueOf(s.get("revision_plan")) : "",
                    assessmentView,
                    jsonUtils.fromJson(strOrDefault(s.get("completion_criteria_json"), "[]"), new TypeReference<>() {}, List.of()),
                    s.get("expected_outcome") != null ? String.valueOf(s.get("expected_outcome")) : "",
                    s.get("next_stage_recommendation") != null ? String.valueOf(s.get("next_stage_recommendation")) : "",
                    topicViews,
                    stageDoneTopics,
                    topicViews.size(),
                    jsonUtils.fromJson(String.valueOf(s.get("checklist_json")), new TypeReference<>() {}, List.of()),
                    completedChecklist,
                    jsonUtils.fromJson(String.valueOf(s.get("platform_modules_json")), new TypeReference<>() {}, List.of()),
                    resourcesByStage.getOrDefault(sid, List.of()),
                    completed,
                    state,
                    completedAt
            ));
        }

        if (resumeStageId == null && !stages.isEmpty()) {
            resumeStageId = stages.getLast().id();
            resumeStageTitle = stages.getLast().title();
        }

        int total = stages.size();
        int pct = total > 0 ? (int) Math.round((completedCount * 100.0) / total) : 0;
        int topicPct = totalTopicsAll > 0 ? (int) Math.round((completedTopicsAll * 100.0) / totalTopicsAll) : pct;

        // Build personalized onboarding-aware context
        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        String designation = profile != null && profile.getTargetRole() != null && !profile.getTargetRole().isBlank()
                ? profile.getTargetRole()
                : (profile != null && profile.getDesignation() != null ? profile.getDesignation() : String.valueOf(r.get("profile_type")));
        String expBand = profile != null && profile.getExperienceBand() != null
                ? profile.getExperienceBand()
                : (r.get("experience_level") != null ? String.valueOf(r.get("experience_level")) : "Student / Fresher");
        int dailyMins = profile != null && profile.getDailyGoalMinutes() > 0 ? profile.getDailyGoalMinutes() : 60;
        List<String> targetCompanies = "College Student".equalsIgnoreCase(String.valueOf(r.get("profile_type")))
                ? List.of("Product MNCs", "Campus Placements", "Tech Internships")
                : List.of("Top Product Companies", "High-Scale Backend / Full-Stack", "Senior Engineering Roles");

        if (revisionReminders.isEmpty() && completedCount > 0) {
            revisionReminders.add("Revisit Stage 1 key notes & 2 solved DSA patterns this weekend for long-term retention.");
        }
        String missedNotice = topicsCompletedThisWeek == 0 && completedTopicsAll < totalTopicsAll
                ? "No roadmap topics marked complete in the last 7 days — complete 1 topic in " + (resumeStageTitle != null ? resumeStageTitle : "your active stage") + " today to stay on pace."
                : null;

        PersonalizedRoadmapContext personalCtx = new PersonalizedRoadmapContext(
                designation,
                expBand,
                targetCompanies,
                dailyMins + " min/day target · " + topicsCompletedThisWeek + " topic(s) completed this week",
                topicsCompletedThisWeek,
                Math.max(0, totalTopicsAll - completedTopicsAll),
                upcomingMilestones,
                revisionReminders,
                missedNotice
        );

        return new RoadmapDetailView(
                resolvedId,
                String.valueOf(r.get("slug")),
                String.valueOf(r.get("profile_type")),
                r.get("experience_level") != null ? String.valueOf(r.get("experience_level")) : null,
                String.valueOf(r.get("title")),
                String.valueOf(r.get("subtitle")),
                String.valueOf(r.get("description")),
                ((Number) r.get("estimated_weeks")).intValue(),
                total,
                completedCount,
                pct,
                totalTopicsAll,
                completedTopicsAll,
                topicPct,
                resumeStageId,
                resumeStageTitle,
                personalCtx,
                stages
        );
    }

    @Transactional
    public StageProgressResponse updateStageProgress(UUID userId, String roadmapId, String stageId, StageProgressRequest req) {
        List<Map<String, Object>> stageRows = jdbc.queryForList(
                "SELECT id, roadmap_id, title FROM roadmap_stages WHERE id = ? AND roadmap_id = ?",
                stageId, roadmapId
        );
        if (stageRows.isEmpty()) {
            throw ApiException.notFound("Roadmap stage not found: " + stageId);
        }
        String stageTitle = String.valueOf(stageRows.getFirst().get("title"));

        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT completed, completed_checklist_json FROM user_roadmap_progress WHERE user_id = ? AND stage_id = ?",
                userId, stageId
        );
        boolean nextCompleted = req.completed() != null
                ? req.completed()
                : (!existing.isEmpty() && Boolean.TRUE.equals(existing.getFirst().get("completed")));
        List<String> nextChecklist = req.completedChecklist() != null
                ? req.completedChecklist()
                : (!existing.isEmpty()
                        ? jsonUtils.fromJson(String.valueOf(existing.getFirst().get("completed_checklist_json")), new TypeReference<>() {}, List.of())
                        : List.of());

        Instant now = Instant.now();
        Timestamp completedTs = nextCompleted ? Timestamp.from(now) : null;
        String checklistJson = jsonUtils.toJson(nextChecklist);

        if (existing.isEmpty()) {
            jdbc.update("""
                    INSERT INTO user_roadmap_progress (user_id, roadmap_id, stage_id, completed, completed_checklist_json, completed_at, updated_at)
                    VALUES (?,?,?,?,?,?,?)
                    """, userId, roadmapId, stageId, nextCompleted, checklistJson, completedTs, Timestamp.from(now));
        } else {
            jdbc.update("""
                    UPDATE user_roadmap_progress
                    SET completed = ?, completed_checklist_json = ?, completed_at = ?, updated_at = ?
                    WHERE user_id = ? AND stage_id = ?
                    """, nextCompleted, checklistJson, completedTs, Timestamp.from(now), userId, stageId);
        }

        if (nextCompleted) {
            activityService.record(userId, "ROADMAP", "Completed Roadmap Stage: " + stageTitle,
                    roadmapId, "Completed", 900, "/career-roadmap");
        }

        Integer totalObj = jdbc.queryForObject(
                "SELECT COUNT(*) FROM roadmap_stages WHERE roadmap_id = ?", Integer.class, roadmapId
        );
        Integer doneObj = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_roadmap_progress WHERE user_id = ? AND roadmap_id = ? AND completed = TRUE",
                Integer.class, userId, roadmapId
        );
        int total = totalObj != null ? totalObj : 0;
        int done = doneObj != null ? doneObj : 0;
        int pct = total > 0 ? (int) Math.round((done * 100.0) / total) : 0;

        return new StageProgressResponse(roadmapId, stageId, nextCompleted, nextChecklist, done, total, pct);
    }

    @Transactional
    public TopicProgressResponse updateTopicProgress(
            UUID userId, String roadmapId, String stageId, String topicId, boolean completed
    ) {
        List<Map<String, Object>> stageRows = jdbc.queryForList(
                "SELECT id, title, topic_details_json FROM roadmap_stages WHERE id = ? AND roadmap_id = ?",
                stageId, roadmapId
        );
        if (stageRows.isEmpty()) {
            throw ApiException.notFound("Roadmap stage not found: " + stageId);
        }
        List<Map<String, Object>> topics = jsonUtils.fromJson(
                strOrDefault(stageRows.getFirst().get("topic_details_json"), "[]"),
                new TypeReference<>() {}, List.of()
        );
        boolean validTopic = topics.stream().anyMatch(t -> topicId.equals(String.valueOf(t.get("id"))));
        if (!validTopic) {
            throw ApiException.badRequest("Topic does not exist in stage " + stageId + ": " + topicId);
        }

        Instant now = Instant.now();
        Timestamp doneTs = completed ? Timestamp.from(now) : null;
        Integer exists = jdbc.queryForObject("""
                SELECT COUNT(*) FROM user_roadmap_topic_progress
                WHERE user_id = ? AND stage_id = ? AND topic_id = ?
                """, Integer.class, userId, stageId, topicId);
        if (exists != null && exists > 0) {
            jdbc.update("""
                    UPDATE user_roadmap_topic_progress
                    SET completed = ?, completed_at = ?, updated_at = ?
                    WHERE user_id = ? AND stage_id = ? AND topic_id = ?
                    """, completed, doneTs, Timestamp.from(now), userId, stageId, topicId);
        } else {
            jdbc.update("""
                    INSERT INTO user_roadmap_topic_progress (user_id, roadmap_id, stage_id, topic_id, completed, completed_at, updated_at)
                    VALUES (?,?,?,?,?,?,?)
                    """, userId, roadmapId, stageId, topicId, completed, doneTs, Timestamp.from(now));
        }

        if (completed) {
            activityService.record(userId, "ROADMAP", "Completed Roadmap Topic: " + topicId,
                    String.valueOf(stageRows.getFirst().get("title")), "Topic Complete", 300, "/career-roadmap");
        }

        RoadmapDetailView detail = getRoadmapDetail(userId, roadmapId);
        RoadmapStageView st = detail.stages().stream().filter(s -> s.id().equals(stageId)).findFirst().orElse(null);
        return new TopicProgressResponse(
                roadmapId, stageId, topicId, completed,
                st != null ? st.completedTopicsCount() : 0,
                st != null ? st.totalTopicsCount() : topics.size(),
                detail.completedTopics(),
                detail.totalTopics(),
                detail.topicProgressPercent()
        );
    }

    @Transactional
    @SuppressWarnings("unchecked")
    public SubmitStageAssessmentResponse submitStageAssessment(
            UUID userId, String roadmapId, String stageId, SubmitStageAssessmentRequest req
    ) {
        List<Map<String, Object>> stageRows = jdbc.queryForList(
                "SELECT id, title, assessment_json FROM roadmap_stages WHERE id = ? AND roadmap_id = ?",
                stageId, roadmapId
        );
        if (stageRows.isEmpty()) {
            throw ApiException.notFound("Roadmap stage not found: " + stageId);
        }
        String rawJson = stageRows.getFirst().get("assessment_json") != null
                ? String.valueOf(stageRows.getFirst().get("assessment_json")) : "";
        Map<String, Object> assess = jsonUtils.fromJson(rawJson, new TypeReference<>() {}, null);
        if (assess == null || !(assess.get("questions") instanceof List<?> rawList) || rawList.isEmpty()) {
            throw ApiException.badRequest("No checkpoint assessment configured for stage " + stageId);
        }

        int passingPct = assess.get("passingScorePercent") instanceof Number n ? n.intValue() : 67;
        List<Map<String, Object>> questions = (List<Map<String, Object>>) rawList;
        Map<String, Integer> submitted = req.answers() != null ? req.answers() : Map.of();

        int correctCount = 0;
        List<AssessmentQuestionFeedback> feedback = new ArrayList<>();
        for (Map<String, Object> q : questions) {
            String qid = String.valueOf(q.get("id"));
            String prompt = String.valueOf(q.get("prompt"));
            int correctIdx = ((Number) q.get("correctIndex")).intValue();
            String explanation = String.valueOf(q.getOrDefault("explanation", ""));
            Integer selected = submitted.get(qid);
            boolean isCorrect = selected != null && selected == correctIdx;
            if (isCorrect) correctCount++;
            feedback.add(new AssessmentQuestionFeedback(qid, prompt, selected, correctIdx, isCorrect, explanation));
        }

        int total = questions.size();
        int scorePct = (int) Math.round((correctCount * 100.0) / total);
        boolean passed = scorePct >= passingPct;
        Instant now = Instant.now();

        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT attempts_count FROM user_roadmap_stage_assessments WHERE user_id = ? AND stage_id = ?",
                userId, stageId
        );
        int attempts = existing.isEmpty() ? 1 : ((Number) existing.getFirst().get("attempts_count")).intValue() + 1;
        if (existing.isEmpty()) {
            jdbc.update("""
                    INSERT INTO user_roadmap_stage_assessments (
                        user_id, roadmap_id, stage_id, score_percent, correct_count, total_questions, passed, attempts_count, completed_at
                    ) VALUES (?,?,?,?,?,?,?,?,?)
                    """, userId, roadmapId, stageId, scorePct, correctCount, total, passed, attempts, Timestamp.from(now));
        } else {
            jdbc.update("""
                    UPDATE user_roadmap_stage_assessments
                    SET score_percent = ?, correct_count = ?, total_questions = ?, passed = ?, attempts_count = ?, completed_at = ?
                    WHERE user_id = ? AND stage_id = ?
                    """, scorePct, correctCount, total, passed, attempts, Timestamp.from(now), userId, stageId);
        }

        activityService.record(userId, "ROADMAP",
                "Stage Checkpoint: " + stageRows.getFirst().get("title"),
                scorePct + "% (" + correctCount + "/" + total + ")",
                passed ? "Passed" : "Retry", 300, "/career-roadmap");

        return new SubmitStageAssessmentResponse(
                roadmapId, stageId, scorePct, correctCount, total, passingPct, passed, attempts, feedback
        );
    }

    private String findSelectedRoadmapId(UUID userId) {
        List<String> ids = jdbc.queryForList(
                "SELECT roadmap_id FROM user_roadmap_selection WHERE user_id = ?", String.class, userId
        );
        return ids.isEmpty() ? null : ids.getFirst();
    }

    private String strOrDefault(Object raw, String fallback) {
        if (raw == null) return fallback;
        String s = String.valueOf(raw);
        return s.isBlank() ? fallback : s;
    }

    private List<String> toStringList(Object raw) {
        if (raw instanceof List<?> list) {
            return list.stream().map(String::valueOf).toList();
        }
        return List.of();
    }
}
