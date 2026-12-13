package com.interviewpilot.lld;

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
 * Idempotently synchronizes the comprehensive LLD Learning & Interview Preparation
 * curriculum, 21+ Design Patterns, Interview Question Bank, 14 Real-World Design Examples,
 * and Practice & Assessment Bank into PostgreSQL on application startup.
 */
@Component
@Order(20)
public class LldCatalogBootstrapRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(LldCatalogBootstrapRunner.class);

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public LldCatalogBootstrapRunner(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            int topics = syncTopics();
            int concepts = syncConcepts("lld-seed/concepts-core.json")
                    + syncConcepts("lld-seed/concepts-patterns-creational-structural.json")
                    + syncConcepts("lld-seed/concepts-patterns-behavioral-advanced.json");
            int questions = syncInterviewQuestions("lld-seed/interview-questions.json");
            int examples = syncDesignExamples("lld-seed/design-examples-part1.json")
                    + syncDesignExamples("lld-seed/design-examples-part2.json");
            int exercises = syncPracticeExercises("lld-seed/practice-exercises.json");

            log.info("[LldCatalogBootstrap] Synchronized LLD catalog: topics={}, concepts={}, interviewQuestions={}, designExamples={}, practiceExercises={}",
                    topics, concepts, questions, examples, exercises);
        } catch (Exception ex) {
            log.error("[LldCatalogBootstrap] Failed synchronizing LLD curriculum seed data", ex);
            throw new IllegalStateException("LLD curriculum seed bootstrap failed", ex);
        }
    }

    private int syncTopics() throws Exception {
        List<Map<String, Object>> list = readJsonList("lld-seed/topics.json");
        for (Map<String, Object> t : list) {
            String id = str(t.get("id"));
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM lld_topics WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE lld_topics
                        SET slug = ?, module_number = ?, title = ?, subtitle = ?, description = ?,
                            estimated_minutes = ?, sort_order = ?
                        WHERE id = ?
                        """,
                        str(t.get("slug")), num(t.get("moduleNumber")), str(t.get("title")),
                        str(t.get("subtitle")), str(t.get("description")),
                        num(t.get("estimatedMinutes")), num(t.get("sortOrder")), id);
            } else {
                jdbc.update("""
                        INSERT INTO lld_topics (id, slug, module_number, title, subtitle, description, estimated_minutes, sort_order)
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
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM lld_concepts WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE lld_concepts
                        SET topic_id = ?, slug = ?, category_group = ?, title = ?, difficulty = ?,
                            read_minutes = ?, sort_order = ?, summary = ?, content_json = ?
                        WHERE id = ?
                        """,
                        str(c.get("topicId")), str(c.get("slug")), (String) c.get("categoryGroup"),
                        str(c.get("title")), str(c.get("difficulty")), num(c.get("readMinutes")),
                        num(c.get("sortOrder")), str(c.get("summary")), contentJson, id);
            } else {
                jdbc.update("""
                        INSERT INTO lld_concepts (id, topic_id, slug, category_group, title, difficulty, read_minutes, sort_order, summary, content_json)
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
            String followJson = objectMapper.writeValueAsString(q.get("followUpQuestions"));
            String mistakesJson = objectMapper.writeValueAsString(q.get("commonMistakes"));
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM lld_interview_questions WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE lld_interview_questions
                        SET category = ?, topic_slug = ?, difficulty = ?, question_title = ?,
                            what_interviewer_expects = ?, detailed_explanation = ?, step_by_step_json = ?,
                            interview_ready_answer = ?, practical_example = ?, diagram_mermaid = ?,
                            follow_up_json = ?, common_mistakes_json = ?, sort_order = ?
                        WHERE id = ?
                        """,
                        str(q.get("category")), str(q.get("topicSlug")), str(q.get("difficulty")),
                        str(q.get("questionTitle")), str(q.get("whatInterviewerExpects")),
                        str(q.get("detailedExplanation")), stepsJson, str(q.get("interviewReadyAnswer")),
                        str(q.get("practicalExample")), (String) q.get("diagramMermaid"),
                        followJson, mistakesJson, num(q.get("sortOrder")), id);
            } else {
                jdbc.update("""
                        INSERT INTO lld_interview_questions
                            (id, category, topic_slug, difficulty, question_title, what_interviewer_expects,
                             detailed_explanation, step_by_step_json, interview_ready_answer, practical_example,
                             diagram_mermaid, follow_up_json, common_mistakes_json, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                        id, str(q.get("category")), str(q.get("topicSlug")), str(q.get("difficulty")),
                        str(q.get("questionTitle")), str(q.get("whatInterviewerExpects")),
                        str(q.get("detailedExplanation")), stepsJson, str(q.get("interviewReadyAnswer")),
                        str(q.get("practicalExample")), (String) q.get("diagramMermaid"),
                        followJson, mistakesJson, num(q.get("sortOrder")));
            }
        }
        return list.size();
    }

    private int syncDesignExamples(String path) throws Exception {
        List<Map<String, Object>> list = readJsonList(path);
        for (Map<String, Object> e : list) {
            String id = str(e.get("id"));
            String problemId = str(e.get("problemId"));
            String conceptsJson = objectMapper.writeValueAsString(e.get("conceptsCovered"));
            String walkthroughJson = objectMapper.writeValueAsString(e.get("walkthrough"));
            // Ensure parent row exists in system_design_problems for FK integrity
            Integer probExists = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM system_design_problems WHERE id = ?", Integer.class, problemId);
            if (probExists == null || probExists == 0) {
                jdbc.update("""
                        INSERT INTO system_design_problems
                            (id, category_id, title, subtitle, difficulty, estimated_minutes, tags_json,
                             problem_statement, details_json, is_free, price_inr, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                        problemId, "LLD", str(e.get("title")), str(e.get("subtitle")),
                        str(e.get("difficulty")), num(e.get("estimatedMinutes")), conceptsJson,
                        str(e.get("subtitle")), "{}", true, 0, num(e.get("sortOrder")));
            }
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM lld_design_examples WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE lld_design_examples
                        SET problem_id = ?, slug = ?, title = ?, subtitle = ?, difficulty = ?,
                            estimated_minutes = ?, concepts_covered_json = ?, walkthrough_json = ?, sort_order = ?
                        WHERE id = ?
                        """,
                        str(e.get("problemId")), str(e.get("slug")), str(e.get("title")), str(e.get("subtitle")),
                        str(e.get("difficulty")), num(e.get("estimatedMinutes")), conceptsJson, walkthroughJson,
                        num(e.get("sortOrder")), id);
            } else {
                jdbc.update("""
                        INSERT INTO lld_design_examples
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
            Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM lld_practice_exercises WHERE id = ?", Integer.class, id);
            if (exists != null && exists > 0) {
                jdbc.update("""
                        UPDATE lld_practice_exercises
                        SET exercise_type = ?, topic_slug = ?, difficulty = ?, title = ?, prompt = ?,
                            diagram_mermaid = ?, options_json = ?, correct_option_index = ?, model_answer = ?,
                            detailed_explanation = ?, rubric_keywords_json = ?, linked_problem_id = ?, sort_order = ?
                        WHERE id = ?
                        """,
                        str(p.get("exerciseType")), str(p.get("topicSlug")), str(p.get("difficulty")),
                        str(p.get("title")), str(p.get("prompt")), (String) p.get("diagramMermaid"),
                        optionsJson, correctIdx, str(p.get("modelAnswer")), str(p.get("detailedExplanation")),
                        rubricJson, (String) p.get("linkedProblemId"), num(p.get("sortOrder")), id);
            } else {
                jdbc.update("""
                        INSERT INTO lld_practice_exercises
                            (id, exercise_type, topic_slug, difficulty, title, prompt, diagram_mermaid,
                             options_json, correct_option_index, model_answer, detailed_explanation,
                             rubric_keywords_json, linked_problem_id, sort_order)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                        id, str(p.get("exerciseType")), str(p.get("topicSlug")), str(p.get("difficulty")),
                        str(p.get("title")), str(p.get("prompt")), (String) p.get("diagramMermaid"),
                        optionsJson, correctIdx, str(p.get("modelAnswer")), str(p.get("detailedExplanation")),
                        rubricJson, (String) p.get("linkedProblemId"), num(p.get("sortOrder")));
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
