package com.interviewpilot.config;

import java.net.ConnectException;
import java.net.SocketException;
import java.net.UnknownHostException;
import java.sql.SQLException;
import org.springframework.boot.diagnostics.AbstractFailureAnalyzer;
import org.springframework.boot.diagnostics.FailureAnalysis;
import org.springframework.core.env.Environment;

/**
 * Provides clear, actionable startup diagnostics when PostgreSQL is unreachable,
 * misconfigured, missing the database, or rejecting credentials — without ever
 * leaking passwords or silently falling back to an in-memory database.
 */
public class DatabaseStartupFailureAnalyzer extends AbstractFailureAnalyzer<Throwable> {

    private final Environment environment;

    public DatabaseStartupFailureAnalyzer(Environment environment) {
        this.environment = environment;
    }

    @Override
    protected FailureAnalysis analyze(Throwable rootFailure, Throwable cause) {
        Throwable match = findDatabaseStartupCause(rootFailure);
        if (match == null) {
            return null;
        }

        String url = resolveProperty("spring.datasource.url", "jdbc:postgresql://localhost:5432/interviewpilot");
        String username = resolveProperty("spring.datasource.username", "interviewpilot");
        String sanitizedUrl = sanitizeJdbcUrl(url);
        String msg = collectMessages(rootFailure);
        String lower = msg.toLowerCase();

        String description;
        String action;

        if (lower.contains("database") && lower.contains("does not exist")) {
            String dbName = extractDatabaseName(sanitizedUrl);
            description = "PostgreSQL is running, but database '" + dbName + "' does not exist.\n"
                    + "  Datasource URL : " + sanitizedUrl + "\n"
                    + "  Username       : " + username;
            action = "Create the local PostgreSQL database and restart the backend:\n"
                    + "  1. createdb -O " + username + " " + dbName + "   (or: psql -U postgres -c \"CREATE DATABASE " + dbName + " OWNER " + username + ";\")\n"
                    + "  2. Re-run: mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local\n"
                    + "  Note: Flyway migrations (V1-V4) will run automatically once the database exists.";
        } else if (lower.contains("password authentication failed")
                || (lower.contains("role") && lower.contains("does not exist"))) {
            description = "PostgreSQL rejected authentication for user '" + username + "'.\n"
                    + "  Datasource URL : " + sanitizedUrl + "\n"
                    + "  Username       : " + username;
            action = "Verify your local PostgreSQL role and environment credentials:\n"
                    + "  1. Create or update the local role in PostgreSQL:\n"
                    + "     psql postgres -c \"CREATE ROLE " + username + " WITH LOGIN PASSWORD 'interviewpilot_dev';\"\n"
                    + "     psql postgres -c \"ALTER DATABASE " + extractDatabaseName(sanitizedUrl) + " OWNER TO " + username + ";\"\n"
                    + "  2. Or export your existing PostgreSQL credentials:\n"
                    + "     export DB_USERNAME=<your_pg_user>\n"
                    + "     export DB_PASSWORD=<your_pg_password>\n"
                    + "  3. See docs/LOCAL_MACOS_SETUP_NO_DOCKER.md for step-by-step macOS setup.";
        } else if (hasCauseType(rootFailure, UnknownHostException.class) || lower.contains("unknown host")) {
            description = "Could not resolve PostgreSQL host in datasource URL: " + sanitizedUrl;
            action = "Check DB_HOST / SPRING_DATASOURCE_URL:\n"
                    + "  - For local macOS PostgreSQL (no Docker), use: export DB_HOST=localhost\n"
                    + "  - For optional Docker Compose, run: docker compose up -d postgres";
        } else if (hasCauseType(rootFailure, ConnectException.class)
                || hasCauseType(rootFailure, SocketException.class)
                || lower.contains("connection refused")
                || lower.contains("the connection attempt failed")
                || (lower.contains("connection to") && lower.contains("refused"))
                || lower.contains("connection is not available")) {
            description = "Unable to connect to PostgreSQL at " + sanitizedUrl + " (user: " + username + ").\n"
                    + "  PostgreSQL is required for normal local development and is not silently replaced with H2.";
            action = "Start your locally installed PostgreSQL 16 service (Docker is optional):\n"
                    + "  macOS (Homebrew):\n"
                    + "    brew install postgresql@16\n"
                    + "    brew services start postgresql@16\n"
                    + "    pg_isready -h localhost -p 5432\n"
                    + "  Verify env vars if using a custom host/port:\n"
                    + "    DB_HOST, DB_PORT, DB_NAME, DB_USERNAME, DB_PASSWORD (or SPRING_DATASOURCE_URL)\n"
                    + "  Optional Docker alternative:\n"
                    + "    docker compose up -d postgres\n"
                    + "  Full macOS guide: docs/LOCAL_MACOS_SETUP_NO_DOCKER.md";
        } else {
            return null;
        }

        return new FailureAnalysis(description, action, match);
    }

    private Throwable findDatabaseStartupCause(Throwable root) {
        Throwable cur = root;
        while (cur != null) {
            if (cur instanceof SQLException || cur instanceof ConnectException || cur instanceof UnknownHostException) {
                return cur;
            }
            String name = cur.getClass().getName();
            if (name.contains("PoolInitializationException") || name.contains("FlywaySqlException")) {
                return cur;
            }
            cur = cur.getCause();
        }
        return null;
    }

    private boolean hasCauseType(Throwable root, Class<? extends Throwable> type) {
        Throwable cur = root;
        while (cur != null) {
            if (type.isInstance(cur)) {
                return true;
            }
            cur = cur.getCause();
        }
        return false;
    }

    private String collectMessages(Throwable root) {
        StringBuilder sb = new StringBuilder();
        Throwable cur = root;
        while (cur != null) {
            if (cur.getMessage() != null) {
                sb.append(cur.getMessage()).append(' ');
            }
            cur = cur.getCause();
        }
        return sb.toString();
    }

    private String resolveProperty(String key, String fallback) {
        if (environment == null) return fallback;
        String v = environment.getProperty(key);
        return (v != null && !v.isBlank()) ? v : fallback;
    }

    static String sanitizeJdbcUrl(String url) {
        if (url == null) return "";
        return url.replaceAll("(?i)(password=)[^&;]+", "$1***");
    }

    static String extractDatabaseName(String jdbcUrl) {
        if (jdbcUrl == null || jdbcUrl.isBlank()) return "interviewpilot";
        String noQuery = jdbcUrl.split("\\?")[0];
        int lastSlash = noQuery.lastIndexOf('/');
        if (lastSlash >= 0 && lastSlash < noQuery.length() - 1) {
            return noQuery.substring(lastSlash + 1);
        }
        return "interviewpilot";
    }
}
