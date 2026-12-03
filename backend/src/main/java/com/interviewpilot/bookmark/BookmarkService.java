package com.interviewpilot.bookmark;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.interviewpilot.common.PageResponse;
import jakarta.transaction.Transactional;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class BookmarkService {

    public record BookmarkView(
            UUID id,
            String itemKey,
            String module,
            String title,
            String subtitle,
            String href,
            Instant savedAt
    ) {}

    public record CreateBookmarkRequest(
            @JsonAlias("id") @NotBlank @Size(max = 160) String itemKey,
            @NotBlank @Size(max = 60) String module,
            @NotBlank @Size(max = 220) String title,
            @Size(max = 300) String subtitle,
            @NotBlank @Size(max = 300) String href
    ) {}

    private final JdbcTemplate jdbc;

    public BookmarkService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public PageResponse<BookmarkView> list(UUID userId, String module, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));

        StringBuilder where = new StringBuilder(" WHERE user_id = ?");
        List<Object> params = new ArrayList<>();
        params.add(userId);
        if (module != null && !module.isBlank()) {
            where.append(" AND LOWER(module) = LOWER(?)");
            params.add(module.trim());
        }

        Long totalObj = jdbc.queryForObject("SELECT COUNT(*) FROM bookmarks" + where, Long.class, params.toArray());
        long total = totalObj != null ? totalObj : 0L;

        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(safeSize);
        pageParams.add(safePage * safeSize);

        List<BookmarkView> items = jdbc.query(
                "SELECT id, item_key, module, title, subtitle, href, saved_at FROM bookmarks"
                        + where + " ORDER BY saved_at DESC LIMIT ? OFFSET ?",
                (rs, idx) -> new BookmarkView(
                        rs.getObject("id", UUID.class),
                        rs.getString("item_key"),
                        rs.getString("module"),
                        rs.getString("title"),
                        rs.getString("subtitle"),
                        rs.getString("href"),
                        rs.getTimestamp("saved_at").toInstant()
                ),
                pageParams.toArray()
        );

        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / safeSize);
        return new PageResponse<>(items, safePage, safeSize, total, totalPages, safePage == 0, safePage + 1 >= totalPages);
    }

    @Transactional
    public BookmarkView createOrGet(UUID userId, CreateBookmarkRequest req) {
        String key = req.itemKey().trim();
        List<BookmarkView> existing = jdbc.query(
                "SELECT id, item_key, module, title, subtitle, href, saved_at FROM bookmarks WHERE user_id = ? AND item_key = ?",
                (rs, idx) -> new BookmarkView(
                        rs.getObject("id", UUID.class),
                        rs.getString("item_key"),
                        rs.getString("module"),
                        rs.getString("title"),
                        rs.getString("subtitle"),
                        rs.getString("href"),
                        rs.getTimestamp("saved_at").toInstant()
                ),
                userId, key
        );
        if (!existing.isEmpty()) {
            return existing.get(0);
        }
        UUID id = UUID.randomUUID();
        Instant now = Instant.now();
        jdbc.update(
                "INSERT INTO bookmarks (id, user_id, item_key, module, title, subtitle, href, saved_at) VALUES (?,?,?,?,?,?,?,?)",
                id, userId, key, req.module().trim(), req.title().trim(), req.subtitle(), req.href().trim(), Timestamp.from(now)
        );
        return new BookmarkView(id, key, req.module().trim(), req.title().trim(), req.subtitle(), req.href().trim(), now);
    }

    @Transactional
    public boolean delete(UUID userId, String itemKey) {
        int rows = jdbc.update("DELETE FROM bookmarks WHERE user_id = ? AND item_key = ?", userId, itemKey.trim());
        return rows > 0;
    }
}
