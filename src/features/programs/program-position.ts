import type { Currency } from '../money/currencies';

import { type Amount, limitAmount, subtract } from '../money/amount';

export type ProgramPosition = {
  readonly available: Amount;
  readonly currency: Currency;
  readonly limit: Amount;
  readonly programId: string;
  readonly reserved: Amount;
};

export type ProgramPositionRow = {
  readonly availableMinor: bigint;
  readonly currency: string;
  readonly id: string;
  readonly limitMinor: bigint;
  readonly reservedMinor: bigint;
};

export function deriveAvailable(limit: Amount, reserved: Amount): Amount {
  return subtract(limit, reserved);
}

export function toProgramPosition(row: ProgramPositionRow): ProgramPosition {
  const currencyCode = row.currency.trim();
  const limit = limitAmount(Number(row.limitMinor), currencyCode);

  return {
    available: limitAmount(Number(row.availableMinor), currencyCode),
    currency: limit.currency,
    limit,
    programId: row.id,
    reserved: limitAmount(Number(row.reservedMinor), currencyCode),
  };
}
