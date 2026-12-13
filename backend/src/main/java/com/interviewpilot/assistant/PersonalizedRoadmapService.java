package com.interviewpilot.assistant;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.activity.ActivityService;
import com.interviewpilot.assistant.AiAssistantDtos.*;
import com.interviewpilot.assistant.AiProviderClient.AiCallResult;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.interview.UnifiedInterviewResumeService;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeProfileData;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeSummaryResponse;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import com.interviewpilot.workspace.WorkspaceDtos.PersonalizedWorkspaceResponse;
import com.interviewpilot.workspace.WorkspaceService;
import jakarta.transaction.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Adaptive, Profile- and Resume-Aware Personalized Career Roadmap Generator.
 *
 * Guarantees:
 * - Pre-populates from existing onboarding profile, learning progress, and uploaded resume.
 * - Adapts stages distinctly for College Students vs Working Professionals (by experience & target role).
 * - Strictly preserves completed milestones across roadmap regenerations and updates.
 */
@Service
public class PersonalizedRoadmapService {

    private final JdbcTemplate jdbc;
    private final UserProfileRepository profileRepository;
    private final WorkspaceService workspaceService;
    private final UnifiedInterviewResumeService resumeService;
    private final AiProviderClient aiClient;
    private final CryptoAndJsonUtils jsonUtils;
    private final ActivityService activityService;

    public PersonalizedRoadmapService(
            JdbcTemplate jdbc,
            UserProfileRepository profileRepository,
            WorkspaceService workspaceService,
            UnifiedInterviewResumeService resumeService,
            AiProviderClient aiClient,
            CryptoAndJsonUtils jsonUtils,
            ActivityService activityService
    ) {
        this.jdbc = jdbc;
        this.profileRepository = profileRepository;
        this.workspaceService = workspaceService;
        this.resumeService = resumeService;
        this.aiClient = aiClient;
        this.jsonUtils = jsonUtils;
        this.activityService = activityService;
    }

    public PersonalizedRoadmapView getCurrentRoadmap(UUID userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM user_personalized_roadmaps WHERE user_id = ?", userId);
        if (rows.isEmpty()) {
            return null;
        }
        return mapRow(rows.getFirst(), resumeService.getCurrentResume(userId) != null);
    }

    @Transactional
    public PersonalizedRoadmapView generateOrUpdateRoadmap(UUID userId, GeneratePersonalizedRoadmapRequest req) {
        UserProfileEntity profile = profileRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User profile not found"));
        PersonalizedWorkspaceResponse ws = workspaceService.getPersonalizedDashboard(userId);
        ResumeSummaryResponse resume = resumeService.getCurrentResume(userId);
        ResumeProfileData resumeData = resume != null
                ? (resume.confirmedProfile() != null ? resume.confirmedProfile() : resume.parsedProfile())
                : null;

        boolean isPro = "PROFESSIONAL".equalsIgnoreCase(ws.workspaceMode())
                || (profile.getProfileType() != null && profile.getProfileType().toLowerCase(Locale.ROOT).contains("professional"));
        String profileType = isPro ? "Working Professional" : "College Student";
        String experienceLevel = req != null && hasText(req.experienceLevel())
                ? req.experienceLevel().trim()
                : safe(profile.getExperienceBand(), isPro ? "2-4 Years" : "Fresher (0-1 yr)");
        String targetRole = req != null && hasText(req.targetRole())
                ? req.targetRole().trim()
                : safe(profile.getTargetRole(), isPro ? "Senior Backend Engineer" : "Software Development Engineer");
        String language = req != null && hasText(req.primaryLanguage())
                ? req.primaryLanguage().trim()
                : safe(profile.getPreferredLanguage(), "Java");

        // Load existing completed stage IDs AND titles so regenerating NEVER loses user progress!
        Set<String> preservedCompletedIds = new LinkedHashSet<>();
        Set<String> preservedCompletedTitles = new LinkedHashSet<>();
        UUID existingRowId = null;

        List<Map<String, Object>> existingRows = jdbc.queryForList(
                "SELECT id, roadmap_json, completed_stage_ids_json FROM user_personalized_roadmaps WHERE user_id = ?",
                userId
        );
        if (!existingRows.isEmpty()) {
            Map<String, Object> old = existingRows.getFirst();
            existingRowId = UUID.fromString(String.valueOf(old.get("id")));
            List<String> oldDoneIds = jsonUtils.fromJson(
                    String.valueOf(old.get("completed_stage_ids_json")), new TypeReference<>() {}, List.of());
            preservedCompletedIds.addAll(oldDoneIds);
            List<PersonalizedStageView> oldStages = jsonUtils.fromJson(
                    String.valueOf(old.get("roadmap_json")), new TypeReference<>() {}, List.of());
            for (PersonalizedStageView st : oldStages) {
                if (st.completed() || preservedCompletedIds.contains(st.id())) {
                    preservedCompletedIds.add(st.id());
                    preservedCompletedTitles.add(st.title().toLowerCase(Locale.ROOT));
                }
            }
        }

        // Gather existing resume skills to skip redundant beginner fluff & highlight genuine gaps
        Set<String> resumeSkillsLower = extractResumeSkillSet(resumeData);
        List<PersonalizedStageView> generatedStages = buildAdaptiveStages(
                isPro, experienceLevel, targetRole, language, resumeSkillsLower,
                preservedCompletedIds, preservedCompletedTitles
        );

        // Rebuild canonical completed stage ID list (preserving both matched IDs & any legacy IDs)
        Set<String> mergedCompletedIds = new LinkedHashSet<>(preservedCompletedIds);
        for (PersonalizedStageView st : generatedStages) {
            if (st.completed()) mergedCompletedIds.add(st.id());
        }

        String defaultSummary = buildSummary(profileType, experienceLevel, targetRole, language, resume != null, ws);
        AiCallResult aiSummary = aiClient.complete(
                "Write a crisp 2-sentence motivating executive summary for a candidate's personalized interview preparation roadmap. Never invent credentials.",
                List.of(),
                "Profile: " + profileType + " (" + experienceLevel + "), Target Role: " + targetRole
                        + ", Language: " + language + ", Resume attached: " + (resume != null)
                        + ", Completed DSA: " + ws.modules().dsa().problemsSolved(),
                180
        );
        String finalSummary = aiSummary.liveAiUsed() && hasText(aiSummary.content()) ? aiSummary.content() : defaultSummary;
        String source = aiSummary.liveAiUsed() ? "LIVE_AI_" + aiClient.activeProviderName().toUpperCase(Locale.ROOT) : "ADAPTIVE_PROFILE_ENGINE";

        Instant now = Instant.now();
        String roadmapJson = jsonUtils.toJson(generatedStages);
        String completedJson = jsonUtils.toJson(new ArrayList<>(mergedCompletedIds));

        if (existingRowId != null) {
            jdbc.update("""
                    UPDATE user_personalized_roadmaps
                    SET profile_type = ?, experience_level = ?, target_role = ?, primary_language = ?,
                        summary = ?, roadmap_json = ?, completed_stage_ids_json = ?,
                        generation_source = ?, live_ai_used = ?, updated_at = ?
                    WHERE id = ? AND user_id = ?
                    """,
                    profileType, experienceLevel, targetRole, language, finalSummary,
                    roadmapJson, completedJson, source, aiSummary.liveAiUsed(),
                    Timestamp.from(now), existingRowId, userId);
        } else {
            existingRowId = UUID.randomUUID();
            jdbc.update("""
                    INSERT INTO user_personalized_roadmaps
                        (id, user_id, profile_type, experience_level, target_role, primary_language,
                         summary, roadmap_json, completed_stage_ids_json, generation_source, live_ai_used, created_at, updated_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """,
                    existingRowId, userId, profileType, experienceLevel, targetRole, language,
                    finalSummary, roadmapJson, completedJson, source, aiSummary.liveAiUsed(),
                    Timestamp.from(now), Timestamp.from(now));
        }

        activityService.record(userId, "ROADMAP", "Generated Personalized Roadmap: " + targetRole,
                profileType + " · " + generatedStages.size() + " stages", "Generated", 0, "/career-roadmap");

        return getCurrentRoadmap(userId);
    }

    @Transactional
    public PersonalizedRoadmapView toggleStage(UUID userId, String stageId, boolean completed) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM user_personalized_roadmaps WHERE user_id = ?", userId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("Personalized roadmap not found. Generate your roadmap first.");
        }
        Map<String, Object> row = rows.getFirst();
        List<PersonalizedStageView> stages = jsonUtils.fromJson(
                String.valueOf(row.get("roadmap_json")), new TypeReference<>() {}, List.of());
        Set<String> completedIds = new LinkedHashSet<>(jsonUtils.fromJson(
                String.valueOf(row.get("completed_stage_ids_json")), new TypeReference<>() {}, List.of()));

        boolean found = false;
        List<PersonalizedStageView> updated = new ArrayList<>(stages.size());
        for (PersonalizedStageView st : stages) {
            if (st.id().equals(stageId)) {
                found = true;
                if (completed) completedIds.add(stageId);
                else completedIds.remove(stageId);
                updated.add(new PersonalizedStageView(
                        st.id(), st.order(), st.title(), st.category(), st.estimatedEffort(),
                        st.objective(), st.topics(), st.practiceQuestions(),
                        st.revisionMilestone(), st.mockInterviewMilestone(),
                        st.recommendedProject(), st.completionCriteria(), st.actionHref(), completed
                ));
            } else {
                updated.add(st);
            }
        }
        if (!found) {
            throw ApiException.notFound("Roadmap stage not found: " + stageId);
        }

        jdbc.update("""
                UPDATE user_personalized_roadmaps
                SET roadmap_json = ?, completed_stage_ids_json = ?, updated_at = ?
                WHERE user_id = ?
                """,
                jsonUtils.toJson(updated), jsonUtils.toJson(new ArrayList<>(completedIds)),
                Timestamp.from(Instant.now()), userId);

        return getCurrentRoadmap(userId);
    }

    @Transactional
    public PersonalizedRoadmapView reorderStages(UUID userId, List<String> orderedStageIds) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM user_personalized_roadmaps WHERE user_id = ?", userId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("Personalized roadmap not found.");
        }
        Map<String, Object> row = rows.getFirst();
        List<PersonalizedStageView> current = jsonUtils.fromJson(
                String.valueOf(row.get("roadmap_json")), new TypeReference<>() {}, List.of());
        Map<String, PersonalizedStageView> byId = new LinkedHashMap<>();
        for (PersonalizedStageView s : current) byId.put(s.id(), s);

        List<PersonalizedStageView> reordered = new ArrayList<>();
        int idx = 1;
        for (String id : orderedStageIds) {
            PersonalizedStageView s = byId.remove(id);
            if (s != null) {
                reordered.add(copyWithOrder(s, idx++));
            }
        }
        for (PersonalizedStageView remaining : byId.values()) {
            reordered.add(copyWithOrder(remaining, idx++));
        }

        jdbc.update("UPDATE user_personalized_roadmaps SET roadmap_json = ?, updated_at = ? WHERE user_id = ?",
                jsonUtils.toJson(reordered), Timestamp.from(Instant.now()), userId);
        return getCurrentRoadmap(userId);
    }

    private PersonalizedStageView copyWithOrder(PersonalizedStageView s, int order) {
        return new PersonalizedStageView(
                s.id(), order, s.title(), s.category(), s.estimatedEffort(), s.objective(),
                s.topics(), s.practiceQuestions(), s.revisionMilestone(), s.mockInterviewMilestone(),
                s.recommendedProject(), s.completionCriteria(), s.actionHref(), s.completed()
        );
    }

    private List<PersonalizedStageView> buildAdaptiveStages(
            boolean isPro, String exp, String targetRole, String lang,
            Set<String> resumeSkills, Set<String> doneIds, Set<String> doneTitles
    ) {
        String roleLower = targetRole.toLowerCase(Locale.ROOT);
        boolean isFrontend = roleLower.contains("frontend") || roleLower.contains("ui") || roleLower.contains("react");
        boolean isSenior = exp.contains("6+") || roleLower.contains("senior") || roleLower.contains("staff") || roleLower.contains("lead");

        List<PersonalizedStageView> stages = new ArrayList<>();
        int ord = 1;

        if (!isPro) {
            // College Student / Campus Placement Adaptive Track
            stages.add(stage(ord++, "ai-stg-lang", "Core " + lang + " & OOP Mastery", "Fundamentals", "Week 1–2 (14 hrs)",
                    "Build rock-solid language fluency, collections, and clean OOP habits.",
                    List.of("Core " + lang + " syntax & Collections", "OOP 4 Pillars & SOLID Principles", "Complexity Analysis (Big-O)"),
                    List.of("Two Sum", "Valid Anagram", "Valid Palindrome"),
                    "Complete Learning Hub OOP & SOLID quiz with 100%",
                    "Explain OOP pillars out loud in 3 minutes",
                    "CLI Library or Expense Tracker using clean interfaces",
                    "Complete 2 Learning Hub core lessons + 5 Easy DSA problems",
                    "/learning-hub?track=programming-oop&lesson=oop-pillars-solid", doneIds, doneTitles));

            stages.add(stage(ord++, "ai-stg-aptitude", "Campus Aptitude & Quantitative Speed", "Aptitude", "Week 2–3 (10 hrs)",
                    "Clear campus Online Assessments cleanly with strong accuracy under negative marking.",
                    List.of("Percentages & Profit/Loss", "Time, Speed & Distance", "Logical Reasoning & Puzzles"),
                    List.of("Percentages Starter Test #1", "Logical Reasoning Drill #1"),
                    "Review shortcut explanations on every missed question",
                    "Achieve >= 80% accuracy on 2 timed Aptitude mocks",
                    "Personal formula & shortcut revision sheet",
                    "Complete 4 timed Aptitude assessments",
                    "/aptitude", doneIds, doneTitles));

            stages.add(stage(ord++, "ai-stg-dsa-core", "Core DSA Patterns (Arrays, Strings, Linked Lists)", "DSA", "Week 3–6 (24 hrs)",
                    "Master high-frequency placement coding patterns in " + lang + ".",
                    List.of("Two Pointers & Sliding Window", "Prefix Sums & Hashing", "Linked Lists & Monotonic Stack"),
                    List.of("Best Time to Buy and Sell Stock", "Container With Most Water", "Reverse Linked List", "Longest Substring Without Repeating Characters"),
                    "Re-solve 5 previously missed problems without hints",
                    "Participate in 1 Weekly Coding Contest",
                    "Annotated DSA pattern cheat sheet in your notes",
                    "Solve 20 Easy/Medium DSA problems across core topics",
                    "/dsa", doneIds, doneTitles));

            stages.add(stage(ord++, "ai-stg-core-cs", "Core CS: DBMS, OS & Computer Networks", "Core Subjects", "Week 6–8 (14 hrs)",
                    "Answer technical CS fundamentals confidently in SDE-1 rounds.",
                    List.of("DBMS Normalization, B-Tree Indexing & ACID", "OS Processes, Threads & Deadlocks", "DNS, TCP 3-Way Handshake & HTTPS"),
                    List.of("B-Tree Index Quiz", "Deadlock Coffman Conditions Check", "HTTP 401 vs 403 Drill"),
                    "Complete Learning Hub DBMS, OS & CN quizzes",
                    "Complete 1 Technical Core CS Mock Interview",
                    "Design a normalized 3NF PostgreSQL schema with composite indexes",
                    "Finish DBMS, OS, and CN modules in Core Subjects & Learning Hub",
                    "/core-subjects", doneIds, doneTitles));

            stages.add(stage(ord++, "ai-stg-dsa-adv", "Trees, Graphs, Heaps & Dynamic Programming", "DSA", "Week 8–10 (22 hrs)",
                    "Solve Medium/Hard product-company coding challenges systematically.",
                    List.of("Binary Trees & BST Validation", "BFS / DFS / Shortest Path", "1D & Knapsack Dynamic Programming"),
                    List.of("Validate Binary Search Tree", "Number of Islands", "Course Schedule", "Coin Change", "House Robber"),
                    "Complete 2 Weekly Coding Contests & review editorials",
                    "1 Timed DSA Coding Mock Interview",
                    "End-to-end " + (isFrontend ? "React + TypeScript Portfolio App" : lang + " REST API Backend Project") + " with tests",
                    "Solve 15 Medium/Hard Tree, Graph & DP problems",
                    "/dsa", doneIds, doneTitles));

            stages.add(stage(ord++, "ai-stg-lld-intro", "Low-Level Design & Resume Project Defense", "LLD & Interview", "Week 10–12 (14 hrs)",
                    "Turn requirements into clean classes and defend your projects with metrics.",
                    List.of("SOLID Principles & Strategy/Factory Patterns", "Parking Lot & Splitwise LLD", "STAR Behavioral & Project Defense"),
                    List.of("Design Parking Lot", "Design Snake and Ladder Game"),
                    "Audit resume via Resume Lab and quantify every project bullet",
                    "Complete 2 Full AI Mock Interviews (Technical + Behavioral)",
                    "Deploy polished capstone project with README architecture diagram",
                    "Complete 2 LLD practice designs + 2 Mock Interviews",
                    "/system-design/lld", doneIds, doneTitles));
        } else {
            // Working Professional Adaptive Track (tailored by role & experience level)
            stages.add(stage(ord++, "ai-stg-pro-dsa", "High-Signal Interview DSA (" + (isSenior ? "Medium/Hard Focus" : "Core Patterns") + ")", "DSA", "Week 1–3 (18 hrs)",
                    "Refresh speed and optimal complexity in " + lang + " for product-company coding rounds.",
                    List.of("Sliding Window, Intervals & Monotonic Stack", "Graphs, Shortest Paths & Topological Sort", "Dynamic Programming & Tries"),
                    List.of("Merge Intervals", "Minimum Window Substring", "LRU Cache", "Reverse Nodes in K-Group", "Trapping Rain Water"),
                    "Compete in 2 Weekly Coding Contests under 90-min time pressure",
                    "1 Live Coding Mock Interview with verbalized complexity trade-offs",
                    "Personal edge-case & template library in " + lang,
                    "Solve 20 Medium/Hard problems + 1 Weekly Contest",
                    "/dsa", doneIds, doneTitles));

            if (isFrontend) {
                stages.add(stage(ord++, "ai-stg-pro-fe", "Frontend Architecture, React Internals & Web Vitals", "Frontend", "Week 3–5 (16 hrs)",
                        "Master rendering performance, server vs client state, and accessible component design.",
                        List.of("Core Web Vitals (LCP, INP, CLS)", "TanStack Query vs Zustand State Architecture", "Frontend System Design & Micro-Frontends"),
                        List.of("Eliminating Layout Shift Quiz", "Server vs Client State Check"),
                        "Profile and eliminate re-renders in a complex React screen",
                        "1 Frontend Architecture Mock Interview",
                        "Design-system component library with WCAG AA contrast & virtualized lists",
                        "Complete Frontend & React Learning Hub tracks",
                        "/learning-hub?track=reactjs", doneIds, doneTitles));
            } else {
                stages.add(stage(ord++, "ai-stg-pro-be",
                        lang + " Backend, SQL Tuning, Caching & Microservices" + (resumeSkills.contains("spring boot") ? " (Deepening Existing Stack)" : ""),
                        "Backend", "Week 3–5 (18 hrs)",
                        "Master production backend resilience, API Gateways, database indexing, and zero-downtime migrations.",
                        List.of("API Gateway, JWT Rotation & Rate Limiting", "PostgreSQL B-Tree Indexing, MVCC & Expand-Contract Migrations", "Redis Cache-Aside, TTL Jitter & Idempotent Ledgers"),
                        List.of("API Gateway Check", "B-Tree Composite Index Tuning", "Idempotent Webhook Ledger"),
                        "Review Learning Hub Backend & Database deep dives",
                        "1 Backend Architecture & Debugging Mock Interview",
                        "Production-grade idempotent payment/order microservice with Flyway & Redis",
                        "Complete Backend, Java/Spring, and Database Learning Hub tracks",
                        "/learning-hub?track=backend-development&lesson=be-api-gateway", doneIds, doneTitles));
            }

            stages.add(stage(ord++, "ai-stg-pro-lld", "Low-Level Design & Machine Coding Mastery", "LLD", "Week 5–7 (16 hrs)",
                    "Deliver clean, thread-safe, extensible class designs under 60-minute machine coding limits.",
                    List.of("SOLID + Creational/Structural/Behavioral Patterns", "Concurrency & Lock Granularity", "UML Class & Sequence Modeling"),
                    List.of("Design Rate Limiter", "Design BookMyShow", "Design Meeting Room Booking System", "Design Splitwise"),
                    "Attempt 4 real-world LLD problems before revealing reference UML",
                    "1 LLD Machine-Coding Mock Interview",
                    "Thread-safe in-memory Rate Limiter SDK with pluggable storage",
                    "Complete 4 LLD Studio problems + 10 interactive exercises",
                    "/system-design/lld", doneIds, doneTitles));

            stages.add(stage(ord++, "ai-stg-pro-hld", "High-Level System Design & Distributed Scale (" + exp + ")", "HLD", "Week 7–10 (22 hrs)",
                    "Architect fault-tolerant systems handling millions of RPS with crisp trade-off defense.",
                    List.of("Load Balancing, CDN, API Gateway & Caching", "Database Replication, Sharding & Consistent Hashing", "CAP Theorem, Kafka Event-Driven Pipelines & Circuit Breakers"),
                    List.of("Design Netflix Streaming", "Design Distributed Rate Limiter", "Design Payment System", "Design WhatsApp"),
                    "Practice back-of-the-envelope QPS & storage math for 4 systems",
                    "2 HLD Architecture Whiteboard Mock Interviews",
                    "Architecture Decision Record (ADR) for a globally distributed notification pipeline",
                    "Complete 4 HLD Studio systems + Distributed Scaling Learning Hub lesson",
                    "/system-design/hld", doneIds, doneTitles));

            stages.add(stage(ord++, "ai-stg-pro-leadership",
                    isSenior ? "Staff / Senior Ownership, Resume Defense & Managerial Rounds" : "Resume Project Defense & Hiring-Manager Readiness",
                    "Interview Prep", "Week 10–12 (12 hrs)",
                    "Articulate technical ownership, architectural trade-offs, and cross-team impact clearly.",
                    List.of("Resume Deep-Dive & Metric Quantification", "Conflict Resolution & Trade-Off Negotiation", "End-to-End Mock Interview Calibration"),
                    List.of("Resume-Grounded Project Questions", "Managerial Ownership Drill"),
                    "Confirm extracted resume facts in Resume Lab and close missing skill gaps",
                    "Complete 1 Technical + 1 Managerial AI Mock Interview",
                    "5 crisp STAR stories covering scale, outage recovery, and mentorship",
                    "Complete Resume Analysis + 2 full mock interviews",
                    "/mock-interview", doneIds, doneTitles));
        }

        return stages;
    }

    private PersonalizedStageView stage(
            int order, String id, String title, String category, String effort, String objective,
            List<String> topics, List<String> practice, String rev, String mock, String project,
            String criteria, String href, Set<String> doneIds, Set<String> doneTitles
    ) {
        boolean completed = doneIds.contains(id) || doneTitles.contains(title.toLowerCase(Locale.ROOT));
        return new PersonalizedStageView(
                id, order, title, category, effort, objective, topics, practice,
                rev, mock, project, criteria, href, completed
        );
    }

    private PersonalizedRoadmapView mapRow(Map<String, Object> r, boolean hasResume) {
        List<PersonalizedStageView> stages = jsonUtils.fromJson(
                String.valueOf(r.get("roadmap_json")), new TypeReference<>() {}, List.of());
        int total = stages.size();
        int done = (int) stages.stream().filter(PersonalizedStageView::completed).count();
        int pct = total > 0 ? (int) Math.round((done * 100.0) / total) : 0;

        List<String> nextSteps = stages.stream()
                .filter(s -> !s.completed())
                .limit(2)
                .map(s -> "Stage " + s.order() + ": " + s.title() + " (" + s.estimatedEffort() + ")")
                .toList();
        if (nextSteps.isEmpty()) {
            nextSteps = List.of("All stages completed! Refresh your roadmap for a higher target role or join a Weekly Contest.");
        }

        boolean liveAi = Boolean.TRUE.equals(r.get("live_ai_used"));
        String disclaimer = liveAi
                ? null
                : "Generated using InterviewPilot's adaptive profile & progress engine (external LLM key not configured). All completed milestones are preserved across updates.";

        Instant updatedAt = r.get("updated_at") instanceof Timestamp ts ? ts.toInstant() : Instant.now();

        return new PersonalizedRoadmapView(
                UUID.fromString(String.valueOf(r.get("id"))),
                String.valueOf(r.get("profile_type")),
                r.get("experience_level") != null ? String.valueOf(r.get("experience_level")) : null,
                String.valueOf(r.get("target_role")),
                String.valueOf(r.get("primary_language")),
                String.valueOf(r.get("summary")),
                hasResume,
                liveAi,
                String.valueOf(r.get("generation_source")),
                disclaimer,
                done,
                total,
                pct,
                stages,
                nextSteps,
                updatedAt
        );
    }

    private Set<String> extractResumeSkillSet(ResumeProfileData data) {
        Set<String> set = new LinkedHashSet<>();
        if (data == null || data.technicalBackground() == null) return set;
        var tb = data.technicalBackground();
        if (tb.languages() != null) tb.languages().forEach(s -> set.add(s.toLowerCase(Locale.ROOT)));
        if (tb.frameworks() != null) tb.frameworks().forEach(s -> set.add(s.toLowerCase(Locale.ROOT)));
        if (tb.databases() != null) tb.databases().forEach(s -> set.add(s.toLowerCase(Locale.ROOT)));
        if (tb.cloudPlatforms() != null) tb.cloudPlatforms().forEach(s -> set.add(s.toLowerCase(Locale.ROOT)));
        return set;
    }

    private String buildSummary(
            String profileType, String exp, String role, String lang, boolean hasResume, PersonalizedWorkspaceResponse ws
    ) {
        return "Personalized " + profileType + " roadmap (" + exp + ") tailored for **" + role + "** in **" + lang + "**"
                + (hasResume ? " — calibrated with your uploaded resume" : "")
                + ". Grounded in your current progress (" + ws.modules().dsa().problemsSolved() + " DSA solved, "
                + ws.totalTopicsCompleted() + " topics completed).";
    }

    private boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private String safe(String v, String fallback) {
        return hasText(v) ? v.trim() : fallback;
    }
}
