import type { PaymentLifecycleState } from '@/types';

/**
 * Strict Finite State Machine governing every payment attempt across InterviewPilot AI.
 *
 * Security Invariants:
 * 1. `PAYMENT_SUCCESS` can ONLY be reached from `PAYMENT_VERIFICATION_PENDING`
 *    after verified gateway/backend confirmation.
 * 2. Selecting a method, displaying a UPI QR code, submitting card details, or
 *    returning from a bank page can NEVER transition directly to `PAYMENT_SUCCESS`.
 * 3. `PAYMENT_SUCCESS` is immutable — duplicate or out-of-order failure/cancel
 *    events arriving after verified success are ignored safely.
 */
export const ALLOWED_PAYMENT_TRANSITIONS: Record<
  PaymentLifecycleState,
  readonly PaymentLifecycleState[]
> = {
  IDLE: ['METHOD_SELECTED'],
  METHOD_SELECTED: ['PAYMENT_DETAILS_REQUIRED', 'PAYMENT_INITIATED', 'IDLE'],
  PAYMENT_DETAILS_REQUIRED: ['PAYMENT_INITIATED', 'METHOD_SELECTED', 'PAYMENT_CANCELLED', 'IDLE'],
  PAYMENT_INITIATED: ['PAYMENT_PENDING', 'PAYMENT_FAILED', 'PAYMENT_CANCELLED'],
  PAYMENT_PENDING: [
    'PAYMENT_VERIFICATION_PENDING',
    'PAYMENT_FAILED',
    'PAYMENT_CANCELLED',
    'PAYMENT_EXPIRED',
  ],
  PAYMENT_VERIFICATION_PENDING: [
    'PAYMENT_SUCCESS',
    'PAYMENT_PENDING',
    'PAYMENT_FAILED',
    'PAYMENT_CANCELLED',
    'PAYMENT_EXPIRED',
  ],
  PAYMENT_SUCCESS: ['IDLE'], // Reset only when closing/starting a completely different checkout
  PAYMENT_FAILED: ['METHOD_SELECTED', 'PAYMENT_DETAILS_REQUIRED', 'IDLE'],
  PAYMENT_CANCELLED: ['METHOD_SELECTED', 'PAYMENT_DETAILS_REQUIRED', 'IDLE'],
  PAYMENT_EXPIRED: ['METHOD_SELECTED', 'PAYMENT_DETAILS_REQUIRED', 'IDLE'],
};

export function canTransitionPaymentState(
  from: PaymentLifecycleState,
  to: PaymentLifecycleState
): boolean {
  if (from === to) return true;
  return ALLOWED_PAYMENT_TRANSITIONS[from].includes(to);
}

export function assertValidPaymentTransition(
  from: PaymentLifecycleState,
  to: PaymentLifecycleState
): void {
  if (!canTransitionPaymentState(from, to)) {
    throw new Error(`Invalid payment state transition: ${from} -> ${to}`);
  }
}

export function isPaymentInFlight(state: PaymentLifecycleState): boolean {
  return (
    state === 'PAYMENT_INITIATED' ||
    state === 'PAYMENT_PENDING' ||
    state === 'PAYMENT_VERIFICATION_PENDING'
  );
}

export function isPaymentTerminalFailure(state: PaymentLifecycleState): boolean {
  return (
    state === 'PAYMENT_FAILED' ||
    state === 'PAYMENT_CANCELLED' ||
    state === 'PAYMENT_EXPIRED'
  );
}

export function getPaymentStateDisplayLabel(state: PaymentLifecycleState): string {
  switch (state) {
    case 'IDLE':
      return 'Ready';
    case 'METHOD_SELECTED':
      return 'Method Selected';
    case 'PAYMENT_DETAILS_REQUIRED':
      return 'Details Required';
    case 'PAYMENT_INITIATED':
      return 'Initiating Order';
    case 'PAYMENT_PENDING':
      return 'Waiting for Payment';
    case 'PAYMENT_VERIFICATION_PENDING':
      return 'Verifying Payment';
    case 'PAYMENT_SUCCESS':
      return 'Payment Verified';
    case 'PAYMENT_FAILED':
      return 'Payment Failed';
    case 'PAYMENT_CANCELLED':
      return 'Payment Cancelled';
    case 'PAYMENT_EXPIRED':
      return 'Payment Expired';
  }
}
