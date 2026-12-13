package com.interviewpilot.hld;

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

/**
 * Idempotently synchronizes the comprehensive HLD Learning & Interview Preparation
 * curriculum (13 modules, 52 concepts), 11-category Interview Question Bank,
 * 16 Real-World System Design Examples, and 8-type Practice & Assessment Bank
 * into PostgreSQL on application startup.
 */
@Component
@Order(21)
public class HldCatalogBootstrapRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(HldCatalogBootstrapRunner.class);

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public HldCatalogBootstrapRunner(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            int topics = syncTopics();
            int concepts = syncConcepts("hld-seed/concepts-part1-foundations.json")
                    + syncConcepts("hld-seed/concepts-part2-data-scale.json")
                    + syncConcepts("hld-seed/concepts-part3-distributed-advanced.json");
            int questions = syncInterviewQuestions("hld-seed/interview-questions.json");
            int examples = syncDesignExamples("hld-seed/design-examples-part1.json")
                    + syncDesignExamples("hld-seed/design-examples-part2.json");
            int exercises = syncPracticeExercises("hld-seed/practice-exercises.json");

            log.info("[HldCatalogBootstrap] Synchronized HLD catalog: topics={}, concepts={}, interviewQuestions={}, designExamples={}, practiceExercises={}",
                    topics, concepts, questions, examples, exercises);
        } catch (Exception ex) {
            log.error("[HldCatalogBootstrap] Failed synchronizing HLD curriculum seed data", ex);
            throw new IllegalStateException("HLD curriculum seed bootstrap failed", ex);
        }
    }

    private int syncTopics() throws Exception {
        List<Map<String, Object>> list = readJsonList("hld-seed/topics.json");
        for (Map<String, Object> t : list) {
            String id = str(t.get("id"));
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM hld_topics WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE hld_topics
                        SET slug = ?, module_number = ?, title = ?, subtitle = ?, description = ?,
                            estimated_minutes = ?, sort_order = ?
                        WHERE id = ?
                        """,
                        str(t.get("slug")), num(t.get("moduleNumber")), str(t.get("title")),
                        str(t.get("subtitle")), str(t.get("description")),
                        num(t.get("estimatedMinutes")), num(t.get("sortOrder")), id);
            } else {
                jdbc.update("""
                        INSERT INTO hld_topics (id, slug, module_number, title, subtitle, description, estimated_minutes, sort_order)
                        VALUES (?,?,?,?,?,?,?,?)
                        """,
                        id, str(t.get("slug")), num(t.get("moduleNumber")), str(t.get("title")),
                        str(t.get("subtitle")), str(t.get("description")),
                        num(t.get("estimatedMinutes")), num(t.get("sortOrder")));
            }
        }
        return list.size();
    }

    private int syncConcepts(String path) throws Exception {
        List<Map<String, Object>> list = readJsonList(path);
        for (Map<String, Object> c : list) {
            String id = str(c.get("id"));
            String contentJson = objectMapper.writeValueAsString(c.get("content"));
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM hld_concepts WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE hld_concepts
                        SET topic_id = ?, slug = ?, category_group = ?, title = ?, difficulty = ?,
                            read_minutes = ?, sort_order = ?, summary = ?, content_json = ?
                        WHERE id = ?
                        """,
                        str(c.get("topicId")), str(c.get("slug")), (String) c.get("categoryGroup"),
                        str(c.get("title")), str(c.get("difficulty")), num(c.get("readMinutes")),
                        num(c.get("sortOrder")), str(c.get("summary")), contentJson, id);
            } else {
                jdbc.update("""
                        INSERT INTO hld_concepts (id, topic_id, slug, category_group, title, difficulty, read_minutes, sort_order, summary, content_json)
                        VALUES (?,?,?,?,?,?,?,?,?,?)
                        """,
                        id, str(c.get("topicId")), str(c.get("slug")), (String) c.get("categoryGroup"),
                        str(c.get("title")), str(c.get("difficulty")), num(c.get("readMinutes")),
                        num(c.get("sortOrder")), str(c.get("summary")), contentJson);
            }
        }
        return list.size();
    }

    private int syncInterviewQuestions(String path) throws Exception {
        List<Map<String, Object>> list = readJsonList(path);
        for (Map<String, Object> q : list) {
            String id = str(q.get("id"));
            String stepsJson = objectMapper.writeValueAsString(q.get("stepByStepReasoning"));
            String tradeOffsJson = objectMapper.writeValueAsString(q.get("tradeOffs"));
            String followJson = objectMapper.writeValueAsString(q.get("followUpQuestions"));
            String mistakesJson = objectMapper.writeValueAsString(q.get("commonMistakes"));
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM hld_interview_questions WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE hld_interview_questions
                        SET category = ?, topic_slug = ?, difficulty = ?, question_title = ?,
                            what_interviewer_expects = ?, detailed_explanation = ?, step_by_step_json = ?,
                            interview_ready_answer = ?, real_world_example = ?, diagram_mermaid = ?,
                            trade_offs_json = ?, follow_up_json = ?, common_mistakes_json = ?, sort_order = ?
                        WHERE id = ?
                        """,
                        str(q.get("category")), str(q.get("topicSlug")), str(q.get("difficulty")),
                        str(q.get("questionTitle")), str(q.get("whatInterviewerExpects")),
                        str(q.get("detailedExplanation")), stepsJson, str(q.get("interviewReadyAnswer")),
                        str(q.get("realWorldExample")), (String) q.get("diagramMermaid"),
                        tradeOffsJson, followJson, mistakesJson, num(q.get("sortOrder")), id);
            } else {
                jdbc.update("""
                        INSERT INTO hld_interview_questions
                            (id, category, topic_slug, difficulty, question_title, what_interviewer_expects,
                             detailed_explanation, step_by_step_json, interview_ready_answer, real_world_example,
                             diagram_mermaid, trade_offs_json, follow_up_json, common_mistakes_json, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                        id, str(q.get("category")), str(q.get("topicSlug")), str(q.get("difficulty")),
                        str(q.get("questionTitle")), str(q.get("whatInterviewerExpects")),
                        str(q.get("detailedExplanation")), stepsJson, str(q.get("interviewReadyAnswer")),
                        str(q.get("realWorldExample")), (String) q.get("diagramMermaid"),
                        tradeOffsJson, followJson, mistakesJson, num(q.get("sortOrder")));
            }
        }
        return list.size();
    }

    private int syncDesignExamples(String path) throws Exception {
        List<Map<String, Object>> list = readJsonList(path);
        for (Map<String, Object> e : list) {
            String id = str(e.get("id"));
            String conceptsJson = objectMapper.writeValueAsString(e.get("conceptsCovered"));
            String walkthroughJson = objectMapper.writeValueAsString(e.get("walkthrough"));
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM hld_design_examples WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE hld_design_examples
                        SET problem_id = ?, slug = ?, title = ?, subtitle = ?, difficulty = ?,
                            estimated_minutes = ?, concepts_covered_json = ?, walkthrough_json = ?, sort_order = ?
                        WHERE id = ?
                        """,
                        str(e.get("problemId")), str(e.get("slug")), str(e.get("title")), str(e.get("subtitle")),
                        str(e.get("difficulty")), num(e.get("estimatedMinutes")), conceptsJson, walkthroughJson,
                        num(e.get("sortOrder")), id);
            } else {
                jdbc.update("""
                        INSERT INTO hld_design_examples
                            (id, problem_id, slug, title, subtitle, difficulty, estimated_minutes,
                             concepts_covered_json, walkthrough_json, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?)
                        """,
                        id, str(e.get("problemId")), str(e.get("slug")), str(e.get("title")), str(e.get("subtitle")),
                        str(e.get("difficulty")), num(e.get("estimatedMinutes")), conceptsJson, walkthroughJson,
                        num(e.get("sortOrder")));
            }
        }
        return list.size();
    }

    private int syncPracticeExercises(String path) throws Exception {
        List<Map<String, Object>> list = readJsonList(path);
        for (Map<String, Object> p : list) {
            String id = str(p.get("id"));
            String optionsJson = p.get("options") != null ? objectMapper.writeValueAsString(p.get("options")) : null;
            String rubricJson = p.get("rubricKeywords") != null ? objectMapper.writeValueAsString(p.get("rubricKeywords")) : null;
            Integer correctIdx = p.get("correctOptionIndex") != null ? num(p.get("correctOptionIndex")) : null;
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM hld_practice_exercises WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE hld_practice_exercises
                        SET exercise_type = ?, topic_slug = ?, difficulty = ?, title = ?, prompt = ?,
                            diagram_mermaid = ?, options_json = ?, correct_option_index = ?, model_answer = ?,
                            detailed_explanation = ?, rubric_keywords_json = ?, linked_example_id = ?, sort_order = ?
                        WHERE id = ?
                        """,
                        str(p.get("exerciseType")), str(p.get("topicSlug")), str(p.get("difficulty")),
                        str(p.get("title")), str(p.get("prompt")), (String) p.get("diagramMermaid"),
                        optionsJson, correctIdx, str(p.get("modelAnswer")), str(p.get("detailedExplanation")),
                        rubricJson, (String) p.get("linkedExampleId"), num(p.get("sortOrder")), id);
            } else {
                jdbc.update("""
                        INSERT INTO hld_practice_exercises
                            (id, exercise_type, topic_slug, difficulty, title, prompt, diagram_mermaid,
                             options_json, correct_option_index, model_answer, detailed_explanation,
                             rubric_keywords_json, linked_example_id, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                        id, str(p.get("exerciseType")), str(p.get("topicSlug")), str(p.get("difficulty")),
                        str(p.get("title")), str(p.get("prompt")), (String) p.get("diagramMermaid"),
                        optionsJson, correctIdx, str(p.get("modelAnswer")), str(p.get("detailedExplanation")),
                        rubricJson, (String) p.get("linkedExampleId"), num(p.get("sortOrder")));
            }
        }
        return list.size();
    }

    private List<Map<String, Object>> readJsonList(String classpath) throws Exception {
        ClassPathResource res = new ClassPathResource(classpath);
        try (InputStream is = res.getInputStream()) {
            return objectMapper.readValue(is, new TypeReference<>() {});
        }
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static int num(Object o) {
        return o instanceof Number n ? n.intValue() : Integer.parseInt(String.valueOf(o));
    }
}
