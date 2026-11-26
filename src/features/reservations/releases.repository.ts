import { Injectable } from '@nestjs/common';

import type {
  RefusalSnapshotBody,
  ReleaseIntent,
  RepaymentSnapshotRow,
  ReservationForRelease,
  SubmitPendingReleaseOutcome,
  SubmitReleaseResult,
} from './release-result';

import { ApplicationStatus, AttemptOutcome, LetterKind, Prisma } from '../../../database-manager/generated/client';
import { PrismaService } from '../../modules/prisma/prisma.service';
import { movementAmount } from '../money/amount';
import { isPrismaUniqueConflict } from './reservations.repository';

export type StoreReleaseRefusalInput = {
  readonly amountMinor: number;
  readonly currency: string;
  readonly errorCode: string;
  readonly intent: ReleaseIntent;
  readonly repaymentId: string;
  readonly reservationId: string;
  readonly snapshot: RefusalSnapshotBody;
};

export type SubmitPendingReleaseInput = {
  readonly amountMinor: number;
  readonly currency: string;
  readonly intent: ReleaseIntent;
  readonly invoiceId: string;
  readonly programId: string;
  readonly repaymentId: string;
  readonly reservationId: string;
  readonly userId: string;
};

type Tx = Prisma.TransactionClient;

const readCommitted = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
} as const;

@Injectable()
export class ReleasesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findRepaymentSnapshot(repaymentId: string): Promise<RepaymentSnapshotRow | undefined> {
    const row = await this.prisma.repaymentAttempt.findUnique({
      select: {
        amountMinor: true,
        currency: true,
        errorCode: true,
        intent: true,
        outcome: true,
        releaseId: true,
        repaymentId: true,
        reservationId: true,
        snapshot: true,
      },
      where: { repaymentId },
    });

    return row ?? undefined;
  }

  async findReservation(reservationId: string): Promise<ReservationForRelease | undefined> {
    const row = await this.prisma.reservation.findUnique({
      select: {
        id: true,
        invoiceCurrency: true,
        invoiceId: true,
        outstandingInvoiceMinor: true,
        programId: true,
        status: true,
      },
      where: { id: reservationId },
    });

    return row ?? undefined;
  }

  async hasPendingRelease(reservationId: string): Promise<boolean> {
    const row = await this.prisma.release.findUnique({
      select: { id: true },
      where: { pendingReservationId: reservationId },
    });

    return row !== null;
  }

  async storeRefusal(input: StoreReleaseRefusalInput): Promise<void> {
    await this.prisma.repaymentAttempt.create({
      data: {
        amountMinor: BigInt(input.amountMinor),
        currency: input.currency,
        errorCode: input.errorCode,
        intent: input.intent,
        outcome: AttemptOutcome.refusal,
        releaseId: null,
        repaymentId: input.repaymentId,
        reservationId: input.reservationId,
        snapshot: input.snapshot as Prisma.InputJsonValue,
      },
    });
  }

  async submitPending(input: SubmitPendingReleaseInput): Promise<SubmitPendingReleaseOutcome> {
    const occurredAt = new Date();
    const amount = movementAmount(input.amountMinor, input.currency);

    return this.prisma.$transaction(async (tx) => {
      const locked = await lockReservation(tx, input.reservationId);

      if (locked === undefined) {
        return { kind: 'reservation_missing' };
      }

      const pending = await tx.release.findUnique({
        select: { id: true },
        where: { pendingReservationId: input.reservationId },
      });

      if (pending !== null) {
        return { kind: 'release_pending' };
      }

      const created = await tx.release.create({
        data: {
          amountMinor: BigInt(input.amountMinor),
          intent: input.intent,
          invoiceCurrency: input.currency,
          occurredAt,
          pendingReservationId: input.reservationId,
          repaymentId: input.repaymentId,
          reservationId: input.reservationId,
          status: ApplicationStatus.pending_for_approval,
          userId: input.userId,
        },
      });

      await tx.outboxLetter.create({
        data: {
          applicationId: null,
          causeId: input.repaymentId,
          invoiceAmountMinor: BigInt(input.amountMinor),
          invoiceCurrency: input.currency,
          invoiceId: input.invoiceId,
          kind: LetterKind.release,
          occurredAt,
          programId: input.programId,
          publishedAt: null,
          releaseId: created.id,
          reservationId: input.reservationId,
          userId: input.userId,
        },
      });

      const successBody: SubmitReleaseResult = {
        amount,
        intent: input.intent,
        invoiceId: input.invoiceId,
        programId: input.programId,
        releaseId: created.id,
        repaymentId: input.repaymentId,
        reservationId: input.reservationId,
        status: 'pending_for_approval',
      };

      await tx.repaymentAttempt.create({
        data: {
          amountMinor: BigInt(input.amountMinor),
          currency: input.currency,
          errorCode: null,
          intent: input.intent,
          outcome: AttemptOutcome.success,
          releaseId: created.id,
          repaymentId: input.repaymentId,
          reservationId: input.reservationId,
          snapshot: successBody,
        },
      });

      return { kind: 'success', result: successBody };
    }, readCommitted);
  }
}

async function lockReservation(tx: Tx, reservationId: string): Promise<undefined | { id: string }> {
  const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT "id" FROM "Reservation" WHERE "id" = ${reservationId}::uuid FOR UPDATE
  `);

  return rows[0];
}

export { isPrismaUniqueConflict };
