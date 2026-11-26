import type { Amount } from '../money/amount';
import type { Currency } from '../money/currencies';
import type { RefusalSnapshotBody } from './application-result';

export type ReleaseIntent = 'cancellation' | 'repayment';

export type RepaymentFingerprint = {
  readonly amountMinor: number;
  readonly currency: Currency;
  readonly intent: ReleaseIntent;
  readonly reservationId: string;
};

export type RepaymentSnapshotRow = {
  readonly amountMinor: bigint;
  readonly currency: string;
  readonly errorCode: null | string;
  readonly intent: ReleaseIntent;
  readonly outcome: 'refusal' | 'success';
  readonly releaseId: null | string;
  readonly repaymentId: string;
  readonly reservationId: string;
  readonly snapshot: unknown;
};

export type ReservationForRelease = {
  readonly id: string;
  readonly invoiceCurrency: string;
  readonly invoiceId: string;
  readonly outstandingInvoiceMinor: bigint;
  readonly programId: string;
  readonly status: 'closed' | 'open';
};

export type SubmitPendingReleaseOutcome =
  | { readonly kind: 'release_pending' }
  | { readonly kind: 'reservation_missing' }
  | { readonly kind: 'success'; readonly result: SubmitReleaseResult };

export type SubmitReleaseCommand = {
  readonly amountMinor: number;
  readonly currency: string;
  readonly intent: ReleaseIntent;
  readonly repaymentId: string;
  readonly reservationId: string;
  readonly userId: string;
};

export type SubmitReleaseResult = {
  readonly amount: Amount;
  readonly intent: ReleaseIntent;
  readonly invoiceId: string;
  readonly programId: string;
  readonly releaseId: string;
  readonly repaymentId: string;
  readonly reservationId: string;
  readonly status: 'pending_for_approval';
};

export type { RefusalSnapshotBody };
