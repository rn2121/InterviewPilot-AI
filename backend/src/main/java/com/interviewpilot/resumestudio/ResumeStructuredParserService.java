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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * Extracts structured ResumeStructuredData directly from extracted PDF/DOCX text.
 *
 * Honesty & Anti-Fabrication Guarantee:
 * - Strictly parses ONLY facts present in the uploaded text.
 * - Never invents missing contact info, dates, titles, companies, GPAs, or metrics.
 * - Records transparent parsing warnings whenever fields could not be reliably extracted
 *   so the user can review and confirm before running ATS analysis.
 */
@Service
public class ResumeStructuredParserService {

    private static final Pattern EMAIL_PATTERN = Pattern.compile("[a-zA-Z0-9._%+\\-]+@[a-zA-Z0-9.\\-]+\\.[a-zA-Z]{2,}");
    private static final Pattern PHONE_PATTERN = Pattern.compile("(?:\\+?\\d{1,3}[\\s.\\-]?)?(?:\\(?\\d{3,5}\\)?[\\s.\\-]?)?\\d{3,5}[\\s.\\-]?\\d{4,5}");
    private static final Pattern LINKEDIN_PATTERN = Pattern.compile("(?:https?://)?(?:www\\.)?linkedin\\.com/in/[a-zA-Z0-9\\-_%]+/?", Pattern.CASE_INSENSITIVE);
    private static final Pattern GITHUB_PATTERN = Pattern.compile("(?:https?://)?(?:www\\.)?github\\.com/[a-zA-Z0-9\\-_]+/?", Pattern.CASE_INSENSITIVE);
    private static final Pattern URL_PATTERN = Pattern.compile("https?://[a-zA-Z0-9.\\-]+(?:/[a-zA-Z0-9._~:/?#\\[\\]@!$&'()*+,;=%\\-]*)?", Pattern.CASE_INSENSITIVE);
    private static final Pattern DATE_RANGE_PATTERN = Pattern.compile(
            "((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?\\s+\\d{4}|\\d{4})\\s*(?:-|–|—|to)\\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?\\s+\\d{4}|Present|Current|\\d{4})",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern GPA_PATTERN = Pattern.compile("(?:CGPA|GPA|Percentage)\\s*[:\\-]?\\s*([0-9.]+(?:/[0-9.]+|%)?)", Pattern.CASE_INSENSITIVE);

    public record StructuredParseResult(
            ResumeStructuredData data,
            List<String> warnings,
            String detectedExperienceMode
    ) {}

    public StructuredParseResult parseExtractedText(String extractedText) {
        List<String> warnings = new ArrayList<>();
        if (extractedText == null || extractedText.isBlank()) {
            warnings.add("No readable text was found in the uploaded file.");
            return new StructuredParseResult(ResumeStructuredData.empty(), warnings, "FRESHER");
        }

        List<String> lines = new ArrayList<>();
        for (String rawLine : extractedText.split("\n")) {
            String trimmed = rawLine.trim();
            if (!trimmed.isEmpty()) {
                lines.add(trimmed);
            }
        }

        // 1. Contact & Personal Info extraction
        String email = firstMatch(EMAIL_PATTERN, extractedText);
        String phone = extractPhone(extractedText);
        String linkedin = firstMatch(LINKEDIN_PATTERN, extractedText);
        String github = firstMatch(GITHUB_PATTERN, extractedText);
        String portfolio = extractPortfolio(extractedText, linkedin, github);
        String fullName = extractFullName(lines, email);
        String location = extractLocation(lines);
        String headline = extractHeadline(lines, fullName, email);

        if (fullName.isBlank()) {
            warnings.add("Full name could not be identified with high confidence. Please confirm it below.");
        }
        if (email.isBlank()) {
            warnings.add("No email address was detected in the resume header.");
        }
        if (phone.isBlank()) {
            warnings.add("No phone number was detected in the resume header.");
        }

        // 2. Split text into canonical sections
        Map<String, List<String>> sections = partitionSections(lines);

        String summary = String.join(" ", sections.getOrDefault("summary", List.of())).trim();
        List<WorkExperienceItem> workExp = parseWorkExperience(sections.getOrDefault("experience", List.of()));
        List<EducationItem> education = parseEducation(sections.getOrDefault("education", List.of()));
        List<SkillGroup> skills = parseSkills(sections.getOrDefault("skills", List.of()), extractedText);
        List<ProjectItem> projects = parseProjects(sections.getOrDefault("projects", List.of()));
        List<CertificationItem> certifications = parseCertifications(sections.getOrDefault("certifications", List.of()));
        List<AchievementItem> achievements = parseAchievements(sections.getOrDefault("achievements", List.of()));
        List<PublicationItem> publications = parsePublications(sections.getOrDefault("publications", List.of()));

        if (education.isEmpty()) {
            warnings.add("Education section was not clearly detected — please verify or add your degree details.");
        }
        if (skills.isEmpty()) {
            warnings.add("Technical skills section was not clearly detected — review and organize your verified skills.");
        }
        if (workExp.isEmpty() && projects.isEmpty()) {
            warnings.add("Neither Work Experience nor Projects headings were automatically recognized. Confirm parsed entries before analysis.");
        }

        String experienceMode = workExp.size() >= 1 && !looksOnlyInternship(workExp)
                ? "EXPERIENCED"
                : "FRESHER";

        ResumeStructuredData structured = new ResumeStructuredData(
                new PersonalInfo(fullName, headline, email, phone, location, linkedin, github, portfolio),
                summary,
                workExp,
                education,
                skills,
                projects,
                certifications,
                achievements,
                publications,
                List.of()
        );

        return new StructuredParseResult(structured, warnings, experienceMode);
    }

    private Map<String, List<String>> partitionSections(List<String> lines) {
        Map<String, List<String>> sections = new LinkedHashMap<>();
        String activeSection = "header";
        sections.put(activeSection, new ArrayList<>());

        for (String line : lines) {
            String detectedHeading = classifySectionHeading(line);
            if (detectedHeading != null) {
                activeSection = detectedHeading;
                sections.computeIfAbsent(activeSection, k -> new ArrayList<>());
                continue;
            }
            sections.computeIfAbsent(activeSection, k -> new ArrayList<>()).add(line);
        }
        return sections;
    }

    private String classifySectionHeading(String line) {
        String clean = line.replaceAll("[:|\\-_=•*#]+", " ").replaceAll("\\s+", " ").trim();
        if (clean.isEmpty() || clean.length() > 48 || clean.split(" ").length > 5) {
            return null;
        }
        String lower = clean.toLowerCase(Locale.ROOT);
        if (lower.equals("summary") || lower.equals("professional summary") || lower.equals("profile")
                || lower.equals("career objective") || lower.equals("objective") || lower.equals("about me")) {
            return "summary";
        }
        if (lower.equals("experience") || lower.equals("work experience") || lower.equals("professional experience")
                || lower.equals("employment history") || lower.equals("internships") || lower.equals("internship experience")) {
            return "experience";
        }
        if (lower.equals("education") || lower.equals("academic background") || lower.equals("academics")
                || lower.equals("academic qualifications")) {
            return "education";
        }
        if (lower.equals("skills") || lower.equals("technical skills") || lower.equals("core competencies")
                || lower.equals("technologies") || lower.equals("skills and technologies")) {
            return "skills";
        }
        if (lower.equals("projects") || lower.equals("academic projects") || lower.equals("personal projects")
                || lower.equals("key projects") || lower.equals("selected projects")) {
            return "projects";
        }
        if (lower.equals("certifications") || lower.equals("licenses and certifications") || lower.equals("certificates")) {
            return "certifications";
        }
        if (lower.equals("achievements") || lower.equals("awards") || lower.equals("honors")
                || lower.equals("honors and awards") || lower.equals("accomplishments")) {
            return "achievements";
        }
        if (lower.equals("publications") || lower.equals("research") || lower.equals("research publications")) {
            return "publications";
        }
        return null;
    }

    private List<WorkExperienceItem> parseWorkExperience(List<String> lines) {
        if (lines.isEmpty()) return List.of();
        List<WorkExperienceItem> items = new ArrayList<>();
        String currentRole = "";
        String currentCompany = "";
        String startDate = "";
        String endDate = "";
        List<String> bullets = new ArrayList<>();

        for (String line : lines) {
            if (isBulletLine(line)) {
                bullets.add(stripBullet(line));
                continue;
            }
            Matcher dm = DATE_RANGE_PATTERN.matcher(line);
            boolean hasDate = dm.find();
            if (hasDate || line.contains("|") || line.contains("—") || line.contains(" - ")) {
                if (!currentRole.isBlank() || !currentCompany.isBlank() || !bullets.isEmpty()) {
                    items.add(new WorkExperienceItem(
                            shortId(),
                            currentCompany,
                            currentRole,
                            "",
                            startDate,
                            endDate,
                            endDate.equalsIgnoreCase("Present") || endDate.equalsIgnoreCase("Current"),
                            new ArrayList<>(bullets)
                    ));
                    bullets.clear();
                }
                startDate = hasDate ? dm.group(1).trim() : "";
                endDate = hasDate ? dm.group(2).trim() : "";
                String stripped = hasDate ? line.replace(dm.group(0), "").trim() : line;
                String[] parts = stripped.split("\\s*(?:\\||—|–|\\bat\\b)\\s*", 2);
                currentRole = parts[0].replaceAll("[,\\-|]+$", "").trim();
                currentCompany = parts.length > 1 ? parts[1].replaceAll("[,\\-|]+$", "").trim() : "";
            } else if (currentRole.isBlank()) {
                currentRole = line;
            } else if (currentCompany.isBlank() && bullets.isEmpty() && line.length() < 80) {
                currentCompany = line;
            } else {
                bullets.add(line);
            }
        }
        if (!currentRole.isBlank() || !currentCompany.isBlank() || !bullets.isEmpty()) {
            items.add(new WorkExperienceItem(
                    shortId(),
                    currentCompany,
                    currentRole,
                    "",
                    startDate,
                    endDate,
                    endDate.equalsIgnoreCase("Present") || endDate.equalsIgnoreCase("Current"),
                    new ArrayList<>(bullets)
            ));
        }
        return items;
    }

    private List<EducationItem> parseEducation(List<String> lines) {
        if (lines.isEmpty()) return List.of();
        List<EducationItem> items = new ArrayList<>();
        String institution = "";
        String degree = "";
        String startDate = "";
        String endDate = "";
        String gpa = "";
        List<String> coursework = new ArrayList<>();

        for (String line : lines) {
            Matcher gm = GPA_PATTERN.matcher(line);
            if (gm.find() && gpa.isBlank()) {
                gpa = gm.group(1).trim();
            }
            Matcher dm = DATE_RANGE_PATTERN.matcher(line);
            if (dm.find()) {
                if (!institution.isBlank() && !degree.isBlank()) {
                    items.add(new EducationItem(shortId(), institution, degree, "", "", startDate, endDate, gpa, new ArrayList<>(coursework)));
                    institution = "";
                    degree = "";
                    gpa = "";
                    coursework.clear();
                }
                startDate = dm.group(1).trim();
                endDate = dm.group(2).trim();
            }
            String lower = line.toLowerCase(Locale.ROOT);
            if (lower.startsWith("coursework") || lower.startsWith("relevant coursework")) {
                String rest = line.contains(":") ? line.substring(line.indexOf(':') + 1) : line;
                for (String c : rest.split(",")) {
                    if (!c.trim().isEmpty()) coursework.add(c.trim());
                }
            } else if (lower.contains("b.tech") || lower.contains("b.e.") || lower.contains("bachelor")
                    || lower.contains("m.tech") || lower.contains("master") || lower.contains("b.sc")
                    || lower.contains("mca") || lower.contains("bca") || lower.contains("degree")
                    || lower.contains("computer science") || lower.contains("engineering")) {
                if (degree.isBlank()) {
                    degree = DATE_RANGE_PATTERN.matcher(line).replaceAll("").trim();
                } else if (institution.isBlank()) {
                    institution = DATE_RANGE_PATTERN.matcher(line).replaceAll("").trim();
                }
            } else if (institution.isBlank()) {
                institution = DATE_RANGE_PATTERN.matcher(line).replaceAll("").trim();
            } else if (degree.isBlank()) {
                degree = DATE_RANGE_PATTERN.matcher(line).replaceAll("").trim();
            }
        }
        if (!institution.isBlank() || !degree.isBlank()) {
            items.add(new EducationItem(shortId(), institution, degree, "", "", startDate, endDate, gpa, coursework));
        }
        return items;
    }

    private List<SkillGroup> parseSkills(List<String> lines, String fullText) {
        List<SkillGroup> groups = new ArrayList<>();
        for (String line : lines) {
            String cleaned = stripBullet(line);
            if (cleaned.contains(":")) {
                String[] parts = cleaned.split(":", 2);
                String category = parts[0].trim();
                List<String> skills = splitSkillList(parts[1]);
                if (!category.isEmpty() && !skills.isEmpty()) {
                    groups.add(new SkillGroup(shortId(), category, skills));
                }
            } else {
                List<String> skills = splitSkillList(cleaned);
                if (!skills.isEmpty()) {
                    groups.add(new SkillGroup(shortId(), "Technical Skills", skills));
                }
            }
        }
        if (groups.isEmpty()) {
            // Fallback: detect explicitly mentioned standard technical keywords ONLY if present in text
            List<String> detected = detectExplicitTechnicalSkills(fullText);
            if (!detected.isEmpty()) {
                groups.add(new SkillGroup(shortId(), "Detected Technical Skills", detected));
            }
        }
        return groups;
    }

    private List<ProjectItem> parseProjects(List<String> lines) {
        if (lines.isEmpty()) return List.of();
        List<ProjectItem> projects = new ArrayList<>();
        String name = "";
        String techStack = "";
        String link = "";
        List<String> bullets = new ArrayList<>();

        for (String line : lines) {
            if (isBulletLine(line)) {
                bullets.add(stripBullet(line));
                continue;
            }
            if (!name.isBlank() && (!bullets.isEmpty() || line.contains("|") || line.contains("—"))) {
                projects.add(new ProjectItem(shortId(), name, "", techStack, link, "", "", new ArrayList<>(bullets)));
                bullets.clear();
                techStack = "";
                link = "";
                name = "";
            }
            if (name.isBlank()) {
                String foundUrl = firstMatch(URL_PATTERN, line);
                link = foundUrl;
                String withoutUrl = foundUrl.isEmpty() ? line : line.replace(foundUrl, "").trim();
                String[] parts = withoutUrl.split("\\s*(?:\\||—|–)\\s*", 2);
                name = parts[0].trim();
                if (parts.length > 1) {
                    techStack = parts[1].trim();
                }
            } else {
                bullets.add(line);
            }
        }
        if (!name.isBlank() || !bullets.isEmpty()) {
            projects.add(new ProjectItem(shortId(), name, "", techStack, link, "", "", bullets));
        }
        return projects;
    }

    private List<CertificationItem> parseCertifications(List<String> lines) {
        List<CertificationItem> items = new ArrayList<>();
        for (String line : lines) {
            String clean = stripBullet(line);
            if (clean.isBlank()) continue;
            String[] parts = clean.split("\\s*(?:\\||—|–|-)\\s*", 2);
            items.add(new CertificationItem(
                    shortId(),
                    parts[0].trim(),
                    parts.length > 1 ? parts[1].trim() : "",
                    "",
                    firstMatch(URL_PATTERN, clean)
            ));
        }
        return items;
    }

    private List<AchievementItem> parseAchievements(List<String> lines) {
        List<AchievementItem> items = new ArrayList<>();
        for (String line : lines) {
            String clean = stripBullet(line);
            if (clean.isBlank()) continue;
            String title = clean.length() > 70 ? clean.substring(0, 70).trim() + "..." : clean;
            items.add(new AchievementItem(shortId(), title, clean, ""));
        }
        return items;
    }

    private List<PublicationItem> parsePublications(List<String> lines) {
        List<PublicationItem> items = new ArrayList<>();
        for (String line : lines) {
            String clean = stripBullet(line);
            if (clean.isBlank()) continue;
            items.add(new PublicationItem(shortId(), clean, "", "", firstMatch(URL_PATTERN, clean)));
        }
        return items;
    }

    private List<String> splitSkillList(String raw) {
        Set<String> out = new LinkedHashSet<>();
        for (String part : raw.split("[,|•;]+")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty() && trimmed.length() <= 45) {
                out.add(trimmed);
            }
        }
        return new ArrayList<>(out);
    }

    private List<String> detectExplicitTechnicalSkills(String text) {
        String lower = " " + text.toLowerCase(Locale.ROOT) + " ";
        List<String> catalog = List.of(
                "Java", "Python", "C++", "JavaScript", "TypeScript", "Go", "Kotlin", "SQL",
                "Spring Boot", "Spring Security", "Hibernate", "React", "Next.js", "Node.js", "Express",
                "PostgreSQL", "MySQL", "MongoDB", "Redis", "Kafka", "Docker", "Kubernetes", "AWS", "GCP", "Git"
        );
        List<String> found = new ArrayList<>();
        for (String skill : catalog) {
            String needle = skill.toLowerCase(Locale.ROOT);
            Pattern p = Pattern.compile("(?<![a-z0-9])" + Pattern.quote(needle) + "(?![a-z0-9])");
            if (p.matcher(lower).find()) {
                found.add(skill);
            }
        }
        return found;
    }

    private String extractFullName(List<String> lines, String email) {
        for (int i = 0; i < Math.min(4, lines.size()); i++) {
            String line = lines.get(i);
            if (line.contains("@") || line.toLowerCase(Locale.ROOT).contains("http")
                    || line.matches(".*\\d{4,}.*") || classifySectionHeading(line) != null) {
                continue;
            }
            String[] words = line.split("\\s+");
            if (words.length >= 2 && words.length <= 4 && line.length() <= 50) {
                return line;
            }
        }
        return "";
    }

    private String extractHeadline(List<String> lines, String fullName, String email) {
        for (int i = 0; i < Math.min(5, lines.size()); i++) {
            String line = lines.get(i);
            if (line.equals(fullName) || line.contains("@") || line.matches(".*\\d{6,}.*")
                    || classifySectionHeading(line) != null) {
                continue;
            }
            String lower = line.toLowerCase(Locale.ROOT);
            if (lower.contains("engineer") || lower.contains("developer") || lower.contains("student")
                    || lower.contains("architect") || lower.contains("intern") || lower.contains("analyst")) {
                return line.length() <= 90 ? line : "";
            }
        }
        return "";
    }

    private String extractLocation(List<String> lines) {
        Pattern cityPattern = Pattern.compile(
                "\\b(Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Delhi|Noida|Gurugram|Chennai|Kolkata|Jaipur|Ahmedabad|San Francisco|New York|Seattle|Austin|London|Remote|India|USA)\\b",
                Pattern.CASE_INSENSITIVE
        );
        for (int i = 0; i < Math.min(6, lines.size()); i++) {
            Matcher m = cityPattern.matcher(lines.get(i));
            if (m.find()) {
                return m.group(1);
            }
        }
        return "";
    }

    private String extractPhone(String text) {
        Matcher m = PHONE_PATTERN.matcher(text);
        while (m.find()) {
            String candidate = m.group().trim();
            String digits = candidate.replaceAll("\\D", "");
            if (digits.length() >= 10 && digits.length() <= 13) {
                return candidate;
            }
        }
        return "";
    }

    private String extractPortfolio(String text, String linkedin, String github) {
        Matcher m = URL_PATTERN.matcher(text);
        while (m.find()) {
            String url = m.group().trim();
            if (!url.equalsIgnoreCase(linkedin) && !url.equalsIgnoreCase(github)
                    && !url.toLowerCase(Locale.ROOT).contains("linkedin.com")
                    && !url.toLowerCase(Locale.ROOT).contains("github.com")) {
                return url;
            }
        }
        return "";
    }

    private boolean looksOnlyInternship(List<WorkExperienceItem> exp) {
        return exp.stream().allMatch(e -> {
            String r = (e.role() != null ? e.role() : "").toLowerCase(Locale.ROOT);
            return r.contains("intern") || r.contains("trainee");
        });
    }

    private boolean isBulletLine(String line) {
        return line.startsWith("•") || line.startsWith("-") || line.startsWith("*")
                || line.startsWith("▪") || line.startsWith("–") || line.startsWith("◦");
    }

    private String stripBullet(String line) {
        return line.replaceFirst("^[•\\-*▪–◦]+\\s*", "").trim();
    }

    private String firstMatch(Pattern p, String text) {
        Matcher m = p.matcher(text);
        return m.find() ? m.group().trim() : "";
    }

    private String shortId() {
        return UUID.randomUUID().toString().substring(0, 8);
    }
}
