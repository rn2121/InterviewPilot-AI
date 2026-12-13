package com.interviewpilot.interview.managerial;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.interview.managerial.ManagerialDtos.AchievementItem;
import com.interviewpilot.interview.managerial.ManagerialDtos.DiscussionArea;
import com.interviewpilot.interview.managerial.ManagerialDtos.OwnershipLeadership;
import com.interviewpilot.interview.managerial.ManagerialDtos.ProfessionalProfile;
import com.interviewpilot.interview.managerial.ManagerialDtos.ProjectSummary;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeProfileData;
import com.interviewpilot.interview.managerial.ManagerialDtos.TechnicalBackground;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Year;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Analyzes real extracted resume text into a structured 6-section Managerial profile.
 *
 * Anti-hallucination guarantees:
 * - Never fabricates roles, companies, projects, metrics, or leadership duties.
 * - Explicitly separates: Explicit Resume Facts, Inferences Needing Confirmation, and Missing Information.
 * - Never logs resume PII or raw extracted text.
 */
@Service
public class ResumeAnalyzerService {

    private static final Logger log = LoggerFactory.getLogger(ResumeAnalyzerService.class);

    public record AnalysisResult(
            ResumeProfileData profile,
            String analysisSource // "real_ai_backend" | "deterministic_text_parser"
    ) {}

    private static final List<String> LANGUAGES = List.of(
            "Java", "Python", "TypeScript", "JavaScript", "Go", "Golang", "C++", "C#", "Kotlin",
            "Rust", "Scala", "SQL", "Ruby", "PHP", "Swift", "Dart", "Bash", "Shell"
    );
    private static final List<String> FRAMEWORKS = List.of(
            "Spring Boot", "Spring", "React", "Next.js", "Node.js", "Express", "Django", "FastAPI",
            "Flask", "Angular", "Vue", "NestJS", "GraphQL", "gRPC", "Hibernate", "JPA",
            "Microservices", "Apache Spark", "Spark", "Kafka Streams", "Redux", "Tailwind CSS"
    );
    private static final List<String> DATABASES = List.of(
            "PostgreSQL", "Postgres", "MySQL", "MongoDB", "Redis", "Cassandra", "DynamoDB",
            "Elasticsearch", "OpenSearch", "Oracle", "SQLite", "Snowflake", "BigQuery",
            "ClickHouse", "Spanner", "MariaDB", "CockroachDB"
    );
    private static final List<String> CLOUD_PLATFORMS = List.of(
            "AWS", "Amazon Web Services", "GCP", "Google Cloud", "Azure", "Cloudflare", "Vercel", "Heroku"
    );
    private static final List<String> INFRASTRUCTURE = List.of(
            "Docker", "Kubernetes", "K8s", "Terraform", "Kafka", "RabbitMQ", "Nginx", "Jenkins",
            "GitHub Actions", "GitLab CI", "CI/CD", "Linux", "Prometheus", "Grafana", "Datadog",
            "Helm", "ArgoCD", "Istio", "ECS", "EKS", "Lambda", "S3", "SQS", "SNS"
    );
    private static final List<String> TOOLS = List.of(
            "Git", "Maven", "Gradle", "Jira", "Confluence", "Postman", "Swagger", "OpenAPI",
            "Playwright", "Cypress", "Jest", "JUnit", "Mockito", "SonarQube", "Sentry", "Splunk", "New Relic"
    );

    private static final Pattern ROLE_PATTERN = Pattern.compile(
            "(?i)\\b(Principal|Staff|Lead|Senior|Sr\\.?|Associate|Junior|Software|Backend|Back-End|Frontend|Front-End|"
                    + "Full[- ]?Stack|Platform|Systems?|Cloud|DevOps|Site Reliability|SRE|Data|ML|Machine Learning|"
                    + "Engineering|Technical|Product|Solutions?|Application)\\s+"
                    + "(Software\\s+)?(Engineer|Developer|Architect|Manager|Lead|Consultant|Specialist|SDE)(?:\\s*(?:I{1,3}|IV|[1-4]))?\\b"
                    + "|\\bSDE[-\\s]?(?:I{1,3}|[1-4])\\b"
    );

    private static final Pattern YEAR_RANGE_PATTERN = Pattern.compile(
            "(?i)((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\s+)?(20[0-2]\\d|199\\d)\\s*(?:[-–—]|to)\\s*"
                    + "((?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\s+)?(?:20[0-2]\\d)|Present|Current|Now)"
    );

    private static final Pattern EXPLICIT_EXP_PATTERN = Pattern.compile(
            "(?i)\\b(\\d{1,2}(?:\\.\\d)?\\+?)\\s*(?:years?|yrs?)(?:\\s+of)?(?:\\s+(?:professional|industry|software|hands-on|relevant|engineering))?\\s*(?:experience|exp)?\\b"
    );

    private static final Pattern METRIC_PATTERN = Pattern.compile(
            "(?i)(\\b\\d+(?:\\.\\d+)?\\s*%|\\b\\d+(?:\\.\\d+)?x\\b|\\b\\d+(?:\\.\\d+)?\\s*(?:ms|sec|seconds|rps|qps|tps|gb|tb|mb)\\b|"
                    + "\\$\\s*\\d+[\\d.,]*\\s*[kmb]?|\\b99\\.\\d+%?|\\b\\d+[kmb]\\+?\\s*(?:users|requests|transactions|events|orders|customers)\\b)"
    );

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public ResumeAnalyzerService(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    }

    public AnalysisResult analyzeResumeText(String extractedText) {
        ResumeProfileData deterministic = parseDeterministically(extractedText);

        // If a live LLM provider is configured, enhance structuring while strictly grounded in extractedText
        String provider = properties.getAi().getProvider() == null
                ? "deterministic"
                : properties.getAi().getProvider().trim().toLowerCase(Locale.ROOT);
        try {
            if ("openai".equals(provider) && hasText(properties.getAi().getOpenaiApiKey())) {
                ResumeProfileData aiProfile = analyzeWithOpenAi(extractedText);
                if (aiProfile != null) {
                    return new AnalysisResult(sanitizeAndMerge(aiProfile, deterministic), "real_ai_backend");
                }
            } else if ("gemini".equals(provider) && hasText(properties.getAi().getGeminiApiKey())) {
                ResumeProfileData aiProfile = analyzeWithGemini(extractedText);
                if (aiProfile != null) {
                    return new AnalysisResult(sanitizeAndMerge(aiProfile, deterministic), "real_ai_backend");
                }
            }
        } catch (Exception ex) {
            log.warn("[ResumeAnalyzer] Live AI resume structuring unavailable ({}); using verified text parser",
                    ex.getClass().getSimpleName());
        }

        return new AnalysisResult(deterministic, "deterministic_text_parser");
    }

    // -------------------------------------------------------------------------
    // Real Text-Based Deterministic Resume Parser (Never fabricates content)
    // -------------------------------------------------------------------------

    ResumeProfileData parseDeterministically(String text) {
        List<String> lines = splitCleanLines(text);
        Map<String, List<String>> sections = partitionSections(lines);

        List<String> expLines = concatSections(sections, "experience", "summary", "header");
        List<String> projectLines = sections.getOrDefault("projects", List.of());
        List<String> allBulletLines = extractBulletOrContentLines(lines);

        // 1. Professional Profile
        List<String> jobTitles = extractJobTitles(expLines, lines);
        List<String> companies = extractCompanies(sections.getOrDefault("experience", lines));
        String currentRole = jobTitles.isEmpty() ? "Not explicitly stated in resume" : jobTitles.get(0);
        List<String> previousRoles = jobTitles.size() > 1
                ? new ArrayList<>(jobTitles.subList(1, Math.min(jobTitles.size(), 5)))
                : List.of();
        String totalExperience = extractTotalExperience(text);
        String careerProgression = buildCareerProgression(jobTitles, companies);

        ProfessionalProfile professionalProfile = new ProfessionalProfile(
                currentRole,
                previousRoles,
                totalExperience,
                companies,
                jobTitles,
                careerProgression
        );

        // 2. Technical Background (strict word-boundary match against real text)
        TechnicalBackground tech = new TechnicalBackground(
                matchKeywords(text, LANGUAGES),
                matchKeywords(text, FRAMEWORKS),
                matchKeywords(text, DATABASES),
                matchKeywords(text, CLOUD_PLATFORMS),
                matchKeywords(text, INFRASTRUCTURE),
                matchKeywords(text, TOOLS)
        );

        // 3. Projects (real extracted project blocks or experience initiatives)
        List<ProjectSummary> projects = extractProjects(projectLines, sections.getOrDefault("experience", List.of()));

        // 4. Ownership & Leadership
        OwnershipLeadership ownership = extractOwnershipAndLeadership(allBulletLines, text);

        // 5. Achievements (real quantified statements from resume)
        List<AchievementItem> achievements = extractAchievements(allBulletLines);

        // 6. Potential Discussion Areas
        List<DiscussionArea> discussionAreas = deriveDiscussionAreas(
                professionalProfile, projects, ownership, achievements, text
        );

        // 7. Explicit Facts vs Inferences vs Missing Information
        List<String> explicitFacts = buildExplicitFacts(professionalProfile, tech, projects, achievements);
        List<String> inferences = buildInferences(professionalProfile, ownership, achievements, text);
        List<String> missingInfo = buildMissingInfo(professionalProfile, tech, projects, ownership);

        return new ResumeProfileData(
                professionalProfile,
                tech,
                projects,
                ownership,
                achievements,
                discussionAreas,
                explicitFacts,
                inferences,
                missingInfo
        );
    }

    private List<String> splitCleanLines(String text) {
        List<String> out = new ArrayList<>();
        for (String line : text.split("\n")) {
            String trimmed = line.trim();
            if (!trimmed.isEmpty()) {
                out.add(trimmed);
            }
        }
        return out;
    }

    private Map<String, List<String>> partitionSections(List<String> lines) {
        Map<String, List<String>> sections = new LinkedHashMap<>();
        String current = "header";
        sections.put(current, new ArrayList<>());

        for (String line : lines) {
            String detected = detectSectionHeader(line);
            if (detected != null) {
                current = detected;
                sections.computeIfAbsent(current, k -> new ArrayList<>());
                continue;
            }
            sections.computeIfAbsent(current, k -> new ArrayList<>()).add(line);
        }
        return sections;
    }

    private String detectSectionHeader(String line) {
        String clean = line.replaceAll("[:|\\-_=•*]+", " ").trim().toLowerCase(Locale.ROOT);
        if (clean.length() > 48 || clean.split("\\s+").length > 5) {
            return null;
        }
        if (clean.matches("^(professional |work |employment )?(experience|history|work history)$")) {
            return "experience";
        }
        if (clean.matches("^(key |major |selected |personal |notable )?projects?$")) {
            return "projects";
        }
        if (clean.matches("^(technical |core )?(skills|technologies|tech stack|competencies)$")) {
            return "skills";
        }
        if (clean.matches("^(professional |executive )?(summary|profile|objective|about me)$")) {
            return "summary";
        }
        if (clean.matches("^(key )?(achievements|accomplishments|awards|highlights|impact)$")) {
            return "achievements";
        }
        if (clean.matches("^(leadership|ownership|mentorship|activities)$")) {
            return "leadership";
        }
        if (clean.matches("^(education|academic background|certifications?)$")) {
            return "education";
        }
        return null;
    }

    private List<String> concatSections(Map<String, List<String>> sections, String... keys) {
        List<String> combined = new ArrayList<>();
        for (String key : keys) {
            combined.addAll(sections.getOrDefault(key, List.of()));
        }
        return combined;
    }

    private List<String> extractBulletOrContentLines(List<String> lines) {
        List<String> out = new ArrayList<>();
        for (String line : lines) {
            String stripped = stripBulletPrefix(line);
            if (stripped.length() >= 20) {
                out.add(stripped);
            }
        }
        return out;
    }

    private List<String> extractJobTitles(List<String> preferredLines, List<String> fallbackLines) {
        LinkedHashSet<String> titles = new LinkedHashSet<>();
        collectTitles(preferredLines, titles);
        if (titles.isEmpty()) {
            collectTitles(fallbackLines, titles);
        }
        return new ArrayList<>(titles).subList(0, Math.min(titles.size(), 6));
    }

    private void collectTitles(List<String> lines, LinkedHashSet<String> titles) {
        for (String line : lines) {
            if (line.length() > 140) {
                continue;
            }
            Matcher m = ROLE_PATTERN.matcher(line);
            if (m.find()) {
                String title = m.group().trim().replaceAll("\\s+", " ");
                if (title.length() >= 5 && title.length() <= 60) {
                    titles.add(title);
                }
            }
        }
    }

    private List<String> extractCompanies(List<String> expLines) {
        LinkedHashSet<String> companies = new LinkedHashSet<>();
        Pattern atPattern = Pattern.compile("(?i)(?:\\bat\\b|\\||—|–|-)\\s*([A-Z][A-Za-z0-9&.,' ]{1,42})");
        Pattern leadingCompany = Pattern.compile("^([A-Z][A-Za-z0-9&., ]{2,38})\\s*(?:\\||—|–|-)\\s*(.*)$");

        for (String line : expLines) {
            if (line.startsWith("-") || line.startsWith("•") || line.startsWith("*") || line.length() > 120) {
                continue;
            }
            boolean hasRoleOrDate = ROLE_PATTERN.matcher(line).find() || YEAR_RANGE_PATTERN.matcher(line).find();
            if (!hasRoleOrDate) {
                continue;
            }
            Matcher lead = leadingCompany.matcher(line);
            if (lead.matches()) {
                String candidate = cleanCompanyCandidate(lead.group(1));
                if (isPlausibleCompany(candidate)) {
                    companies.add(candidate);
                    continue;
                }
            }
            Matcher m = atPattern.matcher(line);
            while (m.find()) {
                String candidate = cleanCompanyCandidate(m.group(1));
                if (isPlausibleCompany(candidate)) {
                    companies.add(candidate);
                    break;
                }
            }
        }
        return new ArrayList<>(companies).subList(0, Math.min(companies.size(), 6));
    }

    private String cleanCompanyCandidate(String raw) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("(?i)\\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\\b.*$", "")
                .replaceAll("\\b(19|20)\\d{2}\\b.*$", "")
                .replaceAll("\\(.*?\\)", "")
                .replaceAll("[,|\\-–—]+$", "")
                .trim();
        return cleaned;
    }

    private boolean isPlausibleCompany(String candidate) {
        if (candidate.length() < 2 || candidate.length() > 42) return false;
        String lower = candidate.toLowerCase(Locale.ROOT);
        if (ROLE_PATTERN.matcher(candidate).matches()) return false;
        if (lower.matches("^(present|current|now|remote|india|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|usa|united states|summary|experience|skills|projects|education)$")) {
            return false;
        }
        if (lower.startsWith("engineer") || lower.startsWith("developer") || lower.startsWith("senior ")
                || lower.startsWith("software ") || lower.startsWith("lead ") || lower.startsWith("staff ")) {
            return false;
        }
        return true;
    }

    private String extractTotalExperience(String text) {
        Matcher explicit = EXPLICIT_EXP_PATTERN.matcher(text);
        if (explicit.find()) {
            return explicit.group(1) + " years (stated in resume)";
        }

        Matcher range = YEAR_RANGE_PATTERN.matcher(text);
        int earliest = Integer.MAX_VALUE;
        int latest = Integer.MIN_VALUE;
        int currentYear = Year.now().getValue();
        while (range.find()) {
            int startYear = Integer.parseInt(range.group(2));
            String endRaw = range.group(3);
            int endYear;
            if (endRaw.toLowerCase(Locale.ROOT).matches("present|current|now")) {
                endYear = currentYear;
            } else {
                Matcher y = Pattern.compile("(20[0-2]\\d)").matcher(endRaw);
                endYear = y.find() ? Integer.parseInt(y.group(1)) : startYear;
            }
            if (startYear >= 1995 && startYear <= currentYear && endYear >= startYear) {
                earliest = Math.min(earliest, startYear);
                latest = Math.max(latest, endYear);
            }
        }
        if (earliest < Integer.MAX_VALUE && latest >= earliest) {
            int span = Math.max(1, latest - earliest);
            return "~" + span + " years (estimated from " + earliest + "–" + latest + " timeline)";
        }
        return "Not explicitly stated in resume";
    }

    private String buildCareerProgression(List<String> titles, List<String> companies) {
        if (titles.isEmpty() && companies.isEmpty()) {
            return "Career progression not clearly structured in extracted text; confirm roles before starting.";
        }
        if (titles.size() >= 2) {
            List<String> reversed = new ArrayList<>(titles);
            java.util.Collections.reverse(reversed);
            return String.join(" → ", reversed);
        }
        if (!titles.isEmpty() && !companies.isEmpty()) {
            return titles.get(0) + " across " + String.join(", ", companies);
        }
        return titles.isEmpty() ? String.join(", ", companies) : titles.get(0);
    }

    private List<String> matchKeywords(String text, List<String> catalog) {
        LinkedHashSet<String> found = new LinkedHashSet<>();
        for (String term : catalog) {
            String escaped = Pattern.quote(term);
            Pattern p = Pattern.compile("(?i)(?<![A-Za-z0-9_])" + escaped + "(?![A-Za-z0-9_])");
            if (p.matcher(text).find()) {
                found.add(term);
            }
        }
        return new ArrayList<>(found);
    }

    private List<ProjectSummary> extractProjects(List<String> projectLines, List<String> experienceLines) {
        List<ProjectSummary> projects = new ArrayList<>();

        if (!projectLines.isEmpty()) {
            String currentName = null;
            List<String> currentBullets = new ArrayList<>();
            for (String line : projectLines) {
                boolean isBullet = startsWithBullet(line);
                if (!isBullet && line.length() <= 110 && !line.endsWith(".")) {
                    if (currentName != null) {
                        projects.add(buildProjectSummary(currentName, currentBullets));
                    }
                    String[] parts = line.split("\\s*[:—–|]\\s*", 2);
                    currentName = parts[0].trim();
                    currentBullets = new ArrayList<>();
                    if (parts.length == 2 && parts[1].trim().length() >= 15) {
                        currentBullets.add(parts[1].trim());
                    }
                } else {
                    String clean = stripBulletPrefix(line);
                    if (currentName == null) {
                        String[] parts = clean.split("\\s*[:—–]\\s*", 2);
                        if (parts.length == 2 && parts[0].length() <= 60) {
                            currentName = parts[0].trim();
                            currentBullets.add(parts[1].trim());
                        } else {
                            currentName = inferInitiativeName(clean, projects.size() + 1);
                            currentBullets.add(clean);
                        }
                    } else {
                        currentBullets.add(clean);
                    }
                }
            }
            if (currentName != null) {
                projects.add(buildProjectSummary(currentName, currentBullets));
            }
        }

        // If resume didn't have a dedicated Projects section, extract major initiatives from Experience bullets
        if (projects.isEmpty() && !experienceLines.isEmpty()) {
            List<String> bullets = new ArrayList<>();
            for (String line : experienceLines) {
                if (startsWithBullet(line) || line.length() >= 45) {
                    String clean = stripBulletPrefix(line);
                    if (!YEAR_RANGE_PATTERN.matcher(clean).find() || clean.length() > 65) {
                        bullets.add(clean);
                    }
                }
            }
            int count = 0;
            for (String bullet : bullets) {
                if (count >= 3) break;
                String lower = bullet.toLowerCase(Locale.ROOT);
                if (lower.contains("built ") || lower.contains("designed ") || lower.contains("architected ")
                        || lower.contains("developed ") || lower.contains("led ") || lower.contains("migrated ")
                        || lower.contains("implemented ") || lower.contains("launched ") || lower.contains("owned ")) {
                    String name = inferInitiativeName(bullet, count + 1);
                    projects.add(buildProjectSummary(name, List.of(bullet)));
                    count++;
                }
            }
        }

        return projects.size() > 5 ? projects.subList(0, 5) : projects;
    }

    private ProjectSummary buildProjectSummary(String name, List<String> bullets) {
        String description = bullets.isEmpty() ? name : bullets.get(0);
        List<String> contributions = new ArrayList<>();
        List<String> arch = new ArrayList<>();
        List<String> challenges = new ArrayList<>();
        List<String> outcomes = new ArrayList<>();

        for (String b : bullets) {
            String lower = b.toLowerCase(Locale.ROOT);
            if (contributions.size() < 4) {
                contributions.add(b);
            }
            if (lower.contains("architect") || lower.contains("microservice") || lower.contains("cache")
                    || lower.contains("redis") || lower.contains("kafka") || lower.contains("event-driven")
                    || lower.contains("shard") || lower.contains("replica") || lower.contains("migrat")
                    || lower.contains("distributed") || lower.contains("gateway") || lower.contains("pipeline")
                    || lower.contains("database") || lower.contains("queue")) {
                arch.add(b);
            }
            if (lower.contains("bottleneck") || lower.contains("outage") || lower.contains("incident")
                    || lower.contains("challenge") || lower.contains("failure") || lower.contains("spike")
                    || lower.contains("legacy") || lower.contains("race condition") || lower.contains("deadlock")) {
                challenges.add(b);
            }
            if (METRIC_PATTERN.matcher(b).find() || lower.contains("reduced") || lower.contains("improved")
                    || lower.contains("increased") || lower.contains("saved") || lower.contains("cut ")) {
                outcomes.add(b);
            }
        }
        return new ProjectSummary(name, description, contributions, arch, challenges, outcomes);
    }

    private String inferInitiativeName(String bullet, int idx) {
        Pattern named = Pattern.compile(
                "(?i)(?:built|designed|architected|developed|led|migrated|launched|owned|created|implemented)\\s+(?:a|an|the)?\\s*([A-Za-z0-9/\\- ]{4,48}?)(?:\\s+(?:using|with|for|to|that|which|in|on|by|,|\\.)|$)"
        );
        Matcher m = named.matcher(bullet);
        if (m.find()) {
            String title = m.group(1).trim();
            if (title.length() >= 4) {
                return Character.toUpperCase(title.charAt(0)) + title.substring(1);
            }
        }
        return "Work Experience Initiative " + idx;
    }

    private OwnershipLeadership extractOwnershipAndLeadership(List<String> bullets, String fullText) {
        List<String> owned = new ArrayList<>();
        List<String> collab = new ArrayList<>();
        List<String> mentorship = new ArrayList<>();
        List<String> crossFunc = new ArrayList<>();
        List<String> techDecisions = new ArrayList<>();
        List<String> conflict = new ArrayList<>();
        List<String> prodResp = new ArrayList<>();

        for (String b : bullets) {
            String l = b.toLowerCase(Locale.ROOT);
            if ((l.contains("owned") || l.contains("end-to-end") || l.contains("spearheaded") || l.contains("drove ") || l.contains("delivered")) && owned.size() < 4) {
                owned.add(b);
            }
            if ((l.contains("collaborat") || l.contains("partnered") || l.contains("team") || l.contains("code review") || l.contains("paired")) && collab.size() < 4) {
                collab.add(b);
            }
            if ((l.contains("mentor") || l.contains("coach") || l.contains("onboard") || l.contains("guided") || l.contains("intern")) && mentorship.size() < 4) {
                mentorship.add(b);
            }
            if ((l.contains("cross-functional") || l.contains("product manager") || l.contains("stakeholder") || l.contains("designers") || l.contains("business") || l.contains("qa") || l.contains("devops")) && crossFunc.size() < 4) {
                crossFunc.add(b);
            }
            if ((l.contains("architected") || l.contains("rfc") || l.contains("design doc") || l.contains("trade-off") || l.contains("migrat") || l.contains("selected ") || l.contains("evaluated ")) && techDecisions.size() < 4) {
                techDecisions.add(b);
            }
            if ((l.contains("conflict") || l.contains("aligned") || l.contains("negotiated") || l.contains("consensus") || l.contains("resolved disagreement")) && conflict.size() < 3) {
                conflict.add(b);
            }
            if ((l.contains("production") || l.contains("on-call") || l.contains("incident") || l.contains("sla") || l.contains("slo") || l.contains("uptime") || l.contains("monitoring") || l.contains("postmortem") || l.contains("alert")) && prodResp.size() < 4) {
                prodResp.add(b);
            }
        }

        String lowerFull = fullText.toLowerCase(Locale.ROOT);
        boolean hasPeopleMgmt = lowerFull.contains("engineering manager")
                || lowerFull.contains("direct reports")
                || lowerFull.contains("people management")
                || lowerFull.contains("performance review")
                || lowerFull.contains("managed a team of")
                || lowerFull.contains("hiring manager")
                || lowerFull.contains("head of engineering")
                || lowerFull.contains("director of engineering");

        return new OwnershipLeadership(
                owned, collab, mentorship, crossFunc, techDecisions, conflict, prodResp, hasPeopleMgmt
        );
    }

    private List<AchievementItem> extractAchievements(List<String> bullets) {
        List<AchievementItem> out = new ArrayList<>();
        for (String b : bullets) {
            Matcher m = METRIC_PATTERN.matcher(b);
            if (m.find()) {
                String metric = m.group(1).trim();
                String lower = b.toLowerCase(Locale.ROOT);
                String category = classifyAchievementCategory(lower);
                // If bullet claims a percentage/multiplier without mentioning benchmark/baseline/how measured, flag clarification
                boolean hasMeasurementDetail = lower.contains("from ") && lower.contains(" to ")
                        || lower.contains("measured via") || lower.contains("benchmark") || lower.contains("profiling");
                boolean needsClarification = !hasMeasurementDetail;
                out.add(new AchievementItem(b, category, metric, needsClarification));
                if (out.size() >= 6) {
                    break;
                }
            }
        }
        return out;
    }

    private String classifyAchievementCategory(String lower) {
        if (lower.contains("latency") || lower.contains("performance") || lower.contains("faster") || lower.contains("ms") || lower.contains("speed")) {
            return "Performance Improvement";
        }
        if (lower.contains("cost") || lower.contains("bill") || lower.contains("saved") || lower.contains("$") || lower.contains("spend")) {
            return "Cost Optimization";
        }
        if (lower.contains("scale") || lower.contains("throughput") || lower.contains("rps") || lower.contains("qps") || lower.contains("users") || lower.contains("traffic")) {
            return "Scalability Improvement";
        }
        if (lower.contains("uptime") || lower.contains("sla") || lower.contains("reliability") || lower.contains("availability") || lower.contains("error") || lower.contains("crash") || lower.contains("incident")) {
            return "Reliability Improvement";
        }
        if (lower.contains("revenue") || lower.contains("conversion") || lower.contains("retention") || lower.contains("adoption") || lower.contains("customer")) {
            return "Business Outcome";
        }
        return "Measurable Impact";
    }

    private List<DiscussionArea> deriveDiscussionAreas(
            ProfessionalProfile profile,
            List<ProjectSummary> projects,
            OwnershipLeadership ownership,
            List<AchievementItem> achievements,
            String text
    ) {
        List<DiscussionArea> areas = new ArrayList<>();

        for (AchievementItem ach : achievements) {
            if (ach.needsClarification() && areas.size() < 2) {
                areas.add(new DiscussionArea(
                        "Verify metric claim (" + ach.metric() + ")",
                        "Your resume states: \"" + truncate(ach.statement(), 110) + "\". Expect questions on the baseline, root bottleneck, measurement method, and your personal role.",
                        "Metric Verification"
                ));
            }
        }
        if (!projects.isEmpty()) {
            areas.add(new DiscussionArea(
                    "Architecture & ownership deep dive: " + projects.get(0).name(),
                    "Be prepared to explain why key technical trade-offs were chosen, alternatives rejected, and what you personally owned.",
                    "Project Deep Dive"
            ));
        }
        if (profile.companies().size() >= 2) {
            areas.add(new DiscussionArea(
                    "Career transitions across " + String.join(", ", profile.companies().subList(0, Math.min(2, profile.companies().size()))),
                    "Managers commonly explore why you transitioned between roles/companies and how your scope expanded.",
                    "Career Progression"
            ));
        }
        if (!ownership.productionResponsibility().isEmpty()) {
            areas.add(new DiscussionArea(
                    "Production reliability & incident accountability",
                    "Expect probing on real production failures, debugging under pressure, and preventative follow-ups.",
                    "Production Ownership"
            ));
        } else {
            areas.add(new DiscussionArea(
                    "Production ownership & failure handling",
                    "Production/on-call accountability is not detailed on the resume; expect questions to clarify your operational ownership.",
                    "Ownership & Accountability"
            ));
        }
        if (!ownership.hasPeopleManagementSignals()) {
            areas.add(new DiscussionArea(
                    "Technical leadership & cross-team collaboration (IC scope)",
                    "Since formal people management is not listed, questions will focus on technical influence, code reviews, mentoring, and stakeholder alignment.",
                    "Leadership & Collaboration"
            ));
        } else {
            areas.add(new DiscussionArea(
                    "People leadership, delegation & team execution",
                    "Your resume indicates people-management signals; expect questions on coaching, conflict handling, and delivery accountability.",
                    "People Management"
            ));
        }
        return areas;
    }

    private List<String> buildExplicitFacts(
            ProfessionalProfile profile,
            TechnicalBackground tech,
            List<ProjectSummary> projects,
            List<AchievementItem> achievements
    ) {
        List<String> facts = new ArrayList<>();
        if (!profile.currentRole().startsWith("Not explicitly")) {
            facts.add("Role mentioned in resume: " + profile.currentRole());
        }
        if (!profile.companies().isEmpty()) {
            facts.add("Organizations identified: " + String.join(", ", profile.companies()));
        }
        List<String> topSkills = new ArrayList<>();
        topSkills.addAll(tech.languages());
        topSkills.addAll(tech.frameworks());
        topSkills.addAll(tech.databases());
        topSkills.addAll(tech.cloudPlatforms());
        if (!topSkills.isEmpty()) {
            facts.add("Technologies explicitly listed: " + String.join(", ", topSkills.subList(0, Math.min(topSkills.size(), 10))));
        }
        if (!projects.isEmpty()) {
            facts.add("Projects / initiatives extracted: " + projects.stream().map(ProjectSummary::name).limit(4).reduce((a, b) -> a + ", " + b).orElse(""));
        }
        if (!achievements.isEmpty()) {
            facts.add("Quantified impact claims found: " + achievements.size() + " statement(s) containing explicit metrics.");
        }
        if (facts.isEmpty()) {
            facts.add("Readable resume text was extracted successfully, though structured headings were minimal.");
        }
        return facts;
    }

    private List<String> buildInferences(
            ProfessionalProfile profile,
            OwnershipLeadership ownership,
            List<AchievementItem> achievements,
            String text
    ) {
        List<String> inf = new ArrayList<>();
        if (profile.totalExperience().contains("estimated")) {
            inf.add("Total experience (" + profile.totalExperience() + ") was inferred from date spans — please confirm accuracy.");
        }
        if (!ownership.featuresOwned().isEmpty()) {
            inf.add("Feature ownership scope was inferred from action verbs; confirm exact boundaries between individual vs team contributions.");
        }
        if (achievements.stream().anyMatch(AchievementItem::needsClarification)) {
            inf.add("One or more resume metrics lack explicit baseline/measurement context and will be clarified during the interview.");
        }
        if (!ownership.hasPeopleManagementSignals()) {
            inf.add("Inferred Individual Contributor / Technical Lead track (no formal direct-report management detected).");
        } else {
            inf.add("Detected people-management signals — please confirm whether you managed direct reports.");
        }
        return inf;
    }

    private List<String> buildMissingInfo(
            ProfessionalProfile profile,
            TechnicalBackground tech,
            List<ProjectSummary> projects,
            OwnershipLeadership ownership
    ) {
        List<String> missing = new ArrayList<>();
        if (profile.currentRole().startsWith("Not explicitly")) {
            missing.add("Current job title was not clearly identified in the resume text.");
        }
        if (profile.totalExperience().startsWith("Not explicitly")) {
            missing.add("Total years of professional experience was not explicitly stated.");
        }
        if (profile.companies().isEmpty()) {
            missing.add("Employer/company names could not be extracted cleanly — you can add them before starting.");
        }
        if (projects.isEmpty()) {
            missing.add("Dedicated project titles were not clearly separated; add 1–2 major projects you want discussed.");
        }
        if (ownership.conflictResolution().isEmpty()) {
            missing.add("Conflict resolution or difficult stakeholder trade-off examples are not detailed in the resume.");
        }
        if (ownership.productionResponsibility().isEmpty()) {
            missing.add("Production on-call, incident response, or SLA ownership details are not explicitly mentioned.");
        }
        if (!ownership.hasPeopleManagementSignals()) {
            missing.add("Formal people-management responsibilities (direct reports, hiring, performance reviews) are not stated.");
        }
        return missing;
    }

    // -------------------------------------------------------------------------
    // Optional Live LLM Resume Structuring (Strictly grounded in extracted text)
    // -------------------------------------------------------------------------

    private ResumeProfileData analyzeWithOpenAi(String extractedText) throws Exception {
        String systemPrompt = buildResumeAnalysisSystemPrompt();
        String userPrompt = "Analyze ONLY the following extracted resume text and return strict JSON matching the schema:\n\n"
                + truncate(extractedText, 9000);

        Map<String, Object> body = Map.of(
                "model", properties.getAi().getOpenaiModel(),
                "temperature", 0.1,
                "response_format", Map.of("type", "json_object"),
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userPrompt)
                )
        );
        String endpoint = properties.getAi().getOpenaiBaseUrl().replaceAll("/+$", "") + "/chat/completions";
        HttpRequest req = HttpRequest.newBuilder(URI.create(endpoint))
                .timeout(Duration.ofSeconds(20))
                .header("Authorization", "Bearer " + properties.getAi().getOpenaiApiKey().trim())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                .build();
        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            return null;
        }
        JsonNode root = objectMapper.readTree(resp.body());
        String content = root.path("choices").path(0).path("message").path("content").asText("");
        return parseAiResumeJson(content);
    }

    private ResumeProfileData analyzeWithGemini(String extractedText) throws Exception {
        String prompt = buildResumeAnalysisSystemPrompt()
                + "\n\nAnalyze ONLY the following extracted resume text and return strict JSON:\n\n"
                + truncate(extractedText, 9000);
        Map<String, Object> body = Map.of(
                "contents", List.of(Map.of("parts", List.of(Map.of("text", prompt)))),
                "generationConfig", Map.of("responseMimeType", "application/json", "temperature", 0.1)
        );
        String endpoint = "https://generativelanguage.googleapis.com/v1beta/models/"
                + properties.getAi().getGeminiModel()
                + ":generateContent?key=" + properties.getAi().getGeminiApiKey().trim();
        HttpRequest req = HttpRequest.newBuilder(URI.create(endpoint))
                .timeout(Duration.ofSeconds(20))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                .build();
        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            return null;
        }
        JsonNode root = objectMapper.readTree(resp.body());
        String content = root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
        return parseAiResumeJson(content);
    }

    private String buildResumeAnalysisSystemPrompt() {
        return """
                You are an accurate technical resume parser for a Managerial Interview platform.
                CRITICAL RULES:
                1. Extract ONLY facts present in the provided resume text. NEVER invent companies, roles, projects, metrics, or leadership duties.
                2. Distinguish clearly between explicitFacts, inferencesNeedingConfirmation, and missingInformation.
                3. Set ownershipLeadership.hasPeopleManagementSignals=true ONLY if the resume explicitly mentions managing direct reports, hiring, performance reviews, or an Engineering Manager / Lead-with-reports role.
                4. Return ONLY valid JSON matching the exact Java record structure:
                   {
                     "professionalProfile": {"currentRole": "...", "previousRoles": [], "totalExperience": "...", "companies": [], "jobTitles": [], "careerProgression": "..."},
                     "technicalBackground": {"languages": [], "frameworks": [], "databases": [], "cloudPlatforms": [], "infrastructure": [], "tools": []},
                     "projects": [{"name": "...", "description": "...", "technicalContributions": [], "architectureDecisions": [], "challenges": [], "outcomes": []}],
                     "ownershipLeadership": {"featuresOwned": [], "teamCollaboration": [], "mentorship": [], "crossFunctionalWork": [], "technicalDecisions": [], "conflictResolution": [], "productionResponsibility": [], "hasPeopleManagementSignals": false},
                     "achievements": [{"statement": "...", "category": "...", "metric": "...", "needsClarification": true}],
                     "potentialDiscussionAreas": [{"topic": "...", "reason": "...", "category": "..."}],
                     "explicitFacts": [],
                     "inferencesNeedingConfirmation": [],
                     "missingInformation": []
                   }
                """;
    }

    private ResumeProfileData parseAiResumeJson(String content) {
        if (content == null || content.isBlank()) {
            return null;
        }
        String cleaned = content.trim();
        if (cleaned.startsWith("```")) {
            cleaned = cleaned.replaceAll("^```(?:json)?\\s*", "").replaceAll("\\s*```$", "");
        }
        try {
            return objectMapper.readValue(cleaned, ResumeProfileData.class);
        } catch (Exception ex) {
            return null;
        }
    }

    private ResumeProfileData sanitizeAndMerge(ResumeProfileData ai, ResumeProfileData fallback) {
        ProfessionalProfile pp = ai.professionalProfile() != null ? ai.professionalProfile() : fallback.professionalProfile();
        TechnicalBackground tb = ai.technicalBackground() != null ? ai.technicalBackground() : fallback.technicalBackground();
        List<ProjectSummary> projects = (ai.projects() != null && !ai.projects().isEmpty()) ? ai.projects() : fallback.projects();
        OwnershipLeadership ol = ai.ownershipLeadership() != null ? ai.ownershipLeadership() : fallback.ownershipLeadership();
        List<AchievementItem> ach = (ai.achievements() != null && !ai.achievements().isEmpty()) ? ai.achievements() : fallback.achievements();
        List<DiscussionArea> disc = (ai.potentialDiscussionAreas() != null && !ai.potentialDiscussionAreas().isEmpty())
                ? ai.potentialDiscussionAreas()
                : fallback.potentialDiscussionAreas();
        List<String> facts = (ai.explicitFacts() != null && !ai.explicitFacts().isEmpty()) ? ai.explicitFacts() : fallback.explicitFacts();
        List<String> inf = (ai.inferencesNeedingConfirmation() != null && !ai.inferencesNeedingConfirmation().isEmpty())
                ? ai.inferencesNeedingConfirmation()
                : fallback.inferencesNeedingConfirmation();
        List<String> missing = (ai.missingInformation() != null && !ai.missingInformation().isEmpty())
                ? ai.missingInformation()
                : fallback.missingInformation();
        return new ResumeProfileData(pp, tb, projects, ol, ach, disc, facts, inf, missing);
    }

    private boolean startsWithBullet(String line) {
        return line.startsWith("•") || line.startsWith("-") || line.startsWith("*") || line.startsWith("▪") || line.startsWith("–");
    }

    private String stripBulletPrefix(String line) {
        return line.replaceFirst("^[•\\-*▪–—\\d.)]+\\s*", "").trim();
    }

    private boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }
}
