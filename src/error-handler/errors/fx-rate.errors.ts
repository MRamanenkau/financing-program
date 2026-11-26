import { ErrorCodes } from '../constants/error.codes';

export class FxRateMissingError extends Error {
  readonly code = ErrorCodes.FX_RATE_MISSING;

  constructor(
    readonly base: string,
    readonly counter: string,
  ) {
    super(`FX rate missing for ${base}/${counter}`);
    this.name = 'FxRateMissingError';
  }
}

export class FxRateNotPositiveError extends Error {
  readonly code = ErrorCodes.FX_RATE_NOT_POSITIVE;

  constructor(
    readonly base: string,
    readonly counter: string,
    readonly token: string,
  ) {
    super(`FX rate is not positive for ${base}/${counter}: ${token}`);
    this.name = 'FxRateNotPositiveError';
  }
}

export class FxRateUnsupportedError extends Error {
  readonly code = ErrorCodes.FX_RATE_UNSUPPORTED;

  constructor(
    readonly base: string,
    readonly counter: string,
    readonly reason: string,
  ) {
    super(`FX rate unsupported for ${base}/${counter}: ${reason}`);
    this.name = 'FxRateUnsupportedError';
  }
}
