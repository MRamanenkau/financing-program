import { MoneyService } from './money.service';

describe('MoneyService', () => {
  const service = new MoneyService();
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('negative cases', () => {
    it('looks up FX_RATES from the environment for a cross-currency pair', () => {
      delete process.env.FX_RATES;

      expect(() => service.lookupRate('EUR', 'USD')).toThrow(/FX rate missing/);
    });
  });

  describe('positive cases', () => {
    it('does not read FX_RATES for the same currency', () => {
      process.env.FX_RATES = 'not-a-rate';

      expect(service.lookupRate('USD', 'USD')).toBeNull();
    });

    it('sees a later FX_RATES change on the next lookup', () => {
      process.env.FX_RATES = 'EUR/USD:1.08';

      expect(service.lookupRate('EUR', 'USD')?.token).toBe('1.08');

      process.env.FX_RATES = 'EUR/USD:1.10';

      expect(service.lookupRate('EUR', 'USD')?.token).toBe('1.10');
    });

    it('converts through the facade and frees the outstanding balance on final release', () => {
      process.env.FX_RATES = 'EUR/USD:1.08';

      const invoice = service.movementAmount(20_000_000, 'EUR');
      const rate = service.lookupRate('EUR', 'USD');
      const hold = service.convert(invoice, 'USD', rate);

      expect(hold).toEqual({ currency: 'USD', minor: 21_600_000 });
      expect(service.finalReleaseProgramAmount(hold)).toEqual(hold);
    });
  });
});
