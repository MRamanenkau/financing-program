import type { FxRate } from './fx-rate';

import { FxRateUnsupportedError } from '../../error-handler/errors/fx-rate.errors';
import { type Amount, limitAmount } from './amount';
import { AMOUNT_MAX_MINOR, type Currency, CURRENCY_EXPONENTS } from './currencies';

export class RateNotPermittedError extends Error {
  constructor() {
    super('Same-currency conversion must not receive a rate');
    this.name = 'RateNotPermittedError';
  }
}

export class RateRequiredError extends Error {
  constructor() {
    super('Cross-currency conversion requires a rate');
    this.name = 'RateRequiredError';
  }
}

export function convert(source: Amount, destination: Currency, rate: FxRate | null): Amount {
  if (source.currency === destination) {
    if (rate !== null) {
      throw new RateNotPermittedError();
    }

    return { currency: destination, minor: source.minor };
  }

  if (rate === null) {
    throw new RateRequiredError();
  }

  if (rate.coefficient <= 0n) {
    throw new FxRateUnsupportedError(rate.base, rate.counter, 'rate not positive');
  }

  const sourceExponent = CURRENCY_EXPONENTS[source.currency];
  const destinationExponent = CURRENCY_EXPONENTS[destination];
  const exp = sourceExponent + rate.scale - destinationExponent;
  const product = halfEven(BigInt(source.minor) * rate.coefficient, exp);
  const minor = toSafeMinor(product, rate.base, rate.counter);

  // Zero is allowed so specification 09 can reject it at apply time.
  return limitAmount(minor, destination);
}

export function finalReleaseProgramAmount(outstanding: Amount): Amount {
  return outstanding;
}

export function halfEven(numer: bigint, exp: number): bigint {
  if (exp === 0) {
    return numer;
  }

  if (exp < 0) {
    return numer * 10n ** BigInt(-exp);
  }

  const divisor = 10n ** BigInt(exp);
  const quotient = numer / divisor;
  const remainder = numer % divisor;
  const half = divisor / 2n;

  if (remainder < half) {
    return quotient;
  }

  if (remainder > half) {
    return quotient + 1n;
  }

  // Exactly half: even neighbor of the truncated quotient.
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

function toSafeMinor(value: bigint, base: Currency, counter: Currency): number {
  if (value < 0n || value > BigInt(AMOUNT_MAX_MINOR)) {
    throw new FxRateUnsupportedError(base, counter, 'rounded product outside amount magnitude');
  }

  return Number(value);
}
