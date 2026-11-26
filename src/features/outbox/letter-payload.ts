import type { OutboxLetter } from '../../../database-manager/generated/client';

import { LetterKind } from '../../../database-manager/generated/client';
import { AMOUNT_MAX_MINOR, isCurrency } from '../money/currencies';

export type ApplicationLetterPayload = {
  readonly applicationId: string;
  readonly causeId: string;
  readonly id: string;
  readonly invoiceAmount: LetterInvoiceAmount;
  readonly invoiceId: string;
  readonly kind: 'application';
  readonly occurredAt: string;
  readonly programId: string;
  readonly userId: string;
};

export type LetterInvoiceAmount = {
  readonly currency: string;
  readonly minor: number;
};

export type LetterPayload = ApplicationLetterPayload | ReleaseLetterPayload;

export type ReleaseLetterPayload = {
  readonly causeId: string;
  readonly id: string;
  readonly invoiceAmount: LetterInvoiceAmount;
  readonly invoiceId: string;
  readonly kind: 'release';
  readonly occurredAt: string;
  readonly programId: string;
  readonly releaseId: string;
  readonly reservationId: string;
  readonly userId: string;
};

export class LetterPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LetterPayloadError';
  }
}

export function toLetterPayload(row: OutboxLetter): LetterPayload {
  const invoiceAmount = toInvoiceAmount(row.invoiceAmountMinor, row.invoiceCurrency);

  if (row.kind === LetterKind.application) {
    if (row.applicationId === null) {
      throw new LetterPayloadError(`Application letter ${row.id} is missing applicationId`);
    }

    return {
      applicationId: row.applicationId,
      causeId: row.causeId,
      id: row.id,
      invoiceAmount,
      invoiceId: row.invoiceId,
      kind: 'application',
      occurredAt: row.occurredAt.toISOString(),
      programId: row.programId,
      userId: row.userId,
    };
  }

  if (row.releaseId === null) {
    throw new LetterPayloadError(`Release letter ${row.id} is missing releaseId`);
  }

  if (row.reservationId === null) {
    throw new LetterPayloadError(`Release letter ${row.id} is missing reservationId`);
  }

  return {
    causeId: row.causeId,
    id: row.id,
    invoiceAmount,
    invoiceId: row.invoiceId,
    kind: 'release',
    occurredAt: row.occurredAt.toISOString(),
    programId: row.programId,
    releaseId: row.releaseId,
    reservationId: row.reservationId,
    userId: row.userId,
  };
}

function toInvoiceAmount(minor: bigint, currency: string): LetterInvoiceAmount {
  if (!isCurrency(currency)) {
    throw new LetterPayloadError(`Unsupported invoice currency ${currency}`);
  }

  if (minor < 0n || minor > BigInt(AMOUNT_MAX_MINOR)) {
    throw new LetterPayloadError(`Invoice amount ${minor.toString()} is out of range`);
  }

  const asNumber = Number(minor);

  if (!Number.isSafeInteger(asNumber)) {
    throw new LetterPayloadError(`Invoice amount ${minor.toString()} is not a safe integer`);
  }

  return { currency, minor: asNumber };
}
