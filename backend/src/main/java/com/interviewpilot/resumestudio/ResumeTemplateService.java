package com.interviewpilot.resumestudio;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.resumestudio.ResumeStudioDtos.ResumeTemplateView;
import jakarta.annotation.PostConstruct;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Serves and idempotently seeds the 8 distinct original Resume Studio templates
 * and enforces backend entitlement checks for Pro templates.
 */
@Service
public class ResumeTemplateService {

    private static final Logger log = LoggerFactory.getLogger(ResumeTemplateService.class);

    public record TemplateDefinition(
            String id,
            String name,
            String shortDescription,
            String category,
            String candidateLevel,
            String layoutType,
            String atsCompatibility,
            int atsScoreRating,
            String atsNotes,
            List<String> filterTags,
            String defaultAccent,
            String defaultFont,
            boolean isPremium,
            int sortOrder
    ) {}

    private static final List<TemplateDefinition> CATALOG = List.of(
            new TemplateDefinition(
                    "classic-ats",
                    "Classic ATS Resume",
                    "Single-column traditional layout with standard headings and crisp horizontal rules built for maximum ATS parser reliability.",
                    "General Professional",
                    "All Levels",
                    "SINGLE_COLUMN_CLASSIC",
                    "HIGH_ATS",
                    99,
                    "Pure single-column hierarchy with standard section titles, zero tables, and clean linear text order for ATS systems.",
                    List.of("ATS-friendly", "General Professional", "Fresher", "Experienced"),
                    "#1E293B",
                    "Georgia",
                    false,
                    1
            ),
            new TemplateDefinition(
                    "modern-professional",
                    "Modern Professional Resume",
                    "Clean contemporary header band with refined accent typography and balanced section spacing for modern tech & corporate roles.",
                    "General Professional",
                    "All Levels",
                    "ACCENT_HEADER_MODERN",
                    "HIGH_ATS",
                    95,
                    "Linear single-column body with a subtle top header accent and standard headings for strong ATS compatibility.",
                    List.of("ATS-friendly", "General Professional", "Experienced", "Fresher"),
                    "#6D28D9",
                    "Inter",
                    false,
                    2
            ),
            new TemplateDefinition(
                    "software-engineer",
                    "Software Engineer Resume",
                    "Engineering-focused layout prioritizing grouped technical skills, engineering experience, and production projects with scannable metrics.",
                    "Software Engineering",
                    "Fresher & Experienced",
                    "TECHNICAL_SKILLS_FIRST",
                    "HIGH_ATS",
                    98,
                    "Single-column SWE format favored by product engineering recruiters; structured skills taxonomy parses cleanly across ATS engines.",
                    List.of("ATS-friendly", "Software Engineering", "Fresher", "Experienced"),
                    "#0F766E",
                    "Inter",
                    false,
                    3
            ),
            new TemplateDefinition(
                    "java-backend",
                    "Java Backend Developer Resume",
                    "Tailored for Java, Spring Boot, microservices, and database engineering roles with clear system architecture and API delivery highlights.",
                    "Backend",
                    "Fresher & Experienced",
                    "BACKEND_ARCHITECTURE_GRID",
                    "HIGH_ATS",
                    97,
                    "Linear ATS-friendly hierarchy emphasizing backend stacks (Java, Spring, SQL, Redis, Cloud) and distributed systems deliverables.",
                    List.of("ATS-friendly", "Backend", "Software Engineering", "Experienced"),
                    "#1D4ED8",
                    "Inter",
                    false,
                    4
            ),
            new TemplateDefinition(
                    "college-fresher",
                    "College Fresher Resume",
                    "Student-first layout elevating Education, Technical Skills, Academic & Personal Projects, Internships, and Coding Achievements without empty work gaps.",
                    "Fresher",
                    "College Student / Fresher",
                    "EDUCATION_PROJECTS_FIRST",
                    "HIGH_ATS",
                    98,
                    "Designed specifically for campus placements and internships: leads with education and projects while maintaining strict ATS cleanliness.",
                    List.of("ATS-friendly", "Fresher", "Software Engineering"),
                    "#7C3AED",
                    "Inter",
                    false,
                    5
            ),
            new TemplateDefinition(
                    "full-stack",
                    "Full Stack Developer Resume",
                    "Product-oriented split metadata header and structured frontend/backend project showcase highlighting shipped applications and stack breadth.",
                    "Full Stack",
                    "Fresher & Experienced",
                    "PRODUCT_STACK_SHOWCASE",
                    "GOOD_ATS",
                    93,
                    "Single-column main reading flow with compact skill badges and project tech tags; preserves clean reading order in PDF/DOCX parsers.",
                    List.of("ATS-friendly", "Full Stack", "Software Engineering", "Experienced"),
                    "#0EA5E9",
                    "Inter",
                    true,
                    6
            ),
            new TemplateDefinition(
                    "experienced-pro",
                    "Experienced Professional Resume",
                    "Career-progression layout featuring a prominent executive summary, structured tenure timeline, and leadership/architecture achievements.",
                    "Experienced",
                    "Experienced (3+ Years)",
                    "CAREER_TIMELINE_PRO",
                    "HIGH_ATS",
                    96,
                    "Clean left-aligned date cadence and high-signal impact structure built for senior engineers, leads, and hiring managers.",
                    List.of("ATS-friendly", "Experienced", "Software Engineering", "General Professional"),
                    "#312E81",
                    "Inter",
                    true,
                    7
            ),
            new TemplateDefinition(
                    "minimal-executive",
                    "Minimal Executive Resume",
                    "Refined editorial two-column sidebar layout with understated typography and generous whitespace for senior and leadership portfolios.",
                    "General Professional",
                    "Senior / Executive",
                    "TWO_COLUMN_EXECUTIVE",
                    "CREATIVE_ATS_WARNING",
                    84,
                    "ATS Compatibility Notice: Uses a refined two-column visual sidebar. Looks polished for direct recruiter sharing, but older ATS parsers can occasionally reorder multi-column text — prefer Classic ATS or Experienced Professional for strict ATS portals.",
                    List.of("Experienced", "General Professional"),
                    "#334155",
                    "Georgia",
                    true,
                    8
            )
    );

    private static final Map<String, TemplateDefinition> BY_ID = CATALOG.stream()
            .collect(Collectors.toMap(TemplateDefinition::id, Function.identity()));

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final EntitlementService entitlementService;

    public ResumeTemplateService(
            JdbcTemplate jdbc,
            ObjectMapper objectMapper,
            EntitlementService entitlementService
    ) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.entitlementService = entitlementService;
    }

    @PostConstruct
    public void ensureTemplatesSeeded() {
        try {
            for (TemplateDefinition t : CATALOG) {
                Integer exists = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM resume_templates WHERE id = ?",
                        Integer.class,
                        t.id()
                );
                if (exists != null && exists > 0) {
                    continue;
                }
                String tagsJson = objectMapper.writeValueAsString(t.filterTags());
                jdbc.update(
                        """
                        INSERT INTO resume_templates (
                            id, name, short_description, category, candidate_level,
                            layout_type, ats_compatibility, ats_score_rating, ats_notes,
                            filter_tags_json, default_accent, default_font, is_premium, sort_order
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        t.id(), t.name(), t.shortDescription(), t.category(), t.candidateLevel(),
                        t.layoutType(), t.atsCompatibility(), t.atsScoreRating(), t.atsNotes(),
                        tagsJson, t.defaultAccent(), t.defaultFont(), t.isPremium(), t.sortOrder()
                );
            }
        } catch (Exception ex) {
            log.warn("[ResumeTemplateService] Deferred template seed check: {}", ex.getMessage());
        }
    }

    public List<ResumeTemplateView> listTemplates(UUID userId, String filterTag) {
        boolean isPro = entitlementService.hasActiveProSubscription(userId);
        String normFilter = filterTag != null ? filterTag.trim().toLowerCase(Locale.ROOT) : "";

        return CATALOG.stream()
                .filter(t -> normFilter.isEmpty()
                        || "all".equals(normFilter)
                        || t.category().toLowerCase(Locale.ROOT).contains(normFilter)
                        || t.filterTags().stream().anyMatch(tag -> tag.toLowerCase(Locale.ROOT).equals(normFilter)))
                .map(t -> toView(t, isPro))
                .toList();
    }

    public TemplateDefinition requireValidTemplate(String templateId) {
        String id = (templateId == null || templateId.isBlank()) ? "classic-ats" : templateId.trim();
        TemplateDefinition def = BY_ID.get(id);
        if (def == null) {
            throw ApiException.badRequest("Unknown resume template: " + id);
        }
        return def;
    }

    public TemplateDefinition requireAccessibleTemplate(UUID userId, String templateId) {
        TemplateDefinition def = requireValidTemplate(templateId);
        if (def.isPremium()) {
            entitlementService.requireAccess(userId, "resume-template-" + def.id(), "resume_template", false);
        }
        return def;
    }

    public String templateNameOrDefault(String templateId) {
        TemplateDefinition def = BY_ID.get(templateId);
        return def != null ? def.name() : "Classic ATS Resume";
    }

    public List<String> defaultSectionOrder(String experienceMode) {
        if ("EXPERIENCED".equalsIgnoreCase(experienceMode)) {
            return List.of(
                    "summary",
                    "workExperience",
                    "technicalSkills",
                    "projects",
                    "achievements",
                    "education",
                    "certifications",
                    "publications",
                    "additionalInfo"
            );
        }
        return List.of(
                "summary",
                "education",
                "technicalSkills",
                "projects",
                "workExperience",
                "achievements",
                "certifications",
                "publications",
                "additionalInfo"
        );
    }

    private ResumeTemplateView toView(TemplateDefinition t, boolean isPro) {
        return new ResumeTemplateView(
                t.id(),
                t.name(),
                t.shortDescription(),
                t.category(),
                t.candidateLevel(),
                t.layoutType(),
                t.atsCompatibility(),
                t.atsScoreRating(),
                t.atsNotes(),
                t.filterTags(),
                t.defaultAccent(),
                t.defaultFont(),
                t.isPremium(),
                !t.isPremium() || isPro,
                t.sortOrder()
        );
    }
}
