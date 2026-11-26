import { AmountUnderflowError, MixedCurrencyError } from '../money/amount';
import { deriveAvailable, toProgramPosition } from './program-position';

describe('program-position', () => {
  describe('negative cases', () => {
    it('deriveAvailable throws on mixed currency', () => {
      expect(() => deriveAvailable({ currency: 'USD', minor: 100 }, { currency: 'EUR', minor: 10 })).toThrow(
        MixedCurrencyError,
      );
    });

    it('deriveAvailable throws when reserved exceeds limit', () => {
      expect(() => deriveAvailable({ currency: 'USD', minor: 10 }, { currency: 'USD', minor: 11 })).toThrow(
        AmountUnderflowError,
      );
    });
  });

  describe('positive cases', () => {
    it('toProgramPosition trims a CHAR(3) currency and keeps a stored available that is not limit minus reserved', () => {
      const position = toProgramPosition({
        availableMinor: 50n,
        currency: 'USD ',
        id: 'local-fixture',
        limitMinor: 100n,
        reservedMinor: 10n,
      });

      expect(position).toEqual({
        available: { currency: 'USD', minor: 50 },
        currency: 'USD',
        limit: { currency: 'USD', minor: 100 },
        programId: 'local-fixture',
        reserved: { currency: 'USD', minor: 10 },
      });
    });

    it('deriveAvailable returns limit minus reserved', () => {
      expect(
        deriveAvailable({ currency: 'USD', minor: 1_000_000_000 }, { currency: 'USD', minor: 21_600_000 }),
      ).toEqual({ currency: 'USD', minor: 978_400_000 });
    });
  });
});
