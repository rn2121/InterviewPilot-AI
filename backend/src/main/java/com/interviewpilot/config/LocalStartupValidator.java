package com.interviewpilot.config;

import com.interviewpilot.assistant.AiProviderClient;
import com.interviewpilot.assistant.AiProviderClient.AiConfigDiagnostics;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.util.Arrays;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;

/**
 * Logs clear runtime storage/cache diagnostics at startup and guards production
 * against accidental in-memory/H2 misconfiguration.
 */
@Component
public class LocalStartupValidator implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(LocalStartupValidator.class);

    private final DataSource dataSource;
    private final Environment environment;
    private final AppProperties properties;
    @Nullable
    private final StringRedisTemplate redisTemplate;
    @Nullable
    private final AiProviderClient aiProviderClient;

    public LocalStartupValidator(
            DataSource dataSource,
            Environment environment,
            AppProperties properties,
            @Autowired(required = false) @Nullable StringRedisTemplate redisTemplate,
            @Autowired(required = false) @Nullable AiProviderClient aiProviderClient
    ) {
        this.dataSource = dataSource;
        this.environment = environment;
        this.properties = properties;
        this.redisTemplate = redisTemplate;
        this.aiProviderClient = aiProviderClient;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        String[] activeProfiles = environment.getActiveProfiles();
        boolean isProd = Arrays.stream(activeProfiles).anyMatch("prod"::equalsIgnoreCase);

        String dbProduct = "Unknown";
        String dbVersion = "";
        String jdbcUrl = "";
        try (Connection conn = dataSource.getConnection()) {
            DatabaseMetaData meta = conn.getMetaData();
            dbProduct = meta.getDatabaseProductName();
            dbVersion = meta.getDatabaseProductVersion();
            jdbcUrl = DatabaseStartupFailureAnalyzer.sanitizeJdbcUrl(meta.getURL());
        }

        validateRuntimeMode(isProd, dbProduct);

        String cacheType = environment.getProperty("spring.cache.type", "simple");
        String redisMode = (properties.getRedis().isEnabled() && redisTemplate != null)
                ? "redis-enabled (cache=" + cacheType + ")"
                : "local-memory-fallback (Docker/Redis optional, cache=" + cacheType + ")";

        String dotenvSummary = environment.getProperty(
                DotenvEnvironmentPostProcessor.LOADED_SUMMARY_PROPERTY,
                "skipped (test profile)"
        );

        log.info("[StartupCheck] Profiles={} | Database={} {} ({}) | RedisMode={} | Dotenv={}",
                activeProfiles.length == 0 ? "[default]" : Arrays.toString(activeProfiles),
                dbProduct, dbVersion, jdbcUrl, redisMode, dotenvSummary);

        if (aiProviderClient != null) {
            AiConfigDiagnostics diag = aiProviderClient.validateConfiguration();
            if (diag.liveAiConfigured()) {
                log.info("[StartupCheck:AI] LiveAI=ENABLED | ActiveProvider={} | Model={} | ConfiguredProviders={}",
                        diag.activeProvider(), diag.activeModel(), diag.configuredProviders());
                if (diag.warningMessage() != null) {
                    log.warn("[StartupCheck:AI] {}", diag.warningMessage());
                }
            } else {
                log.warn("[StartupCheck:AI] LiveAI=UNCONFIGURED | SelectedProvider={} | {}",
                        diag.configuredProviderSetting(), diag.warningMessage());
            }
        }
    }

    static void validateRuntimeMode(boolean isProd, String dbProduct) {
        if (isProd && dbProduct != null && dbProduct.toLowerCase().contains("h2")) {
            throw new IllegalStateException(
                    "Production profile ('prod') MUST run against PostgreSQL, never H2."
            );
        }
    }
}
