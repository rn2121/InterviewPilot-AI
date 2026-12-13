package com.interviewpilot.roadmap;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Idempotently enriches all 46 stages across the College Student and Working Professional
 * career roadmaps with deep, actionable stage & topic-level learning instructions, linked
 * DSA problems, mini-projects, revision plans, and server-gradeable checkpoint assessments.
 */
@Component
@Order(8)
public class RoadmapCurriculumEnricher implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(RoadmapCurriculumEnricher.class);
    private static final String SEED_PATH = "roadmap-seed/enriched-roadmaps.json";

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public RoadmapCurriculumEnricher(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        ClassPathResource res = new ClassPathResource(SEED_PATH);
        if (!res.exists()) {
            log.warn("[RoadmapCurriculumEnricher] Seed file missing: {}", SEED_PATH);
            return;
        }
        try (InputStream is = res.getInputStream()) {
            List<Map<String, Object>> stages = objectMapper.readValue(is, new TypeReference<>() {});
            int updated = 0;
            for (Map<String, Object> s : stages) {
                String stageId = String.valueOf(s.get("stageId"));
                int rows = jdbc.update("""
                        UPDATE roadmap_stages
                        SET learning_objective = ?,
                            prerequisites_json = ?,
                            recommended_order_json = ?,
                            daily_target = ?,
                            weekly_target = ?,
                            dsa_questions_json = ?,
                            mini_project_json = ?,
                            revision_plan = ?,
                            assessment_json = ?,
                            completion_criteria_json = ?,
                            expected_outcome = ?,
                            next_stage_recommendation = ?,
                            topic_details_json = ?
                        WHERE id = ?
                        """,
                        String.valueOf(s.getOrDefault("learningObjective", "")),
                        objectMapper.writeValueAsString(s.getOrDefault("prerequisites", List.of())),
                        objectMapper.writeValueAsString(s.getOrDefault("recommendedOrder", List.of())),
                        String.valueOf(s.getOrDefault("dailyTarget", "")),
                        String.valueOf(s.getOrDefault("weeklyTarget", "")),
                        objectMapper.writeValueAsString(s.getOrDefault("dsaQuestions", List.of())),
                        objectMapper.writeValueAsString(s.get("miniProject")),
                        String.valueOf(s.getOrDefault("revisionPlan", "")),
                        objectMapper.writeValueAsString(s.get("assessment")),
                        objectMapper.writeValueAsString(s.getOrDefault("completionCriteria", List.of())),
                        String.valueOf(s.getOrDefault("expectedOutcome", "")),
                        String.valueOf(s.getOrDefault("nextStageRecommendation", "")),
                        objectMapper.writeValueAsString(s.getOrDefault("topics", List.of())),
                        stageId
                );
                updated += rows;
            }
            if (updated > 0) {
                log.info("[RoadmapCurriculumEnricher] Enriched {} career roadmap stages with deep topic guides & assessments", updated);
            }
        } catch (Exception ex) {
            log.error("[RoadmapCurriculumEnricher] Failed to enrich roadmaps: {}", ex.getMessage(), ex);
        }
    }
}
