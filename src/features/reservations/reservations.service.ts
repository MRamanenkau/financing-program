import { Injectable } from '@nestjs/common';

import type { ErrorCodes } from '../../error-handler/constants/error.codes';
import type {
  ApplicationListItem,
  IdempotencyFingerprint,
  IdempotencySnapshotRow,
  RefusalSnapshotBody,
  SubmitApplicationCommand,
  SubmitApplicationResult,
} from './application-result';

import { ErrorCategory } from '../../error-handler/constants/error-category';
import { BaseError } from '../../error-handler/errors/_base.error';
import { AmountNotPositiveError, CurrencyUnsupportedError } from '../../error-handler/errors/money.errors';
import { ProgramNotFoundError } from '../../error-handler/errors/program.errors';
import { IdempotencyKeyReusedError, InvoiceAlreadyReservedError } from '../../error-handler/errors/reservation.errors';
import { type Amount, movementAmount } from '../money/amount';
import { type Currency, isCurrency } from '../money/currencies';
import { ProgramsService } from '../programs/programs.service';
import { isPrismaUniqueConflict, ReservationsRepository } from './reservations.repository';

@Injectable()
export class ReservationsService {
  constructor(
    private readonly reservationsRepository: ReservationsRepository,
    private readonly programsService: ProgramsService,
  ) {}

  async listApplications(userId: string): Promise<readonly ApplicationListItem[]> {
    return this.reservationsRepository.listByUserId(userId);
  }

  async submitApplication(command: SubmitApplicationCommand): Promise<SubmitApplicationResult> {
    if (!isCurrency(command.currency)) {
      throw new CurrencyUnsupportedError(command.currency);
    }

    const currency: Currency = command.currency;
    const fingerprint: IdempotencyFingerprint = {
      amountMinor: command.amountMinor,
      currency,
      invoiceId: command.invoiceId,
      programId: command.programId,
    };

    const existing = await this.reservationsRepository.findIdempotencySnapshot(command.userId, command.idempotencyKey);
    if (existing) {
      return this.replayOrReuse(existing, fingerprint, command.idempotencyKey);
    }

    try {
      await this.programsService.getAvailability(command.programId);
    } catch (err) {
      if (err instanceof ProgramNotFoundError) {
        return this.storeRefusalAndThrow(err, command, fingerprint);
      }
      throw err;
    }

    if (command.amountMinor <= 0) {
      return this.storeRefusalAndThrow(new AmountNotPositiveError(command.amountMinor), command, fingerprint);
    }

    const amount: Amount = movementAmount(command.amountMinor, currency);

    const occupancy = await this.reservationsRepository.findOccupancy(command.invoiceId);
    if (occupancy) {
      return this.storeRefusalAndThrow(new InvoiceAlreadyReservedError(command.invoiceId), command, fingerprint);
    }

    try {
      return await this.reservationsRepository.submitPending({
        amountMinor: amount.minor,
        currency: amount.currency,
        idempotencyKey: command.idempotencyKey,
        invoiceId: command.invoiceId,
        programId: command.programId,
        userId: command.userId,
      });
    } catch (err) {
      if (isPrismaUniqueConflict(err)) {
        return this.resolveAfterConflict(command, fingerprint);
      }
      throw err;
    }
  }

  private fingerprintsMatch(row: IdempotencySnapshotRow, fingerprint: IdempotencyFingerprint): boolean {
    return (
      row.programId === fingerprint.programId &&
      row.invoiceId === fingerprint.invoiceId &&
      Number(row.amountMinor) === fingerprint.amountMinor &&
      row.currency.trim() === fingerprint.currency
    );
  }

  private replayOrReuse(
    row: IdempotencySnapshotRow,
    fingerprint: IdempotencyFingerprint,
    idempotencyKey: string,
  ): SubmitApplicationResult {
    if (!this.fingerprintsMatch(row, fingerprint)) {
      throw new IdempotencyKeyReusedError(idempotencyKey);
    }

    if (row.outcome === 'success') {
      return row.snapshot as SubmitApplicationResult;
    }

    this.throwFromRefusalSnapshot(row.snapshot as RefusalSnapshotBody);
  }

  private async resolveAfterConflict(
    command: SubmitApplicationCommand,
    fingerprint: IdempotencyFingerprint,
  ): Promise<SubmitApplicationResult> {
    const snapshot = await this.reservationsRepository.findIdempotencySnapshot(command.userId, command.idempotencyKey);

    if (snapshot) {
      return this.replayOrReuse(snapshot, fingerprint, command.idempotencyKey);
    }

    return this.storeRefusalAndThrow(new InvoiceAlreadyReservedError(command.invoiceId), command, fingerprint);
  }

  private async storeRefusalAndThrow(
    error: BaseError<unknown>,
    command: SubmitApplicationCommand,
    fingerprint: IdempotencyFingerprint,
  ): Promise<SubmitApplicationResult> {
    const snapshot = toRefusalSnapshot(error);

    try {
      await this.reservationsRepository.storeRefusal({
        amountMinor: fingerprint.amountMinor,
        currency: fingerprint.currency,
        errorCode: error.code,
        idempotencyKey: command.idempotencyKey,
        invoiceId: fingerprint.invoiceId,
        programId: fingerprint.programId,
        snapshot,
        userId: command.userId,
      });
    } catch (err) {
      if (isPrismaUniqueConflict(err)) {
        return this.resolveAfterConflict(command, fingerprint);
      }
      throw err;
    }

    throw error;
  }

  private throwFromRefusalSnapshot(snapshot: RefusalSnapshotBody): never {
    throw new BaseError(
      snapshot.message,
      // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- refusal snapshots persist the code as a string
      snapshot.code as ErrorCodes,
      ErrorCategory.DOMAIN,
      // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- refusal snapshots persist the status as a number
      snapshot.status,
      snapshot.details,
    );
  }
}

function toRefusalSnapshot(error: BaseError<unknown>): RefusalSnapshotBody {
  return {
    code: error.code,
    ...(typeof error.details !== 'undefined' ? { details: error.details } : {}),
    message: error.message,
    status: error.status,
  };
}
