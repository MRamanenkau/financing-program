import { Injectable } from '@nestjs/common';

import type {
  ApplicationListItem,
  IdempotencyFingerprint,
  IdempotencySnapshotRow,
  RefusalSnapshotBody,
  SubmitApplicationResult,
} from './application-result';

import { ApplicationStatus, AttemptOutcome, LetterKind, Prisma } from '../../../database-manager/generated/client';
import { PrismaService } from '../../modules/prisma/prisma.service';
import { limitAmount } from '../money/amount';

export type StoreRefusalInput = IdempotencyFingerprint & {
  readonly errorCode: string;
  readonly idempotencyKey: string;
  readonly snapshot: RefusalSnapshotBody;
  readonly userId: string;
};

export type SubmitPendingInput = IdempotencyFingerprint & {
  readonly idempotencyKey: string;
  readonly userId: string;
};

@Injectable()
export class ReservationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findIdempotencySnapshot(userId: string, idempotencyKey: string): Promise<IdempotencySnapshotRow | undefined> {
    const row = await this.prisma.applicationIdempotency.findUnique({
      select: {
        amountMinor: true,
        applicationId: true,
        currency: true,
        errorCode: true,
        idempotencyKey: true,
        invoiceId: true,
        outcome: true,
        programId: true,
        snapshot: true,
        userId: true,
      },
      where: {
        // eslint-disable-next-line camelcase -- Prisma compound unique
        userId_idempotencyKey: { idempotencyKey, userId },
      },
    });

    return row ?? undefined;
  }

  async findOccupancy(invoiceId: string): Promise<undefined | { invoiceId: string }> {
    const row = await this.prisma.invoiceOccupancy.findUnique({
      select: { invoiceId: true },
      where: { invoiceId },
    });

    return row ?? undefined;
  }

  async listByUserId(userId: string): Promise<readonly ApplicationListItem[]> {
    const rows = await this.prisma.application.findMany({
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      select: {
        amountMinor: true,
        id: true,
        invoiceCurrency: true,
        invoiceId: true,
        programId: true,
        reservationId: true,
        status: true,
      },
      where: { userId },
    });

    return rows.map((row) => {
      const amount = limitAmount(Number(row.amountMinor), row.invoiceCurrency.trim());

      return {
        amount,
        applicationId: row.id,
        invoiceId: row.invoiceId,
        programId: row.programId,
        reservationId: row.reservationId,
        status: row.status,
      };
    });
  }

  async storeRefusal(input: StoreRefusalInput): Promise<void> {
    await this.prisma.applicationIdempotency.create({
      data: {
        amountMinor: BigInt(input.amountMinor),
        currency: input.currency,
        errorCode: input.errorCode,
        idempotencyKey: input.idempotencyKey,
        invoiceId: input.invoiceId,
        outcome: AttemptOutcome.refusal,
        programId: input.programId,
        snapshot: input.snapshot as Prisma.InputJsonValue,
        userId: input.userId,
      },
    });
  }

  async submitPending(input: SubmitPendingInput): Promise<SubmitApplicationResult> {
    const occurredAt = new Date();
    const amount = limitAmount(input.amountMinor, input.currency);

    return await this.prisma.$transaction(
      async (tx) => {
        const created = await tx.application.create({
          data: {
            amountMinor: BigInt(input.amountMinor),
            invoiceCurrency: input.currency,
            invoiceId: input.invoiceId,
            occurredAt,
            programId: input.programId,
            status: ApplicationStatus.pending_for_approval,
            userId: input.userId,
          },
        });

        await tx.invoiceOccupancy.create({
          data: {
            applicationId: created.id,
            invoiceId: input.invoiceId,
            programId: input.programId,
            reservationId: null,
          },
        });

        await tx.outboxLetter.create({
          data: {
            applicationId: created.id,
            causeId: input.idempotencyKey,
            invoiceAmountMinor: BigInt(input.amountMinor),
            invoiceCurrency: input.currency,
            invoiceId: input.invoiceId,
            kind: LetterKind.application,
            occurredAt,
            programId: input.programId,
            publishedAt: null,
            releaseId: null,
            reservationId: null,
            userId: input.userId,
          },
        });

        const successBody: SubmitApplicationResult = {
          amount,
          applicationId: created.id,
          invoiceId: input.invoiceId,
          programId: input.programId,
          status: 'pending_for_approval',
        };

        await tx.applicationIdempotency.create({
          data: {
            amountMinor: BigInt(input.amountMinor),
            applicationId: created.id,
            currency: input.currency,
            errorCode: null,
            idempotencyKey: input.idempotencyKey,
            invoiceId: input.invoiceId,
            outcome: AttemptOutcome.success,
            programId: input.programId,
            snapshot: successBody,
            userId: input.userId,
          },
        });

        return successBody;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}

export function isPrismaUniqueConflict(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}
