package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class SchemaAndContextSmokeTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void contextLoadsAndFlywaySeedDataIsPresent() {
        Integer roles = jdbc.queryForObject("SELECT COUNT(*) FROM roles", Integer.class);
        Integer plans = jdbc.queryForObject("SELECT COUNT(*) FROM subscription_plans", Integer.class);
        Integer coupons = jdbc.queryForObject("SELECT COUNT(*) FROM coupons", Integer.class);
        Integer aptTests = jdbc.queryForObject("SELECT COUNT(*) FROM aptitude_tests", Integer.class);
        Integer dsaProblems = jdbc.queryForObject("SELECT COUNT(*) FROM dsa_problems", Integer.class);
        Integer sdTopics = jdbc.queryForObject("SELECT COUNT(*) FROM system_design_topics", Integer.class);

        assertThat(roles).isGreaterThanOrEqualTo(4);
        assertThat(plans).isGreaterThanOrEqualTo(4);
        assertThat(coupons).isGreaterThanOrEqualTo(7);
        assertThat(aptTests).isGreaterThanOrEqualTo(3);
        assertThat(dsaProblems).isGreaterThanOrEqualTo(2);
        assertThat(sdTopics).isGreaterThanOrEqualTo(2);
    }
}
