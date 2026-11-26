import type { PrismaService } from '../../modules/prisma/prisma.service';

import { ApplicationStatus, AttemptOutcome, LetterKind, Prisma } from '../../../database-manager/generated/client';
import { ReservationsRepository } from './reservations.repository';

describe('ReservationsRepository', () => {
  const findUniqueIdempotency = jest.fn();
  const findUniqueOccupancy = jest.fn();
  const findManyApplication = jest.fn();
  const createIdempotency = jest.fn<Promise<unknown>, [{ data: Record<string, unknown> }]>();
  const createApplication = jest.fn();
  const createOccupancy = jest.fn();
  const createLetter = jest.fn();
  const transaction = jest.fn();

  const repository = new ReservationsRepository({
    $transaction: transaction,
    application: { findMany: findManyApplication },
    applicationIdempotency: {
      create: createIdempotency,
      findUnique: findUniqueIdempotency,
    },
    invoiceOccupancy: { findUnique: findUniqueOccupancy },
  } as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        application: { create: createApplication },
        applicationIdempotency: { create: createIdempotency },
        invoiceOccupancy: { create: createOccupancy },
        outboxLetter: { create: createLetter },
      };

      return fn(tx);
    });
  });

  describe('negative cases', () => {
    it('returns undefined when no idempotency snapshot exists', async () => {
      findUniqueIdempotency.mockResolvedValue(null);

      await expect(repository.findIdempotencySnapshot('user-1', 'idem-1')).resolves.toBeUndefined();
    });

    it('returns undefined when no occupancy exists', async () => {
      findUniqueOccupancy.mockResolvedValue(null);

      await expect(repository.findOccupancy('inv-1')).resolves.toBeUndefined();
    });
  });

  describe('positive cases', () => {
    it('stores a refusal snapshot only', async () => {
      createIdempotency.mockResolvedValue({});

      await repository.storeRefusal({
        amountMinor: 0,
        currency: 'EUR',
        errorCode: 'AMOUNT_NOT_POSITIVE',
        idempotencyKey: 'idem-1',
        invoiceId: 'inv-1',
        programId: 'local-fixture',
        snapshot: {
          code: 'AMOUNT_NOT_POSITIVE',
          details: { minor: 0 },
          message: 'Amount must be greater than zero',
          status: 422,
        },
        userId: 'user-1',
      });

      expect(createIdempotency).toHaveBeenCalledWith({
        data: expect.objectContaining({
          errorCode: 'AMOUNT_NOT_POSITIVE',
          outcome: AttemptOutcome.refusal,
        }) as Record<string, unknown>,
      });
      expect(createIdempotency.mock.calls[0][0].data).not.toHaveProperty('applicationId');
      expect(transaction).not.toHaveBeenCalled();
    });

    it('writes application, occupancy, letter, and success snapshot in one transaction', async () => {
      createApplication.mockResolvedValue({ id: 'app-1' });
      createOccupancy.mockResolvedValue({});
      createLetter.mockResolvedValue({});
      createIdempotency.mockResolvedValue({});

      const result = await repository.submitPending({
        amountMinor: 20_000_000,
        currency: 'EUR',
        idempotencyKey: 'idem-1',
        invoiceId: 'inv-1001',
        programId: 'local-fixture',
        userId: 'user-1',
      });

      expect(result).toEqual({
        amount: { currency: 'EUR', minor: 20_000_000 },
        applicationId: 'app-1',
        invoiceId: 'inv-1001',
        programId: 'local-fixture',
        status: 'pending_for_approval',
      });
      expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
      expect(createApplication).toHaveBeenCalledWith({
        data: expect.objectContaining({
          amountMinor: 20_000_000n,
          status: ApplicationStatus.pending_for_approval,
          userId: 'user-1',
        }) as Record<string, unknown>,
      });
      expect(createOccupancy).toHaveBeenCalledWith({
        data: {
          applicationId: 'app-1',
          invoiceId: 'inv-1001',
          programId: 'local-fixture',
          reservationId: null,
        },
      });
      expect(createLetter).toHaveBeenCalledWith({
        data: expect.objectContaining({
          applicationId: 'app-1',
          causeId: 'idem-1',
          kind: LetterKind.application,
          publishedAt: null,
          releaseId: null,
          reservationId: null,
        }) as Record<string, unknown>,
      });
      expect(createIdempotency).toHaveBeenCalledWith({
        data: expect.objectContaining({
          applicationId: 'app-1',
          outcome: AttemptOutcome.success,
          snapshot: result,
        }) as Record<string, unknown>,
      });
    });

    it('lists applications ordered by occurredAt then id descending', async () => {
      findManyApplication.mockResolvedValue([
        {
          amountMinor: 10n,
          id: 'app-2',
          invoiceCurrency: 'USD',
          invoiceId: 'inv-2',
          programId: 'local-fixture',
          reservationId: null,
          status: ApplicationStatus.pending_for_approval,
        },
      ]);

      await expect(repository.listByUserId('user-1')).resolves.toEqual([
        {
          amount: { currency: 'USD', minor: 10 },
          applicationId: 'app-2',
          invoiceId: 'inv-2',
          programId: 'local-fixture',
          reservationId: null,
          status: ApplicationStatus.pending_for_approval,
        },
      ]);
      expect(findManyApplication).toHaveBeenCalledWith({
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        select: expect.any(Object) as object,
        where: { userId: 'user-1' },
      });
    });
  });
});
