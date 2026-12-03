package com.interviewpilot.payment;

import java.util.Map;
import java.util.Set;

public enum PaymentStatus {
    CREATED,
    PENDING,
    AUTHORIZED,
    VERIFICATION_PENDING,
    SUCCESS,
    FAILED,
    CANCELLED,
    EXPIRED,
    REFUNDED,
    PARTIALLY_REFUNDED;

    private static final Map<PaymentStatus, Set<PaymentStatus>> TRANSITIONS = Map.of(
            CREATED, Set.of(PENDING, FAILED, CANCELLED, EXPIRED),
            PENDING, Set.of(AUTHORIZED, VERIFICATION_PENDING, SUCCESS, FAILED, CANCELLED, EXPIRED),
            AUTHORIZED, Set.of(VERIFICATION_PENDING, SUCCESS, FAILED, CANCELLED),
            VERIFICATION_PENDING, Set.of(SUCCESS, FAILED, CANCELLED, EXPIRED),
            SUCCESS, Set.of(REFUNDED, PARTIALLY_REFUNDED),
            PARTIALLY_REFUNDED, Set.of(REFUNDED),
            FAILED, Set.of(),
            CANCELLED, Set.of(),
            EXPIRED, Set.of(),
            REFUNDED, Set.of()
    );

    public boolean canTransitionTo(PaymentStatus next) {
        if (this == next) return true;
        return TRANSITIONS.getOrDefault(this, Set.of()).contains(next);
    }

    public boolean isTerminalWithoutAccess() {
        return this == FAILED || this == CANCELLED || this == EXPIRED || this == REFUNDED;
    }
}
