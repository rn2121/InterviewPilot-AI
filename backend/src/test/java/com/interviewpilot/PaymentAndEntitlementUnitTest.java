package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;

import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.payment.CouponService;
import com.interviewpilot.payment.PaymentStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class PaymentAndEntitlementUnitTest {

    @Autowired
    private CouponService couponService;

    @Test
    void paymentStateMachineEnforcesStrictTransitions() {
        assertThat(PaymentStatus.PENDING.canTransitionTo(PaymentStatus.VERIFICATION_PENDING)).isTrue();
        assertThat(PaymentStatus.VERIFICATION_PENDING.canTransitionTo(PaymentStatus.SUCCESS)).isTrue();
        assertThat(PaymentStatus.PENDING.canTransitionTo(PaymentStatus.CANCELLED)).isTrue();
        assertThat(PaymentStatus.PENDING.canTransitionTo(PaymentStatus.EXPIRED)).isTrue();

        // Terminal failure states must NEVER unlock or transition to SUCCESS
        assertThat(PaymentStatus.FAILED.canTransitionTo(PaymentStatus.SUCCESS)).isFalse();
        assertThat(PaymentStatus.CANCELLED.canTransitionTo(PaymentStatus.SUCCESS)).isFalse();
        assertThat(PaymentStatus.EXPIRED.canTransitionTo(PaymentStatus.SUCCESS)).isFalse();
        assertThat(PaymentStatus.SUCCESS.canTransitionTo(PaymentStatus.CANCELLED)).isFalse();
        assertThat(PaymentStatus.SUCCESS.canTransitionTo(PaymentStatus.REFUNDED)).isTrue();
    }

    @Test
    void couponEngineEvaluatesActiveExpiredInactiveAndCapsAccurately() {
        var pilot10 = couponService.evaluate("pilot10", 799);
        assertThat(pilot10.valid()).isTrue();
        assertThat(pilot10.discountInr()).isEqualTo(80);
        assertThat(pilot10.finalAmountInr()).isEqualTo(719);

        var pro100 = couponService.evaluate("PRO100", 799);
        assertThat(pro100.valid()).isTrue();
        assertThat(pro100.discountInr()).isEqualTo(100);
        assertThat(pro100.finalAmountInr()).isEqualTo(699);

        var belowMin = couponService.evaluate("PRO100", 29);
        assertThat(belowMin.valid()).isFalse();

        var expired = couponService.evaluate("EXPIRED25", 799);
        assertThat(expired.valid()).isFalse();
        assertThat(expired.error()).containsIgnoringCase("expired");

        var inactive = couponService.evaluate("INACTIVE10", 799);
        assertThat(inactive.valid()).isFalse();
        assertThat(inactive.error()).containsIgnoringCase("active");
    }

    @Test
    void hmacSignatureVerificationRejectsTamperedPayloads() {
        String secret = "rzp_test_unit_secret_hmac_2026";
        String payload = "order_123|pay_456";
        String sig = CryptoAndJsonUtils.hmacSha256Hex(payload, secret);

        assertThat(CryptoAndJsonUtils.constantTimeEquals(sig, CryptoAndJsonUtils.hmacSha256Hex(payload, secret))).isTrue();
        assertThat(CryptoAndJsonUtils.constantTimeEquals(sig, CryptoAndJsonUtils.hmacSha256Hex("order_123|pay_999", secret))).isFalse();
        assertThat(CryptoAndJsonUtils.constantTimeEquals(sig, "deadbeef")).isFalse();
    }
}
