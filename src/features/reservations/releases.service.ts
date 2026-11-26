import { Injectable } from '@nestjs/common';

import type { ErrorCodes } from '../../error-handler/constants/error.codes';
import type {
  RefusalSnapshotBody,
  ReleaseIntent,
  RepaymentFingerprint,
  RepaymentSnapshotRow,
  SubmitReleaseCommand,
  SubmitReleaseResult,
} from './release-result';

import { ErrorCategory } from '../../error-handler/constants/error-category';
import { BaseError } from '../../error-handler/errors/_base.error';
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
import { type Currency, isCurrency } from '../money/currencies';
import { isPrismaUniqueConflict, ReleasesRepository } from './releases.repository';

@Injectable()
export class ReleasesService {
  constructor(private readonly releasesRepository: ReleasesRepository) {}

  async submitRelease(command: SubmitReleaseCommand): Promise<SubmitReleaseResult> {
    if (!isCurrency(command.currency)) {
      throw new CurrencyUnsupportedError(command.currency);
    }

    const currency: Currency = command.currency;
    const fingerprint: RepaymentFingerprint = {
      amountMinor: command.amountMinor,
      currency,
      intent: command.intent,
      reservationId: command.reservationId,
    };

    const existing = await this.releasesRepository.findRepaymentSnapshot(command.repaymentId);
    if (existing) {
      return this.replayOrConflict(existing, fingerprint, command.repaymentId);
    }

    const reservation = await this.releasesRepository.findReservation(command.reservationId);
    if (!reservation) {
      throw new ReservationNotFoundError(command.reservationId);
    }

    const invoiceCurrency = reservation.invoiceCurrency.trim();
    if (currency !== invoiceCurrency) {
      return this.storeRefusalAndThrow(new CurrencyMismatchError(currency, invoiceCurrency), command, fingerprint);
    }

    if (reservation.status === 'closed') {
      return this.storeRefusalAndThrow(new HoldAlreadyClosedError(command.reservationId), command, fingerprint);
    }

    if (await this.releasesRepository.hasPendingRelease(command.reservationId)) {
      return this.storeRefusalAndThrow(new ReleasePendingError(command.reservationId), command, fingerprint);
    }

    const outstanding = Number(reservation.outstandingInvoiceMinor);
    if (command.amountMinor > outstanding) {
      return this.storeRefusalAndThrow(
        new ReleaseExceedsOutstandingError(command.amountMinor, outstanding),
        command,
        fingerprint,
      );
    }

    if (command.amountMinor <= 0) {
      return this.storeRefusalAndThrow(new AmountNotPositiveError(command.amountMinor), command, fingerprint);
    }

    if (command.intent === 'cancellation' && command.amountMinor < outstanding) {
      return this.storeRefusalAndThrow(
        new PartialCancellationError(command.amountMinor, outstanding),
        command,
        fingerprint,
      );
    }

    try {
      const outcome = await this.releasesRepository.submitPending({
        amountMinor: command.amountMinor,
        currency,
        intent: command.intent,
        invoiceId: reservation.invoiceId,
        programId: reservation.programId,
        repaymentId: command.repaymentId,
        reservationId: command.reservationId,
        userId: command.userId,
      });

      if (outcome.kind === 'reservation_missing') {
        throw new ReservationNotFoundError(command.reservationId);
      }

      if (outcome.kind === 'release_pending') {
        return this.storeRefusalAndThrow(new ReleasePendingError(command.reservationId), command, fingerprint);
      }

      return outcome.result;
    } catch (err) {
      if (isPrismaUniqueConflict(err)) {
        return this.resolveAfterConflict(command, fingerprint);
      }
      throw err;
    }
  }

  private fingerprintsMatch(row: RepaymentSnapshotRow, fingerprint: RepaymentFingerprint): boolean {
    return (
      row.reservationId === fingerprint.reservationId &&
      row.intent === fingerprint.intent &&
      Number(row.amountMinor) === fingerprint.amountMinor &&
      row.currency.trim() === fingerprint.currency
    );
  }

  private replayOrConflict(
    row: RepaymentSnapshotRow,
    fingerprint: RepaymentFingerprint,
    repaymentId: string,
  ): SubmitReleaseResult {
    if (!this.fingerprintsMatch(row, fingerprint)) {
      throw new RepaymentConflictError(repaymentId);
    }

    if (row.outcome === 'success') {
      return row.snapshot as SubmitReleaseResult;
    }

    this.throwFromRefusalSnapshot(row.snapshot as RefusalSnapshotBody);
  }

  private async resolveAfterConflict(
    command: SubmitReleaseCommand,
    fingerprint: RepaymentFingerprint,
  ): Promise<SubmitReleaseResult> {
    const snapshot = await this.releasesRepository.findRepaymentSnapshot(command.repaymentId);

    if (snapshot) {
      return this.replayOrConflict(snapshot, fingerprint, command.repaymentId);
    }

    return this.storeRefusalAndThrow(new ReleasePendingError(command.reservationId), command, fingerprint);
  }

  private async storeRefusalAndThrow(
    error: BaseError<unknown>,
    command: SubmitReleaseCommand,
    fingerprint: RepaymentFingerprint,
  ): Promise<SubmitReleaseResult> {
    const snapshot = toRefusalSnapshot(error);

    try {
      await this.releasesRepository.storeRefusal({
        amountMinor: fingerprint.amountMinor,
        currency: fingerprint.currency,
        errorCode: error.code,
        intent: fingerprint.intent,
        repaymentId: command.repaymentId,
        reservationId: fingerprint.reservationId,
        snapshot,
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

export type { ReleaseIntent };
