import {
  FxRateMissingError,
  FxRateNotPositiveError,
  FxRateUnsupportedError,
} from '../../error-handler/errors/fx-rate.errors';
import { lookupRate, parseFxRates } from './fx-rate';

describe('fx-rate', () => {
  describe('negative cases', () => {
    it('throws FX_RATE_MISSING when the pair is absent', () => {
      expect(() => lookupRate('EUR', 'USD', 'JPY/USD:0.0067')).toThrow(FxRateMissingError);
      expect(() => lookupRate('EUR', 'USD', undefined)).toThrow(FxRateMissingError);
      expect(() => lookupRate('EUR', 'USD', '')).toThrow(FxRateMissingError);
    });

    it('throws FX_RATE_UNSUPPORTED for a duplicate usable pair', () => {
      expect(() => lookupRate('EUR', 'USD', 'EUR/USD:1.08,EUR/USD:1.09')).toThrow(FxRateUnsupportedError);
    });

    it('throws FX_RATE_NOT_POSITIVE for a leading minus or a zero rate', () => {
      expect(() => lookupRate('EUR', 'USD', 'EUR/USD:-1.08')).toThrow(FxRateNotPositiveError);
      expect(() => lookupRate('EUR', 'USD', 'EUR/USD:0')).toThrow(FxRateNotPositiveError);
      expect(() => lookupRate('EUR', 'USD', 'EUR/USD:0.0')).toThrow(FxRateNotPositiveError);
    });

    it('throws FX_RATE_UNSUPPORTED when the normalized scale is above 10', () => {
      expect(() => lookupRate('EUR', 'USD', 'EUR/USD:1.12345678901')).toThrow(FxRateUnsupportedError);
    });

    it('throws FX_RATE_UNSUPPORTED when the normalized coefficient exceeds 2^63-1', () => {
      expect(() => lookupRate('EUR', 'USD', 'EUR/USD:9223372036854775808')).toThrow(FxRateUnsupportedError);
    });
  });

  describe('positive cases', () => {
    it('ignores empty and unusable entries while keeping usable ones', () => {
      expect(parseFxRates(' ,EUR/USD:1.08, +EUR/USD:2, EUR/EUR:1, EUR/USD:1e2, bad, JPY/USD:0.0067 ')).toEqual([
        { base: 'EUR', counter: 'USD', token: '1.08' },
        { base: 'JPY', counter: 'USD', token: '0.0067' },
      ]);
    });

    it('returns null for the same currency without reading the source', () => {
      expect(lookupRate('USD', 'USD', 'not-a-rate')).toBeNull();
    });

    it('accepts EUR/USD:1.08 and preserves a trailing-zero token', () => {
      const rate = lookupRate('EUR', 'USD', 'EUR/USD:1.08');

      expect(rate).toMatchObject({
        base: 'EUR',
        coefficient: 108n,
        counter: 'USD',
        scale: 2,
        token: '1.08',
      });

      const padded = lookupRate('EUR', 'USD', 'EUR/USD:1.0800');

      expect(padded).toMatchObject({
        coefficient: 108n,
        scale: 2,
        token: '1.0800',
      });
    });

    it('trims around commas, slashes, and colons', () => {
      expect(lookupRate('EUR', 'USD', ' EUR / USD : 1.08 ')).toMatchObject({
        token: '1.08',
      });
    });
  });
});
