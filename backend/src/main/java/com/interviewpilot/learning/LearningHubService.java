package com.interviewpilot.learning;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import jakarta.transaction.Transactional;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class LearningHubService {

    public record LessonView(
            String id, String courseId, String moduleId, String title,
            String summary, int readMinutes, String difficulty,
            boolean isFree, int priceInr, boolean completed, String accessStatus,
            List<Map<String, Object>> sections,
            List<String> keyTakeaways
    ) {}

    public record CourseView(
            String id, String title, String subtitle, String category,
            String level, int estimatedHours, boolean isFree, int priceInr,
            int totalLessons, int completedLessons,
            List<LessonView> lessons
    ) {}

    private final JdbcTemplate jdbc;
    private final EntitlementService entitlementService;
    private final CryptoAndJsonUtils jsonUtils;

    public LearningHubService(JdbcTemplate jdbc, EntitlementService entitlementService, CryptoAndJsonUtils jsonUtils) {
        this.jdbc = jdbc;
        this.entitlementService = entitlementService;
        this.jsonUtils = jsonUtils;
    }

    public List<CourseView> listCourses(UUID userId) {
        Set<String> done = new HashSet<>(jdbc.queryForList(
                "SELECT item_id FROM lesson_progress WHERE user_id = ? AND item_kind = 'LESSON' AND completed = TRUE",
                String.class, userId
        ));

        Map<String, List<Map<String, Object>>> lessonsByCourse = new java.util.HashMap<>();
        for (Map<String, Object> row : jdbc.queryForList("SELECT * FROM learning_lessons ORDER BY sort_order ASC")) {
            lessonsByCourse.computeIfAbsent(String.valueOf(row.get("course_id")), k -> new java.util.ArrayList<>())
                    .add(row);
        }

        return jdbc.query("SELECT * FROM learning_courses ORDER BY sort_order ASC", (rs, idx) -> {
            String cid = rs.getString("id");
            boolean courseFree = rs.getBoolean("is_free");
            int coursePrice = rs.getInt("price_inr");
            List<LessonView> lessons = lessonsByCourse.getOrDefault(cid, List.of()).stream()
                    .map(row -> mapLessonRow(userId, cid, courseFree, coursePrice, done, row))
                    .toList();
            int completedCnt = (int) lessons.stream().filter(LessonView::completed).count();
            return new CourseView(
                    cid, rs.getString("title"), rs.getString("subtitle"), rs.getString("category"),
                    rs.getString("level"), rs.getInt("estimated_hours"), courseFree, coursePrice,
                    lessons.size(), completedCnt, lessons
            );
        });
    }

    public CourseView getCourse(UUID userId, String courseId) {
        return listCourses(userId).stream()
                .filter(c -> c.id().equals(courseId))
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("Learning course not found: " + courseId));
    }

    @Transactional
    public Map<String, Object> setLessonCompleted(UUID userId, String lessonId, boolean completed) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT l.id, l.title, l.is_free, c.is_free AS course_free, c.title AS course_title FROM learning_lessons l JOIN learning_courses c ON c.id = l.course_id WHERE l.id = ?",
                lessonId
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("Learning lesson not found: " + lessonId);
        }
        Map<String, Object> row = rows.getFirst();
        boolean free = Boolean.TRUE.equals(row.get("is_free")) && Boolean.TRUE.equals(row.get("course_free"));
        entitlementService.requireAccess(userId, lessonId, "learning_lesson", free);

        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM lesson_progress WHERE user_id = ? AND item_kind = 'LESSON' AND item_id = ?",
                Integer.class, userId, lessonId
        );
        if (completed) {
            if (cnt == null || cnt == 0) {
                jdbc.update("INSERT INTO lesson_progress (id, user_id, item_kind, item_id, completed) VALUES (?,?, 'LESSON', ?, TRUE)",
                        UUID.randomUUID(), userId, lessonId);
                jdbc.update("INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, href) VALUES (?,?,?,?,?,?,?)",
                        UUID.randomUUID(), userId, "lesson", "Completed \"" + row.get("title") + "\"",
                        row.get("course_title") + " · Learning Hub", "Done", "/learning-hub");
            }
        } else {
            jdbc.update("DELETE FROM lesson_progress WHERE user_id = ? AND item_kind = 'LESSON' AND item_id = ?", userId, lessonId);
        }
        return Map.of("lessonId", lessonId, "completed", completed);
    }

    private LessonView mapLessonRow(UUID userId, String courseId, boolean courseFree, int coursePrice, Set<String> done, Map<String, Object> row) {
        String lid = String.valueOf(row.get("id"));
        boolean free = Boolean.TRUE.equals(row.get("is_free")) && courseFree;
        int rowPrice = row.get("price_inr") instanceof Number n ? n.intValue() : 0;
        int price = rowPrice > 0 ? rowPrice : coursePrice;
        EntitlementService.AccessCheckResult check =
                entitlementService.checkAccess(userId, lid, "learning_lesson", free);
        List<Map<String, Object>> sections = check.allowed()
                ? jsonUtils.fromJson((String) row.get("sections_json"), new TypeReference<>() {}, List.of())
                : List.of();
        List<String> takeaways = check.allowed()
                ? jsonUtils.fromJson((String) row.get("key_takeaways_json"), new TypeReference<>() {}, List.of())
                : List.of();
        return new LessonView(
                lid, courseId, String.valueOf(row.get("module_id")), String.valueOf(row.get("title")),
                String.valueOf(row.get("summary")),
                row.get("read_minutes") instanceof Number n ? n.intValue() : 10,
                String.valueOf(row.get("difficulty")),
                free, price, done.contains(lid), check.accessStatus(), sections, takeaways
        );
    }
}
