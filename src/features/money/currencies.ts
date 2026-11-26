export const CURRENCIES = ['EUR', 'JPY', 'KWD', 'USD'] as const;

export type Currency = (typeof CURRENCIES)[number];

export const CURRENCY_EXPONENTS: Readonly<Record<Currency, number>> = {
  EUR: 2,
  JPY: 0,
  KWD: 3,
  USD: 2,
};

export const AMOUNT_MAX_MINOR = 9_007_199_254_740_991;

export function isCurrency(value: string): value is Currency {
  return (CURRENCIES as readonly string[]).includes(value);
}
