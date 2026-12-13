package com.interviewpilot.config;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.cache.Cache;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.serializer.GenericJackson2JsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext;

/**
 * Production Redis caching configuration with scoped key prefixes, per-cache TTLs,
 * JSON serialization, and fail-open CacheErrorHandler so Redis hiccups degrade cleanly to DB reads.
 */
@Configuration
@EnableCaching
public class RedisCacheConfig implements CachingConfigurer {
    private static final Logger log = LoggerFactory.getLogger(RedisCacheConfig.class);

    @Bean
    @ConditionalOnBean(RedisConnectionFactory.class)
    @ConditionalOnProperty(name = "spring.cache.type", havingValue = "redis")
    @ConditionalOnExpression("${app.redis.enabled:true}")
    public RedisCacheManager redisCacheManager(RedisConnectionFactory connectionFactory) {
        RedisCacheConfiguration baseConfig = RedisCacheConfiguration.defaultCacheConfig()
                .prefixCacheNameWith("interviewpilot:cache:")
                .entryTtl(Duration.ofMinutes(10))
                .disableCachingNullValues()
                .serializeValuesWith(RedisSerializationContext.SerializationPair.fromSerializer(
                        new GenericJackson2JsonRedisSerializer()));

        Map<String, RedisCacheConfiguration> perCacheTtls = new HashMap<>();
        perCacheTtls.put("subscriptionPlans", baseConfig.entryTtl(Duration.ofMinutes(5)));
        perCacheTtls.put("aptitudeCatalog", baseConfig.entryTtl(Duration.ofMinutes(10)));
        perCacheTtls.put("dsaTopics", baseConfig.entryTtl(Duration.ofMinutes(10)));
        perCacheTtls.put("subjectsCatalog", baseConfig.entryTtl(Duration.ofMinutes(10)));
        perCacheTtls.put("learningCatalog", baseConfig.entryTtl(Duration.ofMinutes(10)));
        perCacheTtls.put("systemDesignCatalog", baseConfig.entryTtl(Duration.ofMinutes(10)));

        return RedisCacheManager.builder(connectionFactory)
                .cacheDefaults(baseConfig)
                .withInitialCacheConfigurations(perCacheTtls)
                .build();
    }

    @Override
    public CacheErrorHandler errorHandler() {
        return new CacheErrorHandler() {
            @Override
            public void handleCacheGetError(RuntimeException ex, Cache cache, Object key) {
                log.warn("[CacheErrorHandler] GET failed on cache={} key={} ({}); falling back to DB",
                        cache.getName(), key, ex.getClass().getSimpleName());
            }
            @Override
            public void handleCachePutError(RuntimeException ex, Cache cache, Object key, Object value) {
                log.warn("[CacheErrorHandler] PUT failed on cache={} key={} ({})",
                        cache.getName(), key, ex.getClass().getSimpleName());
            }
            @Override
            public void handleCacheEvictError(RuntimeException ex, Cache cache, Object key) {
                log.warn("[CacheErrorHandler] EVICT failed on cache={} key={} ({})",
                        cache.getName(), key, ex.getClass().getSimpleName());
            }
            @Override
            public void handleCacheClearError(RuntimeException ex, Cache cache) {
                log.warn("[CacheErrorHandler] CLEAR failed on cache={} ({})",
                        cache.getName(), ex.getClass().getSimpleName());
            }
        };
    }
}
