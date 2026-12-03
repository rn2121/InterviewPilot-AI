package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.dsa.CodeExecutionProvider;
import com.interviewpilot.dsa.DsaDtos;
import com.interviewpilot.dsa.DsaService;
import com.interviewpilot.dsa.Judge0DriverHarness;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.integration.EmailService;
import com.interviewpilot.integration.FileStorageService;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectResponse;
import software.amazon.awssdk.services.s3.model.S3Exception;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "app.payment.razorpay-webhook-secret=whsec_p0_refund_test_secret_2026"
})
class P0CompletionVerificationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    EntitlementService entitlementService;

    @Autowired
    CryptoAndJsonUtils jsonUtils;

    @Autowired
    Judge0DriverHarness driverHarness;

    private static final byte[] VALID_PNG = new byte[]{
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
            0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52
    };

    // =========================================================================
    // P0.1 — Real JavaMailSender MIME Delivery + Honest Failure & Local-Log Modes
    // =========================================================================
    @Test
    void p01_realJavaMailSenderBuildsAndSendsVerificationResetReceiptAndReportEmails() throws Exception {
        JavaMailSender mailSender = mock(JavaMailSender.class);
        when(mailSender.createMimeMessage()).thenAnswer(inv -> new MimeMessage(Session.getInstance(new Properties())));

        AppProperties props = new AppProperties();
        props.getEmail().setProvider("smtp");
        props.getEmail().setFromAddress("noreply@interviewpilot.ai");
        props.getEmail().setSmtpHost("smtp.example.com");
        props.getEmail().setSmtpPort(587);
        props.getEmail().setFrontendBaseUrl("https://app.interviewpilot.ai");

        EmailService emailService = new EmailService(props, mailSender);

        assertThat(emailService.sendVerificationEmail("alice@example.com", "/verify-email?token=verify_tok_98765"))
                .satisfies(r -> {
                    assertThat(r.externallyDelivered()).isTrue();
                    assertThat(r.deliveryMode()).isEqualTo("SMTP");
                });
        assertThat(emailService.sendPasswordResetEmail("alice@example.com", "/reset-password?token=reset_tok_54321"))
                .satisfies(r -> assertThat(r.externallyDelivered()).isTrue());
        assertThat(emailService.sendPaymentReceipt("alice@example.com", "INV-2026-0001", "InterviewPilot Pro", 499))
                .satisfies(r -> assertThat(r.externallyDelivered()).isTrue());
        assertThat(emailService.sendInterviewReportReady("alice@example.com", "Senior Backend Engineer", 86))
                .satisfies(r -> assertThat(r.externallyDelivered()).isTrue());

        ArgumentCaptor<MimeMessage> captor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mailSender, org.mockito.Mockito.times(4)).send(captor.capture());

        StringBuilder serializedMime = new StringBuilder();
        for (MimeMessage msg : captor.getAllValues()) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            msg.writeTo(baos);
            serializedMime.append(baos.toString(StandardCharsets.UTF_8)).append("\n===\n");
        }
        String allRaw = serializedMime.toString();
        assertThat(allRaw).contains("https://app.interviewpilot.ai/verify-email?token=verify_tok_98765");
        assertThat(allRaw).contains("https://app.interviewpilot.ai/reset-password?token=reset_tok_54321");
        assertThat(allRaw).contains("INV-2026-0001");
        assertThat(allRaw).contains("INR 499");
        assertThat(allRaw).contains("86/100");
        assertThat(allRaw).contains("multipart/");

        // SMTP send failure must honestly return externallyDelivered=false & SMTP_FAILED
        doThrow(new MailSendException("Connection refused")).when(mailSender).send(any(MimeMessage.class));
        EmailService.EmailDispatchResult failed = emailService.sendVerificationEmail("alice@example.com", "/verify");
        assertThat(failed.externallyDelivered()).isFalse();
        assertThat(failed.deliveryMode()).isEqualTo("SMTP_FAILED");

        // Missing SMTP host without injected sender must honestly return SMTP_UNCONFIGURED
        AppProperties unconfigured = new AppProperties();
        unconfigured.getEmail().setProvider("smtp");
        unconfigured.getEmail().setSmtpHost("");
        EmailService unconfiguredSvc = new EmailService(unconfigured);
        EmailService.EmailDispatchResult missingHost = unconfiguredSvc.sendVerificationEmail("alice@example.com", "/verify");
        assertThat(missingHost.externallyDelivered()).isFalse();
        assertThat(missingHost.deliveryMode()).isEqualTo("SMTP_UNCONFIGURED");

        // Explicit local-log separation
        unconfigured.getEmail().setProvider("local-log");
        EmailService.EmailDispatchResult localOnly = unconfiguredSvc.sendVerificationEmail("alice@example.com", "/verify");
        assertThat(localOnly.externallyDelivered()).isFalse();
        assertThat(localOnly.deliveryMode()).isEqualTo("LOCAL_LOG_ONLY");
    }

    // =========================================================================
    // P0.2 — Real AWS SDK v2 S3 Upload (AWS / R2 / MinIO compatible) + Error Handling
    // =========================================================================
    @Test
    void p02_realAwsSdkV2S3UploadVerifiesPutObjectValidationAndFailureHandling() throws Exception {
        S3Client s3Client = mock(S3Client.class);
        when(s3Client.putObject(any(PutObjectRequest.class), any(RequestBody.class)))
                .thenReturn(PutObjectResponse.builder().eTag("\"etag-abc\"").build());

        AppProperties props = new AppProperties();
        props.getStorage().setProvider("s3");
        props.getStorage().setS3Bucket("interviewpilot-avatars");
        props.getStorage().setS3Region("ap-south-1");
        props.getStorage().setS3Endpoint("https://r2-account.r2.cloudflarestorage.com");
        props.getStorage().setS3PublicBaseUrl("https://cdn.interviewpilot.ai");

        FileStorageService storage = new FileStorageService(props, s3Client);
        UUID userId = UUID.randomUUID();
        MockMultipartFile pngFile = new MockMultipartFile("file", "avatar.png", "image/png", VALID_PNG);

        FileStorageService.StoredFileDescriptor desc = storage.storeUserAvatar(userId, pngFile);
        assertThat(desc.storageProvider()).isEqualTo("S3");
        assertThat(desc.objectKey()).startsWith("avatars/" + userId + "/").endsWith(".png");
        assertThat(desc.publicUrl()).isEqualTo("https://cdn.interviewpilot.ai/" + desc.objectKey());
        assertThat(desc.sizeBytes()).isEqualTo(VALID_PNG.length);

        ArgumentCaptor<PutObjectRequest> reqCaptor = ArgumentCaptor.forClass(PutObjectRequest.class);
        ArgumentCaptor<RequestBody> bodyCaptor = ArgumentCaptor.forClass(RequestBody.class);
        verify(s3Client).putObject(reqCaptor.capture(), bodyCaptor.capture());

        assertThat(reqCaptor.getValue().bucket()).isEqualTo("interviewpilot-avatars");
        assertThat(reqCaptor.getValue().key()).isEqualTo(desc.objectKey());
        assertThat(reqCaptor.getValue().contentType()).isEqualTo("image/png");
        assertThat(reqCaptor.getValue().contentLength()).isEqualTo((long) VALID_PNG.length);
        assertThat(bodyCaptor.getValue().contentStreamProvider().newStream().readAllBytes()).isEqualTo(VALID_PNG);

        // S3 upload failure must throw 503 — NEVER fabricate a successful S3 URL!
        when(s3Client.putObject(any(PutObjectRequest.class), any(RequestBody.class)))
                .thenThrow(S3Exception.builder().statusCode(500).message("InternalError").build());
        assertThatThrownBy(() -> storage.storeUserAvatar(userId, pngFile))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Failed to upload file to S3");

        // Missing credentials in production S3 mode must fail loudly — NEVER fabricate a URL!
        AppProperties missingCreds = new AppProperties();
        missingCreds.getStorage().setProvider("s3");
        missingCreds.getStorage().setS3Bucket("interviewpilot-avatars");
        FileStorageService unconfiguredStorage = new FileStorageService(missingCreds);
        assertThatThrownBy(() -> unconfiguredStorage.storeUserAvatar(userId, pngFile))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("credentials are missing");

        // Invalid magic bytes rejected even in S3 mode
        MockMultipartFile spoofed = new MockMultipartFile("file", "evil.png", "image/png", "not-a-real-png-binary".getBytes());
        assertThatThrownBy(() -> storage.storeUserAvatar(userId, spoofed))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("binary signature");
    }

    // =========================================================================
    // P0.3 — Razorpay Refund Webhook (`refund.processed`) Revokes Entitlements Idempotently
    // =========================================================================
    @Test
    void p03_razorpayRefundWebhookRevokesEntitlementAndPreventsReplay() throws Exception {
        String email = "refund_wh_" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        MvcResult signup = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Refund Tester","email":"%s","password":"Password@123"}
                                """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(signup.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();

        // Paid test is locked initially
        mvc.perform(post("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isPaymentRequired());

        // Create order
        MvcResult orderRes = mvc.perform(post("/api/v1/payments/orders")
                        .header("Authorization", "Bearer " + token)
                        .header("Idempotency-Key", "idem-refund-wh-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"contentId":"apt-quant-percentage-test-03","contentType":"aptitude_test","paymentMethod":"upi"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode orderData = objectMapper.readTree(orderRes.getResponse().getContentAsString()).path("data");
        String gwOrderId = orderData.path("gatewayOrderId").asText();
        String gwPaymentId = "pay_rzp_" + UUID.randomUUID().toString().substring(0, 10);
        int amountPaise = orderData.path("finalPayableInr").asInt() * 100;

        // Complete via signed payment.captured webhook
        String capturePayload = """
                {"id":"evt_cap_%s","event":"payment.captured","payload":{"payment":{"entity":{"id":"%s","order_id":"%s","amount":%d}}}}
                """.formatted(UUID.randomUUID(), gwPaymentId, gwOrderId, amountPaise);
        String captureSig = CryptoAndJsonUtils.hmacSha256Hex(capturePayload, "whsec_p0_refund_test_secret_2026");

        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", captureSig)
                        .content(capturePayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentStatus").value("SUCCESS"));

        // Verify test is unlocked
        mvc.perform(post("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated());

        // Deliver signed Razorpay refund.processed webhook matching by payment_id
        String refundEventId = "evt_rfnd_" + UUID.randomUUID();
        String refundPayload = """
                {"id":"%s","event":"refund.processed","payload":{"refund":{"entity":{"id":"rfnd_live_001","payment_id":"%s","amount":%d}}}}
                """.formatted(refundEventId, gwPaymentId, amountPaise);
        String refundSig = CryptoAndJsonUtils.hmacSha256Hex(refundPayload, "whsec_p0_refund_test_secret_2026");

        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", refundSig)
                        .header("X-Razorpay-Event-Id", refundEventId)
                        .content(refundPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentStatus").value("REFUNDED"));

        // Replay of exact same refund webhook event must be deduplicated cleanly
        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", refundSig)
                        .header("X-Razorpay-Event-Id", refundEventId)
                        .content(refundPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.duplicateIgnored").value(true));

        // Paid content is now strictly re-locked (402)!
        mvc.perform(post("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isPaymentRequired());
    }

    // =========================================================================
    // P0.4 & P0.6 — Aptitude Attempt History Enrichment for Dashboard/Reports Hydration
    // =========================================================================
    @Test
    void p04_p06_aptitudeHistoryReturnsTitleAndTopicBreakdownForDashboardHydration() throws Exception {
        String email = "apt_hydr_" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        MvcResult signup = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Hydration User","email":"%s","password":"Password@123"}
                                """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(signup.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();

        MvcResult start = mvc.perform(post("/api/v1/aptitude/tests/apt-quant-percentage-test-01/attempts")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.questions[0].correctIndex").doesNotExist())
                .andReturn();
        String attemptId = objectMapper.readTree(start.getResponse().getContentAsString())
                .path("data").path("attemptId").asText();

        mvc.perform(post("/api/v1/aptitude/attempts/" + attemptId + "/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"answers":{"q-pct-01":1,"q-pct-02":1,"q-pct-03":1},"markedForReview":[]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.review[0].explanation").isNotEmpty());

        mvc.perform(get("/api/v1/aptitude/attempts")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].testTitle").value("Percentages — Foundation Drill 01"))
                .andExpect(jsonPath("$.data[0].attempted").value(3))
                .andExpect(jsonPath("$.data[0].topicBreakdown[0].topic").isNotEmpty());
    }

    // =========================================================================
    // P0.7 — Judge0 Per-Language Driver Harness + Hidden Test Case Redaction
    // =========================================================================
    @Test
    void p07_dsaServiceWrapsCandidateCodeWithDriverHarnessAndRedactsHiddenTestCases() throws Exception {
        List<String> capturedWrappedSources = new ArrayList<>();
        CodeExecutionProvider capturingProvider = new CodeExecutionProvider() {
            @Override public boolean isConfigured() { return true; }
            @Override public String providerName() { return "JUDGE0_TEST_HARNESS"; }
            @Override public boolean supportsLanguage(String language) { return true; }
            @Override
            public ExecutionResult executeSingleCase(String language, String sourceCode, String stdin, String expectedOutput) {
                capturedWrappedSources.add(sourceCode);
                return new ExecutionResult(
                        true, true, true, "Accepted",
                        expectedOutput, "", "", 11, BigDecimal.valueOf(14.5), "JUDGE0_TEST_HARNESS"
                );
            }
        };

        DsaService wiredDsaService = new DsaService(jdbc, entitlementService, capturingProvider, driverHarness, jsonUtils);

        String email = "dsa_j0_" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        MvcResult signup = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"DSA Judge0 User","email":"%s","password":"Password@123"}
                                """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn();
        UUID userId = UUID.fromString(objectMapper.readTree(signup.getResponse().getContentAsString())
                .path("data").path("user").path("id").asText());

        String leetcodeJavaSolution = """
                public class Solution {
                    public int[] twoSum(int[] nums, int target) {
                        Map<Integer, Integer> map = new HashMap<>();
                        for (int i = 0; i < nums.length; i++) {
                            if (map.containsKey(target - nums[i])) return new int[]{map.get(target - nums[i]), i};
                            map.put(nums[i], i);
                        }
                        return new int[]{};
                    }
                }
                """;

        DsaDtos.CodeExecutionResponse resp = wiredDsaService.runOrSubmit(
                userId, "dsa-1", "SUBMIT", new DsaDtos.CodeExecutionRequest("Java", leetcodeJavaSolution, null)
        );

        assertThat(resp.status()).isEqualTo("Accepted");
        assertThat(resp.passedCases()).isEqualTo(3);
        assertThat(resp.totalCases()).isEqualTo(3);
        assertThat(capturedWrappedSources).hasSize(3);
        assertThat(capturedWrappedSources.getFirst()).contains("public class Main");
        assertThat(capturedWrappedSources.getFirst()).doesNotContain("public class Solution");

        // Strict security check: hidden test case input/expected/actual MUST remain null in API response!
        DsaDtos.TestCaseOutcomeView hiddenCase = resp.caseResults().stream()
                .filter(DsaDtos.TestCaseOutcomeView::hidden)
                .findFirst()
                .orElseThrow();
        assertThat(hiddenCase.passed()).isTrue();
        assertThat(hiddenCase.input()).isNull();
        assertThat(hiddenCase.expectedOutput()).isNull();
        assertThat(hiddenCase.actualOutput()).isNull();

        // Candidate's clean original source code (without driver boilerplate) is what gets persisted in DB!
        String storedCode = jdbc.queryForObject(
                "SELECT source_code FROM dsa_submissions WHERE id = ?", String.class, resp.submissionId()
        );
        assertThat(storedCode).isEqualTo(leetcodeJavaSolution);
    }

    @Test
    void p07_generatedHarnessesActuallyCompileAndPassForJavaPythonJavaScriptAndCpp() throws Exception {
        Path tmp = Files.createTempDirectory("judge0-harness-verify-");
        try {
            // 1. Java (dsa-1 Two Sum — public + hidden cases)
            String javaSolution = """
                    public class Solution {
                        public int[] twoSum(int[] nums, int target) {
                            Map<Integer, Integer> map = new HashMap<>();
                            for (int i = 0; i < nums.length; i++) {
                                int need = target - nums[i];
                                if (map.containsKey(need)) return new int[]{map.get(need), i};
                                map.put(nums[i], i);
                            }
                            return new int[]{};
                        }
                    }
                    """;
            String wrappedJava = driverHarness.wrapForExecution("dsa-1", "Java", javaSolution);
            Path javaDir = Files.createDirectories(tmp.resolve("java"));
            Files.writeString(javaDir.resolve("Main.java"), wrappedJava);
            assertThat(runProcess(javaDir, null, "javac", "Main.java").exitCode()).isEqualTo(0);
            assertThat(runProcess(javaDir, "4\n2 7 11 15\n9\n", "java", "Main").stdout().trim()).isEqualTo("0 1");
            assertThat(runProcess(javaDir, "2\n3 3\n6\n", "java", "Main").stdout().trim()).isEqualTo("0 1");

            // 2. Python (dsa-2 Valid Parentheses — public + hidden cases)
            if (isCommandAvailable("python3")) {
                String pySolution = """
                        def is_valid(s):
                            pairs = {')':'(', ']':'[', '}':'{'}
                            st = []
                            for ch in s:
                                if ch in pairs:
                                    if not st or st.pop() != pairs[ch]:
                                        return False
                                else:
                                    st.append(ch)
                            return not st
                        """;
                String wrappedPy = driverHarness.wrapForExecution("dsa-2", "Python", pySolution);
                Path pyFile = tmp.resolve("solution.py");
                Files.writeString(pyFile, wrappedPy);
                assertThat(runProcess(tmp, "()[]{}\n", "python3", pyFile.toString()).stdout().trim()).isEqualTo("true");
                assertThat(runProcess(tmp, "(]\n", "python3", pyFile.toString()).stdout().trim()).isEqualTo("false");
                assertThat(runProcess(tmp, "((([{}])))\n", "python3", pyFile.toString()).stdout().trim()).isEqualTo("true");
            }

            // 3. JavaScript (dsa-1 Two Sum + dsa-3 LRU Cache)
            if (isCommandAvailable("node")) {
                String jsTwoSum = """
                        function twoSum(nums, target) {
                          const map = new Map();
                          for (let i = 0; i < nums.length; i++) {
                            if (map.has(target - nums[i])) return [map.get(target - nums[i]), i];
                            map.set(nums[i], i);
                          }
                          return [];
                        }
                        """;
                Path jsFile = tmp.resolve("two_sum.js");
                Files.writeString(jsFile, driverHarness.wrapForExecution("dsa-1", "JavaScript", jsTwoSum));
                assertThat(runProcess(tmp, "3\n3 2 4\n6\n", "node", jsFile.toString()).stdout().trim()).isEqualTo("1 2");

                String jsLru = """
                        class LRUCache {
                          constructor(capacity) { this.cap = capacity; this.map = new Map(); }
                          get(key) {
                            if (!this.map.has(key)) return -1;
                            const val = this.map.get(key);
                            this.map.delete(key);
                            this.map.set(key, val);
                            return val;
                          }
                          put(key, value) {
                            if (this.map.has(key)) this.map.delete(key);
                            this.map.set(key, value);
                            if (this.map.size > this.cap) {
                              this.map.delete(this.map.keys().next().value);
                            }
                          }
                        }
                        """;
                Path lruFile = tmp.resolve("lru.js");
                Files.writeString(lruFile, driverHarness.wrapForExecution("dsa-3", "JavaScript", jsLru));
                assertThat(runProcess(tmp, "2\nput 1 1\nput 2 2\nget 1\n", "node", lruFile.toString()).stdout().trim()).isEqualTo("1");
                assertThat(runProcess(tmp, "2\nput 1 1\nput 2 2\nput 3 3\nget 1\n", "node", lruFile.toString()).stdout().trim()).isEqualTo("-1");
            }

            // 4. C++ (dsa-1 Two Sum)
            String cppCompiler = isCommandAvailable("g++") ? "g++" : (isCommandAvailable("clang++") ? "clang++" : null);
            if (cppCompiler != null) {
                String cppSolution = """
                        vector<int> twoSum(vector<int>& nums, int target) {
                            unordered_map<int, int> mp;
                            for (int i = 0; i < (int)nums.size(); i++) {
                                if (mp.count(target - nums[i])) return {mp[target - nums[i]], i};
                                mp[nums[i]] = i;
                            }
                            return {};
                        }
                        """;
                Path cppFile = tmp.resolve("two_sum.cpp");
                Path cppBin = tmp.resolve("two_sum_bin");
                Files.writeString(cppFile, driverHarness.wrapForExecution("dsa-1", "C++", cppSolution));
                ProcResult compileRes = runProcess(tmp, null, cppCompiler, "-std=c++17", cppFile.toString(), "-o", cppBin.toString());
                assertThat(compileRes.exitCode()).isEqualTo(0);
                assertThat(runProcess(tmp, "4\n2 7 11 15\n9\n", cppBin.toString()).stdout().trim()).isEqualTo("0 1");
                assertThat(runProcess(tmp, "2\n3 3\n6\n", cppBin.toString()).stdout().trim()).isEqualTo("0 1");
            }
        } finally {
            try (var walk = Files.walk(tmp)) {
                walk.sorted((a, b) -> b.compareTo(a)).forEach(p -> {
                    try { Files.deleteIfExists(p); } catch (Exception ignored) {}
                });
            }
        }
    }

    private boolean isCommandAvailable(String cmd) {
        try {
            Process p = new ProcessBuilder("which", cmd).start();
            return p.waitFor(3, TimeUnit.SECONDS) && p.exitValue() == 0;
        } catch (Exception e) {
            return false;
        }
    }

    private record ProcResult(int exitCode, String stdout) {}

    private ProcResult runProcess(Path workDir, String stdin, String... cmd) throws Exception {
        ProcessBuilder pb = new ProcessBuilder(cmd).directory(workDir.toFile()).redirectErrorStream(true);
        Process p = pb.start();
        if (stdin != null) {
            p.getOutputStream().write(stdin.getBytes(StandardCharsets.UTF_8));
            p.getOutputStream().close();
        }
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertThat(p.waitFor(15, TimeUnit.SECONDS)).isTrue();
        return new ProcResult(p.exitValue(), out);
    }
}
