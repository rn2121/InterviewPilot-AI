package com.interviewpilot.activity;

import com.interviewpilot.common.PageResponse;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class ActivityService {

    private final JdbcTemplate jdbc;

    public ActivityService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public PageResponse<ActivityController.ActivityView> list(UUID userId, String type, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));

        StringBuilder where = new StringBuilder(" WHERE user_id = ?");
        List<Object> params = new ArrayList<>();
        params.add(userId);
        if (type != null && !type.isBlank() && !"all".equalsIgnoreCase(type)) {
            where.append(" AND LOWER(activity_type) = LOWER(?)");
            params.add(type.trim());
        }

        Long totalObj = jdbc.queryForObject("SELECT COUNT(*) FROM user_activity" + where, Long.class, params.toArray());
        long total = totalObj != null ? totalObj : 0L;

        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(safeSize);
        pageParams.add(safePage * safeSize);

        List<ActivityController.ActivityView> items = jdbc.query(
                "SELECT id, activity_type, title, subtitle, metric, duration_sec, href, created_at FROM user_activity"
                        + where + " ORDER BY created_at DESC LIMIT ? OFFSET ?",
                (rs, idx) -> new ActivityController.ActivityView(
                        rs.getObject("id", UUID.class), rs.getString("activity_type"), rs.getString("title"),
                        rs.getString("subtitle"), rs.getString("metric"), rs.getInt("duration_sec"),
                        rs.getString("href"), rs.getTimestamp("created_at").toInstant()),
                pageParams.toArray());

        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);
        return new PageResponse<>(items, safePage, safeSize, total, totalPages, safePage == 0,
                safePage + 1 >= totalPages);
    }

    public void record(UUID userId, String type, String title, String subtitle, String metric, int durationSec,
            String href) {
        jdbc.update(
                "INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, duration_sec, href, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, type, title, subtitle, metric, Math.max(0, durationSec), href,
                Timestamp.from(Instant.now()));
    }
}
