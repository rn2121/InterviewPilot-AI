package com.interviewpilot.integration;

import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves locally uploaded user avatars with strict path-traversal protection.
 * In production S3 mode, `FileStorageService` returns signed/bucket URLs directly.
 */
@RestController
@RequestMapping("/api/v1/files")
public class FileController {

    private final AppProperties properties;

    public FileController(AppProperties properties) {
        this.properties = properties;
    }

    @GetMapping("/avatars/{userId}/{filename}")
    public ResponseEntity<Resource> getAvatar(@PathVariable UUID userId, @PathVariable String filename) {
        if (!filename.matches("^[a-fA-F0-9-]{36}\\.(png|jpg|webp)$")) {
            throw ApiException.badRequest("Invalid filename");
        }
        Path root = Path.of(properties.getStorage().getLocalRootDir()).toAbsolutePath().normalize();
        Path target = root.resolve("avatars").resolve(userId.toString()).resolve(filename).normalize();
        if (!target.startsWith(root) || !Files.exists(target)) {
            throw ApiException.notFound("File not found");
        }
        try {
            byte[] bytes = Files.readAllBytes(target);
            String lower = filename.toLowerCase();
            MediaType mt = lower.endsWith(".png") ? MediaType.IMAGE_PNG
                    : lower.endsWith(".webp") ? MediaType.parseMediaType("image/webp")
                    : MediaType.IMAGE_JPEG;
            return ResponseEntity.ok()
                    .header("X-Content-Type-Options", "nosniff")
                    .header("Cache-Control", "private, max-age=3600")
                    .contentType(mt)
                    .body(new ByteArrayResource(bytes));
        } catch (IOException ex) {
            throw ApiException.notFound("Unable to read stored file");
        }
    }
}
