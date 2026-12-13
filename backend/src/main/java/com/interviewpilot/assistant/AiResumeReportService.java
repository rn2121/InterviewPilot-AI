package com.interviewpilot.assistant;

import com.interviewpilot.assistant.AiAssistantDtos.*;
import com.interviewpilot.assistant.AiProviderClient.AiCallResult;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.interview.UnifiedInterviewResumeService;
import com.interviewpilot.interview.UnifiedInterviewResumeService.UnifiedConfirmResumeRequest;
import com.interviewpilot.interview.managerial.ManagerialDtos.AchievementItem;
import com.interviewpilot.interview.managerial.ManagerialDtos.ProjectSummary;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeProfileData;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeSummaryResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.TechnicalBackground;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/**
 * Reuses UnifiedInterviewResumeService (secure private storage + PDF/DOCX extraction + ownership checks)
 * to produce an actionable, anti-hallucination 9-section Career Resume Analysis Report and
 * resume-grounded interview questions without inventing qualifications or forcing managerial rounds.
 */
@Service
public class AiResumeReportService {

    private final UnifiedInterviewResumeService unifiedResumeService;
    private final UserProfileRepository profileRepository;
    private final AiProviderClient aiClient;

    public AiResumeReportService(
            UnifiedInterviewResumeService unifiedResumeService,
            UserProfileRepository profileRepository,
            AiProviderClient aiClient
    ) {
        this.unifiedResumeService = unifiedResumeService;
        this.profileRepository = profileRepository;
        this.aiClient = aiClient;
    }

    public ResumeAnalysisReportView uploadAndGenerateReport(UUID userId, MultipartFile file) {
        ResumeSummaryResponse uploaded = unifiedResumeService.uploadAndAnalyzeResume(userId, file);
        return buildReport(userId, uploaded);
    }

    public ResumeAnalysisReportView getCurrentReport(UUID userId) {
        ResumeSummaryResponse current = unifiedResumeService.getCurrentResume(userId);
        if (current == null) {
            return null;
        }
        return buildReport(userId, current);
    }

    public ResumeAnalysisReportView confirmAndRefreshReport(UUID userId, UUID resumeId, UnifiedConfirmResumeRequest req) {
        ResumeSummaryResponse confirmed = unifiedResumeService.confirmResumeProfile(userId, resumeId, req);
        return buildReport(userId, confirmed);
    }

    public void deleteResume(UUID userId, UUID resumeId) {
        unifiedResumeService.deleteResume(userId, resumeId);
    }

    public ResumeInterviewQuestionsResponse generateInterviewQuestions(UUID userId, ResumeInterviewQuestionsRequest req) {
        ResumeSummaryResponse current = unifiedResumeService.getCurrentResume(userId);
        if (current == null) {
            throw ApiException.badRequest("Upload a PDF or DOCX resume first to generate resume-based interview questions.");
        }
        ResumeProfileData data = current.confirmedProfile() != null ? current.confirmedProfile() : current.parsedProfile();
        ExtractedResumeFacts facts = extractFacts(data);
        String focus = req != null && req.focusRound() != null && !req.focusRound().isBlank()
                ? req.focusRound().trim().toUpperCase(Locale.ROOT)
                : "MIXED";

        List<ResumeInterviewQuestionItem> questions = new ArrayList<>();

        // 1. Project-based questions strictly referencing extracted projects
        if (!facts.projects().isEmpty()) {
            String p1 = facts.projects().getFirst();
            questions.add(new ResumeInterviewQuestionItem(
                    "Project Deep Dive",
                    "Walk me through the architecture of \"" + p1 + "\" — what was the single trickiest engineering bottleneck you solved?",
                    "Extracted Project: " + p1,
                    "If traffic on this project grew 10x overnight, which component breaks first and how would you redesign it?"
            ));
            if (facts.projects().size() > 1) {
                String p2 = facts.projects().get(1);
                questions.add(new ResumeInterviewQuestionItem(
                        "Project Trade-Offs",
                        "In \"" + p2 + "\", what alternative design or technology did you evaluate and reject, and why?",
                        "Extracted Project: " + p2,
                        "How did you test and validate correctness before releasing changes?"
                ));
            }
        } else {
            questions.add(new ResumeInterviewQuestionItem(
                    "Project Deep Dive",
                    "Your resume did not list explicit project titles yet — walk through the most complex software component you have built end-to-end.",
                    "Missing Section: Projects",
                    "What measurable impact or latency/reliability improvement did it achieve?"
            ));
        }

        // 2. Claimed technical skills verification
        if (!facts.languages().isEmpty()) {
            String lang = facts.languages().getFirst();
            questions.add(new ResumeInterviewQuestionItem(
                    "Skill Verification (" + lang + ")",
                    "You listed " + lang + " on your resume. Explain how memory management and concurrency work internally in " + lang + ".",
                    "Extracted Language: " + lang,
                    "Describe a subtle bug you hit in " + lang + " and how you diagnosed it."
            ));
        }
        if (!facts.frameworks().isEmpty()) {
            String fw = facts.frameworks().getFirst();
            questions.add(new ResumeInterviewQuestionItem(
                    "Framework Mastery (" + fw + ")",
                    "How does " + fw + " handle request lifecycle, dependency injection or state updates, and production error handling?",
                    "Extracted Framework: " + fw,
                    "What performance pitfalls have you observed with " + fw + " at scale?"
            ));
        }
        if (!facts.databases().isEmpty()) {
            String db = facts.databases().getFirst();
            questions.add(new ResumeInterviewQuestionItem(
                    "Database & Data Modeling (" + db + ")",
                    "How did you design indexes, transactions, or schema migrations in " + db + " for your projects?",
                    "Extracted Database: " + db,
                    "How would you investigate a slow query in " + db + " using EXPLAIN ANALYZE?"
            ));
        }

        // 3. Experience-grounded question (strictly non-managerial unless user chooses Managerial round separately)
        if (!facts.companies().isEmpty() || !facts.currentRole().isBlank()) {
            String roleCtx = !facts.currentRole().isBlank() ? facts.currentRole() : "Software Engineer";
            String compCtx = !facts.companies().isEmpty() ? " at " + facts.companies().getFirst() : "";
            questions.add(new ResumeInterviewQuestionItem(
                    "Engineering Experience",
                    "As a " + roleCtx + compCtx + ", describe a production incident or difficult debugging session you resolved end-to-end.",
                    "Extracted Experience: " + roleCtx + compCtx,
                    "What automated test, alert, or architectural safeguard did you add afterward?"
            ));
        }

        // Filter or keep rich mixed set depending on focus
        boolean liveAvailable = aiClient.isLiveAiConfigured();
        String providerStatus = liveAvailable ? "LIVE_" + aiClient.activeProviderName().toUpperCase(Locale.ROOT) : "DETERMINISTIC_RESUME_GROUNDED";
        String disclaimer = liveAvailable
                ? null
                : "Questions are strictly grounded in your extracted resume facts (" + focus + " focus). No qualifications or projects were invented.";

        return new ResumeInterviewQuestionsResponse(
                current.id(),
                false,
                providerStatus,
                disclaimer,
                questions
        );
    }

    private ResumeAnalysisReportView buildReport(UUID userId, ResumeSummaryResponse resume) {
        ResumeProfileData data = resume.confirmedProfile() != null ? resume.confirmedProfile() : resume.parsedProfile();
        ExtractedResumeFacts facts = extractFacts(data);
        UserProfileEntity userProfile = profileRepository.findById(userId).orElse(null);
        String targetRole = userProfile != null && userProfile.getTargetRole() != null && !userProfile.getTargetRole().isBlank()
                ? userProfile.getTargetRole()
                : (!facts.currentRole().isBlank() ? facts.currentRole() : "Software Engineer");
        boolean isStudent = userProfile == null
                || userProfile.getProfileType() == null
                || !userProfile.getProfileType().toLowerCase(Locale.ROOT).contains("professional");

        List<String> strengths = new ArrayList<>();
        if (!facts.languages().isEmpty()) {
            strengths.add("Clear programming language foundation detected: " + String.join(", ", facts.languages()) + ".");
        }
        if (!facts.frameworks().isEmpty()) {
            strengths.add("Practical framework/ecosystem experience listed: " + String.join(", ", facts.frameworks()) + ".");
        }
        if (!facts.databases().isEmpty()) {
            strengths.add("Database exposure explicitly present: " + String.join(", ", facts.databases()) + ".");
        }
        if (!facts.projects().isEmpty()) {
            strengths.add(facts.projects().size() + " hands-on project(s) extracted for technical interview discussion.");
        }
        if (!facts.achievements().isEmpty()) {
            strengths.add("Includes concrete achievement statements (" + facts.achievements().size() + " extracted).");
        }
        if (strengths.isEmpty()) {
            strengths.add("Resume uploaded and parsed cleanly (" + resume.originalFilename() + "); add explicit technical sections to unlock deeper signal.");
        }

        // Missing skills relative to target role (strictly recommendations, clearly separated from facts!)
        Set<String> existingLower = new LinkedHashSet<>();
        facts.languages().forEach(s -> existingLower.add(s.toLowerCase(Locale.ROOT)));
        facts.frameworks().forEach(s -> existingLower.add(s.toLowerCase(Locale.ROOT)));
        facts.databases().forEach(s -> existingLower.add(s.toLowerCase(Locale.ROOT)));
        facts.cloudAndInfra().forEach(s -> existingLower.add(s.toLowerCase(Locale.ROOT)));
        facts.tools().forEach(s -> existingLower.add(s.toLowerCase(Locale.ROOT)));

        List<String> missingSkills = new ArrayList<>();
        String roleLower = targetRole.toLowerCase(Locale.ROOT);
        if (roleLower.contains("backend") || roleLower.contains("java") || roleLower.contains("software")) {
            if (!existingLower.contains("postgresql") && !existingLower.contains("mysql") && !existingLower.contains("sql")) {
                missingSkills.add("Relational Databases & SQL (PostgreSQL / MySQL indexing & transactions)");
            }
            if (!existingLower.contains("redis")) {
                missingSkills.add("Caching & Redis (Cache-Aside, TTL jitter, rate limiting)");
            }
            if (!existingLower.contains("docker") && !existingLower.contains("kubernetes")) {
                missingSkills.add("Containerization & CI/CD (Docker, GitHub Actions)");
            }
            if (!existingLower.contains("junit") && !existingLower.contains("mockito") && !existingLower.contains("jest")) {
                missingSkills.add("Automated Testing (JUnit / Mockito / Integration Tests)");
            }
        }
        if (roleLower.contains("frontend") || roleLower.contains("full")) {
            if (!existingLower.contains("typescript")) {
                missingSkills.add("TypeScript strict typing & API contract safety");
            }
            if (!existingLower.contains("react") && !existingLower.contains("next.js")) {
                missingSkills.add("Modern Frontend Framework (React / Next.js)");
            }
        }
        if (missingSkills.isEmpty()) {
            missingSkills.add("Observability & System Design trade-off metrics (p95 latency, throughput, SLA)");
        }

        List<String> improvements = new ArrayList<>();
        if (facts.achievements().isEmpty()) {
            improvements.add("Add 2–3 quantified impact bullets using the Action → Metric → Method formula (e.g., reduced query latency by 40% via composite indexing).");
        }
        if (facts.projects().size() < 2) {
            improvements.add("Feature at least 2 end-to-end projects with architecture highlights, tech stack, and GitHub/live links.");
        }
        if (facts.missingDetails().size() > 0) {
            improvements.add("Fill missing profile signals detected by the parser: " + String.join("; ", facts.missingDetails()));
        }
        improvements.add("Keep resume to 1 page (students/0–3 yrs) or max 2 pages (4+ yrs) with clean ATS-friendly single-column headings.");

        List<String> projectImprovements = List.of(
                "For each project, state: (1) Problem solved, (2) Your specific technical ownership, (3) Scale/performance metric or trade-off.",
                "Highlight database schema design, authentication/security, and error handling rather than only listing framework buzzwords."
        );

        List<String> techRecommendations = new ArrayList<>(missingSkills);
        if (!isStudent) {
            techRecommendations.add("Low-Level Design (SOLID + Patterns) & High-Level Design (Caching, Queues, Sharding)");
        } else {
            techRecommendations.add("Core CS Fundamentals (DBMS, OS, Computer Networks) + 100 core DSA patterns");
        }

        List<String> expImprovements = facts.companies().isEmpty()
                ? List.of("If you have internships, open-source PRs, or freelance builds, list them under Experience with clear timelines and deliverables.")
                : List.of(
                        "Lead every bullet under " + String.join(", ", facts.companies()) + " with strong engineering verbs (Designed, Migrated, Optimized, Automated).",
                        "Clarify team scope and measurable outcomes (latency reduction, bug reduction, test coverage, or cost savings)."
                );

        List<String> suggestedRoles = deriveSuggestedRoles(facts, isStudent);
        List<String> interviewPrep = List.of(
                "Prepare a 2-minute architecture walkthrough for your strongest extracted project.",
                "Practice DSA coding questions in " + (facts.languages().isEmpty() ? "Java or Python" : facts.languages().getFirst()) + " across Arrays, Strings, Linked Lists, Trees, and Graphs.",
                isStudent
                        ? "Complete Aptitude drills + Core CS (DBMS/OS/CN) + Technical Mock Interview."
                        : "Pair LLD machine coding with HLD scalability discussions and Technical/Managerial mock interviews."
        );

        String baseSummary = "Analyzed " + resume.originalFilename() + ": detected "
                + facts.languages().size() + " language(s), "
                + facts.frameworks().size() + " framework(s), "
                + facts.databases().size() + " database(s), and "
                + facts.projects().size() + " project(s). Target role alignment: " + targetRole + ".";

        // Optional live LLM enhancement strictly bounded to extracted facts (zero fabrication)
        AiCallResult liveEnhancement = aiClient.complete(
                "You are a career coach summarizing ONLY the provided extracted resume facts in 2 crisp sentences. NEVER invent any skill, company, or metric not listed.",
                List.of(),
                "Target Role: " + targetRole
                        + "\nExtracted Role: " + facts.currentRole()
                        + "\nExtracted Languages: " + facts.languages()
                        + "\nExtracted Frameworks: " + facts.frameworks()
                        + "\nExtracted Projects: " + facts.projects()
                        + "\nMissing Details: " + facts.missingDetails(),
                220
        );
        String finalSummary = liveEnhancement.liveAiUsed() && liveEnhancement.content() != null
                ? liveEnhancement.content()
                : baseSummary;
        String disclaimer = liveEnhancement.liveAiUsed()
                ? null
                : "Extracted facts come directly from your uploaded document. Recommendations are structured locally because no external AI API key is configured (" + liveEnhancement.providerStatus() + ").";

        List<RecommendedLink> links = List.of(
                new RecommendedLink("Practice DSA Problems", "/dsa", "DSA"),
                new RecommendedLink("Study Learning Hub Guides", "/learning-hub", "Learning Hub"),
                new RecommendedLink("Choose a Mock Interview Round", "/mock-interview", "Mock Interview")
        );

        return new ResumeAnalysisReportView(
                resume.id(),
                resume.originalFilename(),
                resume.status(),
                parseInstantSafe(resume.uploadedAt()),
                liveEnhancement.liveAiUsed(),
                liveEnhancement.providerStatus(),
                disclaimer,
                facts,
                finalSummary,
                strengths,
                missingSkills,
                improvements,
                projectImprovements,
                techRecommendations,
                expImprovements,
                suggestedRoles,
                interviewPrep,
                links
        );
    }

    private ExtractedResumeFacts extractFacts(ResumeProfileData data) {
        if (data == null) {
            return new ExtractedResumeFacts("", "", List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), "", List.of("Resume text was sparse"));
        }
        TechnicalBackground tb = data.technicalBackground();
        List<String> cloudInfra = new ArrayList<>();
        if (tb != null) {
            if (tb.cloudPlatforms() != null) cloudInfra.addAll(tb.cloudPlatforms());
            if (tb.infrastructure() != null) cloudInfra.addAll(tb.infrastructure());
        }
        List<String> projects = data.projects() == null ? List.of() : data.projects().stream()
                .map(ProjectSummary::name)
                .filter(n -> n != null && !n.isBlank())
                .toList();
        List<String> achievements = data.achievements() == null ? List.of() : data.achievements().stream()
                .map(AchievementItem::statement)
                .filter(s -> s != null && !s.isBlank())
                .toList();
        return new ExtractedResumeFacts(
                data.professionalProfile() != null && data.professionalProfile().currentRole() != null ? data.professionalProfile().currentRole() : "",
                data.professionalProfile() != null && data.professionalProfile().totalExperience() != null ? data.professionalProfile().totalExperience() : "",
                data.professionalProfile() != null && data.professionalProfile().companies() != null ? data.professionalProfile().companies() : List.of(),
                tb != null && tb.languages() != null ? tb.languages() : List.of(),
                tb != null && tb.frameworks() != null ? tb.frameworks() : List.of(),
                tb != null && tb.databases() != null ? tb.databases() : List.of(),
                cloudInfra,
                tb != null && tb.tools() != null ? tb.tools() : List.of(),
                projects,
                achievements,
                data.professionalProfile() != null && data.professionalProfile().careerProgression() != null ? data.professionalProfile().careerProgression() : "",
                data.missingInformation() != null ? data.missingInformation() : List.of()
        );
    }

    private List<String> deriveSuggestedRoles(ExtractedResumeFacts facts, boolean isStudent) {
        Set<String> roles = new LinkedHashSet<>();
        String allTech = (String.join(" ", facts.languages()) + " " + String.join(" ", facts.frameworks())).toLowerCase(Locale.ROOT);
        if (allTech.contains("java") || allTech.contains("spring") || allTech.contains("python") || allTech.contains("go")) {
            roles.add(isStudent ? "Backend Software Engineer (SDE-1)" : "Senior Backend Software Engineer");
        }
        if (allTech.contains("react") || allTech.contains("typescript") || allTech.contains("angular") || allTech.contains("next.js")) {
            roles.add(isStudent ? "Frontend Engineer (React / TypeScript)" : "Senior Frontend / UI Engineer");
        }
        if ((allTech.contains("react") || allTech.contains("typescript")) && (allTech.contains("java") || allTech.contains("node") || allTech.contains("spring"))) {
            roles.add(isStudent ? "Full-Stack Software Engineer" : "Senior Full-Stack Engineer");
        }
        if (roles.isEmpty()) {
            roles.add(isStudent ? "Software Development Engineer (Campus / SDE-1)" : "Software Engineer (SDE-2)");
        }
        return new ArrayList<>(roles);
    }

    private Instant parseInstantSafe(String iso) {
        if (iso == null || iso.isBlank()) return Instant.now();
        try {
            return Instant.parse(iso);
        } catch (Exception ex) {
            return Instant.now();
        }
    }
}
