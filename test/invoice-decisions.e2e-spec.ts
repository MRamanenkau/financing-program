import { ApplicationStatus, InboxDisposition, ReservationStatus } from '../database-manager/generated/client';
import { INVOICE_DECISION_TYPE } from '../src/features/invoice-decisions/invoice-decision';
import { InvoiceDecisionsService } from '../src/features/invoice-decisions/invoice-decisions.service';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { app } from './setup/bootstrap.app';

const PROGRAM_ID = 'e2e-apply-concurrent';
const INVOICE_A = 'e2e-apply-inv-a';
const INVOICE_B = 'e2e-apply-inv-b';
const MESSAGE_A = 'e2e-apply-msg-a';
const MESSAGE_B = 'e2e-apply-msg-b';

describe('Invoice decision apply (e2e)', () => {
  let prisma: PrismaService;
  let applier: InvoiceDecisionsService;

  beforeAll(() => {
    prisma = app.get(PrismaService);
    applier = app.get(InvoiceDecisionsService);
  });

  afterEach(async () => {
    await prisma.inboxMessage.deleteMany({
      where: { messageId: { in: [MESSAGE_A, MESSAGE_B] } },
    });
    await prisma.invoiceOccupancy.deleteMany({
      where: { invoiceId: { in: [INVOICE_A, INVOICE_B] } },
    });
    await prisma.application.updateMany({
      data: { reservationId: null },
      where: { invoiceId: { in: [INVOICE_A, INVOICE_B] } },
    });
    await prisma.reservation.deleteMany({
      where: { programId: PROGRAM_ID },
    });
    await prisma.application.deleteMany({
      where: { programId: PROGRAM_ID },
    });
    await prisma.program.deleteMany({
      where: { id: PROGRAM_ID },
    });
  });

  describe('negative cases', () => {
    it('leaves reserved unchanged when both approvals would exceed available under concurrency', async () => {
      await prisma.program.create({
        data: {
          availableMinor: 100n,
          currency: 'USD',
          id: PROGRAM_ID,
          limitMinor: 100n,
          reservedMinor: 0n,
        },
      });

      const applicationA = await prisma.application.create({
        data: {
          amountMinor: 60n,
          invoiceCurrency: 'USD',
          invoiceId: INVOICE_A,
          programId: PROGRAM_ID,
          status: ApplicationStatus.pending_for_approval,
          userId: 'e2e-user',
        },
      });
      const applicationB = await prisma.application.create({
        data: {
          amountMinor: 60n,
          invoiceCurrency: 'USD',
          invoiceId: INVOICE_B,
          programId: PROGRAM_ID,
          status: ApplicationStatus.pending_for_approval,
          userId: 'e2e-user',
        },
      });

      await prisma.invoiceOccupancy.create({
        data: {
          applicationId: applicationA.id,
          invoiceId: INVOICE_A,
          programId: PROGRAM_ID,
          reservationId: null,
        },
      });
      await prisma.invoiceOccupancy.create({
        data: {
          applicationId: applicationB.id,
          invoiceId: INVOICE_B,
          programId: PROGRAM_ID,
          reservationId: null,
        },
      });

      const payloadA = {
        decision: 'approved',
        invoiceId: INVOICE_A,
        messageId: MESSAGE_A,
        programId: PROGRAM_ID,
        subject: 'application',
        type: INVOICE_DECISION_TYPE,
      };
      const payloadB = {
        decision: 'approved',
        invoiceId: INVOICE_B,
        messageId: MESSAGE_B,
        programId: PROGRAM_ID,
        subject: 'application',
        type: INVOICE_DECISION_TYPE,
      };

      const inboxA = await prisma.inboxMessage.create({
        data: {
          messageId: MESSAGE_A,
          payload: payloadA,
          poison: false,
          programId: PROGRAM_ID,
          type: INVOICE_DECISION_TYPE,
        },
      });
      const inboxB = await prisma.inboxMessage.create({
        data: {
          messageId: MESSAGE_B,
          payload: payloadB,
          poison: false,
          programId: PROGRAM_ID,
          type: INVOICE_DECISION_TYPE,
        },
      });

      await Promise.all([applier.apply(inboxA), applier.apply(inboxB)]);

      const dispositions = (
        await prisma.inboxMessage.findMany({
          orderBy: { messageId: 'asc' },
          select: { disposition: true, messageId: true },
          where: { messageId: { in: [MESSAGE_A, MESSAGE_B] } },
        })
      ).map((row) => row.disposition);

      expect(dispositions.sort()).toEqual([InboxDisposition.applied, InboxDisposition.rejected_insufficient]);

      const program = await prisma.program.findUniqueOrThrow({
        select: { availableMinor: true, reservedMinor: true },
        where: { id: PROGRAM_ID },
      });

      expect(program.reservedMinor).toBe(60n);
      expect(program.availableMinor).toBe(40n);

      const statuses = (
        await prisma.application.findMany({
          select: { status: true },
          where: { id: { in: [applicationA.id, applicationB.id] } },
        })
      ).map((row) => row.status);

      expect(statuses.sort()).toEqual([ApplicationStatus.approved, ApplicationStatus.rejected]);

      const reservations = await prisma.reservation.findMany({
        where: { programId: PROGRAM_ID },
      });

      expect(reservations).toHaveLength(1);
      expect(reservations[0]?.status).toBe(ReservationStatus.open);
      expect(reservations[0]?.programAmountMinor).toBe(60n);
    });
  });

  describe('positive cases', () => {
    it('applies an approved same-currency application and moves reserved', async () => {
      await prisma.program.create({
        data: {
          availableMinor: 100n,
          currency: 'USD',
          id: PROGRAM_ID,
          limitMinor: 100n,
          reservedMinor: 0n,
        },
      });

      const application = await prisma.application.create({
        data: {
          amountMinor: 40n,
          invoiceCurrency: 'USD',
          invoiceId: INVOICE_A,
          programId: PROGRAM_ID,
          status: ApplicationStatus.pending_for_approval,
          userId: 'e2e-user',
        },
      });

      await prisma.invoiceOccupancy.create({
        data: {
          applicationId: application.id,
          invoiceId: INVOICE_A,
          programId: PROGRAM_ID,
          reservationId: null,
        },
      });

      const payload = {
        decision: 'approved',
        invoiceId: INVOICE_A,
        messageId: MESSAGE_A,
        programId: PROGRAM_ID,
        subject: 'application',
        type: INVOICE_DECISION_TYPE,
      };

      const inbox = await prisma.inboxMessage.create({
        data: {
          messageId: MESSAGE_A,
          payload,
          poison: false,
          programId: PROGRAM_ID,
          type: INVOICE_DECISION_TYPE,
        },
      });

      await applier.apply(inbox);

      const updated = await prisma.inboxMessage.findUniqueOrThrow({
        where: { messageId: MESSAGE_A },
      });
      const program = await prisma.program.findUniqueOrThrow({
        where: { id: PROGRAM_ID },
      });
      const approved = await prisma.application.findUniqueOrThrow({
        where: { id: application.id },
      });

      expect(updated.disposition).toBe(InboxDisposition.applied);
      expect(updated.appliedAt).not.toBeNull();
      expect(program.reservedMinor).toBe(40n);
      expect(program.availableMinor).toBe(60n);
      expect(approved.status).toBe(ApplicationStatus.approved);
      expect(approved.reservationId).not.toBeNull();
    });
  });
});
