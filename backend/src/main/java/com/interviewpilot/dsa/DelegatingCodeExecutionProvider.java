package com.interviewpilot.dsa;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * Primary CodeExecutionProvider Router (single Spring bean for clean @MockBean compatibility).
 *
 * Selection policy (`app.code-execution.provider`):
 * - `judge0` (when `JUDGE0_BASE_URL` is configured) -> routes to external Judge0 CE sandbox.
 * - `local` -> routes to isolated OS-subprocess LocalSubprocessCodeExecutionProvider.
 * - `auto` (default) -> uses Judge0 when `JUDGE0_BASE_URL` is configured, otherwise uses
 *   LocalSubprocessCodeExecutionProvider so local development & testing execute real code cleanly.
 */
@Primary
@Component
public class DelegatingCodeExecutionProvider implements CodeExecutionProvider {

    private final AppProperties properties;
    private final Judge0CodeExecutionProvider judge0Provider;
    private final LocalSubprocessCodeExecutionProvider localProvider;

    public DelegatingCodeExecutionProvider(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.judge0Provider = new Judge0CodeExecutionProvider(properties, objectMapper);
        this.localProvider = new LocalSubprocessCodeExecutionProvider(properties);
    }

    private CodeExecutionProvider resolveActive() {
        String configured = properties.getCodeExecution().getProvider();
        if ("local".equalsIgnoreCase(configured) || "local_sandbox".equalsIgnoreCase(configured)) {
            return localProvider;
        }
        if ("judge0".equalsIgnoreCase(configured)) {
            return judge0Provider;
        }
        return judge0Provider.isConfigured() ? judge0Provider : localProvider;
    }

    @Override
    public boolean isConfigured() {
        return resolveActive().isConfigured();
    }

    @Override
    public String providerName() {
        return resolveActive().providerName();
    }

    @Override
    public boolean supportsLanguage(String language) {
        return resolveActive().supportsLanguage(language);
    }

    @Override
    public ExecutionResult executeSingleCase(String language, String sourceCode, String stdin, String expectedOutput) {
        return resolveActive().executeSingleCase(language, sourceCode, stdin, expectedOutput);
    }
}
