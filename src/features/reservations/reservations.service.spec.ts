import type { ProgramsService } from '../programs/programs.service';
import type { ReservationsRepository } from './reservations.repository';

import { Prisma } from '../../../database-manager/generated/client';
import { AmountNotPositiveError, CurrencyUnsupportedError } from '../../error-handler/errors/money.errors';
import { ProgramNotFoundError } from '../../error-handler/errors/program.errors';
import { IdempotencyKeyReusedError, InvoiceAlreadyReservedError } from '../../error-handler/errors/reservation.errors';
import { ReservationsService } from './reservations.service';

const command = {
  amountMinor: 20_000_000,
  currency: 'EUR',
  idempotencyKey: 'idem-1',
  invoiceId: 'inv-1001',
  programId: 'local-fixture',
  userId: 'user-1',
};

const successBody = {
  amount: { currency: 'EUR' as const, minor: 20_000_000 },
  applicationId: 'app-1',
  invoiceId: 'inv-1001',
  programId: 'local-fixture',
  status: 'pending_for_approval' as const,
};

describe('ReservationsService', () => {
  const findIdempotencySnapshot = jest.fn();
  const findOccupancy = jest.fn();
  const listByUserId = jest.fn();
  const storeRefusal = jest.fn();
  const submitPending = jest.fn();
  const getAvailability = jest.fn();

  const service = new ReservationsService(
    {
      findIdempotencySnapshot,
      findOccupancy,
      listByUserId,
      storeRefusal,
      submitPending,
    } as unknown as ReservationsRepository,
    { getAvailability } as unknown as ProgramsService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    findIdempotencySnapshot.mockResolvedValue(undefined);
    findOccupancy.mockResolvedValue(undefined);
    getAvailability.mockResolvedValue({
      available: { currency: 'USD', minor: 1_000_000_000 },
      currency: 'USD',
      limit: { currency: 'USD', minor: 1_000_000_000 },
      programId: 'local-fixture',
      reserved: { currency: 'USD', minor: 0 },
    });
    storeRefusal.mockResolvedValue(undefined);
    submitPending.mockResolvedValue(successBody);
  });

  describe('negative cases', () => {
    it('throws CurrencyUnsupportedError without reading or storing a snapshot', async () => {
      await expect(service.submitApplication({ ...command, currency: 'gbp' })).rejects.toThrow(
        CurrencyUnsupportedError,
      );

      expect(findIdempotencySnapshot).not.toHaveBeenCalled();
      expect(storeRefusal).not.toHaveBeenCalled();
    });

    it('replays a stored refusal snapshot', async () => {
      findIdempotencySnapshot.mockResolvedValue({
        amountMinor: 20_000_000n,
        applicationId: null,
        currency: 'EUR',
        errorCode: 'PROGRAM_NOT_FOUND',
        idempotencyKey: 'idem-1',
        invoiceId: 'inv-1001',
        outcome: 'refusal',
        programId: 'local-fixture',
        snapshot: {
          code: 'PROGRAM_NOT_FOUND',
          details: { programId: 'local-fixture' },
          message: 'Program not found',
          status: 404,
        },
        userId: 'user-1',
      });

      await expect(service.submitApplication(command)).rejects.toMatchObject({
        code: 'PROGRAM_NOT_FOUND',
        status: 404,
      });
      expect(getAvailability).not.toHaveBeenCalled();
    });

    it('throws IDEMPOTENCY_KEY_REUSED when the fingerprint differs', async () => {
      findIdempotencySnapshot.mockResolvedValue({
        amountMinor: 1n,
        applicationId: 'app-1',
        currency: 'EUR',
        errorCode: null,
        idempotencyKey: 'idem-1',
        invoiceId: 'inv-other',
        outcome: 'success',
        programId: 'local-fixture',
        snapshot: successBody,
        userId: 'user-1',
      });

      await expect(service.submitApplication(command)).rejects.toThrow(IdempotencyKeyReusedError);
      expect(storeRefusal).not.toHaveBeenCalled();
    });

    it('stores PROGRAM_NOT_FOUND and rethrows', async () => {
      getAvailability.mockRejectedValue(new ProgramNotFoundError('missing'));

      await expect(service.submitApplication({ ...command, programId: 'missing' })).rejects.toThrow(
        ProgramNotFoundError,
      );

      expect(storeRefusal).toHaveBeenCalledWith(
        expect.objectContaining({
          errorCode: 'PROGRAM_NOT_FOUND',
          programId: 'missing',
          snapshot: expect.objectContaining({ code: 'PROGRAM_NOT_FOUND', status: 404 }) as Record<string, unknown>,
        }),
      );
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('stores AMOUNT_NOT_POSITIVE for a zero amount after the program check', async () => {
      await expect(service.submitApplication({ ...command, amountMinor: 0 })).rejects.toThrow(AmountNotPositiveError);

      expect(getAvailability).toHaveBeenCalledWith('local-fixture');
      expect(storeRefusal).toHaveBeenCalledWith(
        expect.objectContaining({
          amountMinor: 0,
          errorCode: 'AMOUNT_NOT_POSITIVE',
        }),
      );
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('stores INVOICE_ALREADY_RESERVED when occupancy exists', async () => {
      findOccupancy.mockResolvedValue({ invoiceId: 'inv-1001' });

      await expect(service.submitApplication(command)).rejects.toThrow(InvoiceAlreadyReservedError);
      expect(storeRefusal).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'INVOICE_ALREADY_RESERVED' }));
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('on submit unique conflict without a snapshot stores INVOICE_ALREADY_RESERVED', async () => {
      submitPending.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          clientVersion: 'test',
          code: 'P2002',
          meta: { target: ['invoiceId'] },
        }),
      );
      findIdempotencySnapshot.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);

      await expect(service.submitApplication(command)).rejects.toThrow(InvoiceAlreadyReservedError);
      expect(storeRefusal).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'INVOICE_ALREADY_RESERVED' }));
    });
  });

  describe('positive cases', () => {
    it('replays a matching success snapshot without writing again', async () => {
      findIdempotencySnapshot.mockResolvedValue({
        amountMinor: 20_000_000n,
        applicationId: 'app-1',
        currency: 'EUR',
        errorCode: null,
        idempotencyKey: 'idem-1',
        invoiceId: 'inv-1001',
        outcome: 'success',
        programId: 'local-fixture',
        snapshot: successBody,
        userId: 'user-1',
      });

      await expect(service.submitApplication(command)).resolves.toEqual(successBody);
      expect(getAvailability).not.toHaveBeenCalled();
      expect(submitPending).not.toHaveBeenCalled();
    });

    it('commits a pending application without touching program balances', async () => {
      await expect(service.submitApplication(command)).resolves.toEqual(successBody);

      expect(submitPending).toHaveBeenCalledWith({
        amountMinor: 20_000_000,
        currency: 'EUR',
        idempotencyKey: 'idem-1',
        invoiceId: 'inv-1001',
        programId: 'local-fixture',
        userId: 'user-1',
      });
      expect(getAvailability).toHaveBeenCalledWith('local-fixture');
    });

    it('on submit unique conflict re-reads and returns the committed snapshot', async () => {
      submitPending.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          clientVersion: 'test',
          code: 'P2002',
          meta: { target: ['invoiceId'] },
        }),
      );
      findIdempotencySnapshot.mockResolvedValueOnce(undefined).mockResolvedValueOnce({
        amountMinor: 20_000_000n,
        applicationId: 'app-1',
        currency: 'EUR',
        errorCode: null,
        idempotencyKey: 'idem-1',
        invoiceId: 'inv-1001',
        outcome: 'success',
        programId: 'local-fixture',
        snapshot: successBody,
        userId: 'user-1',
      });

      await expect(service.submitApplication(command)).resolves.toEqual(successBody);
      expect(storeRefusal).not.toHaveBeenCalled();
    });

    it('lists applications for the caller', async () => {
      const items = [
        {
          amount: { currency: 'EUR' as const, minor: 1 },
          applicationId: 'app-2',
          invoiceId: 'inv-2',
          programId: 'local-fixture',
          reservationId: null,
          status: 'pending_for_approval',
        },
      ];
      listByUserId.mockResolvedValue(items);

      await expect(service.listApplications('user-1')).resolves.toEqual(items);
      expect(listByUserId).toHaveBeenCalledWith('user-1');
    });
  });
});
