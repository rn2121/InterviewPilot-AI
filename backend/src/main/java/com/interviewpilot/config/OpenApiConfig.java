package com.interviewpilot.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI interviewPilotOpenApi() {
        final String schemeName = "bearerAuth";
        return new OpenAPI()
                .info(new Info()
                        .title("InterviewPilot AI SaaS API")
                        .version("1.0.0")
                        .description("Production-ready Spring Boot 3 / PostgreSQL backend powering authentication, entitlements, Razorpay billing, Aptitude, Core Subjects, Learning Hub, Career Roadmaps, DSA Judge0 execution, System Design LLD/HLD, and AI Mock Interviews.")
                        .contact(new Contact().name("InterviewPilot AI Engineering")))
                .addSecurityItem(new SecurityRequirement().addList(schemeName))
                .components(new Components().addSecuritySchemes(
                        schemeName,
                        new SecurityScheme()
                                .name(schemeName)
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT")
                ));
    }
}
