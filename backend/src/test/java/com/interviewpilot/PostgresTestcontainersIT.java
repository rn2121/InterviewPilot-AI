package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Authoritative PostgreSQL 16 Testcontainers integration test.
 * Automatically executes whenever a local/CI Docker daemon is available; skipped cleanly otherwise.
 */
@SpringBootTest
@Testcontainers(disabledWithoutDocker = true)
class PostgresTestcontainersIT {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("interviewpilot_it")
            .withUsername("interviewpilot")
            .withPassword("interviewpilot_it");

    @DynamicPropertySource
    static void registerPgProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
        registry.add("spring.cache.type", () -> "simple");
        registry.add("app.rate-limit.enabled", () -> "false");
    }

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void nativePostgresAppliesFlywayMigrationsAndValidatesHibernateSchema() {
        String pgVersion = jdbc.queryForObject("SELECT version()", String.class);
        Integer migrationCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM flyway_schema_history WHERE success = true",
                Integer.class
        );
        Integer planCount = jdbc.queryForObject("SELECT COUNT(*) FROM subscription_plans", Integer.class);
        Integer dsaTopics = jdbc.queryForObject("SELECT COUNT(*) FROM dsa_topics", Integer.class);
        Integer dsaCount = jdbc.queryForObject("SELECT COUNT(*) FROM dsa_problems", Integer.class);
        Integer aptTests = jdbc.queryForObject("SELECT COUNT(*) FROM aptitude_tests", Integer.class);
        Integer roadmaps = jdbc.queryForObject("SELECT COUNT(*) FROM career_roadmaps", Integer.class);
        Integer contests = jdbc.queryForObject("SELECT COUNT(*) FROM coding_contests", Integer.class);
        Integer subjectCount = jdbc.queryForObject("SELECT COUNT(*) FROM subjects", Integer.class);
        Integer sdProblemCount = jdbc.queryForObject("SELECT COUNT(*) FROM system_design_problems", Integer.class);

        assertThat(pgVersion).containsIgnoringCase("PostgreSQL");
        assertThat(migrationCount).isGreaterThanOrEqualTo(5);
        assertThat(planCount).isGreaterThanOrEqualTo(5);
        assertThat(aptTests).isGreaterThanOrEqualTo(940);
        assertThat(roadmaps).isEqualTo(4);
        assertThat(dsaTopics).isEqualTo(27);
        assertThat(dsaCount).isGreaterThanOrEqualTo(81);
        assertThat(contests).isGreaterThanOrEqualTo(3);
        assertThat(subjectCount).isGreaterThanOrEqualTo(9);
        assertThat(sdProblemCount).isGreaterThanOrEqualTo(19);
    }
}
