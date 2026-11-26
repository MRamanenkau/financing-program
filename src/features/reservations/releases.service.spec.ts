import type { ReleasesRepository } from './releases.repository';

import { Prisma } from '../../../database-manager/generated/client';
import { AmountNotPositiveError, CurrencyUnsupportedError } from '../../error-handler/errors/money.errors';
import {
  CurrencyMismatchError,
  HoldAlreadyClosedError,
  PartialCancellationError,
  ReleaseExceedsOutstandingError,
  ReleasePendingError,
  RepaymentConflictError,
  ReservationNotFoundError,
} from '../../error-handler/errors/release.errors';
import { ReleasesService } from './releases.service';

const reservationId = '550e8400-e29b-41d4-a716-446655440000';

const command = {
  amountMinor: 10_000_000,
  currency: 'EUR',
  intent: 'repayment' as const,
  repaymentId: 'repay-1',
  reservationId,
  userId: 'user-1',
};

const openReservation = {
  id: reservationId,
  invoiceCurrency: 'EUR',
  invoiceId: 'inv-1',
  outstandingInvoiceMinor: 20_000_000n,
  programId: 'local-fixture',
  status: 'open' as const,
};

const successBody = {
  amount: { currency: 'EUR' as const, minor: 10_000_000 },
  intent: 'repayment' as const,
  invoiceId: 'inv-1',
  programId: 'local-fixture',
  releaseId: 'release-1',
  repaymentId: 'repay-1',
  reservationId,
  status: 'pending_for_approval' as const,
};

describe('ReleasesService', () => {
  const findRepaymentSnapshot = jest.fn();
  const findReservation = jest.fn();
  const hasPendingRelease = jest.fn();
  const storeRefusal = jest.fn();
  const submitPending = jest.fn();

  const service = new ReleasesService({
    findRepaymentSnapshot,
    findReservation,
    hasPendingRelease,
    storeRefusal,
    submitPending,
  } as unknown as ReleasesRepository);

  beforeEach(() => {
    jest.clearAllMocks();
    findRepaymentSnapshot.mockResolvedValue(undefined);
    findReservation.mockResolvedValue(openReservation);
    hasPendingRelease.mockResolvedValue(false);
    storeRefusal.mockResolvedValue(undefined);
    submitPending.mockResolvedValue({ kind: 'success', result: successBody });
  });

  describe('negative cases', () => {
    it('throws CurrencyUnsupportedError without reading or storing a snapshot', async () => {
      await expect(service.submitRelease({ ...command, currency: 'gbp' })).rejects.toThrow(CurrencyUnsupportedError);

      expect(findRepaymentSnapshot).not.toHaveBeenCalled();
      expect(storeRefusal).not.toHaveBeenCalled();
    });

    it('replays a stored refusal snapshot', async () => {
      findRepaymentSnapshot.mockResolvedValue({
        amountMinor: 10_000_000n,
        currency: 'EUR',
        errorCode: 'RELEASE_PENDING',
        intent: 'repayment',
        outcome: 'refusal',
        releaseId: null,
        repaymentId: 'repay-1',
        reservationId,
        snapshot: {
          code: 'RELEASE_PENDING',
          details: { reservationId },
          message: 'Another release is still pending for this reservation',
          status: 409,
        },
      });

      await expect(service.submitRelease(command)).rejects.toMatchObject({
        code: 'RELEASE_PENDING',
        status: 409,
      });
      expect(findReservation).not.toHaveBeenCalled();
    });

    it('throws REPAYMENT_CONFLICT when the fingerprint differs', async () => {
      findRepaymentSnapshot.mockResolvedValue({
        amountMinor: 1n,
        currency: 'EUR',
        errorCode: null,
        intent: 'repayment',
        outcome: 'success',
        releaseId: 'release-1',
        repaymentId: 'repay-1',
        reservationId,
        snapshot: successBody,
      });

      await expect(service.submitRelease(command)).rejects.toThrow(RepaymentConflictError);
      expect(storeRefusal).not.toHaveBeenCalled();
    });

    it('throws RESERVATION_NOT_FOUND without storing', async () => {
      findReservation.mockResolvedValue(undefined);

      await expect(service.submitRelease(command)).rejects.toThrow(ReservationNotFoundError);
      expect(storeRefusal).not.toHaveBeenCalled();
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('stores CURRENCY_MISMATCH and rethrows', async () => {
      findReservation.mockResolvedValue({ ...openReservation, invoiceCurrency: 'USD' });

      await expect(service.submitRelease(command)).rejects.toThrow(CurrencyMismatchError);
      expect(storeRefusal).toHaveBeenCalledWith(
        expect.objectContaining({
          errorCode: 'CURRENCY_MISMATCH',
          snapshot: expect.objectContaining({ code: 'CURRENCY_MISMATCH', status: 422 }) as Record<string, unknown>,
        }),
      );
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('stores HOLD_ALREADY_CLOSED for a closed reservation', async () => {
      findReservation.mockResolvedValue({ ...openReservation, status: 'closed' });

      await expect(service.submitRelease(command)).rejects.toThrow(HoldAlreadyClosedError);
      expect(storeRefusal).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'HOLD_ALREADY_CLOSED' }));
    });

    it('stores RELEASE_PENDING when another release is pending', async () => {
      hasPendingRelease.mockResolvedValue(true);

      await expect(service.submitRelease(command)).rejects.toThrow(ReleasePendingError);
      expect(storeRefusal).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'RELEASE_PENDING' }));
    });

    it('stores RELEASE_EXCEEDS_OUTSTANDING without clamping', async () => {
      await expect(service.submitRelease({ ...command, amountMinor: 30_000_000 })).rejects.toThrow(
        ReleaseExceedsOutstandingError,
      );

      expect(storeRefusal).toHaveBeenCalledWith(
        expect.objectContaining({
          amountMinor: 30_000_000,
          errorCode: 'RELEASE_EXCEEDS_OUTSTANDING',
        }),
      );
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('stores AMOUNT_NOT_POSITIVE for a zero cancellation before PARTIAL_CANCELLATION', async () => {
      await expect(service.submitRelease({ ...command, amountMinor: 0, intent: 'cancellation' })).rejects.toThrow(
        AmountNotPositiveError,
      );

      expect(storeRefusal).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'AMOUNT_NOT_POSITIVE' }));
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('stores PARTIAL_CANCELLATION when cancellation is below outstanding', async () => {
      await expect(
        service.submitRelease({ ...command, amountMinor: 5_000_000, intent: 'cancellation' }),
      ).rejects.toThrow(PartialCancellationError);

      expect(storeRefusal).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'PARTIAL_CANCELLATION' }));
    });

    it('on submit unique conflict without a snapshot stores RELEASE_PENDING', async () => {
      submitPending.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          clientVersion: 'test',
          code: 'P2002',
          meta: { target: ['pendingReservationId'] },
        }),
      );
      findRepaymentSnapshot.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);

      await expect(service.submitRelease(command)).rejects.toThrow(ReleasePendingError);
      expect(storeRefusal).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'RELEASE_PENDING' }));
    });

    it('stores RELEASE_PENDING when submitPending reports a pending row under the lock', async () => {
      submitPending.mockResolvedValue({ kind: 'release_pending' });

      await expect(service.submitRelease(command)).rejects.toThrow(ReleasePendingError);
      expect(storeRefusal).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'RELEASE_PENDING' }));
    });

    it('throws RESERVATION_NOT_FOUND without storing when submitPending finds no reservation', async () => {
      submitPending.mockResolvedValue({ kind: 'reservation_missing' });

      await expect(service.submitRelease(command)).rejects.toThrow(ReservationNotFoundError);
      expect(storeRefusal).not.toHaveBeenCalled();
    });
  });

  describe('positive cases', () => {
    it('replays a matching success snapshot without writing again', async () => {
      findRepaymentSnapshot.mockResolvedValue({
        amountMinor: 10_000_000n,
        currency: 'EUR',
        errorCode: null,
        intent: 'repayment',
        outcome: 'success',
        releaseId: 'release-1',
        repaymentId: 'repay-1',
        reservationId,
        snapshot: successBody,
      });

      await expect(service.submitRelease(command)).resolves.toEqual(successBody);
      expect(findReservation).not.toHaveBeenCalled();
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('commits a pending release without touching balances', async () => {
      await expect(service.submitRelease(command)).resolves.toEqual(successBody);

      expect(submitPending).toHaveBeenCalledWith({
        amountMinor: 10_000_000,
        currency: 'EUR',
        intent: 'repayment',
        invoiceId: 'inv-1',
        programId: 'local-fixture',
        repaymentId: 'repay-1',
        reservationId,
        userId: 'user-1',
      });
    });

    it('allows a full cancellation equal to outstanding', async () => {
      await expect(
        service.submitRelease({
          ...command,
          amountMinor: 20_000_000,
          intent: 'cancellation',
          repaymentId: 'cancel-1',
        }),
      ).resolves.toEqual(successBody);

      expect(submitPending).toHaveBeenCalledWith(
        expect.objectContaining({
          amountMinor: 20_000_000,
          intent: 'cancellation',
          repaymentId: 'cancel-1',
        }),
      );
    });

    it('on submit unique conflict re-reads and returns the committed snapshot', async () => {
      submitPending.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          clientVersion: 'test',
          code: 'P2002',
          meta: { target: ['repaymentId'] },
        }),
      );
      findRepaymentSnapshot.mockResolvedValueOnce(undefined).mockResolvedValueOnce({
        amountMinor: 10_000_000n,
        currency: 'EUR',
        errorCode: null,
        intent: 'repayment',
        outcome: 'success',
        releaseId: 'release-1',
        repaymentId: 'repay-1',
        reservationId,
        snapshot: successBody,
      });

      await expect(service.submitRelease(command)).resolves.toEqual(successBody);
      expect(storeRefusal).not.toHaveBeenCalled();
    });
  });
});
