package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.contest.ContestClockHolder;
import com.interviewpilot.contest.ContestNotificationService;
import com.interviewpilot.contest.RecurringContestScheduler;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DsaContestRoadmapMasterVerificationTest {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired ContestClockHolder clockHolder;
    @Autowired RecurringContestScheduler recurringScheduler;
    @Autowired ContestNotificationService contestNotificationService;

    @AfterEach
    void resetClock() {
        clockHolder.resetToSystemUtc();
    }

    // =========================================================================
    // 1. DSA Practice Quality Audit, Topic Coverage, Real Execution & Editorial
    // =========================================================================
    @Test
    void dsaBankHas77VerifiedUniqueProblemsAcrossAll27TopicsWithRealExecutionAndConfidentialHiddenTests() throws Exception {
        String token = signup("dsa-master-" + UUID.randomUUID() + "@example.com", "DSA Auditor");

        // 1A. Verify ZERO placeholder sample_1 problems remain active
        Integer placeholderCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dsa_problems WHERE active = TRUE AND examples_json LIKE '%sample_1%'",
                Integer.class
        );
        assertThat(placeholderCount).isZero();

        // 1B. Audit every active non-contest DSA problem in DB for full quality bar
        List<Map<String, Object>> allDsa = jdbc.queryForList("""
                SELECT id, title, slug, difficulty, description, input_format, output_format,
                       constraints_json, examples_json, edge_cases_json, hints_json, editorial_markdown
                FROM dsa_problems
                WHERE active = TRUE AND id NOT LIKE 'contest-story-%'
                """);
        assertThat(allDsa.size()).isGreaterThanOrEqualTo(77);

        Set<String> slugs = new HashSet<>();
        for (Map<String, Object> p : allDsa) {
            String pid = String.valueOf(p.get("id"));
            assertThat(slugs.add(String.valueOf(p.get("slug")))).as("Duplicate slug for %s", pid).isTrue();
            assertThat(String.valueOf(p.get("description"))).as("Description for %s", pid).hasSizeGreaterThan(20);
            assertThat(String.valueOf(p.get("input_format"))).as("Input format for %s", pid).isNotBlank();
            assertThat(String.valueOf(p.get("output_format"))).as("Output format for %s", pid).isNotBlank();
            assertThat(String.valueOf(p.get("editorial_markdown"))).as("Editorial for %s", pid).isNotBlank();

            JsonNode examples = objectMapper.readTree(String.valueOf(p.get("examples_json")));
            assertThat(examples.size()).as(">=2 examples for %s", pid).isGreaterThanOrEqualTo(2);

            JsonNode constraints = objectMapper.readTree(String.valueOf(p.get("constraints_json")));
            assertThat(constraints.size()).as("Constraints for %s", pid).isGreaterThanOrEqualTo(1);

            JsonNode hints = objectMapper.readTree(String.valueOf(p.get("hints_json")));
            assertThat(hints.size()).as("3 progressive hints for %s", pid).isGreaterThanOrEqualTo(3);

            JsonNode edgeCases = objectMapper.readTree(String.valueOf(p.get("edge_cases_json")));
            assertThat(edgeCases.size()).as("Edge cases for %s", pid).isGreaterThanOrEqualTo(2);

            Integer hiddenCount = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dsa_test_cases WHERE problem_id = ? AND is_hidden = TRUE",
                    Integer.class, pid
            );
            assertThat(hiddenCount).as("Hidden tests for %s", pid).isGreaterThanOrEqualTo(1);
        }

        // 1C. Verify all 27 DSA topics have >= 3 real problems via API
        MvcResult topicsRes = mvc.perform(get("/api/v1/dsa/topics").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode topics = objectMapper.readTree(topicsRes.getResponse().getContentAsString(StandardCharsets.UTF_8)).path("data");
        assertThat(topics.size()).isEqualTo(27);
        for (JsonNode t : topics) {
            assertThat(t.path("problemCount").asLong())
                    .as("Topic %s", t.path("name").asText())
                    .isGreaterThanOrEqualTo(3L);
        }

        // 1D. Verify hidden test cases are NEVER leaked, editorial hidden by default, and unlocked via revealEditorial=true
        MvcResult detailBefore = mvc.perform(get("/api/v1/dsa/problems/dsa-75").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Network Signal Broadcast Delay (Dijkstra)"))
                .andExpect(jsonPath("$.data.hints.length()").value(3))
                .andExpect(jsonPath("$.data.edgeCases.length()").value(3))
                .andExpect(jsonPath("$.data.editorialUnlocked").value(false))
                .andExpect(jsonPath("$.data.editorialMarkdown").doesNotExist())
                .andExpect(jsonPath("$.data.hiddenTestCaseCount").value(2))
                .andReturn();
        assertThat(detailBefore.getResponse().getContentAsString()).doesNotContain("dsa-75-tc-3");

        mvc.perform(get("/api/v1/dsa/problems/dsa-75?revealEditorial=true").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.editorialUnlocked").value(true))
                .andExpect(jsonPath("$.data.editorialMarkdown").isNotEmpty());

        // 1E. Execute real Python solution against newly added Part 3 DSU problem (dsa-72) -> Accepted across public + hidden cases!
        String dsuPython = """
                def solve(data: str):
                    lines = [l.strip() for l in data.strip().splitlines() if l.strip()]
                    n, m = map(int, lines[0].split())
                    parent = list(range(n))
                    def find(x):
                        while parent[x] != x:
                            parent[x] = parent[parent[x]]
                            x = parent[x]
                        return x
                    comp = n
                    for i in range(m):
                        u, v = map(int, lines[i + 1].split())
                        ru, rv = find(u), find(v)
                        if ru != rv:
                            parent[ru] = rv
                            comp -= 1
                    return str(comp)
                """;
        mvc.perform(post("/api/v1/dsa/problems/dsa-72/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("language", "Python", "sourceCode", dsuPython))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("Accepted"))
                .andExpect(jsonPath("$.data.passedCases").value(4))
                .andExpect(jsonPath("$.data.totalCases").value(4));

        // Verify submission history & persisted solved status
        mvc.perform(get("/api/v1/dsa/submissions?problemId=dsa-72").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].status").value("Accepted"));
    }

    // =========================================================================
    // 2. Recurring Saturday 7 PM IST & Sunday 10 AM IST Schedule, Rollover,
    //    Deduplicated Notifications, Preference Opt-Out, Integrity & Deadlines
    // =========================================================================
    @Test
    void recurringSaturday7PmAndSunday10AmIstScheduleNotificationsIntegrityDraftsAndLateRejection() throws Exception {
        // Pick a clean future week (Wed 2027-01-06 12:00 IST -> Sat 2027-01-09 19:00 IST, Sun 2027-01-10 10:00 IST)
        ZonedDateTime wedIst = ZonedDateTime.of(LocalDate.of(2027, 1, 6), LocalTime.of(12, 0), IST);
        assertThat(wedIst.getDayOfWeek()).isEqualTo(DayOfWeek.WEDNESDAY);
        clockHolder.setFixedClock(wedIst.toInstant());

        String aliceToken = signup("recur-alice-" + UUID.randomUUID() + "@example.com", "Alice Scheduled");
        String optedOutToken = signup("recur-optout-" + UUID.randomUUID() + "@example.com", "OptOut User");

        // Opt-out user disables in-app contest notifications
        mvc.perform(put("/api/v1/contests/notification-preferences")
                        .header("Authorization", "Bearer " + optedOutToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("inAppEnabled", false, "dayOfEnabled", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.inAppEnabled").value(false));

        // 2A. Verify permanent recurring schedule creates exact Saturday 19:00 IST & Sunday 10:00 IST slots
        RecurringContestScheduler.RecurringSyncResult sync1 = recurringScheduler.ensureUpcomingRecurringContests();
        assertThat(sync1.saturdaySlotKey()).isEqualTo("2027-01-09:SATURDAY_1900_IST");
        assertThat(sync1.sundaySlotKey()).isEqualTo("2027-01-10:SUNDAY_1000_IST");
        assertThat(sync1.saturdayPreparationStatus()).isEqualTo("READY");
        assertThat(sync1.sundayPreparationStatus()).isEqualTo("READY");

        // Duplicate prevention: calling again creates 0 duplicates
        RecurringContestScheduler.RecurringSyncResult sync2 = recurringScheduler.ensureUpcomingRecurringContests();
        assertThat(sync2.newlyCreatedCount()).isZero();
        assertThat(sync2.saturdayContestId()).isEqualTo(sync1.saturdayContestId());
        assertThat(sync2.sundayContestId()).isEqualTo(sync1.sundayContestId());

        // Verify stored UTC start timestamps convert strictly to 19:00 IST (Sat) and 10:00 IST (Sun)
        MvcResult schedRes = mvc.perform(get("/api/v1/contests/schedule").header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode sched = objectMapper.readTree(schedRes.getResponse().getContentAsString(StandardCharsets.UTF_8)).path("data");
        ZonedDateTime satStartIst = ZonedDateTime.ofInstant(Instant.parse(sched.path("saturdaySlot").path("startAt").asText()), IST);
        ZonedDateTime sunStartIst = ZonedDateTime.ofInstant(Instant.parse(sched.path("sundaySlot").path("startAt").asText()), IST);
        assertThat(satStartIst.getDayOfWeek()).isEqualTo(DayOfWeek.SATURDAY);
        assertThat(satStartIst.toLocalTime()).isEqualTo(LocalTime.of(19, 0));
        assertThat(sunStartIst.getDayOfWeek()).isEqualTo(DayOfWeek.SUNDAY);
        assertThat(sunStartIst.toLocalTime()).isEqualTo(LocalTime.of(10, 0));

        // 2B. Jump to Saturday 2027-01-09 09:00 IST -> SATURDAY_DAY_OF fires ONCE; opted-out user gets 0
        clockHolder.setFixedClock(ZonedDateTime.of(2027, 1, 9, 9, 0, 0, 0, IST).toInstant());
        contestNotificationService.dispatchDueNotificationsForAllUsers();
        int secondRunCount = contestNotificationService.dispatchDueNotificationsForAllUsers();
        assertThat(secondRunCount).isZero(); // Strict deduplication!

        MvcResult aliceNotifsSat = mvc.perform(get("/api/v1/notifications").header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andReturn();
        String aliceNotifsBody = aliceNotifsSat.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(aliceNotifsBody).contains("Saturday Weekly Contest Today · 7:00 PM IST");

        MvcResult optOutNotifs = mvc.perform(get("/api/v1/notifications").header("Authorization", "Bearer " + optedOutToken))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(optOutNotifs.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("Saturday Weekly Contest Today");

        // 2C. Jump to Saturday 18:35 IST (25 mins before start -> T_MINUS_30M fires) and 18:57 IST (3 mins -> T_MINUS_5M fires)
        clockHolder.setFixedClock(ZonedDateTime.of(2027, 1, 9, 18, 35, 0, 0, IST).toInstant());
        contestNotificationService.dispatchDueNotificationsForAllUsers();
        clockHolder.setFixedClock(ZonedDateTime.of(2027, 1, 9, 18, 57, 0, 0, IST).toInstant());
        // Test late-login catch-up: a brand-new user signing up at 18:57 IST gets caught up via GET /notifications!
        String lateUserToken = signup("recur-late-" + UUID.randomUUID() + "@example.com", "Late Login User");
        MvcResult lateNotifs = mvc.perform(get("/api/v1/notifications").header("Authorization", "Bearer " + lateUserToken))
                .andExpect(status().isOk())
                .andReturn();
        String lateBody = lateNotifs.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(lateBody).contains("Starting in 5 Minutes");
        assertThat(lateBody).contains("Saturday Weekly Contest Today");

        // 2D. Jump to Saturday 19:10 IST (LIVE!) -> Register, Save/Restore Draft, Record Integrity Events, Submit Solution
        clockHolder.setFixedClock(ZonedDateTime.of(2027, 1, 9, 19, 10, 0, 0, IST).toInstant());
        String satId = sync1.saturdayContestId();

        mvc.perform(post("/api/v1/contests/" + satId + "/register").header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isCreated());

        // Save and restore draft (refresh/reconnect recovery)
        String omniCartSol = """
                def solve(data: str):
                    lines = [l.strip() for l in data.strip().splitlines() if l.strip()]
                    arr = list(map(int, lines[1].split()))
                    pref = mn = mx = 0
                    for x in arr:
                        pref += x
                        if pref < mn: mn = pref
                        if pref > mx: mx = pref
                    buf = -mn
                    return f"{buf} {mx + buf}"
                """;
        mvc.perform(put("/api/v1/contests/" + satId + "/drafts")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "problemId", "contest-story-01", "language", "Python", "sourceCode", omniCartSol))))
                .andExpect(status().isOk());

        mvc.perform(get("/api/v1/contests/" + satId + "/drafts").header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].problemId").value("contest-story-01"));

        // Record fullscreen exit & tab hidden events -> warning count increments, submissionsPreserved=true
        mvc.perform(post("/api/v1/contests/" + satId + "/integrity-events")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "eventType", "FULLSCREEN_EXITED", "details", "User pressed Escape"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.warningNumber").value(1))
                .andExpect(jsonPath("$.data.submissionsPreserved").value(true));

        mvc.perform(post("/api/v1/contests/" + satId + "/integrity-events")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "eventType", "TAB_HIDDEN", "details", "Switched browser tab"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.warningNumber").value(2));

        // Submit valid solution while LIVE -> Accepted (500 pts), NOT destroyed by prior fullscreen exit!
        mvc.perform(post("/api/v1/contests/" + satId + "/problems/1/submit")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("language", "Python", "sourceCode", omniCartSol))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("Accepted"))
                .andExpect(jsonPath("$.data.pointsAwarded").value(500));

        // 2E. Jump to Saturday 20:31 IST (1 minute AFTER official deadline) -> Late submission REJECTED!
        clockHolder.setFixedClock(ZonedDateTime.of(2027, 1, 9, 20, 31, 0, 0, IST).toInstant());
        mvc.perform(post("/api/v1/contests/" + satId + "/problems/1/submit")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("language", "Python", "sourceCode", omniCartSol))))
                .andExpect(status().isBadRequest());

        // Week boundary rollover: Saturday now advances automatically to next Saturday 2027-01-16!
        RecurringContestScheduler.RecurringSyncResult rollover = recurringScheduler.ensureUpcomingRecurringContests();
        assertThat(rollover.saturdaySlotKey()).isEqualTo("2027-01-16:SATURDAY_1900_IST");
        assertThat(rollover.sundaySlotKey()).isEqualTo("2027-01-10:SUNDAY_1000_IST");

        // 2F. Jump to Sunday 2027-01-10 08:30 IST -> SUNDAY_DAY_OF notification fires for 10:00 AM IST!
        clockHolder.setFixedClock(ZonedDateTime.of(2027, 1, 10, 8, 30, 0, 0, IST).toInstant());
        contestNotificationService.dispatchDueNotificationsForAllUsers();
        MvcResult aliceNotifsSun = mvc.perform(get("/api/v1/notifications").header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(aliceNotifsSun.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Sunday Weekly Contest Today · 10:00 AM IST");
    }

    // =========================================================================
    // 3. Career Roadmap: Separate Student & Pro Tracks, 17-Field Stages,
    //    8-Field Topic Guides, Topic Progress & Checkpoint Assessment Grading
    // =========================================================================
    @Test
    void careerRoadmapsDeliverActionableStudentAndProfessionalPlansWithTopicProgressAndAssessments() throws Exception {
        String studentToken = signup("rm-student-" + UUID.randomUUID() + "@example.com", "College Student");
        String proToken = signup("rm-pro-" + UUID.randomUUID() + "@example.com", "Senior Engineer");

        // 3A. Verify College Student roadmap has 12 richly populated stages (including Java Collections detail in Stage 2!)
        MvcResult csRes = mvc.perform(get("/api/v1/roadmaps/roadmap-college-student")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.profileType").value("College Student"))
                .andExpect(jsonPath("$.data.stages.length()").value(12))
                .andExpect(jsonPath("$.data.personalizedContext.upcomingMilestones.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andReturn();

        JsonNode csStages = objectMapper.readTree(csRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .path("data").path("stages");
        for (JsonNode st : csStages) {
            assertThat(st.path("learningObjective").asText()).isNotBlank();
            assertThat(st.path("whyItMatters").asText()).isNotBlank();
            assertThat(st.path("prerequisites").size()).isGreaterThanOrEqualTo(1);
            assertThat(st.path("recommendedOrder").size()).isGreaterThanOrEqualTo(2);
            assertThat(st.path("dailyTarget").asText()).isNotBlank();
            assertThat(st.path("weeklyTarget").asText()).isNotBlank();
            assertThat(st.path("dsaQuestions").size()).isGreaterThanOrEqualTo(2);
            assertThat(st.path("miniProject").path("title").asText()).isNotBlank();
            assertThat(st.path("revisionPlan").asText()).isNotBlank();
            assertThat(st.path("completionCriteria").size()).isGreaterThanOrEqualTo(2);
            assertThat(st.path("expectedOutcome").asText()).isNotBlank();
            assertThat(st.path("nextStageRecommendation").asText()).isNotBlank();
            assertThat(st.path("topics").size()).isGreaterThanOrEqualTo(2);
            JsonNode firstTopic = st.path("topics").get(0);
            assertThat(firstTopic.path("whatItIs").asText()).isNotBlank();
            assertThat(firstTopic.path("whyImportant").asText()).isNotBlank();
            assertThat(firstTopic.path("whatToUnderstand").asText()).isNotBlank();
            assertThat(firstTopic.path("subtopics").size()).isGreaterThanOrEqualTo(3);
            assertThat(firstTopic.path("whatToPractice").asText()).isNotBlank();
            assertThat(firstTopic.path("commonMistakes").size()).isGreaterThanOrEqualTo(2);
            assertThat(firstTopic.path("targetDepth").asText()).isNotBlank();
            assertThat(firstTopic.path("interviewQuestions").size()).isGreaterThanOrEqualTo(2);
            // Assessment questions returned WITHOUT exposing correctIndex
            assertThat(st.path("assessment").path("questions").size()).isEqualTo(3);
            assertThat(st.path("assessment").path("questions").get(0).has("correctIndex")).isFalse();
        }

        // 3B. Verify Working Professional (6+ Years) track is distinct from College Student
        mvc.perform(get("/api/v1/roadmaps/roadmap-pro-6-plus").header("Authorization", "Bearer " + proToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.profileType").value("Working Professional"))
                .andExpect(jsonPath("$.data.experienceLevel").value("6+ Years"))
                .andExpect(jsonPath("$.data.stages[0].title").value("Advanced System Design"));

        // 3C. Mark a specific topic complete in Stage 1 and verify persistence
        String firstTopicId = csStages.get(0).path("topics").get(0).path("id").asText();
        mvc.perform(post("/api/v1/roadmaps/roadmap-college-student/stages/cs-s01/topics/" + firstTopicId)
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"completed\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(true))
                .andExpect(jsonPath("$.data.completedTopicsInStage").value(1))
                .andExpect(jsonPath("$.data.totalRoadmapCompletedTopics").value(1));

        // 3D. Submit Stage 1 checkpoint assessment (all 3 correct: q1->2, q2->1, q3->1) -> 100% PASSED!
        mvc.perform(post("/api/v1/roadmaps/roadmap-college-student/stages/cs-s01/assessment")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "answers", Map.of("q1", 2, "q2", 1, "q3", 1)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.scorePercent").value(100))
                .andExpect(jsonPath("$.data.passed").value(true))
                .andExpect(jsonPath("$.data.feedback.length()").value(3));

        // Re-fetch roadmap detail and confirm topic completion + assessment score persisted
        mvc.perform(get("/api/v1/roadmaps/roadmap-college-student").header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completedTopics").value(1))
                .andExpect(jsonPath("$.data.stages[0].assessment.lastScorePercent").value(100))
                .andExpect(jsonPath("$.data.stages[0].assessment.passed").value(true));
    }

    private String signup(String email, String fullName) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", fullName,
                                "email", email,
                                "password", "SecurePass123!"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();
    }
}
