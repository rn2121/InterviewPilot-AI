package com.interviewpilot.integration;

import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3ClientBuilder;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

/**
 * File storage service supporting local disk (dev) and real AWS SDK v2 S3-compatible
 * object storage (AWS S3, Cloudflare R2, MinIO) in production.
 *
 * Security & Integrity Guarantees:
 * - Enforces strict MIME allowlist, size limit (5 MB), and PNG/JPEG/WebP magic-byte signatures.
 * - Uses strict per-user UUID object keys (`avatars/{userId}/{uuid}.{ext}`).
 * - In `s3` mode, performs a real AWS SDK v2 `PutObject` call and fails loudly on
 *   missing credentials or upload errors — NEVER fabricates a successful S3 URL.
 */
@Service
public class FileStorageService {
    private static final Logger log = LoggerFactory.getLogger(FileStorageService.class);

    private static final Set<String> ALLOWED_IMAGE_TYPES = Set.of(
            "image/png", "image/jpeg", "image/webp"
    );

    public record StoredFileDescriptor(
            String objectKey,
            String publicUrl,
            String contentType,
            long sizeBytes,
            String storageProvider
    ) {}

    private final AppProperties properties;
    @Nullable
    private final S3Client injectedS3Client;

    @Autowired
    public FileStorageService(AppProperties properties, @Autowired(required = false) @Nullable S3Client injectedS3Client) {
        this.properties = properties;
        this.injectedS3Client = injectedS3Client;
    }

    public FileStorageService(AppProperties properties) {
        this(properties, null);
    }

    public StoredFileDescriptor storeUserAvatar(UUID userId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("Uploaded file must not be empty");
        }
        if (file.getSize() > properties.getStorage().getMaxUploadBytes()) {
            throw ApiException.badRequest("File exceeds maximum allowed size of 5 MB");
        }
        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_IMAGE_TYPES.contains(contentType.toLowerCase())) {
            throw ApiException.badRequest("Only PNG, JPEG, and WebP images are allowed");
        }

        byte[] contentBytes;
        try {
            contentBytes = file.getBytes();
        } catch (IOException e) {
            throw ApiException.badRequest("Unable to inspect uploaded file");
        }
        if (contentBytes.length > properties.getStorage().getMaxUploadBytes()) {
            throw ApiException.badRequest("File exceeds maximum allowed size of 5 MB");
        }
        verifyImageMagicBytes(contentType.toLowerCase(), contentBytes);

        String ext = switch (contentType.toLowerCase()) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            default -> ".jpg";
        };
        String objectKey = "avatars/" + userId + "/" + UUID.randomUUID() + ext;

        if ("s3".equalsIgnoreCase(properties.getStorage().getProvider())) {
            return uploadToS3(objectKey, contentType.toLowerCase(), contentBytes);
        }

        return storeLocally(objectKey, contentType.toLowerCase(), contentBytes);
    }

    private StoredFileDescriptor uploadToS3(String objectKey, String contentType, byte[] contentBytes) {
        AppProperties.Storage cfg = properties.getStorage();
        String bucket = cfg.getS3Bucket() != null ? cfg.getS3Bucket().trim() : "";
        String accessKey = cfg.getS3AccessKey() != null ? cfg.getS3AccessKey().trim() : "";
        String secretKey = cfg.getS3SecretKey() != null ? cfg.getS3SecretKey().trim() : "";
        String regionStr = (cfg.getS3Region() != null && !cfg.getS3Region().isBlank())
                ? cfg.getS3Region().trim()
                : "ap-south-1";
        String endpoint = cfg.getS3Endpoint() != null ? cfg.getS3Endpoint().trim() : "";

        if (bucket.isBlank()) {
            throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR,
                    "S3 storage is enabled but S3_BUCKET is not configured.");
        }
        if (injectedS3Client == null && (accessKey.isBlank() || secretKey.isBlank())) {
            throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR,
                    "S3 storage is enabled but S3_ACCESS_KEY / S3_SECRET_KEY credentials are missing.");
        }

        boolean hasCustomEndpoint = !endpoint.isBlank();
        boolean usePathStyle = cfg.getS3PathStyleAccess() != null
                ? cfg.getS3PathStyleAccess()
                : hasCustomEndpoint;

        S3Client clientToUse = injectedS3Client;
        boolean ownsClient = false;
        try {
            if (clientToUse == null) {
                S3ClientBuilder builder = S3Client.builder()
                        .region(Region.of(regionStr))
                        .credentialsProvider(StaticCredentialsProvider.create(
                                AwsBasicCredentials.create(accessKey, secretKey)))
                        .serviceConfiguration(S3Configuration.builder()
                                .pathStyleAccessEnabled(usePathStyle)
                                .build())
                        .overrideConfiguration(c -> c
                                .apiCallTimeout(Duration.ofSeconds(20))
                                .apiCallAttemptTimeout(Duration.ofSeconds(15)));
                if (hasCustomEndpoint) {
                    builder.endpointOverride(URI.create(endpoint));
                }
                clientToUse = builder.build();
                ownsClient = true;
            }

            PutObjectRequest putReq = PutObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .contentType(contentType)
                    .contentLength((long) contentBytes.length)
                    .cacheControl("public, max-age=31536000, immutable")
                    .build();

            clientToUse.putObject(putReq, RequestBody.fromBytes(contentBytes));
            String publicUrl = resolveS3PublicUrl(cfg, bucket, regionStr, endpoint, objectKey, usePathStyle);
            log.info("[FileStorageService:S3] Uploaded key={} bucket={} bytes={}", objectKey, bucket, contentBytes.length);
            return new StoredFileDescriptor(objectKey, publicUrl, contentType, contentBytes.length, "S3");
        } catch (ApiException ex) {
            throw ex;
        } catch (SdkException | IllegalArgumentException ex) {
            log.error("[FileStorageService:S3_FAILED] Failed uploading key={} bucket={} reason={}",
                    objectKey, bucket, ex.getClass().getSimpleName());
            throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR,
                    "Failed to upload file to S3 object storage. Please verify bucket, endpoint, and credentials.");
        } finally {
            if (ownsClient && clientToUse != null) {
                try {
                    clientToUse.close();
                } catch (Exception ignored) {}
            }
        }
    }

    private String resolveS3PublicUrl(
            AppProperties.Storage cfg,
            String bucket,
            String regionStr,
            String endpoint,
            String objectKey,
            boolean usePathStyle
    ) {
        if (cfg.getS3PublicBaseUrl() != null && !cfg.getS3PublicBaseUrl().isBlank()) {
            return cfg.getS3PublicBaseUrl().trim().replaceAll("/+$", "") + "/" + objectKey;
        }
        if (!endpoint.isBlank()) {
            String cleanEndpoint = endpoint.replaceAll("/+$", "");
            return usePathStyle
                    ? cleanEndpoint + "/" + bucket + "/" + objectKey
                    : cleanEndpoint + "/" + objectKey;
        }
        return "https://" + bucket + ".s3." + regionStr + ".amazonaws.com/" + objectKey;
    }

    private StoredFileDescriptor storeLocally(String objectKey, String contentType, byte[] contentBytes) {
        try {
            Path root = Path.of(properties.getStorage().getLocalRootDir()).toAbsolutePath().normalize();
            Path dest = root.resolve(objectKey).normalize();
            if (!dest.startsWith(root)) {
                throw ApiException.badRequest("Invalid storage path");
            }
            Files.createDirectories(dest.getParent());
            Files.write(dest, contentBytes);
            return new StoredFileDescriptor(objectKey, "/api/v1/files/" + objectKey, contentType, contentBytes.length, "LOCAL");
        } catch (IOException e) {
            throw ApiException.badRequest("Unable to store uploaded file");
        }
    }

    private void verifyImageMagicBytes(String contentType, byte[] b) {
        if (b == null || b.length < 12) {
            throw ApiException.badRequest("Uploaded file is not a valid image");
        }
        boolean valid = switch (contentType) {
            case "image/png" ->
                    (b[0] & 0xFF) == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47;
            case "image/jpeg" ->
                    (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF;
            case "image/webp" ->
                    b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                            && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P';
            default -> false;
        };
        if (!valid) {
            throw ApiException.badRequest("File binary signature does not match declared image type");
        }
    }
}
