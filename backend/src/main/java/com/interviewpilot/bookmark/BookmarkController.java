package com.interviewpilot.bookmark;

import com.interviewpilot.bookmark.BookmarkService.BookmarkView;
import com.interviewpilot.bookmark.BookmarkService.CreateBookmarkRequest;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/bookmarks")
public class BookmarkController {

    private final BookmarkService bookmarkService;

    public BookmarkController(BookmarkService bookmarkService) {
        this.bookmarkService = bookmarkService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<PageResponse<BookmarkView>>> list(
            @RequestParam(required = false) String module,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                bookmarkService.list(SecurityUtils.currentUserId(), module, page, size),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<BookmarkView>> create(@Valid @RequestBody CreateBookmarkRequest req) {
        BookmarkView created = bookmarkService.createOrGet(SecurityUtils.currentUserId(), req);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(created, CryptoAndJsonUtils.correlationId()));
    }

    @DeleteMapping("/{itemKey}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> delete(@PathVariable String itemKey) {
        boolean removed = bookmarkService.delete(SecurityUtils.currentUserId(), itemKey);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("removed", removed, "itemKey", itemKey),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
