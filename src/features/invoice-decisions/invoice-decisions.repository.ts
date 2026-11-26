import { Injectable } from '@nestjs/common';

import type {
  ApplicationApplyOutcome,
  LockedProgramForApply,
  PendingApplicationForApply,
  PendingReleaseForApply,
  ReleaseApplyOutcome,
} from './apply-outcome';
import type { InvoiceDecision } from './invoice-decision';

import {
  ApplicationStatus,
  InboxDisposition,
  Prisma,
  ReservationStatus,
} from '../../../database-manager/generated/client';
import { PrismaService } from '../../modules/prisma/prisma.service';
import { decideApplicationApply, decideReleaseApply } from './apply-outcome';

type Tx = Prisma.TransactionClient;

export class AlreadyAppliedError extends Error {
  constructor(readonly messageId: string) {
    super(`Inbox message ${messageId} was already applied`);
    this.name = 'AlreadyAppliedError';
  }
}

@Injectable()
export class InvoiceDecisionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async applyUnderProgramLock(input: {
    readonly decision: InvoiceDecision;
    readonly fxRatesSource: string | undefined;
  }): Promise<{ readonly positionUpdated: boolean }> {
    return this.prisma.$transaction(
      async (tx) => {
        const program = await lockProgram(tx, input.decision.programId);
        const appliedAt = new Date();

        if (program === undefined) {
          await finalizeInbox(tx, input.decision.messageId, InboxDisposition.skipped, appliedAt);

          return { positionUpdated: false };
        }

        if (input.decision.subject === 'application') {
          const positionUpdated = await this.applyApplicationDecision(tx, {
            appliedAt,
            decision: input.decision,
            fxRatesSource: input.fxRatesSource,
            program,
          });

          return { positionUpdated };
        }

        const positionUpdated = await this.applyReleaseDecision(tx, {
          appliedAt,
          decision: input.decision,
          fxRatesSource: input.fxRatesSource,
          program,
        });

        return { positionUpdated };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async markSkippedWithoutLock(messageId: string): Promise<void> {
    const result = await this.prisma.inboxMessage.updateMany({
      data: {
        appliedAt: new Date(),
        disposition: InboxDisposition.skipped,
      },
      where: {
        appliedAt: null,
        messageId,
      },
    });

    if (result.count === 0) {
      throw new AlreadyAppliedError(messageId);
    }
  }

  async programExists(programId: string): Promise<boolean> {
    const row = await this.prisma.program.findUnique({
      select: { id: true },
      where: { id: programId },
    });

    return row !== null;
  }

  private async applyApplicationDecision(
    tx: Tx,
    input: {
      readonly appliedAt: Date;
      readonly decision: InvoiceDecision;
      readonly fxRatesSource: string | undefined;
      readonly program: LockedProgramForApply;
    },
  ): Promise<boolean> {
    const application = await findPendingApplication(tx, input.decision.programId, input.decision.invoiceId);
    const outcome = decideApplicationApply({
      application,
      decision: input.decision.decision,
      fxRatesSource: input.fxRatesSource,
      program: input.program,
    });

    await writeApplicationOutcome(tx, {
      application,
      appliedAt: input.appliedAt,
      messageId: input.decision.messageId,
      outcome,
      programId: input.program.id,
    });

    return outcome.kind === 'approve_application';
  }

  private async applyReleaseDecision(
    tx: Tx,
    input: {
      readonly appliedAt: Date;
      readonly decision: InvoiceDecision;
      readonly fxRatesSource: string | undefined;
      readonly program: LockedProgramForApply;
    },
  ): Promise<boolean> {
    const repaymentId = input.decision.repaymentId;

    if (repaymentId === undefined) {
      throw new Error(`Release decision ${input.decision.messageId} is missing repaymentId`);
    }

    const release = await findPendingRelease(tx, repaymentId, input.decision.programId, input.decision.invoiceId);
    const outcome = decideReleaseApply({
      decision: input.decision.decision,
      fxRatesSource: input.fxRatesSource,
      program: input.program,
      release,
    });

    await writeReleaseOutcome(tx, {
      appliedAt: input.appliedAt,
      messageId: input.decision.messageId,
      outcome,
      programId: input.program.id,
      release,
    });

    return outcome.kind === 'approve_release';
  }
}

async function finalizeInbox(tx: Tx, messageId: string, disposition: InboxDisposition, appliedAt: Date): Promise<void> {
  const result = await tx.inboxMessage.updateMany({
    data: {
      appliedAt,
      disposition,
    },
    where: {
      appliedAt: null,
      messageId,
    },
  });

  if (result.count === 0) {
    throw new AlreadyAppliedError(messageId);
  }
}

async function findPendingApplication(
  tx: Tx,
  programId: string,
  invoiceId: string,
): Promise<PendingApplicationForApply | undefined> {
  const row = await tx.application.findFirst({
    select: {
      amountMinor: true,
      id: true,
      invoiceCurrency: true,
      invoiceId: true,
    },
    where: {
      invoiceId,
      programId,
      status: ApplicationStatus.pending_for_approval,
    },
  });

  return row ?? undefined;
}

async function findPendingRelease(
  tx: Tx,
  repaymentId: string,
  programId: string,
  invoiceId: string,
): Promise<PendingReleaseForApply | undefined> {
  const row = await tx.release.findFirst({
    select: {
      amountMinor: true,
      id: true,
      invoiceCurrency: true,
      reservation: {
        select: {
          id: true,
          invoiceCurrency: true,
          invoiceId: true,
          outstandingInvoiceMinor: true,
          outstandingProgramMinor: true,
          programCurrency: true,
          status: true,
        },
      },
    },
    where: {
      repaymentId,
      reservation: {
        invoiceId,
        programId,
      },
      status: ApplicationStatus.pending_for_approval,
    },
  });

  return row ?? undefined;
}

async function lockProgram(tx: Tx, programId: string): Promise<LockedProgramForApply | undefined> {
  const rows = await tx.$queryRaw<LockedProgramForApply[]>(Prisma.sql`
    SELECT "id", "currency", "limitMinor", "reservedMinor", "availableMinor"
    FROM "Program" WHERE "id" = ${programId} FOR NO KEY UPDATE
  `);

  return rows[0];
}

async function writeApplicationOutcome(
  tx: Tx,
  input: {
    readonly application: PendingApplicationForApply | undefined;
    readonly appliedAt: Date;
    readonly messageId: string;
    readonly outcome: ApplicationApplyOutcome;
    readonly programId: string;
  },
): Promise<void> {
  if (input.outcome.kind === 'skipped') {
    await finalizeInbox(tx, input.messageId, InboxDisposition.skipped, input.appliedAt);

    return;
  }

  if (input.application === undefined) {
    throw new Error('Application outcome requires a pending application');
  }

  if (input.outcome.kind === 'reject_application') {
    await tx.application.update({
      data: { status: ApplicationStatus.rejected },
      where: { id: input.application.id },
    });
    await tx.invoiceOccupancy.delete({
      where: { invoiceId: input.application.invoiceId },
    });
    await finalizeInbox(
      tx,
      input.messageId,
      input.outcome.disposition === 'rejected_insufficient'
        ? InboxDisposition.rejected_insufficient
        : InboxDisposition.rejected,
      input.appliedAt,
    );

    return;
  }

  const reservation = await tx.reservation.create({
    data: {
      applicationId: input.application.id,
      causeId: input.messageId,
      invoiceAmountMinor: BigInt(input.outcome.invoiceAmount.minor),
      invoiceCurrency: input.outcome.invoiceAmount.currency,
      invoiceId: input.application.invoiceId,
      occurredAt: input.appliedAt,
      outstandingInvoiceMinor: BigInt(input.outcome.invoiceAmount.minor),
      outstandingProgramMinor: BigInt(input.outcome.programAmount.minor),
      programAmountMinor: BigInt(input.outcome.programAmount.minor),
      programCurrency: input.outcome.programAmount.currency,
      programId: input.programId,
      rate: input.outcome.rate,
      status: ReservationStatus.open,
    },
  });

  await tx.application.update({
    data: {
      reservationId: reservation.id,
      status: ApplicationStatus.approved,
    },
    where: { id: input.application.id },
  });

  await tx.invoiceOccupancy.update({
    data: { reservationId: reservation.id },
    where: { invoiceId: input.application.invoiceId },
  });

  await tx.program.update({
    data: {
      availableMinor: input.outcome.availableMinor,
      reservedMinor: input.outcome.reservedMinor,
    },
    where: { id: input.programId },
  });

  await finalizeInbox(tx, input.messageId, InboxDisposition.applied, input.appliedAt);
}

async function writeReleaseOutcome(
  tx: Tx,
  input: {
    readonly appliedAt: Date;
    readonly messageId: string;
    readonly outcome: ReleaseApplyOutcome;
    readonly programId: string;
    readonly release: PendingReleaseForApply | undefined;
  },
): Promise<void> {
  if (input.outcome.kind === 'skipped') {
    await finalizeInbox(tx, input.messageId, InboxDisposition.skipped, input.appliedAt);

    return;
  }

  if (input.release === undefined) {
    throw new Error('Release outcome requires a pending release');
  }

  if (input.outcome.kind === 'reject_release') {
    await tx.release.update({
      data: {
        decidedAt: input.appliedAt,
        pendingReservationId: null,
        status: ApplicationStatus.rejected,
      },
      where: { id: input.release.id },
    });
    await finalizeInbox(
      tx,
      input.messageId,
      input.outcome.disposition === 'skipped' ? InboxDisposition.skipped : InboxDisposition.rejected,
      input.appliedAt,
    );

    return;
  }

  const outstandingInvoice = input.release.reservation.outstandingInvoiceMinor - input.outcome.freedInvoiceMinor;
  const outstandingProgram = input.release.reservation.outstandingProgramMinor - input.outcome.freedProgramMinor;

  await tx.reservation.update({
    data: {
      outstandingInvoiceMinor: outstandingInvoice,
      outstandingProgramMinor: outstandingProgram,
      ...(input.outcome.closesReservation ? { status: ReservationStatus.closed } : {}),
    },
    where: { id: input.release.reservation.id },
  });

  if (input.outcome.closesReservation) {
    await tx.invoiceOccupancy.delete({
      where: { invoiceId: input.release.reservation.invoiceId },
    });
  }

  await tx.release.update({
    data: {
      causeId: input.messageId,
      decidedAt: input.appliedAt,
      freedProgramMinor: input.outcome.freedProgramMinor,
      pendingReservationId: null,
      rate: input.outcome.rate,
      status: ApplicationStatus.approved,
    },
    where: { id: input.release.id },
  });

  await tx.program.update({
    data: {
      availableMinor: input.outcome.availableMinor,
      reservedMinor: input.outcome.reservedMinor,
    },
    where: { id: input.programId },
  });

  await finalizeInbox(tx, input.messageId, InboxDisposition.applied, input.appliedAt);
}
