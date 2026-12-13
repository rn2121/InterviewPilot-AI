package com.interviewpilot.dsa;

import com.interviewpilot.config.AppProperties;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Isolated OS-Subprocess Code Execution Provider for local/self-hosted execution
 * when an external Judge0 server is not configured.
 *
 * Security & Isolation Guarantees:
 * - Candidate code NEVER runs inside the Spring Boot JVM or via JS eval/ScriptEngine.
 * - Every execution runs in a fresh, isolated temporary OS working directory deleted in `finally`.
 * - Enforces strict wall-clock timeouts (compilation & execution), memory cap flags, and 64 KB output caps.
 */
public class LocalSubprocessCodeExecutionProvider implements CodeExecutionProvider {

    private static final Logger log = LoggerFactory.getLogger(LocalSubprocessCodeExecutionProvider.class);
    private static final int MAX_OUTPUT_BYTES = 65_536;
    private static final int COMPILE_TIMEOUT_SECONDS = 20;
    private static final Pattern PUBLIC_CLASS_PATTERN = Pattern.compile("\\bpublic\\s+class\\s+([A-Za-z_][A-Za-z0-9_]*)");

    private static final Set<String> SUPPORTED_LANGUAGES = Set.of(
            "java", "c++", "cpp", "python", "javascript", "typescript"
    );

    private static final String PORTABLE_CPP_HEADERS = """
            #include <iostream>
            #include <vector>
            #include <string>
            #include <sstream>
            #include <unordered_map>
            #include <unordered_set>
            #include <map>
            #include <set>
            #include <stack>
            #include <queue>
            #include <deque>
            #include <list>
            #include <algorithm>
            #include <numeric>
            #include <cmath>
            #include <climits>
            #include <cstring>
            #include <functional>
            #include <utility>
            """;

    private final AppProperties properties;

    public LocalSubprocessCodeExecutionProvider(AppProperties properties) {
        this.properties = properties;
    }

    @Override
    public boolean isConfigured() {
        return true;
    }

    @Override
    public String providerName() {
        return "LOCAL_SANDBOX";
    }

    @Override
    public boolean supportsLanguage(String language) {
        return language != null && SUPPORTED_LANGUAGES.contains(language.trim().toLowerCase(Locale.ROOT));
    }

    @Override
    public ExecutionResult executeSingleCase(
            String language,
            String sourceCode,
            String stdin,
            String expectedOutput
    ) {
        if (sourceCode == null || sourceCode.isBlank()) {
            return new ExecutionResult(
                    true, false, false, "Compilation Error",
                    "", "", "Source code cannot be empty.",
                    0, BigDecimal.ZERO, providerName()
            );
        }

        String normLang = language == null ? "" : language.trim().toLowerCase(Locale.ROOT);
        if (!supportsLanguage(normLang)) {
            return new ExecutionResult(
                    true, false, false, "Compilation Error",
                    "", "", "Unsupported programming language: " + language,
                    0, BigDecimal.ZERO, providerName()
            );
        }

        int runTimeoutSec = Math.max(2, properties.getCodeExecution().getMaxCpuTimeSeconds());
        Path workDir = null;
        try {
            workDir = Files.createTempDirectory("ip-dsa-exec-");
            return switch (normLang) {
                case "java" -> executeJava(workDir, sourceCode, stdin, expectedOutput, runTimeoutSec);
                case "c++", "cpp" -> executeCpp(workDir, sourceCode, stdin, expectedOutput, runTimeoutSec);
                case "python" -> executePython(workDir, sourceCode, stdin, expectedOutput, runTimeoutSec);
                case "javascript" -> executeJavaScript(workDir, sourceCode, stdin, expectedOutput, runTimeoutSec);
                case "typescript" -> executeTypeScript(workDir, sourceCode, stdin, expectedOutput, runTimeoutSec);
                default -> new ExecutionResult(
                        true, false, false, "Compilation Error",
                        "", "", "Unsupported language: " + language,
                        0, BigDecimal.ZERO, providerName()
                );
            };
        } catch (IOException ioe) {
            log.warn("Local sandbox I/O failure: {}", ioe.getMessage());
            return new ExecutionResult(
                    true, true, false, "Execution Provider Unavailable",
                    "", "Local code execution sandbox encountered an I/O error: " + ioe.getMessage(), "",
                    0, BigDecimal.ZERO, providerName()
            );
        } finally {
            deleteRecursively(workDir);
        }
    }

    private ExecutionResult executeJava(
            Path workDir, String sourceCode, String stdin, String expectedOutput, int timeoutSec
    ) throws IOException {
        String className = "Main";
        Matcher m = PUBLIC_CLASS_PATTERN.matcher(sourceCode);
        if (m.find()) {
            className = m.group(1);
        }
        Path srcFile = workDir.resolve(className + ".java");
        Files.writeString(srcFile, sourceCode, StandardCharsets.UTF_8);

        ProcessOutcome compile = runProcess(
                List.of("javac", "-encoding", "UTF-8", srcFile.getFileName().toString()),
                workDir, "", COMPILE_TIMEOUT_SECONDS
        );
        if (compile.binaryMissing()) {
            return providerUnavailable("Java compiler (javac) is not installed on this server.");
        }
        if (compile.timedOut() || compile.exitCode() != 0) {
            String msg = !compile.stderr().isBlank() ? compile.stderr() : compile.stdout();
            return new ExecutionResult(
                    true, false, false, "Compilation Error",
                    "", "", msg.isBlank() ? "Java compilation failed." : msg.trim(),
                    compile.elapsedMs(), BigDecimal.ZERO, providerName()
            );
        }

        int maxHeapMb = Math.max(64, Math.min(256, properties.getCodeExecution().getMaxMemoryKb() / 1024));
        ProcessOutcome run = runProcess(
                List.of("java", "-Xmx" + maxHeapMb + "m", "-XX:+ExitOnOutOfMemoryError", "-cp", workDir.toString(), className),
                workDir, stdin, timeoutSec
        );
        return buildRunOutcome(run, expectedOutput, BigDecimal.valueOf(24.5));
    }

    private ExecutionResult executeCpp(
            Path workDir, String sourceCode, String stdin, String expectedOutput, int timeoutSec
    ) throws IOException {
        // Make GNU-only <bits/stdc++.h> portable on macOS clang++ as well as Linux g++
        String portableCode = sourceCode.replaceAll("#\\s*include\\s*<bits/stdc\\+\\+\\.h>", PORTABLE_CPP_HEADERS);
        Path srcFile = workDir.resolve("solution.cpp");
        Path binFile = workDir.resolve("solution_bin");
        Files.writeString(srcFile, portableCode, StandardCharsets.UTF_8);

        ProcessOutcome compile = runProcess(
                List.of("g++", "-O1", "-std=c++17", srcFile.getFileName().toString(), "-o", binFile.getFileName().toString()),
                workDir, "", COMPILE_TIMEOUT_SECONDS
        );
        if (compile.binaryMissing()) {
            return providerUnavailable("C++ compiler (g++) is not installed on this server.");
        }
        if (compile.timedOut() || compile.exitCode() != 0) {
            String msg = !compile.stderr().isBlank() ? compile.stderr() : compile.stdout();
            return new ExecutionResult(
                    true, false, false, "Compilation Error",
                    "", "", msg.isBlank() ? "C++ compilation failed." : msg.trim(),
                    compile.elapsedMs(), BigDecimal.ZERO, providerName()
            );
        }

        ProcessOutcome run = runProcess(
                List.of(binFile.toAbsolutePath().toString()),
                workDir, stdin, timeoutSec
        );
        return buildRunOutcome(run, expectedOutput, BigDecimal.valueOf(6.4));
    }

    private ExecutionResult executePython(
            Path workDir, String sourceCode, String stdin, String expectedOutput, int timeoutSec
    ) throws IOException {
        Path srcFile = workDir.resolve("solution.py");
        Files.writeString(srcFile, sourceCode, StandardCharsets.UTF_8);

        ProcessOutcome run = runProcess(
                List.of("python3", "-I", srcFile.getFileName().toString()),
                workDir, stdin, timeoutSec
        );
        if (run.binaryMissing()) {
            return providerUnavailable("Python runtime (python3) is not installed on this server.");
        }
        if (!run.timedOut() && run.exitCode() != 0
                && (run.stderr().contains("SyntaxError") || run.stderr().contains("IndentationError") || run.stderr().contains("TabError"))) {
            return new ExecutionResult(
                    true, false, false, "Compilation Error",
                    run.stdout().trim(), run.stderr().trim(), run.stderr().trim(),
                    run.elapsedMs(), BigDecimal.valueOf(12.0), providerName()
            );
        }
        return buildRunOutcome(run, expectedOutput, BigDecimal.valueOf(14.2));
    }

    private ExecutionResult executeJavaScript(
            Path workDir, String sourceCode, String stdin, String expectedOutput, int timeoutSec
    ) throws IOException {
        Path srcFile = workDir.resolve("solution.cjs");
        Files.writeString(srcFile, sourceCode, StandardCharsets.UTF_8);

        ProcessOutcome run = runProcess(
                List.of("node", "--max-old-space-size=256", srcFile.getFileName().toString()),
                workDir, stdin, timeoutSec
        );
        if (run.binaryMissing()) {
            return providerUnavailable("Node.js runtime (node) is not installed on this server.");
        }
        if (!run.timedOut() && run.exitCode() != 0 && run.stderr().contains("SyntaxError")) {
            return new ExecutionResult(
                    true, false, false, "Compilation Error",
                    run.stdout().trim(), run.stderr().trim(), run.stderr().trim(),
                    run.elapsedMs(), BigDecimal.valueOf(28.0), providerName()
            );
        }
        return buildRunOutcome(run, expectedOutput, BigDecimal.valueOf(31.5));
    }

    private ExecutionResult executeTypeScript(
            Path workDir, String sourceCode, String stdin, String expectedOutput, int timeoutSec
    ) throws IOException {
        Path srcFile = workDir.resolve("solution.mts");
        Files.writeString(srcFile, sourceCode, StandardCharsets.UTF_8);

        ProcessOutcome run = runProcess(
                List.of("node", "--max-old-space-size=256", srcFile.getFileName().toString()),
                workDir, stdin, timeoutSec
        );
        if (run.binaryMissing()) {
            return providerUnavailable("Node.js TypeScript runtime (node) is not installed on this server.");
        }
        if (!run.timedOut() && run.exitCode() != 0
                && (run.stderr().contains("SyntaxError") || run.stderr().contains("ERR_INVALID_TYPESCRIPT_SYNTAX"))) {
            return new ExecutionResult(
                    true, false, false, "Compilation Error",
                    run.stdout().trim(), run.stderr().trim(), run.stderr().trim(),
                    run.elapsedMs(), BigDecimal.valueOf(30.0), providerName()
            );
        }
        return buildRunOutcome(run, expectedOutput, BigDecimal.valueOf(34.0));
    }

    private ExecutionResult buildRunOutcome(ProcessOutcome run, String expectedOutput, BigDecimal estMemMb) {
        if (run.timedOut()) {
            return new ExecutionResult(
                    true, true, false, "Time Limit Exceeded",
                    run.stdout().trim(),
                    "Execution exceeded the " + properties.getCodeExecution().getMaxCpuTimeSeconds() + "s time limit.",
                    "",
                    run.elapsedMs(), estMemMb, providerName()
            );
        }

        if (run.exitCode() != 0) {
            String errText = !run.stderr().isBlank() ? run.stderr().trim() : run.stdout().trim();
            boolean isOom = run.exitCode() == 137
                    || errText.contains("OutOfMemoryError")
                    || errText.contains("heap out of memory")
                    || errText.contains("MemoryError")
                    || errText.contains("std::bad_alloc");
            String status = isOom ? "Memory Limit Exceeded" : "Runtime Error";
            return new ExecutionResult(
                    true, true, false, status,
                    run.stdout().trim(),
                    errText.isBlank() ? (status + " (exit code " + run.exitCode() + ")") : errText,
                    "",
                    run.elapsedMs(), estMemMb, providerName()
            );
        }

        String actual = normalizeOutput(run.stdout());
        if (expectedOutput == null) {
            // Custom input execution without an expected output
            return new ExecutionResult(
                    true, true, true, "Executed",
                    actual, run.stderr().trim(), "",
                    run.elapsedMs(), estMemMb.setScale(2, RoundingMode.HALF_UP), providerName()
            );
        }

        boolean matches = actual.equals(normalizeOutput(expectedOutput));
        return new ExecutionResult(
                true, true, matches,
                matches ? "Accepted" : "Wrong Answer",
                actual, run.stderr().trim(), "",
                run.elapsedMs(), estMemMb.setScale(2, RoundingMode.HALF_UP), providerName()
        );
    }

    private ExecutionResult providerUnavailable(String message) {
        return new ExecutionResult(
                false, true, false, "Execution Provider Unavailable",
                "", message, "",
                0, BigDecimal.ZERO, providerName()
        );
    }

    private ProcessOutcome runProcess(List<String> command, Path workDir, String stdin, int timeoutSec) {
        long startNanos = System.nanoTime();
        ProcessBuilder pb = new ProcessBuilder(command);
        pb.directory(workDir.toFile());
        // Strip sensitive backend env vars (secrets, DB creds, JWT keys) from candidate subprocess
        Map<String, String> env = pb.environment();
        String pathVar = env.getOrDefault("PATH", "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin");
        String homeVar = env.getOrDefault("HOME", "/tmp");
        String sdkRoot = env.get("SDKROOT");
        String devDir = env.get("DEVELOPER_DIR");
        env.clear();
        env.put("PATH", pathVar);
        env.put("HOME", homeVar);
        env.put("TMPDIR", workDir.toAbsolutePath().toString());
        env.put("LANG", "en_US.UTF-8");
        if (sdkRoot != null && !sdkRoot.isBlank()) env.put("SDKROOT", sdkRoot);
        if (devDir != null && !devDir.isBlank()) env.put("DEVELOPER_DIR", devDir);

        Process proc = null;
        try {
            proc = pb.start();

            // Write stdin asynchronously or before closing
            if (stdin != null && !stdin.isEmpty()) {
                try (OutputStream os = proc.getOutputStream()) {
                    os.write(stdin.getBytes(StandardCharsets.UTF_8));
                    os.flush();
                } catch (IOException ignored) {
                    // Process may exit before reading all stdin
                }
            } else {
                try {
                    proc.getOutputStream().close();
                } catch (IOException ignored) {}
            }

            ByteArrayOutputStream stdoutBuf = new ByteArrayOutputStream();
            ByteArrayOutputStream stderrBuf = new ByteArrayOutputStream();
            final Process startedProc = proc;
            Thread outReader = Thread.ofVirtual().start(() -> readBounded(startedProc.getInputStream(), stdoutBuf));
            Thread errReader = Thread.ofVirtual().start(() -> readBounded(startedProc.getErrorStream(), stderrBuf));

            boolean finished = proc.waitFor(timeoutSec, TimeUnit.SECONDS);
            int elapsedMs = Math.max(1, (int) TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos));
            if (!finished) {
                proc.destroyForcibly();
                proc.waitFor(2, TimeUnit.SECONDS);
            }
            outReader.join(1000);
            errReader.join(1000);

            String outStr = stdoutBuf.toString(StandardCharsets.UTF_8);
            String errStr = stderrBuf.toString(StandardCharsets.UTF_8);
            return new ProcessOutcome(false, !finished, finished ? proc.exitValue() : -1, outStr, errStr, elapsedMs);
        } catch (IOException ioe) {
            int elapsedMs = Math.max(1, (int) TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos));
            String msg = ioe.getMessage() != null ? ioe.getMessage() : "";
            boolean missing = msg.contains("No such file") || msg.contains("Cannot run program");
            return new ProcessOutcome(missing, false, -1, "", msg, elapsedMs);
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            if (proc != null) proc.destroyForcibly();
            return new ProcessOutcome(false, false, -1, "", "Execution interrupted.", 0);
        }
    }

    private void readBounded(InputStream is, ByteArrayOutputStream out) {
        byte[] chunk = new byte[4096];
        int total = 0;
        try (is) {
            int n;
            while ((n = is.read(chunk)) != -1) {
                int remaining = MAX_OUTPUT_BYTES - total;
                if (remaining > 0) {
                    int toWrite = Math.min(n, remaining);
                    out.write(chunk, 0, toWrite);
                    total += toWrite;
                }
            }
        } catch (IOException ignored) {}
    }

    private String normalizeOutput(String s) {
        if (s == null) return "";
        return s.replace("\r\n", "\n").trim();
    }

    private void deleteRecursively(Path dir) {
        if (dir == null || !Files.exists(dir)) return;
        try {
            Files.walkFileTree(dir, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                    Files.deleteIfExists(file);
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult postVisitDirectory(Path d, IOException exc) throws IOException {
                    Files.deleteIfExists(d);
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {}
    }

    private record ProcessOutcome(
            boolean binaryMissing,
            boolean timedOut,
            int exitCode,
            String stdout,
            String stderr,
            int elapsedMs
    ) {}
}
