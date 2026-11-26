import type { PrismaService } from '../../modules/prisma/prisma.service';

import {
  ApplicationStatus,
  InboxDisposition,
  Prisma,
  ReservationStatus,
} from '../../../database-manager/generated/client';
import { AlreadyAppliedError, InvoiceDecisionsRepository } from './invoice-decisions.repository';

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

const decision = {
  decision: 'approved' as const,
  invoiceId: 'inv-1',
  messageId: 'msg-1',
  programId: 'prog-1',
  subject: 'application' as const,
  type: 'invoice_decision' as const,
};

describe('InvoiceDecisionsRepository', () => {
  const findUniqueProgram = jest.fn();
  const updateManyInbox = jest.fn();
  const findFirstApplication = jest.fn();
  const findFirstRelease = jest.fn();
  const updateApplication = jest.fn();
  const createReservation = jest.fn();
  const updateOccupancy = jest.fn();
  const deleteOccupancy = jest.fn();
  const updateProgram = jest.fn();
  const updateReservation = jest.fn();
  const updateRelease = jest.fn();
  const queryRaw = jest.fn<Promise<unknown>, [unknown]>();
  const transaction = jest.fn();
  const createOutboxLetter = jest.fn();

  const repository = new InvoiceDecisionsRepository({
    $transaction: transaction,
    application: { findFirst: findFirstApplication },
    inboxMessage: { updateMany: updateManyInbox },
    program: { findUnique: findUniqueProgram },
  } as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        $queryRaw: queryRaw,
        application: {
          findFirst: findFirstApplication,
          update: updateApplication,
        },
        inboxMessage: { updateMany: updateManyInbox },
        invoiceOccupancy: {
          delete: deleteOccupancy,
          update: updateOccupancy,
        },
        outboxLetter: { create: createOutboxLetter },
        program: { update: updateProgram },
        release: {
          findFirst: findFirstRelease,
          update: updateRelease,
        },
        reservation: {
          create: createReservation,
          update: updateReservation,
        },
      };

      return fn(tx);
    });
    updateManyInbox.mockResolvedValue({ count: 1 });
  });

  describe('negative cases', () => {
    it('marks skipped without locking when the program is unknown', async () => {
      findUniqueProgram.mockResolvedValue(null);

      await expect(repository.programExists('missing')).resolves.toBe(false);
      await repository.markSkippedWithoutLock('msg-1');

      expect(queryRaw).not.toHaveBeenCalled();
      expect(updateManyInbox).toHaveBeenCalledWith({
        data: {
          appliedAt: expect.any(Date) as Date,
          disposition: InboxDisposition.skipped,
        },
        where: { appliedAt: null, messageId: 'msg-1' },
      });
    });

    it('rejects insufficient available without updating program balances', async () => {
      queryRaw.mockResolvedValue([
        {
          availableMinor: 40n,
          currency: 'USD',
          id: 'prog-1',
          limitMinor: 40n,
          reservedMinor: 0n,
        },
      ]);
      findFirstApplication.mockResolvedValue({
        amountMinor: 50n,
        id: 'app-1',
        invoiceCurrency: 'USD',
        invoiceId: 'inv-1',
      });
      updateApplication.mockResolvedValue({});
      deleteOccupancy.mockResolvedValue({});

      await expect(
        repository.applyUnderProgramLock({
          decision,
          fxRatesSource: undefined,
        }),
      ).resolves.toEqual({ positionUpdated: false });

      expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
      expect(sqlText(queryRaw.mock.calls[0]?.[0])).toContain('FOR NO KEY UPDATE');
      expect(updateApplication).toHaveBeenCalledWith({
        data: { status: ApplicationStatus.rejected },
        where: { id: 'app-1' },
      });
      expect(deleteOccupancy).toHaveBeenCalledWith({ where: { invoiceId: 'inv-1' } });
      expect(updateProgram).not.toHaveBeenCalled();
      expect(createOutboxLetter).not.toHaveBeenCalled();
      expect(updateManyInbox).toHaveBeenCalledWith({
        data: {
          appliedAt: expect.any(Date) as Date,
          disposition: InboxDisposition.rejected_insufficient,
        },
        where: { appliedAt: null, messageId: 'msg-1' },
      });
    });

    it('rolls back when the inbox row was already applied', async () => {
      queryRaw.mockResolvedValue([
        {
          availableMinor: 1_000n,
          currency: 'USD',
          id: 'prog-1',
          limitMinor: 1_000n,
          reservedMinor: 0n,
        },
      ]);
      findFirstApplication.mockResolvedValue(undefined);
      updateManyInbox.mockResolvedValue({ count: 0 });

      await expect(
        repository.applyUnderProgramLock({
          decision,
          fxRatesSource: undefined,
        }),
      ).rejects.toBeInstanceOf(AlreadyAppliedError);

      expect(createOutboxLetter).not.toHaveBeenCalled();
    });
  });

  describe('positive cases', () => {
    it('opens a reservation and updates reserved under the program lock', async () => {
      queryRaw.mockResolvedValue([
        {
          availableMinor: 1_000_000_000n,
          currency: 'USD',
          id: 'prog-1',
          limitMinor: 1_000_000_000n,
          reservedMinor: 0n,
        },
      ]);
      findFirstApplication.mockResolvedValue({
        amountMinor: 20_000_000n,
        id: 'app-1',
        invoiceCurrency: 'EUR',
        invoiceId: 'inv-1',
      });
      createReservation.mockResolvedValue({ id: 'res-1' });
      updateApplication.mockResolvedValue({});
      updateOccupancy.mockResolvedValue({});
      updateProgram.mockResolvedValue({});

      await expect(
        repository.applyUnderProgramLock({
          decision,
          fxRatesSource: 'EUR/USD:1.08',
        }),
      ).resolves.toEqual({ positionUpdated: true });

      expect(sqlText(queryRaw.mock.calls[0]?.[0])).toContain('FOR NO KEY UPDATE');
      expect(createReservation).toHaveBeenCalledWith({
        data: {
          applicationId: 'app-1',
          causeId: 'msg-1',
          invoiceAmountMinor: 20_000_000n,
          invoiceCurrency: 'EUR',
          invoiceId: 'inv-1',
          occurredAt: expect.any(Date) as Date,
          outstandingInvoiceMinor: 20_000_000n,
          outstandingProgramMinor: 21_600_000n,
          programAmountMinor: 21_600_000n,
          programCurrency: 'USD',
          programId: 'prog-1',
          rate: '1.08',
          status: ReservationStatus.open,
        },
      });
      expect(updateApplication).toHaveBeenCalledWith({
        data: {
          reservationId: 'res-1',
          status: ApplicationStatus.approved,
        },
        where: { id: 'app-1' },
      });
      expect(updateProgram).toHaveBeenCalledWith({
        data: {
          availableMinor: 978_400_000n,
          reservedMinor: 21_600_000n,
        },
        where: { id: 'prog-1' },
      });
      expect(createOutboxLetter).not.toHaveBeenCalled();
      expect(updateManyInbox).toHaveBeenCalledWith({
        data: {
          appliedAt: expect.any(Date) as Date,
          disposition: InboxDisposition.applied,
        },
        where: { appliedAt: null, messageId: 'msg-1' },
      });
    });

    it('returns true when the program row exists', async () => {
      findUniqueProgram.mockResolvedValue({ id: 'prog-1' });

      await expect(repository.programExists('prog-1')).resolves.toBe(true);
    });
  });
});
