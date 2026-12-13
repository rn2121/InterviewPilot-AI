package com.interviewpilot.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private final Cors cors = new Cors();
    private final Jwt jwt = new Jwt();
    private final Auth auth = new Auth();
    private final RateLimit rateLimit = new RateLimit();
    private final Redis redis = new Redis();
    private final Payment payment = new Payment();
    private final CodeExecution codeExecution = new CodeExecution();
    private final Ai ai = new Ai();
    private final Avatar avatar = new Avatar();
    private final Voice voice = new Voice();
    private final Email email = new Email();
    private final Storage storage = new Storage();
    private final AdminBootstrap admin = new AdminBootstrap();

    public Cors getCors() { return cors; }
    public Jwt getJwt() { return jwt; }
    public Auth getAuth() { return auth; }
    public RateLimit getRateLimit() { return rateLimit; }
    public Redis getRedis() { return redis; }
    public Payment getPayment() { return payment; }
    public CodeExecution getCodeExecution() { return codeExecution; }
    public Ai getAi() { return ai; }
    public Avatar getAvatar() { return avatar; }
    public Voice getVoice() { return voice; }
    public Email getEmail() { return email; }
    public Storage getStorage() { return storage; }
    public AdminBootstrap getAdmin() { return admin; }

    public static class Cors {
        private List<String> allowedOrigins = List.of("http://localhost:5173", "http://127.0.0.1:5173");
        public List<String> getAllowedOrigins() { return allowedOrigins; }
        public void setAllowedOrigins(List<String> allowedOrigins) { this.allowedOrigins = allowedOrigins; }
    }

    public static class Jwt {
        private String issuer = "interviewpilot-ai";
        private String secret = "change-me-in-production-interviewpilot-jwt-secret-key-min-32-chars-2026!";
        private long accessTokenTtlSeconds = 900;
        private long refreshTokenTtlSeconds = 604800;
        public String getIssuer() { return issuer; }
        public void setIssuer(String issuer) { this.issuer = issuer; }
        public String getSecret() { return secret; }
        public void setSecret(String secret) { this.secret = secret; }
        public long getAccessTokenTtlSeconds() { return accessTokenTtlSeconds; }
        public void setAccessTokenTtlSeconds(long accessTokenTtlSeconds) { this.accessTokenTtlSeconds = accessTokenTtlSeconds; }
        public long getRefreshTokenTtlSeconds() { return refreshTokenTtlSeconds; }
        public void setRefreshTokenTtlSeconds(long refreshTokenTtlSeconds) { this.refreshTokenTtlSeconds = refreshTokenTtlSeconds; }
    }

    public static class Auth {
        private boolean requireEmailVerification = false;
        private String googleClientId = "";
        private String googleTokenInfoUrl = "https://oauth2.googleapis.com/tokeninfo";
        private String googleUserInfoUrl = "https://www.googleapis.com/oauth2/v3/userinfo";
        public boolean isRequireEmailVerification() { return requireEmailVerification; }
        public void setRequireEmailVerification(boolean requireEmailVerification) { this.requireEmailVerification = requireEmailVerification; }
        public String getGoogleClientId() { return googleClientId; }
        public void setGoogleClientId(String googleClientId) { this.googleClientId = googleClientId; }
        public String getGoogleTokenInfoUrl() { return googleTokenInfoUrl; }
        public void setGoogleTokenInfoUrl(String googleTokenInfoUrl) { this.googleTokenInfoUrl = googleTokenInfoUrl; }
        public String getGoogleUserInfoUrl() { return googleUserInfoUrl; }
        public void setGoogleUserInfoUrl(String googleUserInfoUrl) { this.googleUserInfoUrl = googleUserInfoUrl; }
    }

    public static class RateLimit {
        private boolean enabled = true;
        private int defaultRequestsPerMinute = 120;
        private int authRequestsPerMinute = 25;
        private int adminAuthRequestsPerMinute = 15;
        private int codeExecRequestsPerMinute = 20;
        private int paymentRequestsPerMinute = 20;
        public boolean isEnabled() { return enabled; }
        public void setEnabled(boolean enabled) { this.enabled = enabled; }
        public int getDefaultRequestsPerMinute() { return defaultRequestsPerMinute; }
        public void setDefaultRequestsPerMinute(int defaultRequestsPerMinute) { this.defaultRequestsPerMinute = defaultRequestsPerMinute; }
        public int getAuthRequestsPerMinute() { return authRequestsPerMinute; }
        public void setAuthRequestsPerMinute(int authRequestsPerMinute) { this.authRequestsPerMinute = authRequestsPerMinute; }
        public int getAdminAuthRequestsPerMinute() { return adminAuthRequestsPerMinute; }
        public void setAdminAuthRequestsPerMinute(int adminAuthRequestsPerMinute) { this.adminAuthRequestsPerMinute = adminAuthRequestsPerMinute; }
        public int getCodeExecRequestsPerMinute() { return codeExecRequestsPerMinute; }
        public void setCodeExecRequestsPerMinute(int codeExecRequestsPerMinute) { this.codeExecRequestsPerMinute = codeExecRequestsPerMinute; }
        public int getPaymentRequestsPerMinute() { return paymentRequestsPerMinute; }
        public void setPaymentRequestsPerMinute(int paymentRequestsPerMinute) { this.paymentRequestsPerMinute = paymentRequestsPerMinute; }
    }

    public static class Redis {
        private boolean enabled = true;
        public boolean isEnabled() { return enabled; }
        public void setEnabled(boolean enabled) { this.enabled = enabled; }
    }

    public static class Payment {
        private String provider = "local-test";
        private boolean allowLocalTest = true;
        private String razorpayKeyId = "";
        private String razorpayKeySecret = "";
        private String razorpayWebhookSecret = "";
        private int orderExpiryMinutes = 15;
        private String currency = "INR";
        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public boolean isAllowLocalTest() { return allowLocalTest; }
        public void setAllowLocalTest(boolean allowLocalTest) { this.allowLocalTest = allowLocalTest; }
        public String getRazorpayKeyId() { return razorpayKeyId; }
        public void setRazorpayKeyId(String razorpayKeyId) { this.razorpayKeyId = razorpayKeyId; }
        public String getRazorpayKeySecret() { return razorpayKeySecret; }
        public void setRazorpayKeySecret(String razorpayKeySecret) { this.razorpayKeySecret = razorpayKeySecret; }
        public String getRazorpayWebhookSecret() { return razorpayWebhookSecret; }
        public void setRazorpayWebhookSecret(String razorpayWebhookSecret) { this.razorpayWebhookSecret = razorpayWebhookSecret; }
        public int getOrderExpiryMinutes() { return orderExpiryMinutes; }
        public void setOrderExpiryMinutes(int orderExpiryMinutes) { this.orderExpiryMinutes = orderExpiryMinutes; }
        public String getCurrency() { return currency; }
        public void setCurrency(String currency) { this.currency = currency; }
        public boolean isRazorpayConfigured() {
            return razorpayKeyId != null && !razorpayKeyId.isBlank()
                    && razorpayKeySecret != null && !razorpayKeySecret.isBlank();
        }
        public boolean isLocalTestActive() {
            if (!allowLocalTest) return false;
            if ("local-test".equalsIgnoreCase(provider) || "test".equalsIgnoreCase(provider)) return true;
            return !isRazorpayConfigured();
        }
    }

    public static class CodeExecution {
        private String provider = "judge0";
        private String judge0BaseUrl = "";
        private String judge0AuthToken = "";
        private String judge0RapidapiKey = "";
        private String judge0RapidapiHost = "";
        private int maxCpuTimeSeconds = 5;
        private int maxMemoryKb = 262144;
        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public String getJudge0BaseUrl() { return judge0BaseUrl; }
        public void setJudge0BaseUrl(String judge0BaseUrl) { this.judge0BaseUrl = judge0BaseUrl; }
        public String getJudge0AuthToken() { return judge0AuthToken; }
        public void setJudge0AuthToken(String judge0AuthToken) { this.judge0AuthToken = judge0AuthToken; }
        public String getJudge0RapidapiKey() { return judge0RapidapiKey; }
        public void setJudge0RapidapiKey(String judge0RapidapiKey) { this.judge0RapidapiKey = judge0RapidapiKey; }
        public String getJudge0RapidapiHost() { return judge0RapidapiHost; }
        public void setJudge0RapidapiHost(String judge0RapidapiHost) { this.judge0RapidapiHost = judge0RapidapiHost; }
        public int getMaxCpuTimeSeconds() { return maxCpuTimeSeconds; }
        public void setMaxCpuTimeSeconds(int maxCpuTimeSeconds) { this.maxCpuTimeSeconds = maxCpuTimeSeconds; }
        public int getMaxMemoryKb() { return maxMemoryKb; }
        public void setMaxMemoryKb(int maxMemoryKb) { this.maxMemoryKb = maxMemoryKb; }
        public boolean isJudge0Configured() {
            return judge0BaseUrl != null && !judge0BaseUrl.isBlank();
        }
    }

    public static class Ai {
        private String provider = "deterministic";
        private String openaiApiKey = "";
        private String openaiBaseUrl = "https://api.openai.com/v1";
        private String openaiModel = "gpt-4.1";
        private String geminiApiKey = "";
        private String geminiBaseUrl = "https://generativelanguage.googleapis.com";
        private String geminiModel = "gemini-2.5-pro";
        private String anthropicApiKey = "";
        private String anthropicBaseUrl = "https://api.anthropic.com";
        private String anthropicModel = "claude-sonnet-4-5";
        private String anthropicVersion = "2023-06-01";
        private int requestTimeoutSeconds = 45;
        private int maxRetries = 2;
        private int maxOutputTokens = 4096;
        private int maxContextTurns = 16;
        private int maxContextChars = 28000;
        private boolean allowProviderFallback = true;
        private boolean managerialRequireLiveProvider = false;

        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public String getOpenaiApiKey() { return openaiApiKey; }
        public void setOpenaiApiKey(String openaiApiKey) { this.openaiApiKey = openaiApiKey; }
        public String getOpenaiBaseUrl() { return openaiBaseUrl; }
        public void setOpenaiBaseUrl(String openaiBaseUrl) { this.openaiBaseUrl = openaiBaseUrl; }
        public String getOpenaiModel() { return openaiModel; }
        public void setOpenaiModel(String openaiModel) { this.openaiModel = openaiModel; }
        public String getGeminiApiKey() { return geminiApiKey; }
        public void setGeminiApiKey(String geminiApiKey) { this.geminiApiKey = geminiApiKey; }
        public String getGeminiBaseUrl() { return geminiBaseUrl; }
        public void setGeminiBaseUrl(String geminiBaseUrl) { this.geminiBaseUrl = geminiBaseUrl; }
        public String getGeminiModel() { return geminiModel; }
        public void setGeminiModel(String geminiModel) { this.geminiModel = geminiModel; }
        public String getAnthropicApiKey() { return anthropicApiKey; }
        public void setAnthropicApiKey(String anthropicApiKey) { this.anthropicApiKey = anthropicApiKey; }
        public String getAnthropicBaseUrl() { return anthropicBaseUrl; }
        public void setAnthropicBaseUrl(String anthropicBaseUrl) { this.anthropicBaseUrl = anthropicBaseUrl; }
        public String getAnthropicModel() { return anthropicModel; }
        public void setAnthropicModel(String anthropicModel) { this.anthropicModel = anthropicModel; }
        public String getAnthropicVersion() { return anthropicVersion; }
        public void setAnthropicVersion(String anthropicVersion) { this.anthropicVersion = anthropicVersion; }
        public int getRequestTimeoutSeconds() { return requestTimeoutSeconds; }
        public void setRequestTimeoutSeconds(int requestTimeoutSeconds) { this.requestTimeoutSeconds = requestTimeoutSeconds; }
        public int getMaxRetries() { return maxRetries; }
        public void setMaxRetries(int maxRetries) { this.maxRetries = maxRetries; }
        public int getMaxOutputTokens() { return maxOutputTokens; }
        public void setMaxOutputTokens(int maxOutputTokens) { this.maxOutputTokens = maxOutputTokens; }
        public int getMaxContextTurns() { return maxContextTurns; }
        public void setMaxContextTurns(int maxContextTurns) { this.maxContextTurns = maxContextTurns; }
        public int getMaxContextChars() { return maxContextChars; }
        public void setMaxContextChars(int maxContextChars) { this.maxContextChars = maxContextChars; }
        public boolean isAllowProviderFallback() { return allowProviderFallback; }
        public void setAllowProviderFallback(boolean allowProviderFallback) { this.allowProviderFallback = allowProviderFallback; }
        public boolean isManagerialRequireLiveProvider() { return managerialRequireLiveProvider; }
        public void setManagerialRequireLiveProvider(boolean managerialRequireLiveProvider) { this.managerialRequireLiveProvider = managerialRequireLiveProvider; }
    }

    public static class Avatar {
        private String provider = "tavus";
        private String tavusApiKey = "";
        private String tavusApiBaseUrl = "https://tavusapi.com/v2";
        private String tavusFemaleReplicaId = "";
        private String tavusFemalePersonaId = "";
        private String tavusMaleReplicaId = "";
        private String tavusMalePersonaId = "";
        private String tavusWebhookSecret = "";
        private String tavusWebhookCallbackUrl = "";
        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public String getTavusApiKey() { return tavusApiKey; }
        public void setTavusApiKey(String tavusApiKey) { this.tavusApiKey = tavusApiKey; }
        public String getTavusApiBaseUrl() { return tavusApiBaseUrl; }
        public void setTavusApiBaseUrl(String tavusApiBaseUrl) { this.tavusApiBaseUrl = tavusApiBaseUrl; }
        public String getTavusFemaleReplicaId() { return tavusFemaleReplicaId; }
        public void setTavusFemaleReplicaId(String tavusFemaleReplicaId) { this.tavusFemaleReplicaId = tavusFemaleReplicaId; }
        public String getTavusFemalePersonaId() { return tavusFemalePersonaId; }
        public void setTavusFemalePersonaId(String tavusFemalePersonaId) { this.tavusFemalePersonaId = tavusFemalePersonaId; }
        public String getTavusMaleReplicaId() { return tavusMaleReplicaId; }
        public void setTavusMaleReplicaId(String tavusMaleReplicaId) { this.tavusMaleReplicaId = tavusMaleReplicaId; }
        public String getTavusMalePersonaId() { return tavusMalePersonaId; }
        public void setTavusMalePersonaId(String tavusMalePersonaId) { this.tavusMalePersonaId = tavusMalePersonaId; }
        public String getTavusWebhookSecret() { return tavusWebhookSecret; }
        public void setTavusWebhookSecret(String tavusWebhookSecret) { this.tavusWebhookSecret = tavusWebhookSecret; }
        public String getTavusWebhookCallbackUrl() { return tavusWebhookCallbackUrl; }
        public void setTavusWebhookCallbackUrl(String tavusWebhookCallbackUrl) { this.tavusWebhookCallbackUrl = tavusWebhookCallbackUrl; }
    }

    public static class Voice {
        private String provider = "openai";
        private String apiKey = "";
        private String baseUrl = "https://api.openai.com/v1";
        private String sttModel = "whisper-1";
        private String ttsModel = "tts-1";
        private String femaleVoice = "nova";
        private String maleVoice = "onyx";
        private long maxAudioBytes = 10_485_760L;
        private int maxTtsChars = 2000;
        private int timeoutSeconds = 20;
        private int maxRetries = 2;

        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public String getApiKey() { return apiKey; }
        public void setApiKey(String apiKey) { this.apiKey = apiKey; }
        public String getBaseUrl() { return baseUrl; }
        public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
        public String getSttModel() { return sttModel; }
        public void setSttModel(String sttModel) { this.sttModel = sttModel; }
        public String getTtsModel() { return ttsModel; }
        public void setTtsModel(String ttsModel) { this.ttsModel = ttsModel; }
        public String getFemaleVoice() { return femaleVoice; }
        public void setFemaleVoice(String femaleVoice) { this.femaleVoice = femaleVoice; }
        public String getMaleVoice() { return maleVoice; }
        public void setMaleVoice(String maleVoice) { this.maleVoice = maleVoice; }
        public long getMaxAudioBytes() { return maxAudioBytes; }
        public void setMaxAudioBytes(long maxAudioBytes) { this.maxAudioBytes = maxAudioBytes; }
        public int getMaxTtsChars() { return maxTtsChars; }
        public void setMaxTtsChars(int maxTtsChars) { this.maxTtsChars = maxTtsChars; }
        public int getTimeoutSeconds() { return timeoutSeconds; }
        public void setTimeoutSeconds(int timeoutSeconds) { this.timeoutSeconds = timeoutSeconds; }
        public int getMaxRetries() { return maxRetries; }
        public void setMaxRetries(int maxRetries) { this.maxRetries = maxRetries; }
    }

    public static class Email {
        private String provider = "local-log";
        private String fromAddress = "no-reply@interviewpilot.ai";
        private String smtpHost = "";
        private int smtpPort = 587;
        private String smtpUsername = "";
        private String smtpPassword = "";
        private boolean smtpAuth = true;
        private boolean smtpStartTls = true;
        private int smtpTimeoutMs = 10000;
        private String frontendBaseUrl = "http://localhost:5173";
        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public String getFromAddress() { return fromAddress; }
        public void setFromAddress(String fromAddress) { this.fromAddress = fromAddress; }
        public String getSmtpHost() { return smtpHost; }
        public void setSmtpHost(String smtpHost) { this.smtpHost = smtpHost; }
        public int getSmtpPort() { return smtpPort; }
        public void setSmtpPort(int smtpPort) { this.smtpPort = smtpPort; }
        public String getSmtpUsername() { return smtpUsername; }
        public void setSmtpUsername(String smtpUsername) { this.smtpUsername = smtpUsername; }
        public String getSmtpPassword() { return smtpPassword; }
        public void setSmtpPassword(String smtpPassword) { this.smtpPassword = smtpPassword; }
        public boolean isSmtpAuth() { return smtpAuth; }
        public void setSmtpAuth(boolean smtpAuth) { this.smtpAuth = smtpAuth; }
        public boolean isSmtpStartTls() { return smtpStartTls; }
        public void setSmtpStartTls(boolean smtpStartTls) { this.smtpStartTls = smtpStartTls; }
        public int getSmtpTimeoutMs() { return smtpTimeoutMs; }
        public void setSmtpTimeoutMs(int smtpTimeoutMs) { this.smtpTimeoutMs = smtpTimeoutMs; }
        public String getFrontendBaseUrl() { return frontendBaseUrl; }
        public void setFrontendBaseUrl(String frontendBaseUrl) { this.frontendBaseUrl = frontendBaseUrl; }
    }

    public static class Storage {
        private String provider = "local";
        private String localRootDir = "./data/uploads";
        private String s3Bucket = "";
        private String s3Region = "ap-south-1";
        private String s3Endpoint = "";
        private String s3AccessKey = "";
        private String s3SecretKey = "";
        private String s3PublicBaseUrl = "";
        private Boolean s3PathStyleAccess;
        private long maxUploadBytes = 5_242_880L;
        private int resumeRetentionDays = 90;
        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public String getLocalRootDir() { return localRootDir; }
        public void setLocalRootDir(String localRootDir) { this.localRootDir = localRootDir; }
        public String getS3Bucket() { return s3Bucket; }
        public void setS3Bucket(String s3Bucket) { this.s3Bucket = s3Bucket; }
        public String getS3Region() { return s3Region; }
        public void setS3Region(String s3Region) { this.s3Region = s3Region; }
        public String getS3Endpoint() { return s3Endpoint; }
        public void setS3Endpoint(String s3Endpoint) { this.s3Endpoint = s3Endpoint; }
        public String getS3AccessKey() { return s3AccessKey; }
        public void setS3AccessKey(String s3AccessKey) { this.s3AccessKey = s3AccessKey; }
        public String getS3SecretKey() { return s3SecretKey; }
        public void setS3SecretKey(String s3SecretKey) { this.s3SecretKey = s3SecretKey; }
        public String getS3PublicBaseUrl() { return s3PublicBaseUrl; }
        public void setS3PublicBaseUrl(String s3PublicBaseUrl) { this.s3PublicBaseUrl = s3PublicBaseUrl; }
        public Boolean getS3PathStyleAccess() { return s3PathStyleAccess; }
        public void setS3PathStyleAccess(Boolean s3PathStyleAccess) { this.s3PathStyleAccess = s3PathStyleAccess; }
        public long getMaxUploadBytes() { return maxUploadBytes; }
        public void setMaxUploadBytes(long maxUploadBytes) { this.maxUploadBytes = maxUploadBytes; }
        public int getResumeRetentionDays() { return resumeRetentionDays; }
        public void setResumeRetentionDays(int resumeRetentionDays) { this.resumeRetentionDays = resumeRetentionDays; }
    }

    public static class AdminBootstrap {
        private boolean bootstrapEnabled = false;
        private String bootstrapEmail = "";
        private String bootstrapPassword = "";
        private String bootstrapName = "Platform Administrator";
        private String bootstrapSecret = "";
        private String mfaEncryptionKey = "";
        public boolean isBootstrapEnabled() { return bootstrapEnabled; }
        public void setBootstrapEnabled(boolean bootstrapEnabled) { this.bootstrapEnabled = bootstrapEnabled; }
        public String getBootstrapEmail() { return bootstrapEmail; }
        public void setBootstrapEmail(String bootstrapEmail) { this.bootstrapEmail = bootstrapEmail; }
        public String getBootstrapPassword() { return bootstrapPassword; }
        public void setBootstrapPassword(String bootstrapPassword) { this.bootstrapPassword = bootstrapPassword; }
        public String getBootstrapName() { return bootstrapName; }
        public void setBootstrapName(String bootstrapName) { this.bootstrapName = bootstrapName; }
        public String getBootstrapSecret() { return bootstrapSecret; }
        public void setBootstrapSecret(String bootstrapSecret) { this.bootstrapSecret = bootstrapSecret; }
        public String getMfaEncryptionKey() { return mfaEncryptionKey; }
        public void setMfaEncryptionKey(String mfaEncryptionKey) { this.mfaEncryptionKey = mfaEncryptionKey; }
    }
}
