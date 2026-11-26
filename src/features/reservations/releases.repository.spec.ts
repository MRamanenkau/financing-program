import type { PrismaService } from '../../modules/prisma/prisma.service';

import { ApplicationStatus, AttemptOutcome, LetterKind, Prisma } from '../../../database-manager/generated/client';
import { ReleasesRepository } from './releases.repository';

const reservationId = '550e8400-e29b-41d4-a716-446655440000';

function sqlText(value: unknown): string {
  if (typeof value === 'object' && value !== null) {
    const sql = value as { sql?: string; strings?: readonly string[]; text?: string };

    if (typeof sql.text === 'string') {
      return sql.text;
    }

    if (typeof sql.sql === 'string') {
      return sql.sql;
    }

    if (Array.isArray(sql.strings)) {
      return sql.strings.join(' ');
    }
  }

  return String(value);
}

describe('ReleasesRepository', () => {
  const findUniqueRepayment = jest.fn();
  const findUniqueReservation = jest.fn();
  const findUniqueRelease = jest.fn();
  const createRepayment = jest.fn();
  const createRelease = jest.fn();
  const createLetter = jest.fn();
  const queryRaw = jest.fn<Promise<unknown>, [unknown]>();
  const findUniqueReleaseInTx = jest.fn();
  const transaction = jest.fn();

  const repository = new ReleasesRepository({
    $transaction: transaction,
    release: { findUnique: findUniqueRelease },
    repaymentAttempt: {
      create: createRepayment,
      findUnique: findUniqueRepayment,
    },
    reservation: { findUnique: findUniqueReservation },
  } as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        $queryRaw: queryRaw,
        outboxLetter: { create: createLetter },
        release: { create: createRelease, findUnique: findUniqueReleaseInTx },
        repaymentAttempt: { create: createRepayment },
      };

      return fn(tx);
    });
    queryRaw.mockResolvedValue([{ id: reservationId }]);
    findUniqueReleaseInTx.mockResolvedValue(null);
  });

  describe('negative cases', () => {
    it('returns undefined when no repayment snapshot exists', async () => {
      findUniqueRepayment.mockResolvedValue(null);

      await expect(repository.findRepaymentSnapshot('repay-1')).resolves.toBeUndefined();
    });

    it('returns undefined when no reservation exists', async () => {
      findUniqueReservation.mockResolvedValue(null);

      await expect(repository.findReservation(reservationId)).resolves.toBeUndefined();
    });

    it('returns false when no pending release exists', async () => {
      findUniqueRelease.mockResolvedValue(null);

      await expect(repository.hasPendingRelease(reservationId)).resolves.toBe(false);
    });

    it('returns reservation_missing without inserting when the lock finds no row', async () => {
      queryRaw.mockResolvedValue([]);

      await expect(
        repository.submitPending({
          amountMinor: 10_000_000,
          currency: 'EUR',
          intent: 'repayment',
          invoiceId: 'inv-1',
          programId: 'local-fixture',
          repaymentId: 'repay-1',
          reservationId,
          userId: 'user-1',
        }),
      ).resolves.toEqual({ kind: 'reservation_missing' });

      expect(sqlText(queryRaw.mock.calls[0]?.[0])).toContain('FROM "Reservation"');
      expect(sqlText(queryRaw.mock.calls[0]?.[0])).toContain('FOR UPDATE');
      expect(createRelease).not.toHaveBeenCalled();
      expect(createLetter).not.toHaveBeenCalled();
      expect(createRepayment).not.toHaveBeenCalled();
    });

    it('returns release_pending without inserting when a pending row is visible under the lock', async () => {
      findUniqueReleaseInTx.mockResolvedValue({ id: 'release-existing' });

      await expect(
        repository.submitPending({
          amountMinor: 10_000_000,
          currency: 'EUR',
          intent: 'repayment',
          invoiceId: 'inv-1',
          programId: 'local-fixture',
          repaymentId: 'repay-1',
          reservationId,
          userId: 'user-1',
        }),
      ).resolves.toEqual({ kind: 'release_pending' });

      expect(sqlText(queryRaw.mock.calls[0]?.[0])).toContain('FROM "Reservation"');
      expect(sqlText(queryRaw.mock.calls[0]?.[0])).toContain('FOR UPDATE');
      expect(createRelease).not.toHaveBeenCalled();
      expect(createLetter).not.toHaveBeenCalled();
      expect(createRepayment).not.toHaveBeenCalled();
    });
  });

  describe('positive cases', () => {
    it('stores a refusal snapshot only', async () => {
      createRepayment.mockResolvedValue({});

      await repository.storeRefusal({
        amountMinor: 0,
        currency: 'EUR',
        errorCode: 'AMOUNT_NOT_POSITIVE',
        intent: 'cancellation',
        repaymentId: 'repay-zero',
        reservationId,
        snapshot: {
          code: 'AMOUNT_NOT_POSITIVE',
          details: { minor: 0 },
          message: 'Amount must be greater than zero',
          status: 422,
        },
      });

      expect(createRepayment).toHaveBeenCalledWith({
        data: expect.objectContaining({
          errorCode: 'AMOUNT_NOT_POSITIVE',
          intent: 'cancellation',
          outcome: AttemptOutcome.refusal,
          releaseId: null,
          repaymentId: 'repay-zero',
        }) as Record<string, unknown>,
      });
      expect(transaction).not.toHaveBeenCalled();
    });

    it('locks the reservation then writes release, letter, and success snapshot under Read Committed', async () => {
      createRelease.mockResolvedValue({ id: 'release-1' });
      createLetter.mockResolvedValue({});
      createRepayment.mockResolvedValue({});

      const result = await repository.submitPending({
        amountMinor: 10_000_000,
        currency: 'EUR',
        intent: 'repayment',
        invoiceId: 'inv-1',
        programId: 'local-fixture',
        repaymentId: 'repay-1',
        reservationId,
        userId: 'user-1',
      });

      expect(result).toEqual({
        kind: 'success',
        result: {
          amount: { currency: 'EUR', minor: 10_000_000 },
          intent: 'repayment',
          invoiceId: 'inv-1',
          programId: 'local-fixture',
          releaseId: 'release-1',
          repaymentId: 'repay-1',
          reservationId,
          status: 'pending_for_approval',
        },
      });

      expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
      expect(sqlText(queryRaw.mock.calls[0]?.[0])).toContain('FROM "Reservation"');
      expect(sqlText(queryRaw.mock.calls[0]?.[0])).toContain('FOR UPDATE');
      expect(createRelease).toHaveBeenCalledWith({
        data: expect.objectContaining({
          amountMinor: 10_000_000n,
          intent: 'repayment',
          pendingReservationId: reservationId,
          repaymentId: 'repay-1',
          reservationId,
          status: ApplicationStatus.pending_for_approval,
          userId: 'user-1',
        }) as Record<string, unknown>,
      });
      expect(createLetter).toHaveBeenCalledWith({
        data: expect.objectContaining({
          applicationId: null,
          causeId: 'repay-1',
          kind: LetterKind.release,
          publishedAt: null,
          releaseId: 'release-1',
          reservationId,
        }) as Record<string, unknown>,
      });
      expect(createRepayment).toHaveBeenCalledWith({
        data: expect.objectContaining({
          outcome: AttemptOutcome.success,
          releaseId: 'release-1',
          repaymentId: 'repay-1',
        }) as Record<string, unknown>,
      });
    });

    it('returns true when a pending release exists', async () => {
      findUniqueRelease.mockResolvedValue({ id: 'release-1' });

      await expect(repository.hasPendingRelease(reservationId)).resolves.toBe(true);
      expect(findUniqueRelease).toHaveBeenCalledWith({
        select: { id: true },
        where: { pendingReservationId: reservationId },
      });
    });
  });
});
