import type { Amount } from '../money/amount';
import type { Currency } from '../money/currencies';

export type ApplicationListItem = {
  readonly amount: Amount;
  readonly applicationId: string;
  readonly invoiceId: string;
  readonly programId: string;
  readonly reservationId: null | string;
  readonly status: string;
};

export type IdempotencyFingerprint = {
  readonly amountMinor: number;
  readonly currency: Currency;
  readonly invoiceId: string;
  readonly programId: string;
};

export type IdempotencySnapshotRow = {
  readonly amountMinor: bigint;
  readonly applicationId: null | string;
  readonly currency: string;
  readonly errorCode: null | string;
  readonly idempotencyKey: string;
  readonly invoiceId: string;
  readonly outcome: 'refusal' | 'success';
  readonly programId: string;
  readonly snapshot: unknown;
  readonly userId: string;
};

export type RefusalSnapshotBody = {
  readonly code: string;
  readonly details?: unknown;
  readonly message: string;
  readonly status: number;
};

export type SubmitApplicationCommand = {
  readonly amountMinor: number;
  readonly currency: string;
  readonly idempotencyKey: string;
  readonly invoiceId: string;
  readonly programId: string;
  readonly userId: string;
};

export type SubmitApplicationResult = {
  readonly amount: Amount;
  readonly applicationId: string;
  readonly invoiceId: string;
  readonly programId: string;
  readonly status: 'pending_for_approval';
};
