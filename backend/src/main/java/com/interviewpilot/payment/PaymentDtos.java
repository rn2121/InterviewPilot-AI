package com.interviewpilot.payment;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

public final class PaymentDtos {
    private PaymentDtos() {}

    public record ValidateCouponRequest(
            @NotBlank @Size(max = 60) String couponCode,
            @NotBlank @Size(max = 120) String contentId,
            @Size(max = 50) String contentType
    ) {}

    public record CreateOrderRequest(
            @NotBlank @Size(max = 120) String contentId,
            @NotBlank @Size(max = 50) String contentType,
            @NotBlank @Size(max = 30) String paymentMethod, // upi | card | netbanking
            @Size(max = 60) String couponCode,
            @Size(max = 20) String bankCode
    ) {}

    public record VerifyPaymentRequest(
            @NotBlank String razorpayOrderId,
            @NotBlank String razorpayPaymentId,
            @NotBlank String razorpaySignature
    ) {}

    public record TestPaymentConfirmRequest(
            @NotBlank String outcome, // SUCCESS | FAILED | CANCELLED | EXPIRED
            @Size(max = 255) String failureReason
    ) {}

    public record RefundRequest(
            @Min(1) int amountInr,
            @NotBlank @Size(max = 255) String reason,
            Boolean revokeAccess
    ) {}

    public record PaymentOrderResponse(
            UUID orderId,
            String orderReference,
            String idempotencyKey,
            UUID userId,
            String contentId,
            String contentType,
            String itemTitle,
            String itemType,
            String paymentMethod,
            String status,
            String gatewayProvider,
            String gatewayOrderId,
            String razorpayKeyId,
            boolean liveGatewayConfigured,
            int originalAmountInr,
            int discountInr,
            int finalPayableInr,
            String currency,
            String couponCode,
            String invoiceNumber,
            Instant createdAt,
            Instant expiresAt,
            Instant verifiedAt,
            String notice
    ) {}

    public record PaymentStatusResponse(
            UUID orderId,
            String orderReference,
            String status,
            boolean unlocked,
            String message,
            String invoiceNumber,
            Instant verifiedAt
    ) {}

    public record WebhookProcessResult(
            boolean accepted,
            boolean duplicateIgnored,
            String eventType,
            String paymentStatus,
            String message
    ) {}

    public record RefundResponse(
            UUID refundId,
            UUID paymentId,
            String gatewayRefundId,
            int amountInr,
            String status,
            boolean accessRevoked,
            String paymentStatus
    ) {}
}
