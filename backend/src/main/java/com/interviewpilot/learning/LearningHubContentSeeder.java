package com.interviewpilot.learning;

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
 * Idempotent Learning Hub content synchronizer.
 * Upgrades short legacy lessons in PostgreSQL to full 15-section structured lessons
 * and seeds additional Core CS / OOP / Backend API Gateway lessons while preserving
 * all existing lesson IDs, bookmarks, entitlements, and user completion progress.
 */
@Component
@Order(12)
public class LearningHubContentSeeder implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(LearningHubContentSeeder.class);

    private static final List<String> SEED_FILES = List.of(
            "learning-seed/learning-hub-enriched-part1.json",
            "learning-seed/learning-hub-enriched-part2.json"
    );

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public LearningHubContentSeeder(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    public record SeedModule(String id, String title, int sortOrder) {}

    public record SeedCourse(
            String id,
            String title,
            String subtitle,
            String category,
            String level,
            int estimatedHours,
            boolean isFree,
            int priceInr,
            int sortOrder,
            List<SeedModule> modules
    ) {}

    public record SeedLesson(
            String id,
            String courseId,
            String moduleId,
            String title,
            String summary,
            int readMinutes,
            String difficulty,
            boolean isFree,
            int priceInr,
            int sortOrder,
            List<String> keyTakeaways,
            List<Map<String, Object>> sections
    ) {}

    public record SeedBundle(List<SeedCourse> courses, List<SeedLesson> lessons) {}

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        int coursesAdded = 0;
        int lessonsUpserted = 0;

        for (String path : SEED_FILES) {
            ClassPathResource resource = new ClassPathResource(path);
            if (!resource.exists()) continue;
            try (InputStream is = resource.getInputStream()) {
                SeedBundle bundle = objectMapper.readValue(is, SeedBundle.class);
                if (bundle.courses() != null) {
                    for (SeedCourse c : bundle.courses()) {
                        Long exists = jdbc.queryForObject(
                                "SELECT COUNT(*) FROM learning_courses WHERE id = ?", Long.class, c.id());
                        if (exists == null || exists == 0) {
                            jdbc.update("""
                                    INSERT INTO learning_courses
                                        (id, title, subtitle, category, level, estimated_hours, is_free, price_inr, sort_order)
                                    VALUES (?,?,?,?,?,?,?,?,?)
                                    """,
                                    c.id(), c.title(), c.subtitle(), c.category(), c.level(),
                                    c.estimatedHours(), c.isFree(), c.priceInr(), c.sortOrder());
                            coursesAdded++;
                        }
                        if (c.modules() != null) {
                            for (SeedModule m : c.modules()) {
                                Long mExists = jdbc.queryForObject(
                                        "SELECT COUNT(*) FROM learning_modules WHERE id = ?", Long.class, m.id());
                                if (mExists == null || mExists == 0) {
                                    jdbc.update("""
                                            INSERT INTO learning_modules (id, course_id, title, sort_order)
                                            VALUES (?,?,?,?)
                                            """, m.id(), c.id(), m.title(), m.sortOrder());
                                }
                            }
                        }
                    }
                }

                if (bundle.lessons() != null) {
                    for (SeedLesson l : bundle.lessons()) {
                        String sectionsJson = objectMapper.writeValueAsString(l.sections());
                        String takeawaysJson = objectMapper.writeValueAsString(l.keyTakeaways());
                        Long exists = jdbc.queryForObject(
                                "SELECT COUNT(*) FROM learning_lessons WHERE id = ?", Long.class, l.id());
                        if (exists == null || exists == 0) {
                            jdbc.update("""
                                    INSERT INTO learning_lessons
                                        (id, course_id, module_id, title, summary, read_minutes, difficulty,
                                         is_free, price_inr, sections_json, key_takeaways_json, sort_order)
                                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                                    """,
                                    l.id(), l.courseId(), l.moduleId(), l.title(), l.summary(),
                                    l.readMinutes(), l.difficulty(), l.isFree(), l.priceInr(),
                                    sectionsJson, takeawaysJson, l.sortOrder());
                            lessonsUpserted++;
                        } else {
                            // Enrich existing short lesson while preserving ID, entitlements, bookmarks, and lesson_progress
                            jdbc.update("""
                                    UPDATE learning_lessons
                                    SET title = ?, summary = ?, read_minutes = ?, difficulty = ?,
                                        sections_json = ?, key_takeaways_json = ?, sort_order = ?
                                    WHERE id = ?
                                    """,
                                    l.title(), l.summary(), l.readMinutes(), l.difficulty(),
                                    sectionsJson, takeawaysJson, l.sortOrder(), l.id());
                            lessonsUpserted++;
                        }
                    }
                }
            } catch (Exception ex) {
                log.error("[LearningHubContentSeeder] Failed loading {}: {}", path, ex.getMessage(), ex);
            }
        }

        if (coursesAdded > 0 || lessonsUpserted > 0) {
            log.info("[LearningHubContentSeeder] Synchronized Learning Hub: +{} courses, {} enriched lessons",
                    coursesAdded, lessonsUpserted);
        }
    }
}
