package com.interviewpilot.common;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.Map;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiResponse<T>(
        boolean success,
        T data,
        ErrorDetail error,
        String correlationId,
        Instant timestamp
) {
    public record ErrorDetail(
            ErrorCode code,
            String message,
            Map<String, String> fieldErrors
    ) {}

    public static <T> ApiResponse<T> ok(T data, String correlationId) {
        return new ApiResponse<>(true, data, null, correlationId, Instant.now());
    }

    public static <T> ApiResponse<T> error(
            ErrorCode code,
            String message,
            Map<String, String> fieldErrors,
            String correlationId
    ) {
        return new ApiResponse<>(false, null, new ErrorDetail(code, message, fieldErrors), correlationId, Instant.now());
    }
}
