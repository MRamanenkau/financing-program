import { HttpStatus } from '@nestjs/common';

import { ErrorCategory } from '../constants/error-category';
import { ErrorCodes } from '../constants/error.codes';
import { BaseError } from './_base.error';

export class IdempotencyKeyReusedError extends BaseError<{ idempotencyKey: string }> {
  static code = ErrorCodes.IDEMPOTENCY_KEY_REUSED;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Idempotency key was reused with a different request body';
  static status = HttpStatus.CONFLICT;

  constructor(idempotencyKey: string) {
    super(
      IdempotencyKeyReusedError.message,
      IdempotencyKeyReusedError.code,
      IdempotencyKeyReusedError.domain,
      IdempotencyKeyReusedError.status,
      { idempotencyKey },
    );
  }
}

export class InvoiceAlreadyReservedError extends BaseError<{ invoiceId: string }> {
  static code = ErrorCodes.INVOICE_ALREADY_RESERVED;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Invoice already has a pending application or open reservation';
  static status = HttpStatus.CONFLICT;

  constructor(invoiceId: string) {
    super(
      InvoiceAlreadyReservedError.message,
      InvoiceAlreadyReservedError.code,
      InvoiceAlreadyReservedError.domain,
      InvoiceAlreadyReservedError.status,
      { invoiceId },
    );
  }
}
