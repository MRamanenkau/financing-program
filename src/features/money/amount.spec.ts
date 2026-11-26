import { AmountNotPositiveError, CurrencyUnsupportedError } from '../../error-handler/errors/money.errors';
import {
  add,
  AmountMagnitudeError,
  AmountNotIntegerError,
  AmountUnderflowError,
  compare,
  limitAmount,
  MixedCurrencyError,
  movementAmount,
  subtract,
} from './amount';
import { AMOUNT_MAX_MINOR } from './currencies';

describe('amount', () => {
  describe('negative cases', () => {
    it('rejects a non-integer movement amount', () => {
      expect(() => movementAmount(1.5, 'EUR')).toThrow(AmountNotIntegerError);
      expect(() => movementAmount('100', 'EUR')).toThrow(AmountNotIntegerError);
      expect(() => movementAmount(Number.NaN, 'EUR')).toThrow(AmountNotIntegerError);
    });

    it('rejects a zero or negative movement amount', () => {
      expect(() => movementAmount(0, 'EUR')).toThrow(AmountNotPositiveError);
      expect(() => movementAmount(-1, 'EUR')).toThrow(AmountNotPositiveError);
    });

    it('rejects a currency outside the closed set', () => {
      expect(() => movementAmount(1, 'GBP')).toThrow(CurrencyUnsupportedError);
      expect(() => limitAmount(0, 'gbp')).toThrow(CurrencyUnsupportedError);
    });

    it('rejects a negative limit amount', () => {
      expect(() => limitAmount(-1, 'USD')).toThrow(AmountNotPositiveError);
    });

    it('rejects a movement amount that is not a safe integer', () => {
      expect(() => movementAmount(AMOUNT_MAX_MINOR + 1, 'USD')).toThrow(AmountNotIntegerError);
    });

    it('refuses add, subtract, and compare across currencies', () => {
      const eur = movementAmount(1, 'EUR');
      const usd = movementAmount(1, 'USD');

      expect(() => add(eur, usd)).toThrow(MixedCurrencyError);
      expect(() => subtract(eur, usd)).toThrow(MixedCurrencyError);
      expect(() => compare(eur, usd)).toThrow(MixedCurrencyError);
    });

    it('refuses an add that exceeds the magnitude ceiling', () => {
      const left = limitAmount(AMOUNT_MAX_MINOR, 'USD');
      const right = movementAmount(1, 'USD');

      expect(() => add(left, right)).toThrow(AmountMagnitudeError);
    });

    it('refuses a subtract when the subtrahend is greater', () => {
      expect(() => subtract(movementAmount(1, 'USD'), movementAmount(2, 'USD'))).toThrow(AmountUnderflowError);
    });
  });

  describe('positive cases', () => {
    it('constructs a movement amount', () => {
      expect(movementAmount(1, 'EUR')).toEqual({ currency: 'EUR', minor: 1 });
      expect(movementAmount(AMOUNT_MAX_MINOR, 'JPY')).toEqual({ currency: 'JPY', minor: AMOUNT_MAX_MINOR });
    });

    it('constructs a zero limit amount', () => {
      expect(limitAmount(0, 'USD')).toEqual({ currency: 'USD', minor: 0 });
    });

    it('adds and subtracts in the same currency', () => {
      const left = movementAmount(5, 'KWD');
      const right = movementAmount(3, 'KWD');

      expect(add(left, right)).toEqual({ currency: 'KWD', minor: 8 });
      expect(subtract(left, right)).toEqual({ currency: 'KWD', minor: 2 });
      expect(subtract(left, left)).toEqual({ currency: 'KWD', minor: 0 });
    });

    it('compares by minor-unit order', () => {
      const small = movementAmount(1, 'USD');
      const large = movementAmount(2, 'USD');

      expect(compare(small, large)).toBe('less');
      expect(compare(large, small)).toBe('greater');
      expect(compare(small, small)).toBe('equal');
    });
  });
});
