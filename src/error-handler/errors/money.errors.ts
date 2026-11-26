import { HttpStatus } from '@nestjs/common';

import { ErrorCategory } from '../constants/error-category';
import { ErrorCodes } from '../constants/error.codes';
import { BaseError } from './_base.error';

export class AmountNotPositiveError extends BaseError<{ minor: number }> {
  static code = ErrorCodes.AMOUNT_NOT_POSITIVE;
  static domain = ErrorCategory.VALIDATION;
  static message = 'Amount must be greater than zero';
  static status = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor(minor: number) {
    super(
      AmountNotPositiveError.message,
      AmountNotPositiveError.code,
      AmountNotPositiveError.domain,
      AmountNotPositiveError.status,
      { minor },
    );
  }
}

export class CurrencyUnsupportedError extends BaseError<{ currency: string }> {
  static code = ErrorCodes.CURRENCY_UNSUPPORTED;
  static domain = ErrorCategory.VALIDATION;
  static message = 'Currency is not supported';
  static status = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor(currency: string) {
    super(
      CurrencyUnsupportedError.message,
      CurrencyUnsupportedError.code,
      CurrencyUnsupportedError.domain,
      CurrencyUnsupportedError.status,
      { currency },
    );
  }
}
