package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
class DsaBankAndWeeklyContestVerificationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    JdbcTemplate jdbc;

    // =========================================================================
    // 1. Expanded DSA Bank (35 Iconic Questions) + Real Multi-Topic Execution
    // =========================================================================
    @Test
    void expandedDsaInterviewBankPopulatedAndExecutesAcrossTopicsAndLanguages() throws Exception {
        String token = signup("dsa-bank-" + UUID.randomUUID() + "@example.com", "Bank Tester");

        // Verify all 35 iconic problems dsa-13..dsa-47 exist in DB and contest-story-* are excluded from DSA list
        Integer iconicCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM dsa_problems WHERE id IN ("
                        + "'dsa-13','dsa-14','dsa-15','dsa-16','dsa-17',"
                        + "'dsa-18','dsa-19','dsa-20','dsa-21','dsa-22','dsa-23','dsa-24','dsa-25',"
                        + "'dsa-26','dsa-27','dsa-28','dsa-29','dsa-30','dsa-31','dsa-32','dsa-33','dsa-34','dsa-35',"
                        + "'dsa-36','dsa-37','dsa-38','dsa-39','dsa-40','dsa-41','dsa-42','dsa-43','dsa-44','dsa-45','dsa-46','dsa-47')",
                Integer.class
        );
        assertThat(iconicCount).isEqualTo(35);

        // Before solving dsa-13, approachSummary is strictly withheld (null) and similarProblems are populated
        mvc.perform(get("/api/v1/dsa/problems/dsa-13").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Best Time to Buy and Sell Stock"))
                .andExpect(jsonPath("$.data.approachSummary").doesNotExist())
                .andExpect(jsonPath("$.data.similarProblems.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.data.hiddenTestCaseCount").value(2));

        // 1A. Arrays — dsa-13 (Best Time to Buy and Sell Stock) in Python
        String stockPy = """
                def solve(data: str):
                    lines = [l.strip() for l in data.strip().splitlines() if l.strip()]
                    prices = list(map(int, lines[1].split()))
                    lo, best = prices[0], 0
                    for p in prices:
                        if p < lo: lo = p
                        if p - lo > best: best = p - lo
                    return str(best)
                """;
        mvc.perform(post("/api/v1/dsa/problems/dsa-13/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("language", "Python", "sourceCode", stockPy))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("Accepted"))
                .andExpect(jsonPath("$.data.passedCases").value(4))
                .andExpect(jsonPath("$.data.totalCases").value(4));

        // After solving dsa-13, Editorial (approachSummary) unlocks!
        mvc.perform(get("/api/v1/dsa/problems/dsa-13").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.userStatus").value("SOLVED"))
                .andExpect(jsonPath("$.data.approachSummary").isNotEmpty());

        // 1B. Strings — dsa-18 (Valid Anagram) in JavaScript
        String anagramJs = """
                function solve(input) {
                  const [s, t] = input.trim().split(/\\r?\\n/).map((x) => x.trim());
                  if (s.length !== t.length) return 'false';
                  return s.split('').sort().join('') === t.split('').sort().join('') ? 'true' : 'false';
                }
                """;
        mvc.perform(post("/api/v1/dsa/problems/dsa-18/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("language", "JavaScript", "sourceCode", anagramJs))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("Accepted"))
                .andExpect(jsonPath("$.data.passedCases").value(4));

        // 1C. Linked Lists — dsa-26 (Reverse Linked List) in Java
        String revLlJava = """
                import java.util.*;
                class Solution {
                    public String solve(String input) {
                        String[] lines = input.trim().split("\\\\R+");
                        String[] vals = lines[1].trim().split("\\\\s+");
                        StringBuilder sb = new StringBuilder();
                        for (int i = vals.length - 1; i >= 0; i--) {
                            if (sb.length() > 0) sb.append(' ');
                            sb.append(vals[i]);
                        }
                        return sb.toString();
                    }
                }
                """;
        mvc.perform(post("/api/v1/dsa/problems/dsa-26/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("language", "Java", "sourceCode", revLlJava))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("Accepted"))
                .andExpect(jsonPath("$.data.passedCases").value(3));

        // 1D. Dynamic Programming — dsa-45 (House Robber) in Python
        String robberPy = """
                def solve(data: str):
                    lines = [l.strip() for l in data.strip().splitlines() if l.strip()]
                    nums = list(map(int, lines[1].split()))
                    p2, p1 = 0, 0
                    for x in nums:
                        p2, p1 = p1, max(p1, p2 + x)
                    return str(p1)
                """;
        mvc.perform(post("/api/v1/dsa/problems/dsa-45/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("language", "Python", "sourceCode", robberPy))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("Accepted"))
                .andExpect(jsonPath("$.data.passedCases").value(3));
    }

    // =========================================================================
    // 2. Story-Based Weekly Contest Execution, Partial Scoring, Leaderboard & Post-Contest Summary
    // =========================================================================
    @Test
    void storyBasedWeeklyContestLiveEvaluationLeaderboardPartialCreditAndPostContestEditorials() throws Exception {
        String aliceToken = signup("contest-alice-" + UUID.randomUUID() + "@example.com", "Alice Competitor");
        String bobToken = signup("contest-bob-" + UUID.randomUUID() + "@example.com", "Bob Competitor");

        // Live arena exists with 4 story-based problems
        mvc.perform(get("/api/v1/contests/weekend-contest-live-arena")
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.summary.status").value("LIVE"))
                .andExpect(jsonPath("$.data.problems.length()").value(4))
                .andExpect(jsonPath("$.data.problems[0].title").value("OmniCart Warehouse Inventory Sync"))
                .andExpect(jsonPath("$.data.problems[3].title").value("SwiftRoute Smart Delivery Network"));

        // Register both Alice and Bob
        mvc.perform(post("/api/v1/contests/weekend-contest-live-arena/register")
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isCreated());
        mvc.perform(post("/api/v1/contests/weekend-contest-live-arena/register")
                        .header("Authorization", "Bearer " + bobToken))
                .andExpect(status().isCreated());

        // Valid Python solution for Problem 1 (OmniCart Warehouse Inventory Sync)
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

        // Custom Input Run on Live Contest Problem 1
        mvc.perform(post("/api/v1/contests/weekend-contest-live-arena/problems/1/run")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "language", "Python",
                                "sourceCode", omniCartSol,
                                "customInput", "3\n-2 5 -1"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("Executed"))
                .andExpect(jsonPath("$.data.caseResults[0].actualOutput").value("2 5"));

        // Alice solves Problem 1 -> 500 pts Accepted
        mvc.perform(post("/api/v1/contests/weekend-contest-live-arena/problems/1/submit")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "language", "Python",
                                "sourceCode", omniCartSol
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("Accepted"))
                .andExpect(jsonPath("$.data.pointsAwarded").value(500))
                .andExpect(jsonPath("$.data.passedCases").value(5))
                .andExpect(jsonPath("$.data.totalCases").value(5));

        // Bob submits partial solution that only handles non-negative deltas -> passes subset, earns partial credit (< 500)
        String partialSol = """
                def solve(data: str):
                    lines = [l.strip() for l in data.strip().splitlines() if l.strip()]
                    arr = list(map(int, lines[1].split()))
                    return f"0 {sum(arr)}"
                """;
        MvcResult bobSub = mvc.perform(post("/api/v1/contests/weekend-contest-live-arena/problems/1/submit")
                        .header("Authorization", "Bearer " + bobToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "language", "Python",
                                "sourceCode", partialSol
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("Wrong Answer"))
                .andReturn();
        int bobPoints = objectMapper.readTree(bobSub.getResponse().getContentAsString()).path("data").path("pointsAwarded").asInt();
        assertThat(bobPoints).isGreaterThan(0).isLessThan(500);

        // Leaderboard ranks Alice (#1, 500 pts) above Bob (#2, partial pts)
        MvcResult lbRes = mvc.perform(get("/api/v1/contests/weekend-contest-live-arena/leaderboard")
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode lb = objectMapper.readTree(lbRes.getResponse().getContentAsString()).path("data");
        List<String> orderedNames = new java.util.ArrayList<>();
        for (JsonNode n : lb) orderedNames.add(n.path("username").asText());
        assertThat(orderedNames.indexOf("Alice Competitor")).isLessThan(orderedNames.indexOf("Bob Competitor"));

        // While contest is LIVE, editorials in /summary are strictly null!
        mvc.perform(get("/api/v1/contests/weekend-contest-live-arena/summary")
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.editorialsAvailable").value(false))
                .andExpect(jsonPath("$.data.problemResults[0].editorial").doesNotExist())
                .andExpect(jsonPath("$.data.totalPoints").value(500))
                .andExpect(jsonPath("$.data.problemsSolved").value(1));

        // On COMPLETED archive contest: editorials ARE unlocked, and new submissions are REJECTED (deadline enforced!)
        mvc.perform(get("/api/v1/contests/weekend-contest-01-archive/summary")
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("COMPLETED"))
                .andExpect(jsonPath("$.data.editorialsAvailable").value(true))
                .andExpect(jsonPath("$.data.problemResults[0].editorial").isNotEmpty());

        mvc.perform(post("/api/v1/contests/weekend-contest-01-archive/problems/1/submit")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "language", "Python",
                                "sourceCode", "def solve(d): return '0'"
                        ))))
                .andExpect(status().isBadRequest());

        // User contest history endpoint returns Alice's live contest participation
        mvc.perform(get("/api/v1/contests/my-history")
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].contestId").value("weekend-contest-live-arena"))
                .andExpect(jsonPath("$.data[0].totalPoints").value(500));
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
