import { DtoValidationErrors } from '../../error-handler/errors/dto-validation.errors';
import { IdempotencyKeyPipe, requireIdempotencyKey } from './idempotency-key.pipe';

describe('requireIdempotencyKey', () => {
  describe('negative cases', () => {
    it('throws when the header is missing', () => {
      expect(() => requireIdempotencyKey(undefined)).toThrow(DtoValidationErrors);
    });

    it('throws when the key is longer than 128 characters', () => {
      expect(() => requireIdempotencyKey('a'.repeat(129))).toThrow(DtoValidationErrors);
    });

    it('throws when the key contains a slash', () => {
      expect(() => requireIdempotencyKey('bad/key')).toThrow(DtoValidationErrors);
    });
  });

  describe('positive cases', () => {
    it('returns a valid key', () => {
      expect(requireIdempotencyKey('idem-reserve-1')).toBe('idem-reserve-1');
    });

    it('pipe delegates to requireIdempotencyKey', () => {
      expect(new IdempotencyKeyPipe().transform('idem-1')).toBe('idem-1');
    });
  });
});
