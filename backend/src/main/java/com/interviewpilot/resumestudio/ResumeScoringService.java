package com.interviewpilot.resumestudio;

import com.interviewpilot.resumestudio.ResumeStudioDtos.*;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * Explainable ATS Compatibility & Resume Quality Scoring Engine.
 *
 * Transparency Guarantee:
 * - Scores 0..100 strictly from an explicit 8-criterion rubric totaling 100 points.
 * - Explains every criterion's score and improvement lever.
 * - Explicitly notes that ATS scoring measures structural/parsing/relevance readiness
 *   and never guarantees hiring outcomes or identical scoring across all ATS vendors.
 * - Clearly distinguishes verified skills already on the resume from suggested keywords
 *   the user must verify before adding (never recommends fabricating skills).
 */
@Service
public class ResumeScoringService {

    public static final String METHODOLOGY_NOTE =
            "ATS Compatibility Score (0–100) is calculated transparently across 8 weighted criteria: "
                    + "Contact & Header Completeness (12), Core Section Coverage (16), Heading & Structure Consistency (12), "
                    + "Formatting & Text Extractability (14), Bullet & Action-Verb Quality (16), Role Keyword Alignment (14), "
                    + "Readability & Conciseness (8), and Date/Timeline Formatting (8). "
                    + "Note: Different companies use different ATS platforms and recruiter rubrics; this score highlights "
                    + "parsing and quality signals rather than guaranteeing ATS acceptance or interview shortlisting.";

    private static final Set<String> STRONG_ACTION_VERBS = Set.of(
            "architected", "automated", "built", "configured", "created", "debugged", "delivered",
            "deployed", "designed", "developed", "engineered", "enhanced", "implemented", "improved",
            "integrated", "launched", "led", "migrated", "optimized", "orchestrated", "reduced",
            "refactored", "scaled", "secured", "shipped", "streamlined", "tested", "validated"
    );

    private static final List<String> WEAK_PHRASES = List.of(
            "responsible for", "worked on", "helped with", "assisted in", "duties included",
            "tasked with", "team player", "hardworking", "self-motivated", "go-getter"
    );

    private static final Map<String, List<String>> ROLE_EXPECTED_KEYWORDS = Map.of(
            "java backend", List.of("Java", "Spring Boot", "REST API", "PostgreSQL", "MySQL", "Hibernate", "JPA", "Microservices", "Redis", "Docker", "JUnit", "Git"),
            "backend", List.of("REST API", "SQL", "PostgreSQL", "Redis", "Microservices", "Docker", "System Design", "Authentication", "Caching", "Testing", "Git"),
            "full stack", List.of("React", "TypeScript", "JavaScript", "Node.js", "REST API", "SQL", "PostgreSQL", "HTML", "CSS", "Docker", "Git", "Testing"),
            "frontend", List.of("React", "TypeScript", "JavaScript", "HTML", "CSS", "Tailwind CSS", "State Management", "Accessibility", "Performance", "REST API", "Jest", "Git"),
            "data engineer", List.of("Python", "SQL", "Apache Spark", "Airflow", "ETL", "PostgreSQL", "BigQuery", "Kafka", "Data Modeling", "Docker", "Cloud", "Git"),
            "devops", List.of("Docker", "Kubernetes", "CI/CD", "Terraform", "Linux", "AWS", "Monitoring", "GitHub Actions", "Networking", "Security", "Scripting"),
            "software engineer", List.of("Data Structures", "Algorithms", "Java", "Python", "SQL", "REST API", "Git", "Testing", "System Design", "Docker")
    );

    private static final Pattern METRIC_PATTERN = Pattern.compile("\\b\\d+(?:\\.\\d+)?\\s*(?:%|ms|s|x|k|m|b|users|requests|rps|qps|hrs|hours|days|projects|apis)\\b", Pattern.CASE_INSENSITIVE);

    public record DeterministicAuditResult(
            int atsScore,
            List<AtsCriterionScore> atsBreakdown,
            List<SectionScoreItem> sectionScores,
            List<String> strengths,
            List<String> criticalIssues,
            List<String> improvementOpportunities,
            KeywordAnalysisView keywordAnalysis,
            List<String> formattingIssues,
            List<String> recommendedNextSteps,
            List<SuggestionDraft> suggestionDrafts,
            String executiveSummary
    ) {}

    public record SuggestionDraft(
            String sectionKey,
            String sectionLabel,
            String priority,
            String currentContent,
            List<String> detectedIssues,
            String explanation,
            String suggestedImprovement,
            String suggestedReplacement
    ) {}

    public DeterministicAuditResult audit(
            ResumeStructuredData data,
            String targetRole,
            String experienceMode,
            String templateId,
            String rawExtractedText,
            List<String> parsingWarnings
    ) {
        ResumeStructuredData safe = data != null ? data : ResumeStructuredData.empty();
        PersonalInfo pi = safe.personalInfo() != null ? safe.personalInfo() : PersonalInfo.empty();
        boolean isFresher = "FRESHER".equalsIgnoreCase(experienceMode);
        String fullText = flattenResumeText(safe);
        String lowerFull = fullText.toLowerCase(Locale.ROOT);

        List<String> strengths = new ArrayList<>();
        List<String> criticalIssues = new ArrayList<>();
        List<String> improvements = new ArrayList<>();
        List<String> formattingIssues = new ArrayList<>();
        List<String> nextSteps = new ArrayList<>();
        List<SuggestionDraft> drafts = new ArrayList<>();

        // ---------------------------------------------------------------------
        // 1. Contact & Header Completeness (max 12)
        // ---------------------------------------------------------------------
        int contactScore = 0;
        List<String> missingContact = new ArrayList<>();
        if (nonBlank(pi.fullName())) contactScore += 3; else missingContact.add("Full Name");
        if (nonBlank(pi.email())) contactScore += 3; else missingContact.add("Email");
        if (nonBlank(pi.phone())) contactScore += 2; else missingContact.add("Phone");
        if (nonBlank(pi.location())) contactScore += 1;
        if (nonBlank(pi.linkedin())) contactScore += 2; else missingContact.add("LinkedIn");
        if (nonBlank(pi.github()) || nonBlank(pi.portfolio())) contactScore += 1;

        if (missingContact.contains("Full Name") || missingContact.contains("Email")) {
            criticalIssues.add("Header is missing essential contact fields: " + String.join(", ", missingContact) + ".");
        } else if (contactScore >= 10) {
            strengths.add("Complete, recruiter-ready contact header with name, email, phone, and professional links.");
        }

        // ---------------------------------------------------------------------
        // 2. Core Section Coverage (max 16)
        // ---------------------------------------------------------------------
        int coverageScore = 0;
        boolean hasSummary = nonBlank(safe.professionalSummary());
        boolean hasExp = safe.workExperience() != null && !safe.workExperience().isEmpty();
        boolean hasEdu = safe.education() != null && !safe.education().isEmpty();
        boolean hasSkills = safe.technicalSkills() != null && !safe.technicalSkills().isEmpty();
        boolean hasProjects = safe.projects() != null && !safe.projects().isEmpty();

        if (hasSummary) coverageScore += 3;
        if (hasEdu) coverageScore += 4;
        if (hasSkills) coverageScore += 4;
        if (isFresher) {
            if (hasProjects) coverageScore += 4;
            if (hasExp || (safe.achievements() != null && !safe.achievements().isEmpty())
                    || (safe.certifications() != null && !safe.certifications().isEmpty())) {
                coverageScore += 1;
            }
        } else {
            if (hasExp) coverageScore += 4;
            if (hasProjects || (safe.achievements() != null && !safe.achievements().isEmpty())) {
                coverageScore += 1;
            }
        }
        if (!hasSummary) {
            improvements.add("Add a concise 2–3 line Professional Summary tailored to your target role (" + safeRole(targetRole) + ").");
            drafts.add(new SuggestionDraft(
                    "summary",
                    "Professional Summary",
                    "MEDIUM",
                    "",
                    List.of("Missing professional summary section"),
                    "A short summary helps recruiters and hiring managers understand your focus area and strongest verified skills within 5 seconds.",
                    "Write a 2–3 line factual summary stating your education/experience background, primary stack, and target role.",
                    buildSummarySuggestion(safe, targetRole, isFresher)
            ));
        }
        if (!hasEdu) {
            criticalIssues.add("Education section is empty. Add your degree, institution, and graduation timeline.");
        }
        if (!hasSkills) {
            criticalIssues.add("Technical Skills section is empty. Group your verified languages, frameworks, and tools.");
        }
        if (isFresher && !hasProjects) {
            criticalIssues.add("Projects section is empty. For college freshers, 2–3 well-explained projects are the highest-signal part of the resume.");
        }
        if (!isFresher && !hasExp) {
            criticalIssues.add("Work Experience section is empty for an Experienced profile.");
        }

        // ---------------------------------------------------------------------
        // 3. Heading & Structure Consistency (max 12)
        // ---------------------------------------------------------------------
        int structureScore = 12;
        if (parsingWarnings != null && !parsingWarnings.isEmpty()) {
            structureScore = Math.max(5, 12 - parsingWarnings.size() * 2);
            formattingIssues.addAll(parsingWarnings);
        }
        if ("minimal-executive".equals(templateId)) {
            structureScore = Math.max(4, structureScore - 2);
            formattingIssues.add("Selected template uses a two-column sidebar layout. For strict ATS portals, consider Classic ATS or Software Engineer template.");
        }

        // ---------------------------------------------------------------------
        // 4. Formatting & ATS Extractability (max 14)
        // ---------------------------------------------------------------------
        int formattingScore = 14;
        int totalWords = countWords(fullText);
        if (totalWords < 100) {
            formattingScore -= 5;
            criticalIssues.add("Resume content is very sparse (" + totalWords + " words). Expand project and experience bullets with concrete technical details.");
        } else if (totalWords > 950 && isFresher) {
            formattingScore -= 3;
            formattingIssues.add("Resume length (" + totalWords + " words) may overflow a single page for a fresher profile. Aim for 350–600 concise words.");
        } else if (totalWords > 1300) {
            formattingScore -= 3;
            formattingIssues.add("Resume content (" + totalWords + " words) is quite dense. Tighten older bullets to keep the document scannable within 1–2 pages.");
        } else {
            strengths.add("Balanced resume length (" + totalWords + " words) suited for rapid recruiter scanning.");
        }
        if (rawExtractedText != null && !rawExtractedText.isBlank() && rawExtractedText.length() < 150) {
            formattingScore -= 4;
            formattingIssues.add("Low extracted text yield from uploaded file — verify that no key sections were embedded as images or text boxes.");
        }
        formattingScore = Math.max(2, formattingScore);

        // ---------------------------------------------------------------------
        // 5. Bullet & Action-Verb Impact Quality (max 16)
        // ---------------------------------------------------------------------
        List<String> allBullets = collectAllBullets(safe);
        Set<String> strongVerbsUsed = new LinkedHashSet<>();
        Set<String> weakPhrasesFound = new LinkedHashSet<>();
        int bulletsWithStrongVerb = 0;
        int bulletsWithMetric = 0;
        int vagueBullets = 0;

        for (String b : allBullets) {
            String bl = b.trim();
            String blLower = bl.toLowerCase(Locale.ROOT);
            String firstWord = blLower.split("\\s+")[0].replaceAll("[^a-z]", "");
            if (STRONG_ACTION_VERBS.contains(firstWord)) {
                strongVerbsUsed.add(capitalize(firstWord));
                bulletsWithStrongVerb++;
            }
            for (String wp : WEAK_PHRASES) {
                if (blLower.contains(wp)) {
                    weakPhrasesFound.add(wp);
                }
            }
            if (METRIC_PATTERN.matcher(bl).find()) {
                bulletsWithMetric++;
            }
            if (countWords(bl) < 6) {
                vagueBullets++;
            }
        }

        int bulletScore;
        if (allBullets.isEmpty()) {
            bulletScore = 3;
            criticalIssues.add("No achievement or technical bullet points found under Work Experience or Projects.");
        } else {
            double verbRatio = (double) bulletsWithStrongVerb / allBullets.size();
            double metricRatio = (double) bulletsWithMetric / allBullets.size();
            bulletScore = (int) Math.round(4 + verbRatio * 6 + Math.min(1.0, metricRatio * 1.5) * 6);
            if (!weakPhrasesFound.isEmpty()) {
                bulletScore = Math.max(4, bulletScore - 2);
                improvements.add("Replace passive phrases (" + String.join(", ", weakPhrasesFound) + ") with direct engineering action verbs.");
            }
            if (bulletsWithMetric == 0) {
                improvements.add("None of your experience/project bullets include measurable scope or outcomes. Where accurate, add real numbers (e.g., request volume, test coverage, latency, or user count).");
            } else {
                strengths.add(bulletsWithMetric + " of " + allBullets.size() + " bullet points include measurable technical scope or impact.");
            }
            if (vagueBullets > 0) {
                improvements.add(vagueBullets + " bullet point(s) are very short (< 6 words) and could better explain what you built and how.");
            }
        }
        bulletScore = Math.min(16, Math.max(0, bulletScore));

        // Add section-level suggestions for experience & projects when issues detected
        addExperienceAndProjectSuggestions(safe, drafts, weakPhrasesFound);

        // ---------------------------------------------------------------------
        // 6. Technical Keyword & Role Alignment (max 14)
        // ---------------------------------------------------------------------
        List<String> expectedKeywords = resolveExpectedKeywords(targetRole);
        List<String> detectedSkills = flattenDeclaredSkills(safe);
        List<String> existingKeywords = new ArrayList<>();
        List<String> missingKeywordsToVerify = new ArrayList<>();

        for (String kw : expectedKeywords) {
            if (containsKeyword(lowerFull, kw)) {
                existingKeywords.add(kw);
            } else {
                missingKeywordsToVerify.add(kw);
            }
        }

        double kwRatio = expectedKeywords.isEmpty() ? 0.5 : (double) existingKeywords.size() / expectedKeywords.size();
        int keywordScore = Math.min(14, Math.max(2, (int) Math.round(kwRatio * 14)));
        if (kwRatio >= 0.6) {
            strengths.add("Strong alignment with " + safeRole(targetRole) + " core keywords (" + existingKeywords.size() + "/" + expectedKeywords.size() + " matched).");
        } else if (!missingKeywordsToVerify.isEmpty()) {
            improvements.add("For " + safeRole(targetRole) + " roles, consider highlighting any of these skills you genuinely have: "
                    + String.join(", ", missingKeywordsToVerify.subList(0, Math.min(5, missingKeywordsToVerify.size()))) + ".");
        }

        List<String> overused = detectOverusedWords(fullText);
        if (!overused.isEmpty()) {
            improvements.add("Avoid repeating the same words too frequently: " + String.join(", ", overused) + ".");
        }

        // ---------------------------------------------------------------------
        // 7. Readability & Conciseness (max 8)
        // ---------------------------------------------------------------------
        int readabilityScore = 8;
        int overlyLongBullets = (int) allBullets.stream().filter(b -> countWords(b) > 35).count();
        if (overlyLongBullets > 0) {
            readabilityScore -= Math.min(4, overlyLongBullets * 2);
            formattingIssues.add(overlyLongBullets + " bullet point(s) exceed 35 words. Split or tighten long bullets to 1–2 lines for readability.");
        }
        if (overused.size() >= 3) {
            readabilityScore -= 2;
        }
        readabilityScore = Math.max(2, readabilityScore);

        // ---------------------------------------------------------------------
        // 8. Date & Experience Timeline Formatting (max 8)
        // ---------------------------------------------------------------------
        int dateScore = 8;
        int missingDates = 0;
        if (safe.workExperience() != null) {
            for (WorkExperienceItem w : safe.workExperience()) {
                if (!nonBlank(w.startDate()) && !nonBlank(w.endDate())) missingDates++;
            }
        }
        if (safe.education() != null) {
            for (EducationItem e : safe.education()) {
                if (!nonBlank(e.startDate()) && !nonBlank(e.endDate())) missingDates++;
            }
        }
        if (missingDates > 0) {
            dateScore = Math.max(2, 8 - missingDates * 2);
            formattingIssues.add(missingDates + " experience/education entry(ies) are missing start or end dates. Use consistent Month YYYY format (e.g., Jun 2024 – Present).");
        }

        // Aggregate total ATS score (0..100)
        int totalScore = Math.min(100, Math.max(0,
                contactScore + coverageScore + structureScore + formattingScore
                        + bulletScore + keywordScore + readabilityScore + dateScore
        ));

        List<AtsCriterionScore> breakdown = List.of(
                new AtsCriterionScore("contact", "Contact & Header Completeness", contactScore, 12,
                        criterionStatus(contactScore, 12),
                        missingContact.isEmpty() ? "All key contact details and profile links are present." : "Missing: " + String.join(", ", missingContact)),
                new AtsCriterionScore("sections", "Core Section Coverage", coverageScore, 16,
                        criterionStatus(coverageScore, 16),
                        isFresher ? "Evaluated for College Fresher priority (Education, Skills, Projects, Summary)." : "Evaluated for Experienced priority (Summary, Experience, Skills, Education)."),
                new AtsCriterionScore("structure", "Heading & Structure Consistency", structureScore, 12,
                        criterionStatus(structureScore, 12),
                        structureScore >= 10 ? "Standard ATS-recognizable section hierarchy." : "Review layout warnings to improve parser consistency."),
                new AtsCriterionScore("formatting", "Formatting & Text Extractability", formattingScore, 14,
                        criterionStatus(formattingScore, 14),
                        "Measured text extractability and overall word balance (" + totalWords + " words)."),
                new AtsCriterionScore("bullets", "Bullet & Action-Verb Quality", bulletScore, 16,
                        criterionStatus(bulletScore, 16),
                        allBullets.isEmpty() ? "Add structured bullet points to showcase technical contributions."
                                : bulletsWithStrongVerb + "/" + allBullets.size() + " start with strong verbs; " + bulletsWithMetric + " include concrete metrics."),
                new AtsCriterionScore("keywords", "Role Keyword Relevance", keywordScore, 14,
                        criterionStatus(keywordScore, 14),
                        existingKeywords.size() + " of " + expectedKeywords.size() + " common " + safeRole(targetRole) + " keywords detected."),
                new AtsCriterionScore("readability", "Readability & Conciseness", readabilityScore, 8,
                        criterionStatus(readabilityScore, 8),
                        overlyLongBullets == 0 ? "Bullets are concise and scannable." : overlyLongBullets + " bullet(s) are overly long."),
                new AtsCriterionScore("dates", "Date & Timeline Formatting", dateScore, 8,
                        criterionStatus(dateScore, 8),
                        missingDates == 0 ? "Timeline dates are populated consistently." : missingDates + " entry(ies) need clear Month YYYY dates.")
        );

        List<SectionScoreItem> sectionScores = buildSectionScores(safe, pi, isFresher, contactScore, bulletScore);

        if (nextSteps.isEmpty()) {
            if (!criticalIssues.isEmpty()) {
                nextSteps.add("Fix the critical missing sections or contact details first.");
            }
            if (!drafts.isEmpty()) {
                nextSteps.add("Review and accept or customize the section-level suggestions below.");
            }
            nextSteps.add("Run Job Description Match against a real role posting to check skill coverage without inventing unverified claims.");
            nextSteps.add("Export as PDF for applications and DOCX when recruiters request an editable Word copy.");
        }

        KeywordAnalysisView kwView = new KeywordAnalysisView(
                existingKeywords,
                missingKeywordsToVerify,
                overused,
                detectedSkills,
                List.of(safeRole(targetRole), isFresher ? "Entry-Level / Campus" : "Industry Engineering"),
                new ArrayList<>(strongVerbsUsed),
                new ArrayList<>(weakPhrasesFound)
        );

        String execSummary = "ATS Compatibility Score: " + totalScore + "/100 for " + safeRole(targetRole)
                + ". Detected " + detectedSkills.size() + " declared technical skill(s), "
                + (safe.workExperience() != null ? safe.workExperience().size() : 0) + " experience entry(ies), and "
                + (safe.projects() != null ? safe.projects().size() : 0) + " project(s). "
                + (criticalIssues.isEmpty()
                        ? "Structure is solid — focus on tightening bullet impact and role keyword alignment."
                        : "Address " + criticalIssues.size() + " high-priority structural issue(s) first.");

        return new DeterministicAuditResult(
                totalScore,
                breakdown,
                sectionScores,
                strengths,
                criticalIssues,
                improvements,
                kwView,
                formattingIssues,
                nextSteps,
                drafts,
                execSummary
        );
    }

    private void addExperienceAndProjectSuggestions(
            ResumeStructuredData safe,
            List<SuggestionDraft> drafts,
            Set<String> weakPhrasesFound
    ) {
        if (safe.workExperience() != null && !safe.workExperience().isEmpty()) {
            WorkExperienceItem first = safe.workExperience().getFirst();
            String combined = first.bullets() != null ? String.join("\n", first.bullets()) : "";
            List<String> issues = new ArrayList<>();
            if (first.bullets() == null || first.bullets().isEmpty()) {
                issues.add("No bullet points listed under " + first.role());
            } else if (!METRIC_PATTERN.matcher(combined).find()) {
                issues.add("Bullets lack measurable scope or technical outcome");
            }
            if (!weakPhrasesFound.isEmpty()) {
                issues.add("Contains passive wording (" + String.join(", ", weakPhrasesFound) + ")");
            }
            if (!issues.isEmpty()) {
                drafts.add(new SuggestionDraft(
                        "workExperience",
                        "Work Experience (" + (nonBlank(first.company()) ? first.company() : first.role()) + ")",
                        "HIGH",
                        combined,
                        issues,
                        "Strong engineering bullets follow Action Verb → Technical Implementation → Verified Impact.",
                        "Lead each bullet with a concrete verb (Designed, Built, Optimized) and add your own real metric where applicable (do not guess numbers).",
                        null
                ));
            }
        }

        if (safe.projects() != null && !safe.projects().isEmpty()) {
            ProjectItem firstProj = safe.projects().getFirst();
            String combined = firstProj.bullets() != null ? String.join("\n", firstProj.bullets()) : "";
            List<String> issues = new ArrayList<>();
            if (!nonBlank(firstProj.techStack())) {
                issues.add("Tech stack is not explicitly listed for project \"" + firstProj.name() + "\"");
            }
            if (firstProj.bullets() == null || firstProj.bullets().size() < 2) {
                issues.add("Project has fewer than 2 descriptive bullets");
            }
            if (!issues.isEmpty()) {
                drafts.add(new SuggestionDraft(
                        "projects",
                        "Projects (" + firstProj.name() + ")",
                        "MEDIUM",
                        combined,
                        issues,
                        "Recruiters scan project bullets to see architecture ownership, stack choices, and engineering rigor.",
                        "Specify the stack explicitly and add 2–3 bullets covering problem solved, core architecture/API/DB work, and testing or performance results you measured.",
                        null
                ));
            }
        }

        if (safe.technicalSkills() != null && safe.technicalSkills().size() == 1
                && safe.technicalSkills().getFirst().skills() != null
                && safe.technicalSkills().getFirst().skills().size() > 10) {
            drafts.add(new SuggestionDraft(
                    "technicalSkills",
                    "Technical Skills",
                    "LOW",
                    String.join(", ", safe.technicalSkills().getFirst().skills()),
                    List.of("All skills are combined in a single long list"),
                    "Grouping skills into categories (Languages, Frameworks, Databases, Tools & Cloud) improves readability for both recruiters and ATS parsers.",
                    "Split your skills into 3–4 clear categories without adding unverified technologies.",
                    null
            ));
        }
    }

    private List<SectionScoreItem> buildSectionScores(
            ResumeStructuredData safe,
            PersonalInfo pi,
            boolean isFresher,
            int contactScore,
            int bulletScore
    ) {
        List<SectionScoreItem> list = new ArrayList<>();
        int headerPct = (int) Math.round((contactScore / 12.0) * 100);
        list.add(new SectionScoreItem("personalInfo", "Contact & Header", headerPct, pctStatus(headerPct),
                headerPct >= 80 ? "Complete header details." : "Add missing contact or profile links."));

        int summaryPct = !nonBlank(safe.professionalSummary()) ? 20
                : (countWords(safe.professionalSummary()) >= 20 && countWords(safe.professionalSummary()) <= 75 ? 92 : 70);
        list.add(new SectionScoreItem("summary", "Professional Summary", summaryPct, pctStatus(summaryPct),
                !nonBlank(safe.professionalSummary()) ? "Missing summary section." : "Summary present (" + countWords(safe.professionalSummary()) + " words)."));

        int expCount = safe.workExperience() != null ? safe.workExperience().size() : 0;
        int expPct = expCount == 0 ? (isFresher ? 75 : 20) : Math.min(100, 55 + (int) Math.round((bulletScore / 16.0) * 45));
        list.add(new SectionScoreItem("workExperience", isFresher ? "Internships & Experience" : "Work Experience",
                expPct, pctStatus(expPct),
                expCount == 0
                        ? (isFresher ? "Optional for freshers — internships or projects can lead instead." : "Add your work history entries.")
                        : expCount + " role(s) listed."));

        int projCount = safe.projects() != null ? safe.projects().size() : 0;
        int projPct = projCount == 0 ? (isFresher ? 25 : 65) : Math.min(96, 55 + projCount * 15);
        list.add(new SectionScoreItem("projects", "Projects", projPct, pctStatus(projPct),
                projCount == 0 ? "Add 2+ technical projects with stack & architecture bullets." : projCount + " project(s) documented."));

        int skillCount = flattenDeclaredSkills(safe).size();
        int skillsPct = skillCount == 0 ? 15 : Math.min(96, 40 + skillCount * 5);
        list.add(new SectionScoreItem("technicalSkills", "Technical Skills", skillsPct, pctStatus(skillsPct),
                skillCount == 0 ? "Add your verified technical skills." : skillCount + " skills organized across " + safe.technicalSkills().size() + " group(s)."));

        int eduCount = safe.education() != null ? safe.education().size() : 0;
        int eduPct = eduCount == 0 ? 20 : 92;
        list.add(new SectionScoreItem("education", "Education", eduPct, pctStatus(eduPct),
                eduCount == 0 ? "Add your degree and institution." : eduCount + " education entry(ies) included."));

        return list;
    }

    private String buildSummarySuggestion(ResumeStructuredData safe, String targetRole, boolean isFresher) {
        List<String> skills = flattenDeclaredSkills(safe);
        String topSkills = skills.isEmpty()
                ? "[your primary programming languages and frameworks]"
                : String.join(", ", skills.subList(0, Math.min(4, skills.size())));
        if (isFresher) {
            return "Computer Science graduate / student targeting " + safeRole(targetRole)
                    + " roles with hands-on project experience in " + topSkills
                    + ". Focused on writing clean, testable code and building reliable software systems.";
        }
        return "Software engineer targeting " + safeRole(targetRole)
                + " roles with practical production experience in " + topSkills
                + ". Experienced in designing maintainable APIs, collaborating across teams, and delivering reliable software.";
    }

    public List<String> flattenDeclaredSkills(ResumeStructuredData data) {
        Set<String> out = new LinkedHashSet<>();
        if (data != null && data.technicalSkills() != null) {
            for (SkillGroup g : data.technicalSkills()) {
                if (g.skills() != null) {
                    for (String s : g.skills()) {
                        if (nonBlank(s)) out.add(s.trim());
                    }
                }
            }
        }
        return new ArrayList<>(out);
    }

    public String flattenResumeText(ResumeStructuredData data) {
        if (data == null) return "";
        StringBuilder sb = new StringBuilder();
        if (data.personalInfo() != null) {
            appendLine(sb, data.personalInfo().fullName());
            appendLine(sb, data.personalInfo().headline());
            appendLine(sb, data.personalInfo().email());
            appendLine(sb, data.personalInfo().phone());
            appendLine(sb, data.personalInfo().location());
        }
        appendLine(sb, data.professionalSummary());
        if (data.workExperience() != null) {
            for (WorkExperienceItem w : data.workExperience()) {
                appendLine(sb, w.role() + " " + w.company() + " " + w.startDate() + " " + w.endDate());
                if (w.bullets() != null) w.bullets().forEach(b -> appendLine(sb, b));
            }
        }
        if (data.education() != null) {
            for (EducationItem e : data.education()) {
                appendLine(sb, e.degree() + " " + e.fieldOfStudy() + " " + e.institution());
                if (e.coursework() != null) e.coursework().forEach(c -> appendLine(sb, c));
            }
        }
        if (data.technicalSkills() != null) {
            for (SkillGroup g : data.technicalSkills()) {
                appendLine(sb, g.category());
                if (g.skills() != null) appendLine(sb, String.join(", ", g.skills()));
            }
        }
        if (data.projects() != null) {
            for (ProjectItem p : data.projects()) {
                appendLine(sb, p.name() + " " + p.techStack());
                if (p.bullets() != null) p.bullets().forEach(b -> appendLine(sb, b));
            }
        }
        if (data.certifications() != null) {
            for (CertificationItem c : data.certifications()) appendLine(sb, c.name() + " " + c.issuer());
        }
        if (data.achievements() != null) {
            for (AchievementItem a : data.achievements()) appendLine(sb, a.title() + " " + a.description());
        }
        if (data.publications() != null) {
            for (PublicationItem pub : data.publications()) appendLine(sb, pub.title() + " " + pub.venue());
        }
        return sb.toString().trim();
    }

    private List<String> collectAllBullets(ResumeStructuredData data) {
        List<String> out = new ArrayList<>();
        if (data.workExperience() != null) {
            for (WorkExperienceItem w : data.workExperience()) {
                if (w.bullets() != null) {
                    w.bullets().stream().filter(this::nonBlank).forEach(out::add);
                }
            }
        }
        if (data.projects() != null) {
            for (ProjectItem p : data.projects()) {
                if (p.bullets() != null) {
                    p.bullets().stream().filter(this::nonBlank).forEach(out::add);
                }
            }
        }
        return out;
    }

    private List<String> resolveExpectedKeywords(String targetRole) {
        String lower = safeRole(targetRole).toLowerCase(Locale.ROOT);
        if (lower.contains("java")) return ROLE_EXPECTED_KEYWORDS.get("java backend");
        if (lower.contains("backend")) return ROLE_EXPECTED_KEYWORDS.get("backend");
        if (lower.contains("full")) return ROLE_EXPECTED_KEYWORDS.get("full stack");
        if (lower.contains("front")) return ROLE_EXPECTED_KEYWORDS.get("frontend");
        if (lower.contains("data")) return ROLE_EXPECTED_KEYWORDS.get("data engineer");
        if (lower.contains("devops") || lower.contains("sre") || lower.contains("cloud")) return ROLE_EXPECTED_KEYWORDS.get("devops");
        return ROLE_EXPECTED_KEYWORDS.get("software engineer");
    }

    private List<String> detectOverusedWords(String text) {
        Set<String> ignore = Set.of(
                "with", "from", "that", "this", "using", "used", "have", "were", "into", "over",
                "their", "which", "about", "across", "based", "application", "system", "project",
                "experience", "skills", "education", "resume", "engineer", "developer", "software"
        );
        Map<String, Integer> freq = new LinkedHashMap<>();
        for (String raw : text.toLowerCase(Locale.ROOT).split("[^a-z]+")) {
            if (raw.length() < 5 || ignore.contains(raw)) continue;
            freq.merge(raw, 1, Integer::sum);
        }
        return freq.entrySet().stream()
                .filter(e -> e.getValue() >= 6)
                .sorted((a, b) -> Integer.compare(b.getValue(), a.getValue()))
                .limit(5)
                .map(e -> e.getKey() + " (" + e.getValue() + "x)")
                .toList();
    }

    private boolean containsKeyword(String lowerText, String keyword) {
        String needle = keyword.toLowerCase(Locale.ROOT);
        return Pattern.compile("(?<![a-z0-9])" + Pattern.quote(needle) + "(?![a-z0-9])")
                .matcher(lowerText)
                .find();
    }

    private String criterionStatus(int score, int max) {
        double pct = max == 0 ? 0 : (double) score / max;
        if (pct >= 0.8) return "STRONG";
        if (pct >= 0.55) return "GOOD";
        return "NEEDS_WORK";
    }

    private String pctStatus(int pct) {
        if (pct >= 80) return "STRONG";
        if (pct >= 55) return "GOOD";
        return "NEEDS_WORK";
    }

    private int countWords(String s) {
        if (!nonBlank(s)) return 0;
        return s.trim().split("\\s+").length;
    }

    private void appendLine(StringBuilder sb, String s) {
        if (nonBlank(s)) sb.append(s.trim()).append('\n');
    }

    private boolean nonBlank(String s) {
        return s != null && !s.isBlank();
    }

    private String safeRole(String targetRole) {
        return nonBlank(targetRole) ? targetRole.trim() : "Software Engineer";
    }

    private String capitalize(String s) {
        if (s == null || s.isEmpty()) return "";
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }
}
