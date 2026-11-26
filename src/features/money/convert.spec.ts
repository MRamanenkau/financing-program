import { FxRateUnsupportedError } from '../../error-handler/errors/fx-rate.errors';
import { limitAmount, movementAmount } from './amount';
import { convert, finalReleaseProgramAmount, halfEven, RateNotPermittedError, RateRequiredError } from './convert';
import { AMOUNT_MAX_MINOR } from './currencies';
import { lookupRate } from './fx-rate';

describe('convert', () => {
  describe('negative cases', () => {
    it('refuses a rate on a same-currency conversion', () => {
      const source = movementAmount(100, 'USD');
      const rate = lookupRate('EUR', 'USD', 'EUR/USD:1.08');

      expect(() => convert(source, 'USD', rate)).toThrow(RateNotPermittedError);
    });

    it('requires a rate for a cross-currency conversion', () => {
      const source = movementAmount(100, 'EUR');

      expect(() => convert(source, 'USD', null)).toThrow(RateRequiredError);
    });

    it('throws FX_RATE_UNSUPPORTED when the rounded product exceeds the magnitude ceiling', () => {
      const source = limitAmount(AMOUNT_MAX_MINOR, 'EUR');
      const rate = lookupRate('EUR', 'USD', 'EUR/USD:2');

      expect(() => convert(source, 'USD', rate)).toThrow(FxRateUnsupportedError);
    });
  });

  describe('positive cases', () => {
    it('rounds half-even ties to the even neighbor', () => {
      expect(halfEven(15n, 1)).toBe(2n);
      expect(halfEven(25n, 1)).toBe(2n);
      expect(halfEven(35n, 1)).toBe(4n);
      expect(halfEven(2160000000n, 2)).toBe(21600000n);
    });

    it('multiplies when the exponent is negative and returns numer when zero', () => {
      expect(halfEven(7n, 0)).toBe(7n);
      expect(halfEven(7n, -2)).toBe(700n);
    });

    it('holds FR-28 EUR to USD at 1.08', () => {
      const invoice = movementAmount(20_000_000, 'EUR');
      const rate = lookupRate('EUR', 'USD', 'EUR/USD:1.08');

      expect(convert(invoice, 'USD', rate)).toEqual({ currency: 'USD', minor: 21_600_000 });
    });

    it('converts a JPY invoice with exponent 0', () => {
      const invoice = movementAmount(10_000, 'JPY');
      const rate = lookupRate('JPY', 'USD', 'JPY/USD:0.0067');

      // halfEven(10000 * 67, 0 + 4 - 2) = halfEven(670000, 2) = 6700
      expect(convert(invoice, 'USD', rate)).toEqual({ currency: 'USD', minor: 6700 });
    });

    it('returns the source amount for the same currency without reading FX_RATES', () => {
      const source = movementAmount(50, 'USD');

      expect(convert(source, 'USD', null)).toEqual(source);
    });

    it('returns a zero product so apply can reject it later', () => {
      const invoice = movementAmount(1, 'JPY');
      const rate = lookupRate('JPY', 'USD', 'JPY/USD:0.00001');

      // halfEven(1 * 1, 0 + 5 - 2) = halfEven(1, 3) = 0
      expect(convert(invoice, 'USD', rate)).toEqual({ currency: 'USD', minor: 0 });
    });

    it('returns the outstanding program balance without converting again', () => {
      const outstanding = movementAmount(1_234, 'USD');

      expect(finalReleaseProgramAmount(outstanding)).toEqual(outstanding);
    });
  });
});
