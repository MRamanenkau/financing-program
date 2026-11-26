import {
  FxRateMissingError,
  FxRateNotPositiveError,
  FxRateUnsupportedError,
} from '../../error-handler/errors/fx-rate.errors';
import { type Currency, isCurrency } from './currencies';

const MAX_RATE_SCALE = 10;
const MAX_RATE_COEFFICIENT = 9_223_372_036_854_775_807n; // 2^63 - 1

export type FxRate = {
  readonly base: Currency;
  readonly coefficient: bigint;
  readonly counter: Currency;
  readonly scale: number;
  readonly token: string;
};

type ParsedEntry = {
  readonly base: Currency;
  readonly counter: Currency;
  readonly token: string;
};

const RATE_TOKEN = /^-?\d+(?:\.\d+)?$/;

export function lookupRate(
  invoiceCurrency: Currency,
  programCurrency: Currency,
  source: string | undefined,
): FxRate | null {
  if (invoiceCurrency === programCurrency) {
    return null;
  }

  const matches = parseFxRates(source).filter(
    (entry) => entry.base === invoiceCurrency && entry.counter === programCurrency,
  );

  if (matches.length === 0) {
    throw new FxRateMissingError(invoiceCurrency, programCurrency);
  }

  if (matches.length > 1) {
    throw new FxRateUnsupportedError(invoiceCurrency, programCurrency, 'duplicate pair');
  }

  const match = matches[0];
  const rational = normalizeRational(match.token);

  if (rational.coefficient <= 0n) {
    throw new FxRateNotPositiveError(invoiceCurrency, programCurrency, match.token);
  }

  if (rational.scale > MAX_RATE_SCALE) {
    throw new FxRateUnsupportedError(invoiceCurrency, programCurrency, 'scale above 10');
  }

  if (rational.coefficient > MAX_RATE_COEFFICIENT) {
    throw new FxRateUnsupportedError(invoiceCurrency, programCurrency, 'coefficient out of range');
  }

  return {
    base: match.base,
    coefficient: rational.coefficient,
    counter: match.counter,
    scale: rational.scale,
    token: match.token,
  };
}

export function parseFxRates(source: string | undefined): ParsedEntry[] {
  if (source === undefined || source.length === 0) {
    return [];
  }

  const usable: ParsedEntry[] = [];

  for (const raw of source.split(',')) {
    const entry = raw.trim();

    if (entry.length === 0) {
      continue;
    }

    const parsed = parseUsableEntry(entry);

    if (parsed !== undefined) {
      usable.push(parsed);
    }
  }

  return usable;
}

function normalizeRational(token: string): { coefficient: bigint; scale: number } {
  const negative = token.startsWith('-');
  const digits = negative ? token.slice(1) : token;
  const [whole, fraction = ''] = digits.split('.');
  let coefficient = BigInt(`${whole}${fraction}`);
  let scale = fraction.length;

  while (scale > 0 && coefficient % 10n === 0n) {
    coefficient /= 10n;
    scale -= 1;
  }

  if (negative) {
    coefficient = -coefficient;
  }

  return { coefficient, scale };
}

function parseUsableEntry(entry: string): ParsedEntry | undefined {
  const slash = entry.indexOf('/');
  const colon = entry.indexOf(':', slash + 1);

  if (slash < 0 || colon < 0) {
    return undefined;
  }

  const baseRaw = entry.slice(0, slash).trim();
  const counterRaw = entry.slice(slash + 1, colon).trim();
  const token = entry.slice(colon + 1).trim();

  if (!isCurrency(baseRaw) || !isCurrency(counterRaw) || baseRaw === counterRaw) {
    return undefined;
  }

  if (!RATE_TOKEN.test(token)) {
    return undefined;
  }

  return { base: baseRaw, counter: counterRaw, token };
}
