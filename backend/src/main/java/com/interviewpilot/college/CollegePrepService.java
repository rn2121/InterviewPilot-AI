package com.interviewpilot.college;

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
public class CollegePrepService {

    public record CollegeModuleView(
            String id, String trackId, int semesterNumber, String subjectCode,
            String subjectName, int unitNumber, String title, boolean completed,
            List<String> syllabusTopics,
            List<Map<String, Object>> notes,
            List<Map<String, Object>> practicals,
            List<Map<String, Object>> vivaQuestions,
            List<Map<String, Object>> previousYearPapers
    ) {}

    public record CollegeTrackView(
            String id, String collegeId, String name, String shortName,
            boolean isFree, int priceInr, String accessStatus,
            List<CollegeModuleView> modules
    ) {}

    public record CollegeDegreeView(
            String id, String name, String fullName, int durationYears,
            List<CollegeTrackView> tracks
    ) {}

    private final JdbcTemplate jdbc;
    private final EntitlementService entitlementService;
    private final CryptoAndJsonUtils jsonUtils;

    public CollegePrepService(JdbcTemplate jdbc, EntitlementService entitlementService, CryptoAndJsonUtils jsonUtils) {
        this.jdbc = jdbc;
        this.entitlementService = entitlementService;
        this.jsonUtils = jsonUtils;
    }

    public List<CollegeDegreeView> listDegrees(UUID userId) {
        Set<String> completedIds = new HashSet<>(jdbc.queryForList(
                "SELECT module_id FROM college_progress WHERE user_id = ? AND completed = TRUE",
                String.class, userId
        ));

        Map<String, List<Map<String, Object>>> modulesByTrack = new java.util.HashMap<>();
        for (Map<String, Object> m : jdbc.queryForList(
                "SELECT * FROM college_preparation_modules ORDER BY semester_number, unit_number")) {
            modulesByTrack.computeIfAbsent(String.valueOf(m.get("track_id")), k -> new java.util.ArrayList<>()).add(m);
        }

        Map<String, List<Map<String, Object>>> tracksByCollege = new java.util.HashMap<>();
        for (Map<String, Object> t : jdbc.queryForList("SELECT * FROM college_preparation_tracks ORDER BY id ASC")) {
            tracksByCollege.computeIfAbsent(String.valueOf(t.get("college_id")), k -> new java.util.ArrayList<>()).add(t);
        }

        return jdbc.query("SELECT * FROM colleges ORDER BY id ASC", (rs, idx) -> {
            String cid = rs.getString("id");
            List<CollegeTrackView> tracks = tracksByCollege.getOrDefault(cid, List.of()).stream().map(tr -> {
                String tid = String.valueOf(tr.get("id"));
                boolean free = Boolean.TRUE.equals(tr.get("is_free"));
                int price = tr.get("price_inr") instanceof Number n ? n.intValue() : 0;
                EntitlementService.AccessCheckResult check =
                        entitlementService.checkAccess(userId, tid, "college_prep", free);
                List<CollegeModuleView> mods = modulesByTrack.getOrDefault(tid, List.of()).stream().map(m -> {
                    String mid = String.valueOf(m.get("id"));
                    return new CollegeModuleView(
                            mid, tid,
                            ((Number) m.get("semester_number")).intValue(),
                            String.valueOf(m.get("subject_code")),
                            String.valueOf(m.get("subject_name")),
                            ((Number) m.get("unit_number")).intValue(),
                            String.valueOf(m.get("title")),
                            completedIds.contains(mid),
                            jsonUtils.fromJson((String) m.get("syllabus_topics_json"), new TypeReference<>() {}, List.of()),
                            check.allowed() ? jsonUtils.fromJson((String) m.get("notes_json"), new TypeReference<>() {}, List.of()) : List.of(),
                            check.allowed() ? jsonUtils.fromJson((String) m.get("practicals_json"), new TypeReference<>() {}, List.of()) : List.of(),
                            check.allowed() ? jsonUtils.fromJson((String) m.get("viva_questions_json"), new TypeReference<>() {}, List.of()) : List.of(),
                            check.allowed() ? jsonUtils.fromJson((String) m.get("pyq_json"), new TypeReference<>() {}, List.of()) : List.of()
                    );
                }).toList();
                return new CollegeTrackView(
                        tid, cid, String.valueOf(tr.get("name")), String.valueOf(tr.get("short_name")),
                        free, price, check.accessStatus(), mods
                );
            }).toList();
            return new CollegeDegreeView(cid, rs.getString("name"), rs.getString("full_name"), rs.getInt("duration_years"), tracks);
        });
    }

    @Transactional
    public Map<String, Object> updateUnitProgress(UUID userId, String moduleId, boolean completed) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT m.id, m.title, t.id AS track_id, t.is_free FROM college_preparation_modules m JOIN college_preparation_tracks t ON t.id = m.track_id WHERE m.id = ?",
                moduleId
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("College unit module not found: " + moduleId);
        }
        Map<String, Object> row = rows.getFirst();
        entitlementService.requireAccess(userId, String.valueOf(row.get("track_id")), "college_prep", Boolean.TRUE.equals(row.get("is_free")));

        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM college_progress WHERE user_id = ? AND module_id = ?",
                Integer.class, userId, moduleId
        );
        if (completed) {
            if (cnt == null || cnt == 0) {
                jdbc.update("INSERT INTO college_progress (id, user_id, module_id, completed) VALUES (?,?,?, TRUE)",
                        UUID.randomUUID(), userId, moduleId);
                jdbc.update("INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, href) VALUES (?,?,?,?,?,?,?)",
                        UUID.randomUUID(), userId, "lesson", "Completed College Unit: " + row.get("title"),
                        "College Preparation", "Done", "/college-prep");
            }
        } else {
            jdbc.update("DELETE FROM college_progress WHERE user_id = ? AND module_id = ?", userId, moduleId);
        }
        return Map.of("moduleId", moduleId, "completed", completed);
    }
}
