package com.interviewpilot.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Lightweight, bounded in-memory HTTP API telemetry filter powering the Founder System Health dashboard.
 *
 * Security Guarantees:
 * - Normalizes UUIDs and numeric IDs out of endpoint paths so PII/entity IDs are never aggregated.
 * - Never records request bodies, query strings, headers, JWTs, or stack traces.
 * - Bounded memory: caps tracked endpoint keys and recent latency samples.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class ApiTelemetryFilter extends OncePerRequestFilter {

    private static final Pattern UUID_PATTERN =
            Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final Pattern NUM_SEGMENT_PATTERN = Pattern.compile("/\\d+(?=/|$)");
    private static final int MAX_LATENCY_SAMPLES = 500;
    private static final int MAX_ENDPOINT_KEYS = 200;

    private final Instant startedAt = Instant.now();
    private final AtomicLong totalRequests = new AtomicLong(0);
    private final AtomicLong status2xx = new AtomicLong(0);
    private final AtomicLong status4xx = new AtomicLong(0);
    private final AtomicLong status5xx = new AtomicLong(0);
    private final ConcurrentLinkedDeque<Long> recentLatenciesMs = new ConcurrentLinkedDeque<>();
    private final ConcurrentHashMap<String, EndpointStats> endpointStats = new ConcurrentHashMap<>();

    public record SlowEndpointMetric(
            String endpoint,
            long requestCount,
            long errorCount,
            double avgLatencyMs,
            long maxLatencyMs
    ) {}

    public record TelemetrySnapshot(
            Instant startedAt,
            long uptimeSeconds,
            long totalRequests,
            long status2xxCount,
            long status4xxCount,
            long status5xxCount,
            double errorRatePct,
            double avgLatencyMs,
            long p95LatencyMs,
            List<SlowEndpointMetric> slowestEndpoints
    ) {}

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String uri = request.getRequestURI();
        if (uri == null || !uri.startsWith("/api/")) {
            filterChain.doFilter(request, response);
            return;
        }

        long startNs = System.nanoTime();
        try {
            filterChain.doFilter(request, response);
        } finally {
            long elapsedMs = Math.max(0L, (System.nanoTime() - startNs) / 1_000_000L);
            int status = response.getStatus();
            recordSample(request.getMethod(), normalizeEndpoint(uri), status, elapsedMs);
        }
    }

    private void recordSample(String method, String normalizedUri, int status, long elapsedMs) {
        totalRequests.incrementAndGet();
        if (status >= 500) {
            status5xx.incrementAndGet();
        } else if (status >= 400) {
            status4xx.incrementAndGet();
        } else if (status >= 200 && status < 400) {
            status2xx.incrementAndGet();
        }

        recentLatenciesMs.addLast(elapsedMs);
        while (recentLatenciesMs.size() > MAX_LATENCY_SAMPLES) {
            recentLatenciesMs.pollFirst();
        }

        String key = method + " " + normalizedUri;
        if (endpointStats.size() < MAX_ENDPOINT_KEYS || endpointStats.containsKey(key)) {
            EndpointStats stats = endpointStats.computeIfAbsent(key, k -> new EndpointStats());
            stats.record(elapsedMs, status >= 400);
        }
    }

    public TelemetrySnapshot snapshot() {
        long total = totalRequests.get();
        long err4xx = status4xx.get();
        long err5xx = status5xx.get();
        double errorRate = total > 0 ? Math.round(((err4xx + err5xx) * 10000.0) / total) / 100.0 : 0.0;

        List<Long> samples = new ArrayList<>(recentLatenciesMs);
        samples.sort(Long::compareTo);
        double avgMs = 0.0;
        long p95Ms = 0L;
        if (!samples.isEmpty()) {
            long sum = 0;
            for (Long v : samples) sum += v;
            avgMs = Math.round((sum * 100.0) / samples.size()) / 100.0;
            int p95Idx = Math.min(samples.size() - 1, (int) Math.ceil(samples.size() * 0.95) - 1);
            p95Ms = samples.get(Math.max(0, p95Idx));
        }

        List<SlowEndpointMetric> slowest = endpointStats.entrySet().stream()
                .map(e -> e.getValue().toMetric(e.getKey()))
                .sorted(Comparator.comparingDouble(SlowEndpointMetric::avgLatencyMs).reversed())
                .limit(8)
                .toList();

        long uptimeSec = Math.max(0L, Instant.now().getEpochSecond() - startedAt.getEpochSecond());
        return new TelemetrySnapshot(
                startedAt, uptimeSec, total, status2xx.get(), err4xx, err5xx,
                errorRate, avgMs, p95Ms, slowest
        );
    }

    private static String normalizeEndpoint(String uri) {
        String noUuid = UUID_PATTERN.matcher(uri).replaceAll(":id");
        return NUM_SEGMENT_PATTERN.matcher(noUuid).replaceAll("/:id");
    }

    private static final class EndpointStats {
        final AtomicLong count = new AtomicLong(0);
        final AtomicLong errors = new AtomicLong(0);
        final AtomicLong totalLatencyMs = new AtomicLong(0);
        final AtomicLong maxLatencyMs = new AtomicLong(0);

        void record(long elapsedMs, boolean isError) {
            count.incrementAndGet();
            if (isError) errors.incrementAndGet();
            totalLatencyMs.addAndGet(elapsedMs);
            maxLatencyMs.accumulateAndGet(elapsedMs, Math::max);
        }

        SlowEndpointMetric toMetric(String endpoint) {
            long c = count.get();
            double avg = c > 0 ? Math.round((totalLatencyMs.get() * 100.0) / c) / 100.0 : 0.0;
            return new SlowEndpointMetric(endpoint, c, errors.get(), avg, maxLatencyMs.get());
        }
    }
}
