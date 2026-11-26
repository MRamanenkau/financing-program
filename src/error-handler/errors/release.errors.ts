import { HttpStatus } from '@nestjs/common';

import { ErrorCategory } from '../constants/error-category';
import { ErrorCodes } from '../constants/error.codes';
import { BaseError } from './_base.error';

export class CurrencyMismatchError extends BaseError<{
  currency: string;
  invoiceCurrency: string;
}> {
  static code = ErrorCodes.CURRENCY_MISMATCH;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Release currency differs from the reservation invoice currency';
  static status = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor(currency: string, invoiceCurrency: string) {
    super(
      CurrencyMismatchError.message,
      CurrencyMismatchError.code,
      CurrencyMismatchError.domain,
      CurrencyMismatchError.status,
      { currency, invoiceCurrency },
    );
  }
}

export class HoldAlreadyClosedError extends BaseError<{ reservationId: string }> {
  static code = ErrorCodes.HOLD_ALREADY_CLOSED;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Reservation is already closed';
  static status = HttpStatus.CONFLICT;

  constructor(reservationId: string) {
    super(
      HoldAlreadyClosedError.message,
      HoldAlreadyClosedError.code,
      HoldAlreadyClosedError.domain,
      HoldAlreadyClosedError.status,
      { reservationId },
    );
  }
}

export class PartialCancellationError extends BaseError<{
  amountMinor: number;
  outstandingInvoiceMinor: number;
}> {
  static code = ErrorCodes.PARTIAL_CANCELLATION;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Cancellation must equal the outstanding invoice amount';
  static status = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor(amountMinor: number, outstandingInvoiceMinor: number) {
    super(
      PartialCancellationError.message,
      PartialCancellationError.code,
      PartialCancellationError.domain,
      PartialCancellationError.status,
      { amountMinor, outstandingInvoiceMinor },
    );
  }
}

export class ReleaseExceedsOutstandingError extends BaseError<{
  amountMinor: number;
  outstandingInvoiceMinor: number;
}> {
  static code = ErrorCodes.RELEASE_EXCEEDS_OUTSTANDING;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Release amount exceeds the outstanding invoice balance';
  static status = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor(amountMinor: number, outstandingInvoiceMinor: number) {
    super(
      ReleaseExceedsOutstandingError.message,
      ReleaseExceedsOutstandingError.code,
      ReleaseExceedsOutstandingError.domain,
      ReleaseExceedsOutstandingError.status,
      { amountMinor, outstandingInvoiceMinor },
    );
  }
}

export class ReleasePendingError extends BaseError<{ reservationId: string }> {
  static code = ErrorCodes.RELEASE_PENDING;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Another release is still pending for this reservation';
  static status = HttpStatus.CONFLICT;

  constructor(reservationId: string) {
    super(
      ReleasePendingError.message,
      ReleasePendingError.code,
      ReleasePendingError.domain,
      ReleasePendingError.status,
      { reservationId },
    );
  }
}

export class RepaymentConflictError extends BaseError<{ repaymentId: string }> {
  static code = ErrorCodes.REPAYMENT_CONFLICT;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Repayment id was reused with a different request body';
  static status = HttpStatus.CONFLICT;

  constructor(repaymentId: string) {
    super(
      RepaymentConflictError.message,
      RepaymentConflictError.code,
      RepaymentConflictError.domain,
      RepaymentConflictError.status,
      { repaymentId },
    );
  }
}

export class ReservationNotFoundError extends BaseError<{ reservationId: string }> {
  static code = ErrorCodes.RESERVATION_NOT_FOUND;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Reservation not found';
  static status = HttpStatus.NOT_FOUND;

  constructor(reservationId: string) {
    super(
      ReservationNotFoundError.message,
      ReservationNotFoundError.code,
      ReservationNotFoundError.domain,
      ReservationNotFoundError.status,
      { reservationId },
    );
  }
}
