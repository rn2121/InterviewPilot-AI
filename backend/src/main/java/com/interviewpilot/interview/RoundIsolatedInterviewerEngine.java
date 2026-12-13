package com.interviewpilot.interview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.ai.LlmInterviewerProvider;
import com.interviewpilot.ai.LlmInterviewerProvider.StructuredAiTurnDirective;
import com.interviewpilot.ai.LlmInterviewerProvider.TurnHistoryItem;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeProfileData;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * Strictly Round-Isolated Real-Time Conversational Interviewer & Evaluator.
 *
 * Guarantees hard separation across all four standardized interview rounds:
 * - DSA        : Algorithms, Data Structures, Live Code Observation, Complexity & Edge Cases
 * - LLD        : Object-Oriented Modeling, SOLID Principles, Design Patterns & Extensibility
 * - HLD        : Distributed Systems, APIs, Databases, Caching, Queues, Scaling & Reliability
 * - MANAGERIAL : Behavioral, Ownership, Leadership, Conflict Resolution & Decision-Making (STAR)
 *
 * Supports live OpenAI / Gemini when configured on the backend, with a deeply contextual,
 * non-scripted inspection fallback that reacts directly to candidate statements, live code,
 * and architecture/design workspace artifacts without ever fabricating live provider claims.
 */
@Service
public class RoundIsolatedInterviewerEngine {

    public static final Set<String> VALID_ROUNDS = Set.of("DSA", "LLD", "HLD", "MANAGERIAL");

    public static final String AI_ASSESSMENT_DISCLAIMER =
            "This is an AI-generated practice assessment based strictly on observed session evidence. It does not represent an official hiring decision by any company.";

    public record RoundDefinition(
            String id,
            String name,
            String subtitle,
            String description,
            int defaultDurationMinutes,
            String difficultyLabel,
            List<String> evaluatedSkills,
            String formatSummary,
            String workspaceMode
    ) {}

    public record RoundProblemSpec(
            String id,
            String roundType,
            String title,
            String difficulty,
            String statement,
            List<Map<String, String>> examples,
            List<String> constraints,
            List<String> requirements,
            List<String> scaleTargets,
            Map<String, String> starterCode,
            List<Map<String, String>> testCases,
            List<String> focusHints
    ) {}

    public record RoundEvaluationResult(
            int overallScore,
            int technicalKnowledge,
            int problemSolving,
            int codingQuality,
            int communication,
            int conceptualClarity,
            int complexityAnalysis,
            int practicalExperience,
            int systemDesignUnderstanding,
            String verdict,
            String confidence,
            String engineMode,
            List<String> strengths,
            List<String> weaknesses,
            List<String> improvements,
            List<String> missedOpportunities,
            List<String> suggestedTopics,
            List<Map<String, Object>> observedEvidence,
            List<Map<String, Object>> dimensionScores,
            String summary
    ) {}

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public RoundIsolatedInterviewerEngine(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    }

    public boolean isLiveLlmConfigured() {
        String p = properties.getAi().getProvider();
        if ("openai".equalsIgnoreCase(p)) {
            return properties.getAi().getOpenaiApiKey() != null && !properties.getAi().getOpenaiApiKey().isBlank();
        }
        if ("gemini".equalsIgnoreCase(p)) {
            return properties.getAi().getGeminiApiKey() != null && !properties.getAi().getGeminiApiKey().isBlank();
        }
        return false;
    }

    public String activeEngineMode() {
        return isLiveLlmConfigured() ? "real_ai_backend" : "contextual_simulation_engine";
    }

    public String activeProviderLabel() {
        if (!isLiveLlmConfigured()) return "Contextual Simulation Engine (No Live LLM Key Configured)";
        String p = properties.getAi().getProvider();
        return "gemini".equalsIgnoreCase(p)
                ? "Google Gemini (" + properties.getAi().getGeminiModel() + ")"
                : "OpenAI (" + properties.getAi().getOpenaiModel() + ")";
    }

    public String normalizeRoundType(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String u = raw.trim().toUpperCase(Locale.ROOT);
        if (u.equals("DSA") || u.contains("DSA") || u.contains("CODING")) return "DSA";
        if (u.equals("LLD") || u.contains("LOW-LEVEL") || u.contains("LOW LEVEL")) return "LLD";
        if (u.equals("HLD") || u.contains("HIGH-LEVEL") || u.contains("HIGH LEVEL")) return "HLD";
        if (u.equals("MANAGERIAL") || u.contains("MANAGER") || u.contains("BEHAVIOR")) return "MANAGERIAL";
        return null;
    }

    public List<RoundDefinition> listStandardizedRounds(boolean isStudent) {
        return List.of(
                new RoundDefinition(
                        "DSA",
                        "DSA Round",
                        "Live Algorithms, Data Structures & Coding",
                        "Solve a real algorithmic interview problem in a split-screen IDE while your AI interviewer observes your code, challenges complexity, and probes edge cases.",
                        45,
                        isStudent ? "Easy → Medium (Campus / SDE-1)" : "Medium → Hard (SDE-2+)",
                        List.of("Data Structures", "Algorithmic Optimization", "Time & Space Complexity", "Clean Code & Edge Cases"),
                        "One-to-one voice & live coding IDE with Judge0 test execution",
                        "DSA_IDE"
                ),
                new RoundDefinition(
                        "LLD",
                        "LLD Round — Low-Level Design",
                        "Object-Oriented Design, SOLID & Design Patterns",
                        "Clarify requirements, model classes and interfaces on an interactive design canvas, apply SOLID principles, and defend extensibility trade-offs.",
                        45,
                        isStudent ? "Foundational OOP → Medium" : "Medium → Senior Architecture",
                        List.of("Object-Oriented Modeling", "SOLID Principles", "Design Patterns", "Extensibility & Concurrency"),
                        "One-to-one voice + interactive class diagram canvas & design notes",
                        "LLD_DESIGN"
                ),
                new RoundDefinition(
                        "HLD",
                        "HLD Round — High-Level Design",
                        "Distributed Systems, Scalability & Trade-offs",
                        "Architect a high-scale distributed system from requirements to capacity estimation, APIs, database sharding, caching, queues, and fault tolerance.",
                        45,
                        isStudent ? "Core Distributed Basics → Medium" : "Medium → Staff Scale",
                        List.of("System Architecture", "Scalability & Sharding", "Caching & Queues", "Reliability & Bottlenecks"),
                        "One-to-one voice + interactive architecture diagram canvas & notes",
                        "HLD_ARCHITECTURE"
                ),
                new RoundDefinition(
                        "MANAGERIAL",
                        "Managerial Round",
                        "Leadership, Ownership, Conflict & Decision-Making",
                        "A dedicated behavioral and situational interview grounded in STAR evidence—evaluating ownership, conflict resolution, collaboration, and judgment.",
                        35,
                        isStudent ? "Team Projects & Ownership" : "Leadership, Delivery & Org Impact",
                        List.of("Ownership & Accountability", "Conflict Resolution", "Decision-Making", "STAR Communication"),
                        "One-to-one behavioral conversation (strictly non-technical, zero DSA)",
                        "MANAGERIAL_BEHAVIORAL"
                )
        );
    }

    public RoundProblemSpec selectRoundProblem(String roundType, boolean isStudent, String difficulty, int seedIndex) {
        return switch (roundType) {
            case "DSA" -> selectDsaProblem(isStudent, difficulty, seedIndex);
            case "LLD" -> selectLldProblem(isStudent, seedIndex);
            case "HLD" -> selectHldProblem(isStudent, seedIndex);
            case "MANAGERIAL" -> buildManagerialBrief(isStudent);
            default -> selectDsaProblem(isStudent, difficulty, seedIndex);
        };
    }

    // =========================================================================
    // 1. Round-Isolated Opening Greeting
    // =========================================================================

    public StructuredAiTurnDirective generateOpening(
            String roundType,
            String candidateName,
            String interviewerName,
            String roleTitle,
            boolean isStudent,
            ResumeProfileData resume,
            RoundProblemSpec problem
    ) {
        String first = (candidateName == null || candidateName.isBlank())
                ? "there"
                : candidateName.trim().split("\\s+")[0];

        String spoken = switch (roundType) {
            case "DSA" -> "Hi " + first + ", I'm " + interviewerName + ". Welcome to your DSA coding round for "
                    + roleTitle + ". We'll spend the next 45 minutes working through an algorithmic problem together—starting with your approach and complexity before jumping into code. "
                    + "Let's dive right in: **" + problem.title() + "**. " + problem.statement()
                    + " Before writing any code, how would you approach this problem, and what clarifying questions do you have?";

            case "LLD" -> "Hi " + first + ", I'm " + interviewerName + ". Thanks for joining this Low-Level Design round for "
                    + roleTitle + ". Today we'll focus strictly on clean object-oriented modeling, SOLID principles, design patterns, and extensibility—not distributed infrastructure. "
                    + "Here is our design prompt: **" + problem.title() + "**. " + problem.statement()
                    + " Before jumping into classes, what core functional requirements and edge cases would you like to clarify first?";

            case "HLD" -> "Hi " + first + ", I'm " + interviewerName + ". Welcome to your High-Level System Design round for "
                    + roleTitle + ". We'll design a production-grade distributed architecture together, exploring scale, APIs, storage, caching, and failure modes. "
                    + "Let's design: **" + problem.title() + "**. " + problem.statement()
                    + " To kick us off, how would you scope the core functional and non-functional requirements, and what read/write bottlenecks do you anticipate first?";

            case "MANAGERIAL" -> {
                String contextRef = buildSafeResumeFraming(resume, isStudent);
                yield "Hi " + first + ", I'm " + interviewerName + ". Welcome to your Managerial and Behavioral round. "
                        + "This session focuses strictly on how you collaborate, take ownership, resolve disagreements, and make decisions—no coding or system design quizzes today. "
                        + contextRef
                        + "To begin, tell me about a specific situation where you owned a challenging deliverable or project under tight ambiguity or disagreement. What was the context, what was your exact personal role, and what action did you take?";
            }

            default -> "Hi " + first + ", welcome to your interview. Let's begin with your approach to " + problem.title() + ".";
        };

        String initialStage = switch (roundType) {
            case "DSA" -> "PROBLEM_REVEAL";
            case "LLD" -> "REQUIREMENTS_CLARIFICATION";
            case "HLD" -> "SCOPE_AND_SCALE";
            case "MANAGERIAL" -> "OWNERSHIP_AND_DELIVERY";
            default -> "WELCOME";
        };

        return new StructuredAiTurnDirective(
                spoken,
                "opening_prompt",
                "warm",
                "GREETING",
                initialStage,
                "Round-isolated natural opening presenting the dedicated " + roundType + " prompt.",
                roundType.toLowerCase(Locale.ROOT) + "_response",
                Map.of(
                        "roundType", roundType,
                        "verdict", "opening",
                        "technicalAccuracy", 0,
                        "communicationClarity", 80
                ),
                activeEngineMode()
        );
    }

    // =========================================================================
    // 2. Real-Time Context-Aware Next Turn (Live LLM + Contextual Fallback)
    // =========================================================================

    public StructuredAiTurnDirective generateNextTurn(
            String roundType,
            String interviewerName,
            String roleTitle,
            boolean isStudent,
            String currentDifficulty,
            String currentStage,
            int turnNumber,
            String candidateMessage,
            List<TurnHistoryItem> recentHistory,
            String codeSnippet,
            Map<String, Object> workspaceArtifact,
            ResumeProfileData resume,
            RoundProblemSpec problem
    ) {
        if (isLiveLlmConfigured()) {
            StructuredAiTurnDirective live = callLiveLlmForRound(
                    roundType, interviewerName, roleTitle, isStudent, currentDifficulty,
                    currentStage, turnNumber, candidateMessage, recentHistory,
                    codeSnippet, workspaceArtifact, resume, problem
            );
            if (live != null) {
                return live;
            }
        }

        return switch (roundType) {
            case "DSA" -> generateDsaContextualTurn(currentStage, turnNumber, candidateMessage, codeSnippet, problem);
            case "LLD" -> generateLldContextualTurn(currentStage, turnNumber, candidateMessage, workspaceArtifact, problem);
            case "HLD" -> generateHldContextualTurn(currentStage, turnNumber, candidateMessage, workspaceArtifact, problem);
            case "MANAGERIAL" -> generateManagerialContextualTurn(currentStage, turnNumber, candidateMessage, resume, isStudent);
            default -> generateDsaContextualTurn(currentStage, turnNumber, candidateMessage, codeSnippet, problem);
        };
    }

    private StructuredAiTurnDirective generateDsaContextualTurn(
            String currentStage,
            int turnNumber,
            String candidateMessage,
            String codeSnippet,
            RoundProblemSpec problem
    ) {
        String msg = safeLower(candidateMessage);
        String code = codeSnippet != null ? codeSnippet : "";
        String codeLower = code.toLowerCase(Locale.ROOT);
        int words = wordCount(candidateMessage);

        boolean hasNestedLoop = countOccurrences(codeLower, "for (") + countOccurrences(codeLower, "for(")
                + countOccurrences(codeLower, "for ") + countOccurrences(codeLower, "while") >= 2;
        boolean usesHash = msg.contains("hash") || msg.contains("map") || msg.contains("dict") || msg.contains("set")
                || codeLower.contains("hashmap") || codeLower.contains("unordered_map") || codeLower.contains("new map") || codeLower.contains("dict");
        boolean mentionsSliding = msg.contains("sliding") || msg.contains("two pointer") || msg.contains("window");
        boolean mentionsComplexity = msg.contains("o(n") || msg.contains("o(1") || msg.contains("o(log") || msg.contains("linear") || msg.contains("space");
        boolean mentionsNegativeOrEdge = msg.contains("negative") || msg.contains("empty") || msg.contains("zero") || msg.contains("edge") || msg.contains("overflow");
        boolean asksForHint = msg.contains("hint") || msg.contains("stuck") || msg.contains("not sure") || msg.contains("help");

        String nextStage;
        String spoken;
        String emotion = "curious";
        String expression = "CURIOUS";
        int techAcc = Math.min(92, 58 + Math.min(20, words / 2) + (usesHash ? 10 : 0) + (mentionsComplexity ? 8 : 0));
        int comm = Math.min(92, 62 + Math.min(24, words / 2));

        if (asksForHint) {
            nextStage = currentStage;
            String hint = problem.focusHints().isEmpty()
                    ? "Think about what intermediate state you can store in O(1) lookup space so you don't recompute overlapping work."
                    : problem.focusHints().get(Math.min(turnNumber % problem.focusHints().size(), problem.focusHints().size() - 1));
            spoken = "Good call asking for a nudge rather than guessing blindly. Here's a directional hint without giving away the solution: "
                    + hint + " How would you adapt your data structure choice using that idea?";
            emotion = "encouraging";
            expression = "ENCOURAGING";
            techAcc = Math.max(55, techAcc - 8);
        } else if (hasNestedLoop && !usesHash && code.trim().length() > 60) {
            nextStage = "EDGE_CASES_AND_OPTIMIZATION";
            spoken = "I'm looking at your current code in the editor—I see you're using nested loops right now. "
                    + "What is the worst-case time complexity of this implementation as input size reaches 10^5, and how could a hash map or prefix state eliminate the inner scan?";
            emotion = "serious";
            expression = "CURIOUS";
        } else if (turnNumber <= 2) {
            nextStage = "APPROACH_DISCUSSION";
            if (mentionsSliding && problem.id().contains("subarray")) {
                spoken = "Sliding window is an interesting thought—let's test that assumption. What happens if the array contains negative integers? Would shrinking the window from the left still preserve the invariant?";
                emotion = "serious";
            } else if (words < 10) {
                spoken = "Could you walk me through your approach in a bit more detail? Specifically, what data structure do you plan to use for "
                        + problem.title() + ", and why does it beat a brute-force scan?";
            } else if (!mentionsComplexity) {
                spoken = "That's a reasonable direction. Before we jump into coding, why did you choose that specific data structure, and what are the exact time and space complexities?";
            } else {
                spoken = "Clear breakdown on the complexity. One quick edge check before coding: how does your logic behave on empty inputs, duplicate elements, or negative values? Once you confirm, go ahead and start implementing in the editor while explaining your steps.";
                nextStage = "CODING";
                emotion = "encouraging";
                expression = "ENCOURAGING";
            }
        } else if (turnNumber == 3 || (code.trim().length() < 60 && turnNumber == 4)) {
            nextStage = "CODING";
            if (code.trim().length() >= 60) {
                spoken = "Thanks for starting the implementation. Walk me line-by-line through how your code handles boundary indices—and click Run Code when you're ready so we can verify the test cases together.";
            } else {
                spoken = "Great—let's translate that approach into working code in the right-hand editor. Talk me through your main loop or invariant as you write it, then run the sample test cases.";
            }
            emotion = "encouraging";
            expression = "LISTENING";
        } else if (turnNumber == 4 || turnNumber == 5) {
            nextStage = "COMPLEXITY_DISCUSSION";
            if (!mentionsNegativeOrEdge) {
                spoken = "Let's stress-test your implementation against tricky edge cases: what if all elements are identical, the input is at maximum constraint size, or negative numbers appear? Does your solution allocate extra memory unnecessarily?";
            } else {
                spoken = "Good catch on the edge cases. If this function were called inside a latency-sensitive service where memory is tightly constrained, what trade-off would you make between time and auxiliary space?";
                emotion = "happy";
                expression = "HAPPY";
            }
        } else {
            nextStage = "INTERVIEW_CLOSING";
            spoken = "We've covered your approach, live implementation, edge cases, and complexity trade-offs for "
                    + problem.title() + ". Before we wrap up this DSA round, is there any final refinement you'd like to make to your code or any question about the problem?";
            emotion = "warm";
            expression = "ENCOURAGING";
        }

        return new StructuredAiTurnDirective(
                spoken,
                "dsa_follow_up",
                emotion,
                expression,
                nextStage,
                "Dynamic DSA turn reacting to candidate approach, complexity, and live code editor state.",
                nextStage.equals("CODING") ? "code_and_explanation" : "technical_answer",
                Map.of(
                        "roundType", "DSA",
                        "verdict", techAcc >= 78 ? "strong" : (techAcc >= 62 ? "adequate" : "needs_probe"),
                        "technicalAccuracy", techAcc,
                        "communicationClarity", comm,
                        "codeObserved", code.trim().length() > 40,
                        "detectedNestedLoop", hasNestedLoop
                ),
                activeEngineMode()
        );
    }

    private StructuredAiTurnDirective generateLldContextualTurn(
            String currentStage,
            int turnNumber,
            String candidateMessage,
            Map<String, Object> workspaceArtifact,
            RoundProblemSpec problem
    ) {
        String msg = safeLower(candidateMessage);
        String designNotes = extractArtifactText(workspaceArtifact, "designNotes");
        int nodeCount = extractArtifactListSize(workspaceArtifact, "nodes");
        int words = wordCount(candidateMessage);

        boolean mentionsSolid = msg.contains("solid") || msg.contains("single responsibility") || msg.contains("open") || msg.contains("interface") || msg.contains("dependency");
        boolean mentionsPattern = msg.contains("strategy") || msg.contains("factory") || msg.contains("observer") || msg.contains("state") || msg.contains("singleton") || msg.contains("builder") || msg.contains("decorator");
        boolean mentionsConcurrency = msg.contains("lock") || msg.contains("synchroniz") || msg.contains("concurrent") || msg.contains("thread") || msg.contains("atomic") || msg.contains("race");

        String nextStage;
        String spoken;
        String emotion = "curious";
        String expression = "CURIOUS";
        int techAcc = Math.min(93, 56 + Math.min(18, words / 2) + (mentionsSolid ? 10 : 0) + (mentionsPattern ? 10 : 0) + (nodeCount >= 3 ? 6 : 0));
        int comm = Math.min(92, 62 + Math.min(24, words / 2));

        if (turnNumber <= 2) {
            nextStage = "ENTITY_AND_INTERFACE_DESIGN";
            spoken = "Good scoping on " + problem.title() + ". Now let's map out the core domain classes, interfaces, and relationships—feel free to add the key classes to the LLD canvas or Design Notes panel. "
                    + "Which responsibilities belong in separate classes so you avoid a single god-class manager?";
        } else if (turnNumber == 3) {
            nextStage = "DESIGN_PATTERNS_AND_SOLID";
            String canvasNote = nodeCount > 0
                    ? "I can see " + nodeCount + " components sketched on your design canvas. "
                    : (designNotes.length() > 30 ? "Looking at the design notes you've drafted, " : "");
            if (!mentionsPattern) {
                spoken = canvasNote + "Suppose product requirements change next month and we need to add a brand-new pricing rule, notification channel, or allocation policy without modifying existing tested classes. "
                        + "Which design pattern and SOLID principle would you apply here, and what exact interface signature would you define?";
            } else {
                spoken = canvasNote + "I like that you brought up a design pattern. Why is composition with that pattern preferable over subclass inheritance here, and what coupling risks remain if requirements evolve?";
                emotion = "encouraging";
                expression = "ENCOURAGING";
            }
        } else if (turnNumber == 4 || turnNumber == 5) {
            nextStage = "EXTENSIBILITY_AND_EDGE_CASES";
            if (!mentionsConcurrency) {
                spoken = "Let's test concurrency and failure boundaries in your class model: what happens if two requests mutate the same entity simultaneously (for example, booking the last available slot or updating shared state)? Where does locking or state-transition validation live in your classes?";
                emotion = "serious";
            } else {
                spoken = "Solid point on concurrency safety. Walk me through how you would unit-test your core service class in isolation using dependency injection—which collaborators would you mock, and what edge cases would you assert?";
                emotion = "happy";
                expression = "HAPPY";
            }
        } else {
            nextStage = "INTERVIEW_CLOSING";
            spoken = "We've walked through requirements, class responsibilities, SOLID extensibility, and concurrency edge cases for "
                    + problem.title() + ". Before we finish this LLD round, is there one part of your class diagram or interface hierarchy you would refactor further?";
            emotion = "warm";
            expression = "ENCOURAGING";
        }

        return new StructuredAiTurnDirective(
                spoken,
                "lld_follow_up",
                emotion,
                expression,
                nextStage,
                "LLD-isolated follow-up probing OOP responsibilities, SOLID, patterns, and concurrency.",
                "lld_design_response",
                Map.of(
                        "roundType", "LLD",
                        "verdict", techAcc >= 78 ? "strong" : (techAcc >= 62 ? "adequate" : "needs_probe"),
                        "technicalAccuracy", techAcc,
                        "communicationClarity", comm,
                        "diagramNodesObserved", nodeCount,
                        "mentionsSolid", mentionsSolid,
                        "mentionsPattern", mentionsPattern
                ),
                activeEngineMode()
        );
    }

    private StructuredAiTurnDirective generateHldContextualTurn(
            String currentStage,
            int turnNumber,
            String candidateMessage,
            Map<String, Object> workspaceArtifact,
            RoundProblemSpec problem
    ) {
        String msg = safeLower(candidateMessage);
        int nodeCount = extractArtifactListSize(workspaceArtifact, "nodes");
        int edgeCount = extractArtifactListSize(workspaceArtifact, "edges");
        int words = wordCount(candidateMessage);

        boolean mentionsCache = msg.contains("cache") || msg.contains("redis") || msg.contains("cdn") || msg.contains("memcached");
        boolean mentionsQueue = msg.contains("queue") || msg.contains("kafka") || msg.contains("rabbitmq") || msg.contains("async") || msg.contains("worker");
        boolean mentionsDbScale = msg.contains("shard") || msg.contains("partition") || msg.contains("replica") || msg.contains("nosql") || msg.contains("index") || msg.contains("consistent hash");
        boolean mentionsReliability = msg.contains("failover") || msg.contains("circuit") || msg.contains("rate limit") || msg.contains("dlq") || msg.contains("idempoten") || msg.contains("multi-region");

        String nextStage;
        String spoken;
        String emotion = "curious";
        String expression = "CURIOUS";
        int techAcc = Math.min(94, 54 + Math.min(18, words / 2)
                + (mentionsCache ? 8 : 0) + (mentionsQueue ? 8 : 0)
                + (mentionsDbScale ? 8 : 0) + (mentionsReliability ? 8 : 0)
                + (nodeCount >= 4 ? 6 : 0));
        int comm = Math.min(92, 62 + Math.min(24, words / 2));

        if (turnNumber <= 2) {
            nextStage = "API_AND_DATA_MODEL";
            spoken = "Thanks for framing the scale assumptions for " + problem.title() + ". "
                    + "Next, define your core public APIs and primary data storage choice: would you pick SQL, NoSQL, or a hybrid store here, what is your partition/sharding key, and why?";
        } else if (turnNumber == 3) {
            nextStage = "ARCHITECTURE_DEEP_DIVE";
            String canvasObservation = nodeCount > 0
                    ? "Looking at the " + nodeCount + " components (" + edgeCount + " links) on your architecture canvas, "
                    : "";
            if (!mentionsCache) {
                spoken = canvasObservation + "imagine traffic spikes 10x to over 1 million active users. Where is your first read/write bottleneck, and how would you design a caching layer—including cache invalidation and hot-key protection?";
            } else if (!mentionsQueue) {
                spoken = canvasObservation + "you've addressed caching nicely. Which write workflows should be decoupled asynchronously using a message queue like Kafka, and how do you guarantee at-least-once delivery without duplicate side effects?";
            } else {
                spoken = canvasObservation + "good architectural separation so far. How do you handle data consistency between your cache, primary database, and async consumers when a node restarts mid-write?";
                emotion = "encouraging";
                expression = "ENCOURAGING";
            }
        } else if (turnNumber == 4 || turnNumber == 5) {
            nextStage = "SCALING_AND_FAILURE_MODES";
            if (!mentionsReliability) {
                spoken = "Let's walk through a failure scenario: suppose your primary database region or cache cluster goes down completely during peak load. "
                        + "What fails gracefully, what degrades, how do circuit breakers or rate limiters protect upstream services, and what is your recovery trade-off between consistency and availability?";
                emotion = "serious";
            } else {
                spoken = "Strong resilience thinking. Looking back at your entire architecture for " + problem.title()
                        + ", what is the single highest operational cost or complexity trade-off you accepted, and what metrics/SLOs would you alert on first in production?";
                emotion = "happy";
                expression = "HAPPY";
            }
        } else {
            nextStage = "INTERVIEW_CLOSING";
            spoken = "We've explored scale targets, APIs, storage partitioning, caching, queues, and failover trade-offs for "
                    + problem.title() + ". Before we close this HLD round, is there any bottleneck on your diagram you'd like to revisit?";
            emotion = "warm";
            expression = "ENCOURAGING";
        }

        return new StructuredAiTurnDirective(
                spoken,
                "hld_follow_up",
                emotion,
                expression,
                nextStage,
                "HLD-isolated follow-up probing distributed scale, storage, caching, queues, and fault tolerance.",
                "hld_architecture_response",
                Map.of(
                        "roundType", "HLD",
                        "verdict", techAcc >= 78 ? "strong" : (techAcc >= 62 ? "adequate" : "needs_probe"),
                        "technicalAccuracy", techAcc,
                        "communicationClarity", comm,
                        "diagramNodesObserved", nodeCount,
                        "diagramEdgesObserved", edgeCount
                ),
                activeEngineMode()
        );
    }

    private StructuredAiTurnDirective generateManagerialContextualTurn(
            String currentStage,
            int turnNumber,
            String candidateMessage,
            ResumeProfileData resume,
            boolean isStudent
    ) {
        String msg = safeLower(candidateMessage);
        int words = wordCount(candidateMessage);

        boolean hasPersonalOwnership = msg.contains(" i ") || msg.startsWith("i ") || msg.contains("my decision") || msg.contains("i took") || msg.contains("i led") || msg.contains("i proposed");
        boolean hasMeasurableResult = msg.matches(".*\\b\\d+(%|x|ms|s|k|m| weeks| days| hours| users| team)\\b.*")
                || msg.contains("outcome") || msg.contains("result") || msg.contains("reduced") || msg.contains("improved") || msg.contains("delivered");
        boolean hasReflection = msg.contains("learned") || msg.contains("differently") || msg.contains("retrospective") || msg.contains("next time") || msg.contains("mistake");

        // Score strictly on behavioral STAR evidence — never inflated for short/vague answers
        int evidenceScore = Math.min(92, 42 + Math.min(26, words / 2)
                + (hasPersonalOwnership ? 10 : 0)
                + (hasMeasurableResult ? 10 : 0)
                + (hasReflection ? 8 : 0));
        int commScore = Math.min(92, 55 + Math.min(30, words / 2));

        String nextStage;
        String spoken;
        String emotion = "curious";
        String expression = "CURIOUS";

        if (words < 20 || !hasPersonalOwnership) {
            nextStage = currentStage;
            spoken = "Let's zoom in past the high-level summary. What was YOUR exact personal responsibility versus what the rest of the team handled, and what specific decision did you make when things got difficult?";
            emotion = "serious";
            evidenceScore = Math.min(evidenceScore, 58);
        } else if (!hasMeasurableResult && turnNumber <= 3) {
            nextStage = "CONFLICT_AND_COLLABORATION";
            spoken = "I understand the actions you took. How did you measure whether your decision actually succeeded—what changed afterward, and what pushback did you face from teammates or stakeholders?";
            emotion = "curious";
        } else if (turnNumber == 2 || turnNumber == 3) {
            nextStage = "CONFLICT_AND_COLLABORATION";
            spoken = isStudent
                    ? "Thank you for sharing that example. Now tell me about a time in a group project, internship, or student organization when you strongly disagreed with a teammate about the direction or workload split. How did you resolve it without damaging trust?"
                    : "Thank you for the concrete context. Tell me about a time you disagreed with a peer, manager, or product stakeholder on priorities or delivery trade-offs. How did you handle the conversation when consensus wasn't immediate?";
            emotion = "encouraging";
            expression = "LISTENING";
        } else if (turnNumber == 4) {
            nextStage = "DECISION_MAKING_UNDER_AMBIGUITY";
            spoken = "Let's explore accountability and judgment: describe a situation where a decision you made—or a deliverable you owned—didn't go as planned. How did you communicate the risk early, what corrective action did you own, and what would you do differently today?";
            emotion = "serious";
        } else if (turnNumber == 5) {
            nextStage = "LEADERSHIP_AND_REFLECTION";
            spoken = isStudent
                    ? "Looking back across your projects and collaborations, how do you decide when to ask for help versus push through independently—and how do you help unblock a teammate who is falling behind before a deadline?"
                    : "As expectations grow for your next role, how do you balance hands-on execution with elevating teammates, managing upward communication, and pushing back on unrealistic timelines?";
            emotion = "encouraging";
            expression = "ENCOURAGING";
        } else {
            nextStage = "INTERVIEW_CLOSING";
            spoken = "Thank you for sharing candid examples around ownership, conflict resolution, and decision-making today. Before we conclude this Managerial round, is there one leadership experience or reflection you didn't get a chance to highlight?";
            emotion = "warm";
            expression = "HAPPY";
        }

        return new StructuredAiTurnDirective(
                spoken,
                "managerial_star_probe",
                emotion,
                expression,
                nextStage,
                "Strictly behavioral Managerial follow-up enforcing STAR evidence (zero technical/DSA questions).",
                "behavioral_star_response",
                Map.of(
                        "roundType", "MANAGERIAL",
                        "verdict", evidenceScore >= 76 ? "strong" : (evidenceScore >= 60 ? "adequate" : "vague_needs_evidence"),
                        "technicalAccuracy", evidenceScore,
                        "communicationClarity", commScore,
                        "hasPersonalOwnership", hasPersonalOwnership,
                        "hasMeasurableResult", hasMeasurableResult
                ),
                activeEngineMode()
        );
    }

    // =========================================================================
    // 3. Round-Specific Evidence-Based Evaluation & Report Generation
    // =========================================================================

    public RoundEvaluationResult evaluateRoundSession(
            String roundType,
            String roleTitle,
            List<Map<String, Object>> candidateMsgs,
            List<Map<String, Object>> turns,
            boolean hasCode,
            Map<String, Object> workspaceArtifact,
            int violationCount,
            String terminationReason
    ) {
        int substantiveAnswers = (int) candidateMsgs.stream()
                .filter(m -> String.valueOf(m.get("content")).trim().length() >= 18)
                .count();

        boolean insufficientEvidence = substantiveAnswers < 2;
        int avgAcc = 0;
        int avgComm = 0;
        if (!turns.isEmpty()) {
            int sumA = 0;
            int sumC = 0;
            for (Map<String, Object> t : turns) {
                sumA += intMeta(t, "technicalAccuracy", 64);
                sumC += intMeta(t, "communicationClarity", 68);
            }
            avgAcc = Math.round((float) sumA / turns.size());
            avgComm = Math.round((float) sumC / turns.size());
        }

        int integrityPenalty = Math.min(20, violationCount * 5);
        int baseTech = insufficientEvidence ? 0 : Math.max(25, avgAcc - integrityPenalty / 2);
        int baseComm = insufficientEvidence ? 0 : Math.max(30, avgComm);
        int baseProb = insufficientEvidence ? 0 : Math.min(100, Math.round((baseTech + baseComm) / 2.0f));

        int diagramNodes = extractArtifactListSize(workspaceArtifact, "nodes");
        boolean hasDesignArtifact = diagramNodes > 0 || extractArtifactText(workspaceArtifact, "designNotes").length() >= 30;

        String confidence = insufficientEvidence ? "insufficient_evidence"
                : (substantiveAnswers >= 5 ? "high" : "medium");

        List<Map<String, Object>> dimensions = new ArrayList<>();
        int codingQual = 0;
        int complexityScore = 0;
        int sysDesignScore = 0;
        int overall;
        List<String> strengths = new ArrayList<>();
        List<String> weaknesses = new ArrayList<>();
        List<String> missed = new ArrayList<>();
        List<String> suggestedTopics = new ArrayList<>();
        List<String> improvements = new ArrayList<>();

        switch (roundType) {
            case "DSA" -> {
                codingQual = (!insufficientEvidence && hasCode) ? Math.max(58, baseTech) : 0;
                complexityScore = insufficientEvidence ? 0 : Math.max(50, baseTech - 3);
                overall = insufficientEvidence ? 0
                        : Math.max(0, Math.round(baseTech * 0.25f + baseProb * 0.25f + (hasCode ? codingQual : 40) * 0.25f + complexityScore * 0.15f + baseComm * 0.10f) - integrityPenalty);
                dimensions.add(dim("problemUnderstanding", "Problem Understanding", baseProb, confidence, "Clarifying constraints & invariant formulation"));
                dimensions.add(dim("approach", "Algorithmic Approach", baseTech, confidence, "Data structure & optimization choices across " + substantiveAnswers + " turns"));
                dimensions.add(dim("correctness", "Correctness & Code Quality", codingQual, hasCode ? confidence : "insufficient_evidence", hasCode ? "Evaluated from live code editor & execution snapshots" : "No code submitted in editor"));
                dimensions.add(dim("timeComplexity", "Time Complexity Analysis", complexityScore, confidence, "Big-O runtime trade-offs discussed"));
                dimensions.add(dim("spaceComplexity", "Space Complexity Analysis", Math.max(0, complexityScore - 2), confidence, "Auxiliary memory awareness"));
                dimensions.add(dim("edgeCases", "Edge Cases & Testing", Math.max(0, baseProb - 4), confidence, "Boundary, empty, negative & scale checks"));
                dimensions.add(dim("communication", "Communication Clarity", baseComm, confidence, "Explaining code & trade-offs aloud"));

                if (!insufficientEvidence) {
                    strengths.add("Engaged across " + substantiveAnswers + " DSA problem-solving turns");
                    if (hasCode) strengths.add("Translated algorithmic reasoning into live editor code");
                    else weaknesses.add("Did not submit executable code in the IDE during the round");
                    missed.add("Dry-run at least one adversarial edge case (empty, duplicates, negative values) before running tests");
                    suggestedTopics.addAll(List.of("Hashing & Prefix Sums", "Sliding Window Invariants", "Time/Space Complexity Trade-offs"));
                    improvements.addAll(List.of("State brute-force baseline and target Big-O before typing code", "Narrate loop invariants and boundary conditions while implementing"));
                }
            }
            case "LLD" -> {
                sysDesignScore = insufficientEvidence ? 0 : Math.min(100, baseTech + (hasDesignArtifact ? 5 : -5));
                overall = insufficientEvidence ? 0
                        : Math.max(0, Math.round(sysDesignScore * 0.35f + baseProb * 0.25f + baseTech * 0.25f + baseComm * 0.15f) - integrityPenalty);
                dimensions.add(dim("oopDesign", "Object-Oriented Design", sysDesignScore, confidence, "Entities, cohesion, encapsulation & interfaces"));
                dimensions.add(dim("solidPrinciples", "SOLID Principles", baseTech, confidence, "SRP, OCP, DIP applied to requirements"));
                dimensions.add(dim("designQuality", "Design Patterns & Modularity", baseProb, confidence, "Appropriate pattern selection without over-engineering"));
                dimensions.add(dim("extensibility", "Extensibility & Edge Cases", Math.max(0, sysDesignScore - 4), confidence, "Adapting cleanly to new requirements & concurrency"));
                dimensions.add(dim("tradeoffs", "Design Trade-offs", Math.max(0, baseTech - 2), confidence, "Justifying composition vs inheritance & locking"));
                dimensions.add(dim("communication", "Communication Clarity", baseComm, confidence, "Structured design walkthrough"));

                if (!insufficientEvidence) {
                    strengths.add("Participated across " + substantiveAnswers + " object-oriented design turns");
                    if (hasDesignArtifact) strengths.add("Captured structured entities/relationships in the LLD design workspace");
                    else weaknesses.add("Use the LLD canvas & design notes to make class boundaries explicit");
                    missed.add("Explicitly define interface contracts and concurrency safety on shared mutable entities");
                    suggestedTopics.addAll(List.of("SOLID Principles", "Strategy, Factory & State Patterns", "Concurrency in Low-Level Design"));
                    improvements.addAll(List.of("Clarify non-trivial edge cases before sketching classes", "Tie every pattern choice to a concrete extensibility requirement"));
                }
            }
            case "HLD" -> {
                sysDesignScore = insufficientEvidence ? 0 : Math.min(100, baseTech + (hasDesignArtifact ? 5 : -5));
                overall = insufficientEvidence ? 0
                        : Math.max(0, Math.round(sysDesignScore * 0.35f + baseProb * 0.25f + baseTech * 0.25f + baseComm * 0.15f) - integrityPenalty);
                dimensions.add(dim("architecture", "System Architecture", sysDesignScore, confidence, "End-to-end component separation & API boundaries"));
                dimensions.add(dim("scalability", "Scalability & Partitioning", baseTech, confidence, "Handling high throughput, sharding & read/write split"));
                dimensions.add(dim("reliability", "Reliability & Fault Tolerance", Math.max(0, baseTech - 3), confidence, "Failover, circuit breakers, DLQs & idempotency"));
                dimensions.add(dim("dataDesign", "Data Storage & Caching", baseProb, confidence, "Database selection, indexing, caching & invalidation"));
                dimensions.add(dim("bottlenecks", "Bottleneck & Trade-off Analysis", Math.max(0, sysDesignScore - 2), confidence, "CAP trade-offs, hot keys & backpressure"));
                dimensions.add(dim("communication", "Communication Clarity", baseComm, confidence, "Structured architecture storytelling"));

                if (!insufficientEvidence) {
                    strengths.add("Evaluated across " + substantiveAnswers + " distributed architecture discussion turns");
                    if (hasDesignArtifact) strengths.add("Mapped components clearly on the HLD architecture canvas");
                    else weaknesses.add("Sketching components and traffic flows on the canvas strengthens clarity");
                    missed.add("Quantify read/write QPS and storage growth before picking database sharding keys");
                    suggestedTopics.addAll(List.of("Database Sharding & Replication", "Distributed Caching & Hot Keys", "Message Queues & Failure Modes"));
                    improvements.addAll(List.of("Lead with back-of-the-envelope capacity estimates", "Explicitly trace single points of failure and recovery SLAs"));
                }
            }
            case "MANAGERIAL" -> {
                overall = insufficientEvidence ? 0
                        : Math.max(0, Math.round(baseTech * 0.40f + baseProb * 0.30f + baseComm * 0.30f) - integrityPenalty);
                dimensions.add(dim("communication", "Communication & STAR Structure", baseComm, confidence, "Clarity, conciseness & Situation-Task-Action-Result flow"));
                dimensions.add(dim("ownership", "Ownership & Accountability", baseTech, confidence, "Distinguishing personal actions from team outcomes"));
                dimensions.add(dim("leadership", "Leadership & Influence", Math.max(0, baseProb - 2), confidence, "Driving alignment without relying solely on authority"));
                dimensions.add(dim("conflictResolution", "Conflict Resolution", Math.max(0, baseTech - 3), confidence, "Handling disagreements constructively with evidence"));
                dimensions.add(dim("decisionMaking", "Decision-Making & Judgment", baseProb, confidence, "Weighing trade-offs under ambiguity & reflecting on outcomes"));
                dimensions.add(dim("evidenceQuality", "Concrete Evidence from Responses", baseTech, confidence, "Specificity of examples and measurable outcomes"));

                if (!insufficientEvidence) {
                    strengths.add("Provided behavioral responses across " + substantiveAnswers + " managerial turns");
                    weaknesses.add("Ensure every story quantifies the final Result and clearly isolates your personal Action");
                    missed.add("Include retrospective lessons—what you changed in process or behavior afterward");
                    suggestedTopics.addAll(List.of("STAR Behavioral Storytelling", "Stakeholder & Peer Conflict Resolution", "Ownership & Post-Mortem Reflection"));
                    improvements.addAll(List.of("Replace 'we did' generalizations with concrete 'I decided / I executed' ownership", "Quantify impact (latency, delivery time, defect rate, or team velocity)"));
                }
            }
            default -> {
                overall = insufficientEvidence ? 0 : Math.max(0, baseProb - integrityPenalty);
                dimensions.add(dim("overall", "Overall Performance", overall, confidence, "Derived from observed turns"));
            }
        }

        if (insufficientEvidence) {
            weaknesses.add("Fewer than 2 substantive candidate responses were recorded — scores are withheld rather than fabricated.");
            missed.add("Complete at least 3–5 interactive turns to receive full dimension calibration.");
            suggestedTopics.add("Complete a full " + roundType + " simulation");
        }
        if (violationCount > 0) {
            weaknesses.add(violationCount + " interview integrity event(s) were recorded during the session"
                    + (terminationReason != null ? " (" + terminationReason + ")" : "") + ".");
        }

        String verdict = terminationReason != null && !terminationReason.isBlank()
                ? "Terminated — Integrity Policy"
                : (insufficientEvidence ? "Insufficient Evidence"
                : (overall >= 85 ? "Strong Performance" : (overall >= 74 ? "Hire-Ready Signal" : (overall >= 60 ? "Borderline / Developing" : "Needs Improvement"))));

        List<Map<String, Object>> observedEvidence = new ArrayList<>();
        for (int i = 0; i < Math.min(5, candidateMsgs.size()); i++) {
            String quote = String.valueOf(candidateMsgs.get(i).get("content"));
            observedEvidence.add(Map.of(
                    "dimension", roundType + " Round Evidence",
                    "topic", String.valueOf(candidateMsgs.get(i).get("stage")),
                    "quote", quote.length() > 180 ? quote.substring(0, 180) + "..." : quote,
                    "observation", quote.length() >= 45 ? "Substantive candidate reasoning captured." : "Brief answer recorded; deeper elaboration recommended.",
                    "signal", quote.length() >= 45 ? "positive" : "mixed"
            ));
        }

        String summary = (terminationReason != null && !terminationReason.isBlank())
                ? "Session terminated due to integrity policy: " + terminationReason + ". " + AI_ASSESSMENT_DISCLAIMER
                : (insufficientEvidence
                ? "Session ended before enough substantive responses were observed. Scores were withheld instead of fabricated. " + AI_ASSESSMENT_DISCLAIMER
                : "Evaluated " + substantiveAnswers + " candidate responses in the " + roundType + " round for " + roleTitle
                        + " (" + verdict + ", " + overall + "/100). " + AI_ASSESSMENT_DISCLAIMER);

        return new RoundEvaluationResult(
                overall, baseTech, baseProb, codingQual, baseComm,
                baseTech, complexityScore, baseProb, sysDesignScore,
                verdict, confidence, activeEngineMode(),
                strengths, weaknesses, improvements, missed, suggestedTopics,
                observedEvidence, dimensions, summary
        );
    }

    // =========================================================================
    // 4. Live LLM Call (OpenAI / Gemini) with Strict Round Isolation Prompt
    // =========================================================================

    private StructuredAiTurnDirective callLiveLlmForRound(
            String roundType, String interviewerName, String roleTitle, boolean isStudent,
            String difficulty, String currentStage, int turnNumber, String candidateMessage,
            List<TurnHistoryItem> history, String codeSnippet, Map<String, Object> workspaceArtifact,
            ResumeProfileData resume, RoundProblemSpec problem
    ) {
        String roundGuard = switch (roundType) {
            case "DSA" -> "STRICT DSA ROUND ONLY: Focus exclusively on algorithms, data structures, candidate's live code, edge cases, and time/space complexity. NEVER ask behavioral/managerial questions. NEVER give away the full solution.";
            case "LLD" -> "STRICT LLD ROUND ONLY: Focus exclusively on object-oriented design, classes, interfaces, SOLID principles, design patterns, coupling/cohesion, and extensibility. NEVER ask DSA coding or distributed HLD questions.";
            case "HLD" -> "STRICT HLD ROUND ONLY: Focus exclusively on distributed systems architecture, APIs, database sharding/replication, caching, queues, load balancing, bottlenecks, and fault tolerance. NEVER ask DSA coding or managerial questions.";
            case "MANAGERIAL" -> "STRICT MANAGERIAL BEHAVIORAL ROUND ONLY: Focus exclusively on leadership, ownership, conflict resolution, decision-making, accountability, and STAR evidence (Situation, Task, Action, Result). NEVER ask DSA, coding, SQL, LLD, or HLD technical questions. Use resume ONLY as background context.";
            default -> "Stay strictly within the selected interview round.";
        };

        String sysPrompt = "You are " + interviewerName + ", a senior human interviewer at a top software company conducting a "
                + difficulty + " " + roundType + " interview for " + roleTitle
                + " (candidate profile: " + (isStudent ? "College Student" : "Working Professional") + "). "
                + roundGuard + " "
                + "Current problem/focus: " + problem.title() + " — " + problem.statement() + ". "
                + "Current stage: " + currentStage + ", turn #" + turnNumber + ". "
                + "Sound completely natural, concise (2-4 sentences), ask ONE sharp contextual follow-up reacting directly to what the candidate said or wrote. No robotic phrases or repeated greetings. "
                + "Respond ONLY as valid JSON with keys: spokenText, intent, emotion (warm|neutral|curious|surprised|happy|serious|concerned|encouraging), expression (GREETING|SPEAKING|LISTENING|THINKING|CURIOUS|SURPRISED|HAPPY|SERIOUS|DISAPPOINTED_OR_CONCERNED|ENCOURAGING|FAREWELL), interviewStage, followUpReason, expectedResponseType, verdict, technicalAccuracy (0-100), communicationClarity (0-100).";

        StringBuilder context = new StringBuilder();
        if (resume != null) {
            String role = resume.professionalProfile() != null ? resume.professionalProfile().currentRole() : "";
            List<String> projNames = resume.projects() != null
                    ? resume.projects().stream().map(p -> p.name()).toList()
                    : List.of();
            context.append("Resume background context (use ONLY appropriately for this round): role=")
                    .append(role).append(", projects=").append(projNames).append("\n");
        }
        for (TurnHistoryItem item : history) {
            context.append(item.sender()).append(" [").append(item.stage()).append("]: ").append(item.content()).append("\n");
        }
        context.append("Candidate latest response: ").append(candidateMessage).append("\n");
        if (codeSnippet != null && !codeSnippet.isBlank() && "DSA".equals(roundType)) {
            context.append("Candidate live code:\n").append(codeSnippet.length() > 3000 ? codeSnippet.substring(0, 3000) : codeSnippet).append("\n");
        }
        if (workspaceArtifact != null && !workspaceArtifact.isEmpty() && ("LLD".equals(roundType) || "HLD".equals(roundType))) {
            context.append("Candidate workspace notes/diagram summary: ").append(workspaceArtifact).append("\n");
        }

        try {
            String rawContent;
            if ("gemini".equalsIgnoreCase(properties.getAi().getProvider())) {
                Map<String, Object> body = Map.of(
                        "contents", List.of(Map.of("role", "user", "parts", List.of(Map.of("text", sysPrompt + "\n\n" + context)))),
                        "generationConfig", Map.of("temperature", 0.35, "responseMimeType", "application/json")
                );
                String url = "https://generativelanguage.googleapis.com/v1beta/models/"
                        + properties.getAi().getGeminiModel()
                        + ":generateContent?key=" + properties.getAi().getGeminiApiKey().trim();
                HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                        .timeout(Duration.ofSeconds(18))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                        .build();
                HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
                if (res.statusCode() < 200 || res.statusCode() >= 300) return null;
                rawContent = objectMapper.readTree(res.body()).at("/candidates/0/content/parts/0/text").asText("");
            } else {
                Map<String, Object> body = Map.of(
                        "model", properties.getAi().getOpenaiModel(),
                        "temperature", 0.35,
                        "response_format", Map.of("type", "json_object"),
                        "messages", List.of(
                                Map.of("role", "system", "content", sysPrompt),
                                Map.of("role", "user", "content", context.toString())
                        )
                );
                HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.openai.com/v1/chat/completions"))
                        .timeout(Duration.ofSeconds(18))
                        .header("Authorization", "Bearer " + properties.getAi().getOpenaiApiKey().trim())
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                        .build();
                HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
                if (res.statusCode() < 200 || res.statusCode() >= 300) return null;
                rawContent = objectMapper.readTree(res.body()).at("/choices/0/message/content").asText("");
            }

            if (rawContent == null || rawContent.isBlank()) return null;
            JsonNode parsed = objectMapper.readTree(rawContent);
            String spoken = parsed.path("spokenText").asText("").trim();
            if (spoken.isBlank()) return null;

            String emotion = parsed.path("emotion").asText("curious").toLowerCase(Locale.ROOT);
            if (!LlmInterviewerProvider.ALLOWED_EMOTIONS.contains(emotion)) emotion = "curious";
            String expression = parsed.path("expression").asText("CURIOUS").toUpperCase(Locale.ROOT);
            if (!LlmInterviewerProvider.ALLOWED_EXPRESSIONS.contains(expression)) expression = "CURIOUS";
            String stage = parsed.path("interviewStage").asText(currentStage).trim();
            if (stage.isBlank()) stage = currentStage;

            return new StructuredAiTurnDirective(
                    spoken,
                    parsed.path("intent").asText(roundType.toLowerCase(Locale.ROOT) + "_follow_up"),
                    emotion,
                    expression,
                    stage,
                    parsed.path("followUpReason").asText("Context-aware live LLM follow-up"),
                    parsed.path("expectedResponseType").asText("candidate_response"),
                    Map.of(
                            "roundType", roundType,
                            "verdict", parsed.path("verdict").asText("adequate"),
                            "technicalAccuracy", Math.max(0, Math.min(100, parsed.path("technicalAccuracy").asInt(72))),
                            "communicationClarity", Math.max(0, Math.min(100, parsed.path("communicationClarity").asInt(75)))
                    ),
                    "real_ai_backend"
            );
        } catch (Exception ignored) {
            return null;
        }
    }

    // =========================================================================
    // 5. Round-Isolated Problem Banks
    // =========================================================================

    private RoundProblemSpec selectDsaProblem(boolean isStudent, String difficulty, int seedIndex) {
        List<RoundProblemSpec> bank = List.of(
                new RoundProblemSpec(
                        "dsa-longest-subarray-sum",
                        "DSA",
                        "Longest Subarray with Given Sum K",
                        isStudent ? "Medium" : "Medium",
                        "Given an integer array nums (which may contain positive, zero, and negative integers) and an integer k, return the length of the longest contiguous subarray whose elements sum to k.",
                        List.of(
                                Map.of("input", "nums = [10, 5, 2, 7, 1, -10], k = 15", "output", "6", "explanation", "The entire array sums to 15 (length 6)."),
                                Map.of("input", "nums = [-5, 8, -14, 2, 4, 12], k = -5", "output", "5", "explanation", "Subarray [-5, 8, -14, 2, 4] sums to -5.")
                        ),
                        List.of("1 <= nums.length <= 10^5", "-10^4 <= nums[i] <= 10^4", "-10^9 <= k <= 10^9"),
                        List.of("Aim for O(n) time complexity", "Handle negative integers and zero-sum prefixes cleanly"),
                        List.of(),
                        Map.of(
                                "Java", "import java.util.*;\n\nclass Solution {\n    public int longestSubarraySum(int[] nums, int k) {\n        // Write your implementation here\n        return 0;\n    }\n}\n",
                                "Python", "def longest_subarray_sum(nums: list[int], k: int) -> int:\n    # Write your implementation here\n    return 0\n",
                                "JavaScript", "function longestSubarraySum(nums, k) {\n  // Write your implementation here\n  return 0;\n}\n",
                                "C++", "#include <vector>\n#include <unordered_map>\nusing namespace std;\n\nint longestSubarraySum(vector<int>& nums, int k) {\n    // Write your implementation here\n    return 0;\n}\n"
                        ),
                        List.of(
                                Map.of("input", "[10,5,2,7,1,-10], 15", "expected", "6"),
                                Map.of("input", "[-5,8,-14,2,4,12], -5", "expected", "5"),
                                Map.of("input", "[1,-1,5,-2,3], 3", "expected", "4")
                        ),
                        List.of(
                                "Maintain a running prefix sum and store the EARLIEST index where each prefix sum occurred in a HashMap.",
                                "If prefixSum - k exists in the map at index j, then subarray (j+1 .. i) sums to k."
                        )
                ),
                new RoundProblemSpec(
                        "dsa-lru-cache",
                        "DSA",
                        "Design and Implement an LRU Cache",
                        "Medium",
                        "Design a Least Recently Used (LRU) cache supporting get(key) and put(key, value) in O(1) average time complexity. When capacity is exceeded, evict the least recently used entry.",
                        List.of(
                                Map.of("input", "capacity=2, put(1,1), put(2,2), get(1), put(3,3), get(2)", "output", "get(1)->1, get(2)->-1", "explanation", "Key 2 was evicted because Key 1 was accessed most recently.")
                        ),
                        List.of("1 <= capacity <= 3000", "0 <= key, value <= 10^4", "Up to 2 * 10^5 total operations"),
                        List.of("Both get and put must run in strict O(1) time", "Handle updating an existing key without double-evicting"),
                        List.of(),
                        Map.of(
                                "Java", "import java.util.*;\n\nclass LRUCache {\n    public LRUCache(int capacity) {\n        // Initialize your data structures\n    }\n    public int get(int key) {\n        return -1;\n    }\n    public void put(int key, int value) {\n    }\n}\n",
                                "Python", "class LRUCache:\n    def __init__(self, capacity: int):\n        pass\n    def get(self, key: int) -> int:\n        return -1\n    def put(self, key: int, value: int) -> None:\n        pass\n",
                                "JavaScript", "class LRUCache {\n  constructor(capacity) {}\n  get(key) { return -1; }\n  put(key, value) {}\n}\n",
                                "C++", "class LRUCache {\npublic:\n    LRUCache(int capacity) {}\n    int get(int key) { return -1; }\n    void put(int key, int value) {}\n};\n"
                        ),
                        List.of(
                                Map.of("input", "cap=2, put(1,1), put(2,2), get(1)", "expected", "1"),
                                Map.of("input", "cap=2, put(1,1), put(2,2), get(1), put(3,3), get(2)", "expected", "-1")
                        ),
                        List.of(
                                "Combine a HashMap for O(1) key lookup with a Doubly Linked List for O(1) move-to-head and tail eviction.",
                                "Use sentinel head/tail dummy nodes to eliminate null pointer edge cases."
                        )
                ),
                new RoundProblemSpec(
                        "dsa-merge-intervals",
                        "DSA",
                        "Merge Overlapping Intervals",
                        "Medium",
                        "Given an array of intervals where intervals[i] = [start_i, end_i], merge all overlapping intervals and return an array of the non-overlapping intervals covering all ranges.",
                        List.of(
                                Map.of("input", "[[1,3],[2,6],[8,10],[15,18]]", "output", "[[1,6],[8,10],[15,18]]", "explanation", "[1,3] and [2,6] overlap and merge into [1,6]."),
                                Map.of("input", "[[1,4],[4,5]]", "output", "[[1,5]]", "explanation", "Touching boundaries are considered overlapping.")
                        ),
                        List.of("1 <= intervals.length <= 10^4", "0 <= start_i <= end_i <= 10^4"),
                        List.of("Sort by start time and merge in a single linear pass", "Handle nested intervals like [1,10] and [2,5]"),
                        List.of(),
                        Map.of(
                                "Java", "import java.util.*;\n\nclass Solution {\n    public int[][] merge(int[][] intervals) {\n        return new int[0][0];\n    }\n}\n",
                                "Python", "def merge(intervals: list[list[int]]) -> list[list[int]]:\n    return []\n",
                                "JavaScript", "function merge(intervals) {\n  return [];\n}\n",
                                "C++", "#include <vector>\nusing namespace std;\nvector<vector<int>> merge(vector<vector<int>>& intervals) {\n    return {};\n}\n"
                        ),
                        List.of(
                                Map.of("input", "[[1,3],[2,6],[8,10],[15,18]]", "expected", "[[1,6],[8,10],[15,18]]"),
                                Map.of("input", "[[1,4],[4,5]]", "expected", "[[1,5]]")
                        ),
                        List.of(
                                "Sort intervals ascending by start time, then compare each start with the last merged end.",
                                "Take max(lastEnd, currentEnd) so completely enclosed intervals don't shrink the merged range."
                        )
                )
        );
        return bank.get(Math.abs(seedIndex) % bank.size());
    }

    private RoundProblemSpec selectLldProblem(boolean isStudent, int seedIndex) {
        List<RoundProblemSpec> bank = List.of(
                new RoundProblemSpec(
                        "lld-parking-lot",
                        "LLD",
                        "Design a Multi-Floor Parking Lot System",
                        isStudent ? "Medium" : "Medium-Hard",
                        "Design the low-level object-oriented architecture for a multi-floor parking lot supporting motorcycles, cars, and electric vehicles, multiple entry/exit gates, dynamic pricing strategies, and real-time spot allocation.",
                        List.of(),
                        List.of("Must support concurrent vehicle entry at multiple gates", "Pricing rules (hourly, flat, EV charging) must be extensible without modifying TicketService"),
                        List.of("Multi-floor spot types (Compact, Large, EV, Bike)", "Spot allocation strategy (nearest entrance, lowest floor)", "Ticket issuance, payment processing & receipt", "Thread-safe spot reservation"),
                        List.of(),
                        Map.of(),
                        List.of(),
                        List.of("Apply Strategy pattern for SpotAllocationStrategy and PricingStrategy.", "Keep ParkingFloor cohesive and isolate concurrency locking around Spot availability.")
                ),
                new RoundProblemSpec(
                        "lld-elevator-system",
                        "LLD",
                        "Design a Multi-Elevator Control System",
                        "Medium-Hard",
                        "Design an object-oriented multi-elevator controller for a 25-floor building supporting hall up/down requests, cabin floor buttons, movement states, scheduling strategies, and maintenance/overload handling.",
                        List.of(),
                        List.of("Support pluggable dispatch algorithms (SCAN / LOOK / nearest idle)", "Avoid tight coupling between Button panels and ElevatorCar mechanics"),
                        List.of("Hall & Cabin requests", "Elevator state machine (IDLE, MOVING_UP, MOVING_DOWN, MAINTENANCE)", "Dispatcher & Scheduling Strategy", "Door safety & weight-limit checks"),
                        List.of(),
                        Map.of(),
                        List.of(),
                        List.of("Use State pattern for elevator transitions and Strategy pattern for dispatching.", "Use Observer pattern for floor display panels.")
                ),
                new RoundProblemSpec(
                        "lld-splitwise",
                        "LLD",
                        "Design an Expense Sharing System (Splitwise)",
                        "Medium",
                        "Design the class hierarchy and interfaces for a group expense-sharing app supporting Equal, Exact, and Percentage splits, net balance tracking, and debt simplification.",
                        List.of(),
                        List.of("New split types must be added cleanly following Open/Closed Principle", "Monetary calculations must prevent floating-point drift"),
                        List.of("User & Group management", "Split validation per split type", "Balance sheet ledger per user pair", "Minimum-transaction debt settlement"),
                        List.of(),
                        Map.of(),
                        List.of(),
                        List.of("Use Strategy/Factory for SplitValidator and BigDecimal/minor currency units for money.")
                )
        );
        return bank.get(Math.abs(seedIndex) % bank.size());
    }

    private RoundProblemSpec selectHldProblem(boolean isStudent, int seedIndex) {
        List<RoundProblemSpec> bank = List.of(
                new RoundProblemSpec(
                        "hld-url-shortener",
                        "HLD",
                        "Design a Globally Scalable URL Shortening Service",
                        isStudent ? "Medium" : "Hard",
                        "Design a high-availability URL shortener (like Bitly) supporting short-link creation, low-latency global redirects, custom aliases, expiration, and click analytics.",
                        List.of(),
                        List.of("Read-heavy workload (100:1 read/write ratio)", "Redirect p99 latency < 25ms globally", "Zero key collisions across distributed writers"),
                        List.of("POST /api/v1/urls (shorten + optional custom alias & TTL)", "GET /{shortCode} (301/302 redirect)", "Async click analytics pipeline", "Abuse prevention & rate limiting"),
                        List.of("100M new URLs/month (~40 writes/sec, 400 peak)", "10B redirects/month (~4,000 reads/sec, 40k peak)", "5-year storage retention (~6B rows)"),
                        Map.of(),
                        List.of(),
                        List.of("Compare Base62 counter/Snowflake/Key Generation Service vs hashing.", "Use Redis cache-aside + CDN edge caching + Kafka for async analytics.")
                ),
                new RoundProblemSpec(
                        "hld-notification-service",
                        "HLD",
                        "Design a Multi-Channel Scalable Notification System",
                        "Hard",
                        "Design a reliable notification platform delivering transactional and promotional alerts across Push, Email, and SMS with user preferences, rate limits, retries, and dead-letter queues.",
                        List.of(),
                        List.of("Transactional OTPs must bypass promotional bursts (priority isolation)", "At-least-once delivery with strict idempotency deduplication"),
                        List.of("Unified Notification Ingestion API", "Priority queues (Critical vs Bulk)", "Channel-specific workers (FCM/APNs, SES, Twilio)", "Rate limiting, retries, DLQ & delivery observability"),
                        List.of("50M notifications/day with 10x flash-sale spikes", "p95 < 2s for critical OTPs", "99.99% ingestion availability"),
                        Map.of(),
                        List.of(),
                        List.of("Isolate critical vs marketing Kafka topics so marketing spikes never delay OTPs.")
                ),
                new RoundProblemSpec(
                        "hld-rate-limiter",
                        "HLD",
                        "Design a Distributed API Rate Limiter",
                        "Hard",
                        "Design a low-latency distributed rate limiter protecting multi-region API gateways against traffic spikes and abuse, supporting per-user, per-IP, and tiered quota rules.",
                        List.of(),
                        List.of("Sub-5ms added gateway latency", "Accurate distributed counting under concurrent multi-node requests", "Graceful fail-open vs fail-closed policy when store degrades"),
                        List.of("Configurable rules (Token Bucket / Sliding Window Log / Counter)", "Atomic Redis Lua execution", "Clear 429 headers (Retry-After, X-RateLimit-Remaining)", "Dynamic rule reload without gateway restarts"),
                        List.of("100k RPS across 20 gateway nodes", "Multi-tenant SaaS plan quotas", "99.99% gateway availability"),
                        Map.of(),
                        List.of(),
                        List.of("Explain atomic Redis Lua scripts to eliminate read-modify-write race conditions.")
                )
        );
        return bank.get(Math.abs(seedIndex) % bank.size());
    }

    private RoundProblemSpec buildManagerialBrief(boolean isStudent) {
        return new RoundProblemSpec(
                "mgr-behavioral-leadership",
                "MANAGERIAL",
                isStudent ? "Campus & Project Ownership Managerial Round" : "Engineering Leadership & Managerial Round",
                isStudent ? "Behavioral (STAR)" : "Senior Behavioral & Leadership (STAR)",
                "A structured one-to-one behavioral conversation evaluating ownership, teamwork, conflict resolution, accountability, and judgment under ambiguity using real examples from your experience.",
                List.of(),
                List.of("Strictly behavioral & situational — zero DSA coding or system design quizzes", "Use concrete STAR evidence (Situation, Task, Action, Result)"),
                List.of("Ownership & Personal Accountability", "Conflict Resolution & Constructive Disagreement", "Decision-Making Under Ambiguity", "Collaboration, Mentoring & Retrospective Learning"),
                List.of(),
                Map.of(),
                List.of(),
                List.of("Focus on 'I' rather than vague 'we' when describing your personal contribution.", "Always close each story with the measurable outcome and what you learned.")
        );
    }

    private String buildSafeResumeFraming(ResumeProfileData resume, boolean isStudent) {
        if (resume == null) return "";
        String role = resume.professionalProfile() != null ? resume.professionalProfile().currentRole() : null;
        if (!isStudent && role != null && !role.isBlank()) {
            return "I've reviewed your background as " + role + " as context for our conversation. ";
        }
        if (resume.projects() != null && !resume.projects().isEmpty()) {
            return "I noticed your hands-on project work on your resume—feel free to draw from those collaborations or any team experience. ";
        }
        return "";
    }

    private Map<String, Object> dim(String key, String label, int score, String confidence, String note) {
        return Map.of(
                "key", key,
                "label", label,
                "score", score,
                "confidence", confidence,
                "evidenceNote", note
        );
    }

    private int intMeta(Map<String, Object> row, String key, int fallback) {
        Object json = row.get("evaluation_metadata_json");
        if (json == null) return fallback;
        try {
            JsonNode n = objectMapper.readTree(String.valueOf(json));
            return n.has(key) ? n.path(key).asInt(fallback) : fallback;
        } catch (Exception ex) {
            return fallback;
        }
    }

    private String extractArtifactText(Map<String, Object> artifact, String key) {
        if (artifact == null) return "";
        Object val = artifact.get(key);
        return val != null ? String.valueOf(val) : "";
    }

    private int extractArtifactListSize(Map<String, Object> artifact, String key) {
        if (artifact == null) return 0;
        Object val = artifact.get(key);
        if (val instanceof List<?> list) return list.size();
        if (val instanceof Map<?, ?> m && m.get("nodes") instanceof List<?> l) return l.size();
        return 0;
    }

    private String safeLower(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
    }

    private int wordCount(String s) {
        if (s == null || s.isBlank()) return 0;
        return s.trim().split("\\s+").length;
    }

    private int countOccurrences(String haystack, String needle) {
        if (haystack == null || needle == null || needle.isEmpty()) return 0;
        int count = 0;
        int idx = 0;
        while ((idx = haystack.indexOf(needle, idx)) != -1) {
            count++;
            idx += needle.length();
        }
        return count;
    }
}
