import { fxConfig } from './fx.config';

describe('fxConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.FX_RATES;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('positive cases', () => {
    it('loads when FX_RATES is unset', () => {
      expect(fxConfig()).toEqual({ fxRates: '' });
    });

    it('loads when FX_RATES is empty', () => {
      process.env.FX_RATES = '';

      expect(fxConfig()).toEqual({ fxRates: '' });
    });

    it('loads an unusable value without parsing it', () => {
      process.env.FX_RATES = 'not-a-rate';

      expect(fxConfig()).toEqual({ fxRates: 'not-a-rate' });
    });

    it('loads a usable value as the raw string', () => {
      process.env.FX_RATES = 'EUR/USD:1.08,JPY/USD:0.0067';

      expect(fxConfig()).toEqual({ fxRates: 'EUR/USD:1.08,JPY/USD:0.0067' });
    });
  });
});
