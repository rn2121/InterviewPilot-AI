package com.interviewpilot.payment;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.payment.PaymentDtos.CreateOrderRequest;
import com.interviewpilot.payment.PaymentDtos.PaymentOrderResponse;
import com.interviewpilot.payment.PaymentDtos.PaymentStatusResponse;
import com.interviewpilot.payment.PaymentDtos.RefundRequest;
import com.interviewpilot.payment.PaymentDtos.RefundResponse;
import com.interviewpilot.payment.PaymentDtos.TestPaymentConfirmRequest;
import com.interviewpilot.payment.PaymentDtos.ValidateCouponRequest;
import com.interviewpilot.payment.PaymentDtos.VerifyPaymentRequest;
import com.interviewpilot.payment.PaymentDtos.WebhookProcessResult;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/payments")
public class PaymentController {

    private final PaymentService paymentService;

    public PaymentController(PaymentService paymentService) {
        this.paymentService = paymentService;
    }

    @PostMapping("/coupons/validate")
    public ResponseEntity<ApiResponse<CouponService.CouponValidationResult>> validateCoupon(
            @Valid @RequestBody ValidateCouponRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentService.validateCoupon(req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/orders")
    public ResponseEntity<ApiResponse<PaymentOrderResponse>> createOrder(
            @Valid @RequestBody CreateOrderRequest req,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey
    ) {
        PaymentOrderResponse res = paymentService.createOrder(SecurityUtils.currentUserId(), req, idempotencyKey);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(res, CryptoAndJsonUtils.correlationId()));
    }

    @GetMapping("/orders/{orderId}/status")
    public ResponseEntity<ApiResponse<PaymentStatusResponse>> status(@PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentService.getOrderStatus(SecurityUtils.currentUserId(), orderId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/orders/{orderId}/verify")
    public ResponseEntity<ApiResponse<PaymentStatusResponse>> verify(
            @PathVariable UUID orderId,
            @Valid @RequestBody VerifyPaymentRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentService.verifyClientPayment(SecurityUtils.currentUserId(), orderId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/orders/{orderId}/test-confirm")
    public ResponseEntity<ApiResponse<PaymentStatusResponse>> confirmLocalTestPayment(
            @PathVariable UUID orderId,
            @Valid @RequestBody TestPaymentConfirmRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentService.confirmLocalTestPayment(SecurityUtils.currentUserId(), orderId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/orders/{orderId}/cancel")
    public ResponseEntity<ApiResponse<PaymentStatusResponse>> cancel(@PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentService.cancelOrder(SecurityUtils.currentUserId(), orderId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/webhooks/razorpay")
    public ResponseEntity<ApiResponse<WebhookProcessResult>> razorpayWebhook(
            @RequestBody String rawPayload,
            @RequestHeader(value = "X-Razorpay-Signature", required = false) String signature,
            @RequestHeader(value = "X-Razorpay-Event-Id", required = false) String eventId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentService.processRazorpayWebhook(rawPayload, signature, eventId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PostMapping("/{paymentId}/refund")
    public ResponseEntity<ApiResponse<RefundResponse>> refund(
            @PathVariable UUID paymentId,
            @Valid @RequestBody RefundRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentService.initiateRefund(SecurityUtils.currentUserId(), paymentId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/history")
    public ResponseEntity<ApiResponse<PageResponse<PaymentOrderResponse>>> history(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentService.listUserPayments(SecurityUtils.currentUserId(), page, size),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
