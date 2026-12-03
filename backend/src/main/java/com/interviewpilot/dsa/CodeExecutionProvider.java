package com.interviewpilot.dsa;

import java.math.BigDecimal;

/**
 * Isolated External Code Execution Provider Abstraction.
 *
 * Security Invariant:
 * Candidate code MUST NEVER be compiled or executed inside the Spring Boot JVM
 * or via JavaScript eval/ScriptEngine. All execution happens in an external
 * sandboxed runner (e.g. Judge0 CE with CPU/memory/network limits).
 */
public interface CodeExecutionProvider {

    record ExecutionResult(
            boolean providerConfigured,
            boolean compiled,
            boolean passed,
            String statusLabel, // Accepted | Wrong Answer | Compilation Error | Runtime Error | Time Limit Exceeded | PROVIDER_UNCONFIGURED
            String stdout,
            String stderr,
            String compileOutput,
            int runtimeMs,
            BigDecimal memoryMb,
            String providerName
    ) {}

    boolean isConfigured();

    String providerName();

    boolean supportsLanguage(String language);

    ExecutionResult executeSingleCase(
            String language,
            String sourceCode,
            String stdin,
            String expectedOutput
    );
}
