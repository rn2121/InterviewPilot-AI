package com.interviewpilot.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.ErrorCode;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Distributed Redis-backed fixed-window rate limiter with resilient local-memory fallback.
 *
 * When `StringRedisTemplate` is active (production / staging / local Redis), counters are stored
 * atomically in Redis (`interviewpilot:ratelimit:{category}:{clientIp}:{minuteEpoch}`, TTL 65s).
 * If Redis is disabled (`local-h2`/`test`) or temporarily unreachable, degrades safely to a bounded
 * in-memory map so legitimate requests are never blocked by a transient cache outage.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RateLimitFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(RateLimitFilter.class);

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    @Nullable
    private final StringRedisTemplate redisTemplate;
    private final ConcurrentHashMap<String, WindowCounter> localBuckets = new ConcurrentHashMap<>();
    private final AtomicLong redisBackoffUntilMs = new AtomicLong(0L);
    private static final long REDIS_FAILURE_COOLDOWN_MS = 30_000L;

    @Autowired
    public RateLimitFilter(
            AppProperties properties,
            ObjectMapper objectMapper,
            @Autowired(required = false) @Nullable StringRedisTemplate redisTemplate
    ) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.redisTemplate = redisTemplate;
    }

    public RateLimitFilter(AppProperties properties, ObjectMapper objectMapper) {
        this(properties, objectMapper, null);
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        if (!properties.getRateLimit().isEnabled()) {
            filterChain.doFilter(request, response);
            return;
        }

        String path = request.getRequestURI();
        if (path.startsWith("/actuator") || path.startsWith("/v3/api-docs") || path.startsWith("/swagger-ui")) {
            filterChain.doFilter(request, response);
            return;
        }

        int limit = resolveLimit(path);
        String clientIp = request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
        String category = resolveCategory(path);
        long currentMinute = Instant.now().getEpochSecond() / 60;

        CounterResult result = incrementCounter(category, clientIp, currentMinute);

        response.setHeader("X-RateLimit-Limit", String.valueOf(limit));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(Math.max(0, limit - result.count())));
        response.setHeader("X-RateLimit-Backend", result.backend());

        if (result.count() > limit) {
            response.setStatus(429);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            ApiResponse<Void> body = ApiResponse.error(
                    ErrorCode.RATE_LIMITED,
                    "Too many requests. Please slow down and try again shortly.",
                    null,
                    MDC.get("correlationId")
            );
            objectMapper.writeValue(response.getWriter(), body);
            return;
        }

        filterChain.doFilter(request, response);
    }

    private CounterResult incrementCounter(String category, String clientIp, long currentMinute) {
        boolean redisActive = properties.getRedis().isEnabled() && redisTemplate != null;
        if (redisActive && System.currentTimeMillis() >= redisBackoffUntilMs.get()) {
            String redisKey = "interviewpilot:ratelimit:" + category + ":" + clientIp + ":" + currentMinute;
            try {
                Long val = redisTemplate.opsForValue().increment(redisKey);
                if (val != null) {
                    if (val == 1L) {
                        redisTemplate.expire(redisKey, Duration.ofSeconds(65));
                    }
                    return new CounterResult(val.intValue(), "redis");
                }
            } catch (Exception ex) {
                redisBackoffUntilMs.set(System.currentTimeMillis() + REDIS_FAILURE_COOLDOWN_MS);
                log.warn("[RateLimitFilter] Redis unavailable ({}); falling back to bounded in-memory limiter for {}s",
                        ex.getClass().getSimpleName(), REDIS_FAILURE_COOLDOWN_MS / 1000);
            }
        }

        String localKey = clientIp + ":" + category;
        if (localBuckets.size() > 5000) {
            localBuckets.entrySet().removeIf(e -> e.getValue().minuteEpoch < currentMinute);
        }
        WindowCounter counter = localBuckets.compute(localKey, (k, existing) -> {
            if (existing == null || existing.minuteEpoch != currentMinute) {
                return new WindowCounter(currentMinute);
            }
            return existing;
        });
        return new CounterResult(counter.count.incrementAndGet(), redisActive ? "memory-fallback" : "memory");
    }

    private String resolveCategory(String path) {
        if (path.startsWith("/api/v1/admin/auth") || path.startsWith("/api/admin/auth")) return "admin-auth";
        if (path.startsWith("/api/v1/auth")) return "auth";
        if (path.contains("/dsa/problems/") && (path.endsWith("/run") || path.endsWith("/submit"))) return "exec";
        if (path.startsWith("/api/v1/payments")) return "pay";
        if (path.startsWith("/api/v1/voice")) return "voice";
        if (path.startsWith("/api/v1/assistant")) return "assistant";
        return "default";
    }

    private int resolveLimit(String path) {
        if (path.startsWith("/api/v1/admin/auth") || path.startsWith("/api/admin/auth")) {
            return properties.getRateLimit().getAdminAuthRequestsPerMinute();
        }
        if (path.startsWith("/api/v1/auth")) return properties.getRateLimit().getAuthRequestsPerMinute();
        if (path.contains("/dsa/problems/") && (path.endsWith("/run") || path.endsWith("/submit"))) {
            return properties.getRateLimit().getCodeExecRequestsPerMinute();
        }
        if (path.startsWith("/api/v1/payments")) return properties.getRateLimit().getPaymentRequestsPerMinute();
        if (path.startsWith("/api/v1/voice")) return properties.getRateLimit().getCodeExecRequestsPerMinute();
        if (path.startsWith("/api/v1/assistant")) return properties.getRateLimit().getCodeExecRequestsPerMinute();
        return properties.getRateLimit().getDefaultRequestsPerMinute();
    }

    private record CounterResult(int count, String backend) {}

    private static final class WindowCounter {
        final long minuteEpoch;
        final AtomicInteger count = new AtomicInteger(0);

        WindowCounter(long minuteEpoch) {
            this.minuteEpoch = minuteEpoch;
        }
    }
}
