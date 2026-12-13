package com.interviewpilot.config;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.MutablePropertySources;
import org.springframework.core.env.StandardEnvironment;

/**
 * Automatically loads local `.env` / `backend/.env` files into Spring's Environment during startup
 * so developers running `mvn -f backend/pom.xml spring-boot:run` or starting from an IDE do not
 * need to manually `source backend/.env` first.
 *
 * Security & Precedence Guarantees:
 * - Explicit JVM system properties (`-D...`) and OS environment variables ALWAYS take precedence
 *   over `.env` entries (loaded right after `systemEnvironment`).
 * - Skipped automatically when the `test` profile is active so automated unit tests stay isolated.
 * - Never prints or logs secret values.
 */
public class DotenvEnvironmentPostProcessor implements EnvironmentPostProcessor, Ordered {

    public static final String PROPERTY_SOURCE_NAME = "interviewpilotDotenv";
    public static final String LOADED_SUMMARY_PROPERTY = "app.internal.dotenv-summary";

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE + 20;
    }

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        if (isTestProfileActive(environment)) {
            return;
        }
        List<Path> candidates = List.of(
                Paths.get("backend", ".env"),
                Paths.get(".env")
        );
        loadFromPaths(environment, candidates);
    }

    /**
     * Loads the first existing `.env` file(s) from {@code candidates} into {@code environment}
     * with lower precedence than OS environment variables and JVM system properties.
     */
    static Map<String, Object> loadFromPaths(ConfigurableEnvironment environment, List<Path> candidates) {
        Map<String, Object> merged = new LinkedHashMap<>();
        List<String> loadedSummaries = new ArrayList<>();

        for (Path candidate : candidates) {
            if (candidate == null || !Files.isRegularFile(candidate) || !Files.isReadable(candidate)) {
                continue;
            }
            try {
                Map<String, String> parsed = parseDotenvFile(candidate);
                int added = 0;
                for (Map.Entry<String, String> entry : parsed.entrySet()) {
                    if (!merged.containsKey(entry.getKey())) {
                        merged.put(entry.getKey(), entry.getValue());
                        added++;
                    }
                }
                loadedSummaries.add(candidate.normalize() + " (" + added + " vars)");
            } catch (IOException ignored) {
                // Non-fatal: startup validation will report missing keys clearly
            }
        }

        if (loadedSummaries.isEmpty()) {
            merged.put(LOADED_SUMMARY_PROPERTY, "none (no backend/.env or .env found)");
        } else {
            merged.put(LOADED_SUMMARY_PROPERTY, String.join(", ", loadedSummaries));
        }

        MutablePropertySources sources = environment.getPropertySources();
        if (sources.contains(PROPERTY_SOURCE_NAME)) {
            sources.remove(PROPERTY_SOURCE_NAME);
        }
        MapPropertySource propertySource = new MapPropertySource(PROPERTY_SOURCE_NAME, merged);
        if (sources.contains(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME)) {
            sources.addAfter(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME, propertySource);
        } else {
            sources.addLast(propertySource);
        }
        return merged;
    }

    static Map<String, String> parseDotenvFile(Path path) throws IOException {
        Map<String, String> result = new LinkedHashMap<>();
        List<String> lines = Files.readAllLines(path, StandardCharsets.UTF_8);
        for (String rawLine : lines) {
            if (rawLine == null) continue;
            String line = rawLine.trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            if (line.startsWith("export ")) {
                line = line.substring(7).trim();
            }
            int eq = line.indexOf('=');
            if (eq <= 0) continue;

            String key = line.substring(0, eq).trim();
            if (!key.matches("[A-Za-z_][A-Za-z0-9_]*")) continue;

            String value = line.substring(eq + 1).trim();
            value = stripQuotesAndInlineComment(value);
            if (!value.isEmpty()) {
                result.put(key, value);
            }
        }
        return result;
    }

    private static String stripQuotesAndInlineComment(String raw) {
        if (raw.length() >= 2 && ((raw.startsWith("\"") && raw.endsWith("\""))
                || (raw.startsWith("'") && raw.endsWith("'")))) {
            return raw.substring(1, raw.length() - 1).trim();
        }
        int hashIdx = raw.indexOf(" #");
        if (hashIdx >= 0) {
            return raw.substring(0, hashIdx).trim();
        }
        return raw.trim();
    }

    private static boolean isTestProfileActive(ConfigurableEnvironment environment) {
        if (Arrays.stream(environment.getActiveProfiles()).anyMatch("test"::equalsIgnoreCase)) {
            return true;
        }
        String prop = environment.getProperty("spring.profiles.active", "");
        return Arrays.stream(prop.split(","))
                .map(String::trim)
                .anyMatch("test"::equalsIgnoreCase);
    }
}
