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
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.ServerSideEncryption;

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

    /**
     * Stores a candidate resume privately under `private/resumes/{userId}/{uuid}.{ext}`.
     * NEVER exposes a public URL (publicUrl is always null) and is NEVER served by FileController.
     * In S3 mode, applies AES256 server-side encryption and `no-store` cache headers.
     */
    public StoredFileDescriptor storePrivateResume(UUID userId, String extension, String contentType, byte[] contentBytes) {
        if (userId == null) {
            throw ApiException.badRequest("User ID is required");
        }
        if (contentBytes == null || contentBytes.length == 0) {
            throw ApiException.badRequest("Uploaded resume must not be empty");
        }
        if (contentBytes.length > properties.getStorage().getMaxUploadBytes()) {
            throw ApiException.badRequest("Resume exceeds maximum allowed size of 5 MB");
        }
        String normalizedExt = extension != null ? extension.trim().toLowerCase() : "";
        if (!normalizedExt.equals(".pdf") && !normalizedExt.equals(".docx")) {
            throw ApiException.badRequest("Only PDF and DOCX resumes are supported");
        }

        String objectKey = "private/resumes/" + userId + "/" + UUID.randomUUID() + normalizedExt;
        if ("s3".equalsIgnoreCase(properties.getStorage().getProvider())) {
            return uploadPrivateToS3(objectKey, contentType, contentBytes);
        }
        return storePrivateLocally(objectKey, contentType, contentBytes);
    }

    public void deletePrivateObject(String objectKey) {
        if (objectKey == null || objectKey.isBlank() || !objectKey.startsWith("private/resumes/")) {
            return;
        }
        if ("s3".equalsIgnoreCase(properties.getStorage().getProvider())) {
            deleteFromS3(objectKey);
            return;
        }
        try {
            Path root = Path.of(properties.getStorage().getLocalRootDir()).toAbsolutePath().normalize();
            Path privateRoot = root.resolve("private").resolve("resumes").normalize();
            Path target = root.resolve(objectKey).normalize();
            if (target.startsWith(privateRoot) && Files.exists(target)) {
                Files.deleteIfExists(target);
            }
        } catch (IOException ex) {
            log.warn("[FileStorageService:LOCAL] Failed deleting private object key={}", objectKey);
        }
    }

    public byte[] loadPrivateBytes(String objectKey) {
        if (objectKey == null || objectKey.isBlank() || !objectKey.startsWith("private/resumes/")) {
            throw ApiException.notFound("Stored resume file not found");
        }
        if ("s3".equalsIgnoreCase(properties.getStorage().getProvider())) {
            return loadFromS3(objectKey);
        }
        try {
            Path root = Path.of(properties.getStorage().getLocalRootDir()).toAbsolutePath().normalize();
            Path privateRoot = root.resolve("private").resolve("resumes").normalize();
            Path target = root.resolve(objectKey).normalize();
            if (!target.startsWith(privateRoot) || !Files.exists(target)) {
                throw ApiException.notFound("Stored resume file not found");
            }
            return Files.readAllBytes(target);
        } catch (ApiException ex) {
            throw ex;
        } catch (IOException ex) {
            throw ApiException.notFound("Unable to read stored resume file");
        }
    }

    private StoredFileDescriptor uploadPrivateToS3(String objectKey, String contentType, byte[] contentBytes) {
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

        S3Client clientToUse = injectedS3Client;
        boolean ownsClient = false;
        try {
            if (clientToUse == null) {
                clientToUse = buildS3Client(regionStr, accessKey, secretKey, endpoint, cfg.getS3PathStyleAccess());
                ownsClient = true;
            }
            PutObjectRequest putReq = PutObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .contentType(contentType)
                    .contentLength((long) contentBytes.length)
                    .cacheControl("no-store, private")
                    .serverSideEncryption(ServerSideEncryption.AES256)
                    .build();
            clientToUse.putObject(putReq, RequestBody.fromBytes(contentBytes));
            log.info("[FileStorageService:S3_PRIVATE] Stored private resume key={} bytes={}", objectKey, contentBytes.length);
            return new StoredFileDescriptor(objectKey, null, contentType, contentBytes.length, "S3");
        } catch (ApiException ex) {
            throw ex;
        } catch (SdkException | IllegalArgumentException ex) {
            log.error("[FileStorageService:S3_PRIVATE_FAILED] Failed storing private resume reason={}",
                    ex.getClass().getSimpleName());
            throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR,
                    "Failed to store resume in private S3 object storage.");
        } finally {
            if (ownsClient && clientToUse != null) {
                try {
                    clientToUse.close();
                } catch (Exception ignored) {}
            }
        }
    }

    private void deleteFromS3(String objectKey) {
        AppProperties.Storage cfg = properties.getStorage();
        String bucket = cfg.getS3Bucket() != null ? cfg.getS3Bucket().trim() : "";
        if (bucket.isBlank()) {
            return;
        }
        String accessKey = cfg.getS3AccessKey() != null ? cfg.getS3AccessKey().trim() : "";
        String secretKey = cfg.getS3SecretKey() != null ? cfg.getS3SecretKey().trim() : "";
        String regionStr = (cfg.getS3Region() != null && !cfg.getS3Region().isBlank()) ? cfg.getS3Region().trim() : "ap-south-1";
        String endpoint = cfg.getS3Endpoint() != null ? cfg.getS3Endpoint().trim() : "";

        S3Client clientToUse = injectedS3Client;
        boolean ownsClient = false;
        try {
            if (clientToUse == null && !accessKey.isBlank() && !secretKey.isBlank()) {
                clientToUse = buildS3Client(regionStr, accessKey, secretKey, endpoint, cfg.getS3PathStyleAccess());
                ownsClient = true;
            }
            if (clientToUse != null) {
                clientToUse.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(objectKey).build());
            }
        } catch (Exception ex) {
            log.warn("[FileStorageService:S3_DELETE] Could not delete private object key={} reason={}",
                    objectKey, ex.getClass().getSimpleName());
        } finally {
            if (ownsClient && clientToUse != null) {
                try {
                    clientToUse.close();
                } catch (Exception ignored) {}
            }
        }
    }

    private byte[] loadFromS3(String objectKey) {
        AppProperties.Storage cfg = properties.getStorage();
        String bucket = cfg.getS3Bucket() != null ? cfg.getS3Bucket().trim() : "";
        String accessKey = cfg.getS3AccessKey() != null ? cfg.getS3AccessKey().trim() : "";
        String secretKey = cfg.getS3SecretKey() != null ? cfg.getS3SecretKey().trim() : "";
        String regionStr = (cfg.getS3Region() != null && !cfg.getS3Region().isBlank()) ? cfg.getS3Region().trim() : "ap-south-1";
        String endpoint = cfg.getS3Endpoint() != null ? cfg.getS3Endpoint().trim() : "";

        S3Client clientToUse = injectedS3Client;
        boolean ownsClient = false;
        try {
            if (clientToUse == null) {
                clientToUse = buildS3Client(regionStr, accessKey, secretKey, endpoint, cfg.getS3PathStyleAccess());
                ownsClient = true;
            }
            return clientToUse.getObjectAsBytes(GetObjectRequest.builder().bucket(bucket).key(objectKey).build()).asByteArray();
        } catch (Exception ex) {
            throw ApiException.notFound("Stored resume file not found");
        } finally {
            if (ownsClient && clientToUse != null) {
                try {
                    clientToUse.close();
                } catch (Exception ignored) {}
            }
        }
    }

    private S3Client buildS3Client(
            String regionStr,
            String accessKey,
            String secretKey,
            String endpoint,
            @Nullable Boolean s3PathStyleAccess
    ) {
        boolean hasCustomEndpoint = !endpoint.isBlank();
        boolean usePathStyle = s3PathStyleAccess != null ? s3PathStyleAccess : hasCustomEndpoint;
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
        return builder.build();
    }

    private StoredFileDescriptor storePrivateLocally(String objectKey, String contentType, byte[] contentBytes) {
        try {
            Path root = Path.of(properties.getStorage().getLocalRootDir()).toAbsolutePath().normalize();
            Path privateRoot = root.resolve("private").resolve("resumes").normalize();
            Path dest = root.resolve(objectKey).normalize();
            if (!dest.startsWith(privateRoot)) {
                throw ApiException.badRequest("Invalid private storage path");
            }
            Files.createDirectories(dest.getParent());
            Files.write(dest, contentBytes);
            return new StoredFileDescriptor(objectKey, null, contentType, contentBytes.length, "LOCAL");
        } catch (IOException e) {
            throw ApiException.badRequest("Unable to store uploaded resume securely");
        }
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
