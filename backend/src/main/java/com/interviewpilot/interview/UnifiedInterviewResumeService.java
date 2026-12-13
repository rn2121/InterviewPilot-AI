package com.interviewpilot.interview;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.integration.FileStorageService;
import com.interviewpilot.integration.FileStorageService.StoredFileDescriptor;
import com.interviewpilot.interview.managerial.ManagerialDtos.AchievementItem;
import com.interviewpilot.interview.managerial.ManagerialDtos.OwnershipLeadership;
import com.interviewpilot.interview.managerial.ManagerialDtos.ProfessionalProfile;
import com.interviewpilot.interview.managerial.ManagerialDtos.ProjectSummary;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeProfileData;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeSummaryResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.TechnicalBackground;
import com.interviewpilot.interview.managerial.ResumeAnalyzerService;
import com.interviewpilot.interview.managerial.ResumeAnalyzerService.AnalysisResult;
import com.interviewpilot.interview.managerial.ResumeDocumentParser;
import com.interviewpilot.interview.managerial.ResumeDocumentParser.ParsedResumeDocument;
import com.interviewpilot.interview.managerial.UserResumeEntity;
import com.interviewpilot.interview.managerial.UserResumeRepository;
import jakarta.transaction.Transactional;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/**
 * Unified Resume Upload, Parsing, Confirmation, and Secure Storage Service
 * available identically to BOTH College Students and Working Professionals.
 */
@Service
public class UnifiedInterviewResumeService {

    private static final Logger log = LoggerFactory.getLogger(UnifiedInterviewResumeService.class);

    private static final String PRIVACY_NOTICE =
            "Stored privately in restricted backend storage for interview personalization only. Never publicly accessible or stored in browser localStorage. You can edit parsed fields, replace, or permanently delete your resume at any time.";

    public record UnifiedConfirmResumeRequest(
            ResumeProfileData confirmedProfile,
            String currentRole,
            String totalExperience,
            List<String> companies,
            List<String> skills,
            List<String> projects,
            List<String> achievements,
            String educationNote
    ) {}

    public record ConfirmedResumeContext(
            UUID resumeId,
            String filename,
            ResumeProfileData profile
    ) {}

    private final ResumeDocumentParser documentParser;
    private final ResumeAnalyzerService analyzerService;
    private final FileStorageService fileStorageService;
    private final UserResumeRepository resumeRepository;
    private final ObjectMapper objectMapper;
    private final AppProperties properties;

    public UnifiedInterviewResumeService(
            ResumeDocumentParser documentParser,
            ResumeAnalyzerService analyzerService,
            FileStorageService fileStorageService,
            UserResumeRepository resumeRepository,
            ObjectMapper objectMapper,
            AppProperties properties
    ) {
        this.documentParser = documentParser;
        this.analyzerService = analyzerService;
        this.fileStorageService = fileStorageService;
        this.resumeRepository = resumeRepository;
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    @Transactional
    public ResumeSummaryResponse uploadAndAnalyzeResume(UUID userId, MultipartFile file) {
        ParsedResumeDocument parsed = documentParser.validateAndExtract(file);
        AnalysisResult analysis = analyzerService.analyzeResumeText(parsed.extractedText());

        StoredFileDescriptor stored = fileStorageService.storePrivateResume(
                userId, parsed.extension(), parsed.canonicalContentType(), parsed.rawBytes()
        );

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        List<UserResumeEntity> priorActive = resumeRepository.findByUserIdAndActiveTrue(userId);
        for (UserResumeEntity old : priorActive) {
            old.setActive(false);
            old.setStatus("DELETED");
            old.setDeletedAt(now);
            old.setUpdatedAt(now);
            old.setExtractedTextSummary(null);
            resumeRepository.save(old);
            fileStorageService.deletePrivateObject(old.getStorageKey());
        }

        int retentionDays = Math.max(1, properties.getStorage().getResumeRetentionDays());
        UserResumeEntity entity = new UserResumeEntity();
        entity.setId(UUID.randomUUID());
        entity.setUserId(userId);
        entity.setOriginalFilename(parsed.sanitizedFilename());
        entity.setContentType(parsed.canonicalContentType());
        entity.setFileExtension(parsed.extension());
        entity.setFileSizeBytes(stored.sizeBytes());
        entity.setSha256Hash(parsed.sha256Hash());
        entity.setStorageProvider(stored.storageProvider());
        entity.setStorageKey(stored.objectKey());
        entity.setExtractedCharCount(parsed.extractedText().length());
        entity.setExtractedTextSummary(analysis.analysisSource());
        entity.setParsedProfileJson(writeJson(analysis.profile()));
        entity.setConfirmedProfileJson(null);
        entity.setStatus("PARSED");
        entity.setActive(true);
        entity.setExpiresAt(now.plusDays(retentionDays));
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        resumeRepository.save(entity);

        log.info("[UnifiedResume] Uploaded & analyzed resumeId={} userId={} ext={} bytes={} chars={} source={}",
                entity.getId(), userId, entity.getFileExtension(), entity.getFileSizeBytes(),
                entity.getExtractedCharCount(), analysis.analysisSource());

        return toResumeResponse(entity, analysis.profile(), null);
    }

    public ResumeSummaryResponse getCurrentResume(UUID userId) {
        return resumeRepository.findFirstByUserIdAndActiveTrueOrderByCreatedAtDesc(userId)
                .map(this::mapResumeEntity)
                .orElse(null);
    }

    @Transactional
    public ResumeSummaryResponse confirmResumeProfile(UUID userId, UUID resumeId, UnifiedConfirmResumeRequest req) {
        UserResumeEntity entity = requireOwnedActiveResume(userId, resumeId);
        ResumeProfileData parsed = readProfile(entity.getParsedProfileJson());

        ResumeProfileData confirmed;
        if (req != null && req.confirmedProfile() != null) {
            confirmed = req.confirmedProfile();
        } else {
            ProfessionalProfile baseProf = parsed.professionalProfile() != null
                    ? parsed.professionalProfile()
                    : new ProfessionalProfile("", List.of(), "", List.of(), List.of(), "");
            TechnicalBackground baseTech = parsed.technicalBackground() != null
                    ? parsed.technicalBackground()
                    : new TechnicalBackground(List.of(), List.of(), List.of(), List.of(), List.of(), List.of());

            ProfessionalProfile updatedProf = new ProfessionalProfile(
                    req != null && req.currentRole() != null && !req.currentRole().isBlank() ? req.currentRole().trim() : baseProf.currentRole(),
                    baseProf.previousRoles(),
                    req != null && req.totalExperience() != null && !req.totalExperience().isBlank() ? req.totalExperience().trim() : baseProf.totalExperience(),
                    req != null && req.companies() != null ? cleanList(req.companies()) : baseProf.companies(),
                    baseProf.jobTitles(),
                    req != null && req.educationNote() != null && !req.educationNote().isBlank() ? req.educationNote().trim() : baseProf.careerProgression()
            );

            TechnicalBackground updatedTech = req != null && req.skills() != null
                    ? new TechnicalBackground(cleanList(req.skills()), baseTech.frameworks(), baseTech.databases(), baseTech.cloudPlatforms(), baseTech.infrastructure(), baseTech.tools())
                    : baseTech;

            List<ProjectSummary> updatedProjects = req != null && req.projects() != null
                    ? cleanList(req.projects()).stream()
                            .map(p -> new ProjectSummary(p, "Candidate-confirmed project", List.of(), List.of(), List.of(), List.of()))
                            .toList()
                    : parsed.projects();

            List<AchievementItem> updatedAchievements = req != null && req.achievements() != null
                    ? cleanList(req.achievements()).stream()
                            .map(a -> new AchievementItem(a, "achievement", "", false))
                            .toList()
                    : parsed.achievements();

            confirmed = new ResumeProfileData(
                    updatedProf,
                    updatedTech,
                    updatedProjects,
                    parsed.ownershipLeadership(),
                    updatedAchievements,
                    parsed.potentialDiscussionAreas(),
                    parsed.explicitFacts(),
                    parsed.inferencesNeedingConfirmation(),
                    parsed.missingInformation()
            );
        }

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        entity.setConfirmedProfileJson(writeJson(confirmed));
        entity.setStatus("CONFIRMED");
        entity.setConfirmedAt(now);
        entity.setUpdatedAt(now);
        resumeRepository.save(entity);

        return toResumeResponse(entity, parsed, confirmed);
    }

    @Transactional
    public void deleteResume(UUID userId, UUID resumeId) {
        UserResumeEntity entity = requireOwnedActiveResume(userId, resumeId);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        entity.setActive(false);
        entity.setStatus("DELETED");
        entity.setDeletedAt(now);
        entity.setUpdatedAt(now);
        entity.setExtractedTextSummary(null);
        resumeRepository.save(entity);
        fileStorageService.deletePrivateObject(entity.getStorageKey());
    }

    public ConfirmedResumeContext requireConfirmedResume(UUID userId, UUID requestedResumeId) {
        UserResumeEntity entity = requestedResumeId != null
                ? resumeRepository.findByIdAndUserIdAndActiveTrue(requestedResumeId, userId)
                        .orElseThrow(() -> ApiException.badRequest("Uploaded resume not found. Please upload and confirm your resume before starting an interview."))
                : resumeRepository.findFirstByUserIdAndActiveTrueOrderByCreatedAtDesc(userId)
                        .orElseThrow(() -> ApiException.badRequest("Please upload and confirm your resume before starting an AI Mock Interview."));

        if (!"CONFIRMED".equalsIgnoreCase(entity.getStatus()) || entity.getConfirmedProfileJson() == null) {
            throw ApiException.badRequest("Please review and confirm your parsed resume details before selecting and starting an interview round.");
        }

        return new ConfirmedResumeContext(
                entity.getId(),
                entity.getOriginalFilename(),
                readProfile(entity.getConfirmedProfileJson())
        );
    }

    public ConfirmedResumeContext findConfirmedResumeOptional(UUID userId) {
        return resumeRepository.findFirstByUserIdAndActiveTrueOrderByCreatedAtDesc(userId)
                .filter(e -> "CONFIRMED".equalsIgnoreCase(e.getStatus()) && e.getConfirmedProfileJson() != null)
                .map(e -> new ConfirmedResumeContext(e.getId(), e.getOriginalFilename(), readProfile(e.getConfirmedProfileJson())))
                .orElse(null);
    }

    private UserResumeEntity requireOwnedActiveResume(UUID userId, UUID resumeId) {
        return resumeRepository.findByIdAndUserIdAndActiveTrue(resumeId, userId)
                .orElseThrow(() -> ApiException.notFound("Active resume not found for this account."));
    }

    private ResumeSummaryResponse mapResumeEntity(UserResumeEntity entity) {
        ResumeProfileData parsed = readProfile(entity.getParsedProfileJson());
        ResumeProfileData confirmed = entity.getConfirmedProfileJson() != null
                ? readProfile(entity.getConfirmedProfileJson())
                : null;
        return toResumeResponse(entity, parsed, confirmed);
    }

    private ResumeSummaryResponse toResumeResponse(
            UserResumeEntity entity,
            ResumeProfileData parsed,
            ResumeProfileData confirmed
    ) {
        return new ResumeSummaryResponse(
                entity.getId(),
                entity.getOriginalFilename(),
                entity.getFileExtension(),
                entity.getFileSizeBytes(),
                entity.getStatus(),
                "CONFIRMED".equalsIgnoreCase(entity.getStatus()),
                entity.getExtractedCharCount(),
                entity.getCreatedAt() != null ? entity.getCreatedAt().toInstant().toString() : null,
                entity.getConfirmedAt() != null ? entity.getConfirmedAt().toInstant().toString() : null,
                entity.getExpiresAt() != null ? entity.getExpiresAt().toInstant().toString() : null,
                parsed,
                confirmed,
                entity.getExtractedTextSummary() != null ? entity.getExtractedTextSummary() : "deterministic_text_parser",
                PRIVACY_NOTICE
        );
    }

    private String writeJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to serialize resume profile", ex);
        }
    }

    private ResumeProfileData readProfile(String json) {
        try {
            return objectMapper.readValue(json, ResumeProfileData.class);
        } catch (Exception ex) {
            return new ResumeProfileData(
                    new ProfessionalProfile("", List.of(), "", List.of(), List.of(), ""),
                    new TechnicalBackground(List.of(), List.of(), List.of(), List.of(), List.of(), List.of()),
                    List.of(),
                    new OwnershipLeadership(List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), false),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of("Resume profile required recovery")
            );
        }
    }

    private List<String> cleanList(List<String> items) {
        List<String> out = new ArrayList<>();
        if (items != null) {
            for (String item : items) {
                if (item != null && !item.isBlank()) out.add(item.trim());
            }
        }
        return out;
    }
}
