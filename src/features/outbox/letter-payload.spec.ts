import type { OutboxLetter } from '../../../database-manager/generated/client';

import { LetterKind } from '../../../database-manager/generated/client';
import { LetterPayloadError, toLetterPayload } from './letter-payload';

const occurredAt = new Date('2026-11-25T12:00:00.000Z');

function applicationRow(overrides: Partial<OutboxLetter> = {}): OutboxLetter {
  return {
    applicationId: '550e8400-e29b-41d4-a716-446655440000',
    causeId: 'idem-reserve-1',
    id: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    invoiceAmountMinor: 20_000_000n,
    invoiceCurrency: 'EUR',
    invoiceId: 'inv-100',
    kind: LetterKind.application,
    occurredAt,
    programId: 'local-fixture',
    publishedAt: null,
    releaseId: null,
    reservationId: null,
    userId: 'user-1',
    ...overrides,
  };
}

function releaseRow(overrides: Partial<OutboxLetter> = {}): OutboxLetter {
  return {
    applicationId: null,
    causeId: 'repay-1',
    id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    invoiceAmountMinor: 10_000_000n,
    invoiceCurrency: 'EUR',
    invoiceId: 'inv-100',
    kind: LetterKind.release,
    occurredAt: new Date('2026-11-25T12:05:00.000Z'),
    programId: 'local-fixture',
    publishedAt: null,
    releaseId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    reservationId: '550e8400-e29b-41d4-a716-446655440000',
    userId: 'user-1',
    ...overrides,
  };
}

describe('toLetterPayload', () => {
  describe('negative cases', () => {
    it('throws when an application letter is missing applicationId', () => {
      expect(() => toLetterPayload(applicationRow({ applicationId: null }))).toThrow(LetterPayloadError);
    });

    it('throws when a release letter is missing releaseId', () => {
      expect(() => toLetterPayload(releaseRow({ releaseId: null }))).toThrow(LetterPayloadError);
    });

    it('throws when a release letter is missing reservationId', () => {
      expect(() => toLetterPayload(releaseRow({ reservationId: null }))).toThrow(LetterPayloadError);
    });

    it('throws when the invoice currency is unsupported', () => {
      expect(() => toLetterPayload(applicationRow({ invoiceCurrency: 'GBP' }))).toThrow(LetterPayloadError);
    });

    it('throws when the invoice amount is out of range', () => {
      expect(() => toLetterPayload(applicationRow({ invoiceAmountMinor: -1n }))).toThrow(LetterPayloadError);
    });
  });

  describe('positive cases', () => {
    it('maps an application letter without release fields, programCurrencyAmount, or rate', () => {
      const payload = toLetterPayload(applicationRow());

      expect(payload).toEqual({
        applicationId: '550e8400-e29b-41d4-a716-446655440000',
        causeId: 'idem-reserve-1',
        id: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
        invoiceAmount: { currency: 'EUR', minor: 20_000_000 },
        invoiceId: 'inv-100',
        kind: 'application',
        occurredAt: '2026-11-25T12:00:00.000Z',
        programId: 'local-fixture',
        userId: 'user-1',
      });
      expect(payload).not.toHaveProperty('releaseId');
      expect(payload).not.toHaveProperty('reservationId');
      expect(payload).not.toHaveProperty('publishedAt');
      expect(payload).not.toHaveProperty('programCurrencyAmount');
      expect(payload).not.toHaveProperty('rate');
    });

    it('maps a release letter without applicationId, programCurrencyAmount, or rate', () => {
      const payload = toLetterPayload(releaseRow());

      expect(payload).toEqual({
        causeId: 'repay-1',
        id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
        invoiceAmount: { currency: 'EUR', minor: 10_000_000 },
        invoiceId: 'inv-100',
        kind: 'release',
        occurredAt: '2026-11-25T12:05:00.000Z',
        programId: 'local-fixture',
        releaseId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
        reservationId: '550e8400-e29b-41d4-a716-446655440000',
        userId: 'user-1',
      });
      expect(payload).not.toHaveProperty('applicationId');
      expect(payload).not.toHaveProperty('publishedAt');
      expect(payload).not.toHaveProperty('programCurrencyAmount');
      expect(payload).not.toHaveProperty('rate');
    });
  });
});
