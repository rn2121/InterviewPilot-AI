package com.interviewpilot.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.assistant.AiProviderClient;
import jakarta.servlet.FilterChain;
import java.net.ConnectException;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.diagnostics.FailureAnalysis;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.MutablePropertySources;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class LocalDevelopmentConfigTest {

    @Test
    void localProfileRequiresRealPostgresWithFlywayAndGracefulRedisFallback() throws Exception {
        StandardEnvironment env = loadYamlProfiles("application-local.yml", "application.yml");
        env.getPropertySources().addFirst(new org.springframework.core.env.MapPropertySource("testOverrides",
                java.util.Map.of(
                        "DB_HOST", "127.0.0.1",
                        "DB_PORT", "5433",
                        "DB_NAME", "interviewpilot_local_dev",
                        "DB_USERNAME", "local_dev_user",
                        "DB_PASSWORD", "local_dev_secret"
                )));

        assertThat(env.getProperty("spring.datasource.driver-class-name")).isEqualTo("org.postgresql.Driver");
        assertThat(env.getProperty("spring.datasource.url"))
                .isEqualTo("jdbc:postgresql://127.0.0.1:5433/interviewpilot_local_dev");
        assertThat(env.getProperty("spring.datasource.username")).isEqualTo("local_dev_user");
        assertThat(env.getProperty("spring.datasource.password")).isEqualTo("local_dev_secret");
        assertThat(env.getProperty("spring.flyway.enabled")).isEqualTo("true");
        assertThat(env.getProperty("spring.jpa.hibernate.ddl-auto")).isEqualTo("validate");

        // Redis gracefully defaults to local fallback without failing /actuator/health
        assertThat(env.getProperty("app.redis.enabled")).isEqualTo("false");
        assertThat(env.getProperty("spring.cache.type")).isEqualTo("simple");
        assertThat(env.getProperty("management.health.redis.enabled")).isEqualTo("false");
    }

    @Test
    void prodProfileRemainsStrictlySeparatedWithRedisAndEmailVerificationRequired() throws Exception {
        StandardEnvironment env = loadYamlProfiles("application-prod.yml", "application.yml");

        assertThat(env.getProperty("spring.datasource.driver-class-name")).isEqualTo("org.postgresql.Driver");
        assertThat(env.getProperty("spring.jpa.hibernate.ddl-auto")).isEqualTo("validate");
        assertThat(env.getProperty("spring.cache.type")).isEqualTo("redis");
        assertThat(env.getProperty("app.redis.enabled")).isEqualTo("true");
        assertThat(env.getProperty("management.health.redis.enabled")).isEqualTo("true");
        assertThat(env.getProperty("app.auth.require-email-verification")).isEqualTo("true");
    }

    @Test
    void failureAnalyzerProducesActionableDiagnosticsForUnavailableMissingAndUnauthorizedPostgres() {
        MockEnvironment env = new MockEnvironment()
                .withProperty("spring.datasource.url", "jdbc:postgresql://localhost:5432/interviewpilot?password=supersecret")
                .withProperty("spring.datasource.username", "interviewpilot");

        DatabaseStartupFailureAnalyzer analyzer = new DatabaseStartupFailureAnalyzer(env);

        // 1. PostgreSQL stopped / connection refused
        RuntimeException connRefused = new RuntimeException(
                "HikariPool-1 - Exception during pool initialization",
                new SQLException("Connection to localhost:5432 refused.", new ConnectException("Connection refused"))
        );
        FailureAnalysis a1 = analyzer.analyze(connRefused, connRefused);
        assertThat(a1).isNotNull();
        assertThat(a1.getDescription()).contains("Unable to connect to PostgreSQL").doesNotContain("supersecret");
        assertThat(a1.getAction()).contains("brew services start postgresql@16").contains("Docker is optional");

        // 2. Database does not exist
        RuntimeException missingDb = new RuntimeException(
                "Flyway failed",
                new SQLException("FATAL: database \"interviewpilot\" does not exist")
        );
        FailureAnalysis a2 = analyzer.analyze(missingDb, missingDb);
        assertThat(a2).isNotNull();
        assertThat(a2.getDescription()).contains("does not exist");
        assertThat(a2.getAction()).contains("createdb -O interviewpilot interviewpilot");

        // 3. Password auth failed
        RuntimeException authFailed = new RuntimeException(
                "Pool init failed",
                new SQLException("FATAL: password authentication failed for user \"interviewpilot\"")
        );
        FailureAnalysis a3 = analyzer.analyze(authFailed, authFailed);
        assertThat(a3).isNotNull();
        assertThat(a3.getDescription()).contains("rejected authentication");
        assertThat(a3.getAction()).contains("DB_USERNAME").contains("DB_PASSWORD");

        // 4. Unknown host
        RuntimeException badHost = new RuntimeException(
                "Pool init failed",
                new SQLException("Unknown host", new UnknownHostException("postgres"))
        );
        FailureAnalysis a4 = analyzer.analyze(badHost, badHost);
        assertThat(a4).isNotNull();
        assertThat(a4.getAction()).contains("DB_HOST=localhost");
    }

    @Test
    @SuppressWarnings("unchecked")
    void rateLimitFilterSkipsRedisWhenDisabledAndCoolsDownCleanlyOnOutage() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        FilterChain chain = mock(FilterChain.class);

        // Case 1: app.redis.enabled=false (default in local profile) -> zero Redis calls, memory backend
        AppProperties localProps = new AppProperties();
        localProps.getRateLimit().setEnabled(true);
        localProps.getRateLimit().setDefaultRequestsPerMinute(5);
        localProps.getRedis().setEnabled(false);

        StringRedisTemplate unusedRedis = mock(StringRedisTemplate.class);
        RateLimitFilter localFilter = new RateLimitFilter(localProps, mapper, unusedRedis);

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/v1/subjects");
        req.setRemoteAddr("127.0.0.1");
        MockHttpServletResponse res = new MockHttpServletResponse();
        localFilter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(200);
        assertThat(res.getHeader("X-RateLimit-Backend")).isEqualTo("memory");
        verifyNoInteractions(unusedRedis);

        // Case 2: app.redis.enabled=true but Redis down -> falls back + cools down so 2nd request doesn't block on Redis
        AppProperties redisProps = new AppProperties();
        redisProps.getRateLimit().setEnabled(true);
        redisProps.getRateLimit().setDefaultRequestsPerMinute(5);
        redisProps.getRedis().setEnabled(true);

        StringRedisTemplate downRedis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> valueOps = mock(ValueOperations.class);
        when(downRedis.opsForValue()).thenReturn(valueOps);
        when(valueOps.increment(anyString())).thenThrow(new RedisConnectionFailureException("Connection refused"));

        RateLimitFilter redisFilter = new RateLimitFilter(redisProps, mapper, downRedis);
        MockHttpServletResponse r1 = new MockHttpServletResponse();
        MockHttpServletResponse r2 = new MockHttpServletResponse();
        redisFilter.doFilter(req, r1, chain);
        redisFilter.doFilter(req, r2, chain);

        assertThat(r1.getStatus()).isEqualTo(200);
        assertThat(r2.getStatus()).isEqualTo(200);
        assertThat(r1.getHeader("X-RateLimit-Backend")).isEqualTo("memory-fallback");
        assertThat(r2.getHeader("X-RateLimit-Backend")).isEqualTo("memory-fallback");
        // Only 1 Redis attempt was made; second request immediately used cooldown fallback
        verify(valueOps, times(1)).increment(anyString());
    }

    @Test
    void localStartupValidatorRejectsH2InProductionAndAllowsPostgres() {
        assertThatThrownBy(() -> LocalStartupValidator.validateRuntimeMode(true, "H2"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("PostgreSQL");

        assertThatCode(() -> LocalStartupValidator.validateRuntimeMode(true, "PostgreSQL"))
                .doesNotThrowAnyException();
        assertThatCode(() -> LocalStartupValidator.validateRuntimeMode(false, "PostgreSQL"))
                .doesNotThrowAnyException();
    }

    @Test
    void dotenvLoaderLoadsBackendEnvRespectsEnvPrecedenceAndSkipsTestProfile(@TempDir Path tempDir) throws Exception {
        Path envFile = tempDir.resolve(".env");
        Files.writeString(envFile, """
                # Local InterviewPilot AI config
                AI_LLM_PROVIDER=openai
                export OPENAI_API_KEY="sk-live-local-dotenv-test-1234567890"
                OPENAI_MODEL=gpt-4.1 # inline comment
                GEMINI_MODEL='gemini-2.5-pro'
                EMPTY_KEY=
                """, StandardCharsets.UTF_8);

        StandardEnvironment env = loadYamlProfiles("application.yml");
        // Simulate an explicit OS/JVM override taking precedence over .env
        env.getPropertySources().addFirst(new org.springframework.core.env.MapPropertySource(
                "systemProperties",
                Map.of("OPENAI_MODEL", "gpt-4o-override")
        ));

        DotenvEnvironmentPostProcessor.loadFromPaths(env, List.of(envFile));

        assertThat(env.getProperty("AI_LLM_PROVIDER")).isEqualTo("openai");
        assertThat(env.getProperty("app.ai.provider")).isEqualTo("openai");
        assertThat(env.getProperty("app.ai.openai-api-key")).isEqualTo("sk-live-local-dotenv-test-1234567890");
        // System property wins over .env
        assertThat(env.getProperty("app.ai.openai-model")).isEqualTo("gpt-4o-override");
        assertThat(env.getProperty("app.ai.gemini-model")).isEqualTo("gemini-2.5-pro");
        assertThat(env.getProperty(DotenvEnvironmentPostProcessor.LOADED_SUMMARY_PROPERTY))
                .contains(".env");
    }

    @Test
    void aiConfigValidationDetectsMissingAndPlaceholderCredentialsSafely() {
        ObjectMapper mapper = new ObjectMapper();

        // 1. Placeholder key must NOT be treated as a real API key
        AppProperties placeholderProps = new AppProperties();
        placeholderProps.getAi().setProvider("openai");
        placeholderProps.getAi().setOpenaiApiKey("<YOUR_OPENAI_API_KEY>");
        AiProviderClient placeholderClient = new AiProviderClient(placeholderProps, mapper);

        var d1 = placeholderClient.validateConfiguration();
        assertThat(d1.liveAiConfigured()).isFalse();
        assertThat(d1.warningMessage())
                .contains("OPENAI_API_KEY")
                .contains("backend/.env")
                .doesNotContain("<YOUR_OPENAI_API_KEY>");

        // 2. Valid key activates provider cleanly with zero warning
        AppProperties validProps = new AppProperties();
        validProps.getAi().setProvider("anthropic");
        validProps.getAi().setAnthropicApiKey("sk-ant-api03-valid-key-example-9999");
        validProps.getAi().setAnthropicModel("claude-sonnet-4-5");
        AiProviderClient validClient = new AiProviderClient(validProps, mapper);

        var d2 = validClient.validateConfiguration();
        assertThat(d2.liveAiConfigured()).isTrue();
        assertThat(d2.activeProvider()).isEqualTo("anthropic");
        assertThat(d2.activeModel()).isEqualTo("claude-sonnet-4-5");
        assertThat(d2.warningMessage()).isNull();
    }

    private StandardEnvironment loadYamlProfiles(String... files) throws Exception {
        StandardEnvironment env = new StandardEnvironment();
        MutablePropertySources sources = env.getPropertySources();
        YamlPropertySourceLoader loader = new YamlPropertySourceLoader();
        for (String file : files) {
            List<PropertySource<?>> loaded = loader.load(file, new ClassPathResource(file));
            for (PropertySource<?> ps : loaded) {
                sources.addLast(ps);
            }
        }
        return env;
    }
}
