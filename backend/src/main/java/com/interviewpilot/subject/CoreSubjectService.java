package com.interviewpilot.subject;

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
public class CoreSubjectService {

    public record SubjectSummary(
            String id, String name, String shortName, String tagline,
            String description, String icon, boolean isFree, int priceInr,
            int topicCount, int completedTopics, String accessStatus
    ) {}

    public record SubjectTopicDetail(
            String id, String subjectId, String title, String summary,
            int readMinutes, String difficulty, boolean isFree, int priceInr,
            boolean completed, String accessStatus,
            List<Map<String, Object>> theorySections,
            List<Map<String, Object>> interviewQuestions
    ) {}

    public record SubjectDetailResponse(
            SubjectSummary subject,
            List<SubjectTopicDetail> topics
    ) {}

    private final JdbcTemplate jdbc;
    private final EntitlementService entitlementService;
    private final CryptoAndJsonUtils jsonUtils;

    public CoreSubjectService(JdbcTemplate jdbc, EntitlementService entitlementService, CryptoAndJsonUtils jsonUtils) {
        this.jdbc = jdbc;
        this.entitlementService = entitlementService;
        this.jsonUtils = jsonUtils;
    }

    public List<SubjectSummary> listSubjects(UUID userId) {
        Set<String> completed = loadCompletedIds(userId, "CORE_TOPIC");
        Map<String, List<String>> topicsBySubject = new java.util.HashMap<>();
        jdbc.query("SELECT id, subject_id FROM subject_topics", rs -> {
            topicsBySubject.computeIfAbsent(rs.getString("subject_id"), k -> new java.util.ArrayList<>())
                    .add(rs.getString("id"));
        });
        return jdbc.query("SELECT * FROM subjects ORDER BY sort_order ASC", (rs, idx) -> {
            String sid = rs.getString("id");
            boolean free = rs.getBoolean("is_free");
            List<String> topicIds = topicsBySubject.getOrDefault(sid, List.of());
            int done = (int) topicIds.stream().filter(completed::contains).count();
            String access = entitlementService.checkAccess(userId, sid, "core_subject_mock", free).accessStatus();
            return new SubjectSummary(
                    sid, rs.getString("name"), rs.getString("short_name"), rs.getString("tagline"),
                    rs.getString("description"), rs.getString("icon"), free, rs.getInt("price_inr"),
                    topicIds.size(), done, access
            );
        });
    }

    public SubjectDetailResponse getSubjectDetail(UUID userId, String subjectId) {
        SubjectSummary subject = listSubjects(userId).stream()
                .filter(s -> s.id().equals(subjectId))
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("Core subject not found: " + subjectId));

        Set<String> completed = loadCompletedIds(userId, "CORE_TOPIC");
        List<SubjectTopicDetail> topics = jdbc.query(
                "SELECT * FROM subject_topics WHERE subject_id = ? ORDER BY sort_order ASC",
                (rs, idx) -> {
                    String tid = rs.getString("id");
                    boolean free = rs.getBoolean("is_free") && subject.isFree();
                    int price = rs.getInt("price_inr") > 0 ? rs.getInt("price_inr") : subject.priceInr();
                    EntitlementService.AccessCheckResult check =
                            entitlementService.checkAccess(userId, tid, "core_subject_mock", free);
                    // Only return premium theory/QA bodies when unlocked!
                    List<Map<String, Object>> theory = check.allowed()
                            ? jsonUtils.fromJson(rs.getString("theory_sections_json"), new TypeReference<>() {}, List.of())
                            : List.of();
                    List<Map<String, Object>> qas = check.allowed()
                            ? jsonUtils.fromJson(rs.getString("interview_qas_json"), new TypeReference<>() {}, List.of())
                            : List.of();
                    return new SubjectTopicDetail(
                            tid, subjectId, rs.getString("title"), rs.getString("summary"),
                            rs.getInt("read_minutes"), rs.getString("difficulty"),
                            free, price, completed.contains(tid), check.accessStatus(), theory, qas
                    );
                },
                subjectId
        );
        return new SubjectDetailResponse(subject, topics);
    }

    @Transactional
    public Map<String, Object> toggleTopicProgress(UUID userId, String topicId, boolean completed) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT t.id, t.title, t.is_free, s.is_free AS sub_free, s.name AS sub_name FROM subject_topics t JOIN subjects s ON s.id = t.subject_id WHERE t.id = ?",
                topicId
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("Subject topic not found: " + topicId);
        }
        Map<String, Object> row = rows.getFirst();
        boolean free = Boolean.TRUE.equals(row.get("is_free")) && Boolean.TRUE.equals(row.get("sub_free"));
        entitlementService.requireAccess(userId, topicId, "core_subject_mock", free);

        Integer existing = jdbc.queryForObject(
                "SELECT COUNT(*) FROM lesson_progress WHERE user_id = ? AND item_kind = 'CORE_TOPIC' AND item_id = ?",
                Integer.class, userId, topicId
        );
        if (completed) {
            if (existing == null || existing == 0) {
                jdbc.update("INSERT INTO lesson_progress (id, user_id, item_kind, item_id, completed) VALUES (?,?, 'CORE_TOPIC', ?, TRUE)",
                        UUID.randomUUID(), userId, topicId);
                jdbc.update("INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, href) VALUES (?,?,?,?,?,?,?)",
                        UUID.randomUUID(), userId, "lesson", "Mastered " + row.get("title"),
                        row.get("sub_name") + " · Core Subjects", "Done", "/core-subjects");
            }
        } else {
            jdbc.update("DELETE FROM lesson_progress WHERE user_id = ? AND item_kind = 'CORE_TOPIC' AND item_id = ?", userId, topicId);
        }
        return Map.of("topicId", topicId, "completed", completed);
    }

    private Set<String> loadCompletedIds(UUID userId, String kind) {
        return new HashSet<>(jdbc.queryForList(
                "SELECT item_id FROM lesson_progress WHERE user_id = ? AND item_kind = ? AND completed = TRUE",
                String.class, userId, kind
        ));
    }
}
