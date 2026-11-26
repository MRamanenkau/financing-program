import { AmountNotPositiveError, CurrencyUnsupportedError } from '../../error-handler/errors/money.errors';
import { AMOUNT_MAX_MINOR, type Currency, isCurrency } from './currencies';

export type Amount = {
  readonly currency: Currency;
  readonly minor: number;
};

export type AmountComparison = 'equal' | 'greater' | 'less';

export class AmountMagnitudeError extends Error {
  constructor(readonly minor: number) {
    super(`Amount exceeds maximum minor units of ${AMOUNT_MAX_MINOR}`);
    this.name = 'AmountMagnitudeError';
  }
}

export class AmountNotIntegerError extends Error {
  constructor(readonly value: unknown) {
    super('Amount must be an integer number of minor units');
    this.name = 'AmountNotIntegerError';
  }
}

export class AmountUnderflowError extends Error {
  constructor() {
    super('Subtrahend is greater than minuend');
    this.name = 'AmountUnderflowError';
  }
}

export class MixedCurrencyError extends Error {
  constructor(
    readonly left: Currency,
    readonly right: Currency,
  ) {
    super(`Amounts require the same currency: ${left} and ${right}`);
    this.name = 'MixedCurrencyError';
  }
}

export function add(left: Amount, right: Amount): Amount {
  const currency = requireSameCurrency(left, right);
  const sum = BigInt(left.minor) + BigInt(right.minor);

  if (sum > BigInt(AMOUNT_MAX_MINOR)) {
    throw new AmountMagnitudeError(AMOUNT_MAX_MINOR + 1);
  }

  return { currency, minor: Number(sum) };
}

export function compare(left: Amount, right: Amount): AmountComparison {
  requireSameCurrency(left, right);

  if (left.minor < right.minor) {
    return 'less';
  }

  if (left.minor > right.minor) {
    return 'greater';
  }

  return 'equal';
}

export function limitAmount(minor: unknown, currency: string): Amount {
  const integerMinor = requireIntegerMinor(minor);
  const code = requireCurrency(currency);

  if (integerMinor < 0) {
    throw new AmountNotPositiveError(integerMinor);
  }

  return { currency: code, minor: requireMagnitude(integerMinor) };
}

export function movementAmount(minor: unknown, currency: string): Amount {
  const integerMinor = requireIntegerMinor(minor);
  const code = requireCurrency(currency);

  if (integerMinor <= 0) {
    throw new AmountNotPositiveError(integerMinor);
  }

  return { currency: code, minor: requireMagnitude(integerMinor) };
}

export function subtract(minuend: Amount, subtrahend: Amount): Amount {
  const currency = requireSameCurrency(minuend, subtrahend);

  if (subtrahend.minor > minuend.minor) {
    throw new AmountUnderflowError();
  }

  return { currency, minor: minuend.minor - subtrahend.minor };
}

function requireCurrency(currency: string): Currency {
  if (!isCurrency(currency)) {
    throw new CurrencyUnsupportedError(currency);
  }

  return currency;
}

function requireIntegerMinor(minor: unknown): number {
  if (typeof minor !== 'number' || !Number.isInteger(minor) || !Number.isSafeInteger(minor)) {
    throw new AmountNotIntegerError(minor);
  }

  return minor;
}

function requireMagnitude(minor: number): number {
  if (minor > AMOUNT_MAX_MINOR) {
    throw new AmountMagnitudeError(minor);
  }

  return minor;
}

function requireSameCurrency(left: Amount, right: Amount): Currency {
  if (left.currency !== right.currency) {
    throw new MixedCurrencyError(left.currency, right.currency);
  }

  return left.currency;
}
