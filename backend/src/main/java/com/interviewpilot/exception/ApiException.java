package com.interviewpilot.exception;

import com.interviewpilot.common.ErrorCode;
import org.springframework.http.HttpStatus;

public class ApiException extends RuntimeException {
    private final HttpStatus status;
    private final ErrorCode code;

    public ApiException(HttpStatus status, ErrorCode code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public ErrorCode getCode() {
        return code;
    }

    public static ApiException badRequest(String msg) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_REQUEST, msg);
    }

    public static ApiException unauthorized(ErrorCode code, String msg) {
        return new ApiException(HttpStatus.UNAUTHORIZED, code, msg);
    }

    public static ApiException forbidden(String msg) {
        return new ApiException(HttpStatus.FORBIDDEN, ErrorCode.ACCESS_DENIED, msg);
    }

    public static ApiException paymentRequired(String msg) {
        return new ApiException(HttpStatus.PAYMENT_REQUIRED, ErrorCode.PAYMENT_REQUIRED, msg);
    }

    public static ApiException notFound(String msg) {
        return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.CONTENT_NOT_FOUND, msg);
    }

    public static ApiException conflict(String msg) {
        return new ApiException(HttpStatus.CONFLICT, ErrorCode.RESOURCE_CONFLICT, msg);
    }

    public static ApiException serviceUnavailable(ErrorCode code, String msg) {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, code, msg);
    }
}
