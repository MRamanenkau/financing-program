import type { ProgramsRepository } from './programs.repository';

import { ProgramNotFoundError } from '../../error-handler/errors/program.errors';
import { ProgramsService } from './programs.service';

describe('ProgramsService', () => {
  const findById = jest.fn();
  const service = new ProgramsService({ findById } as unknown as ProgramsRepository);

  beforeEach(() => jest.clearAllMocks());

  describe('negative cases', () => {
    it('throws when the program does not exist', async () => {
      findById.mockResolvedValue(undefined);

      await expect(service.getAvailability('missing')).rejects.toThrow(ProgramNotFoundError);
      expect(findById).toHaveBeenCalledWith('missing');
    });
  });

  describe('positive cases', () => {
    it('returns the mapped stored position', async () => {
      findById.mockResolvedValue({
        availableMinor: 1_000_000_000n,
        currency: 'USD',
        id: 'local-fixture',
        limitMinor: 1_000_000_000n,
        reservedMinor: 0n,
      });

      await expect(service.getAvailability('local-fixture')).resolves.toEqual({
        available: { currency: 'USD', minor: 1_000_000_000 },
        currency: 'USD',
        limit: { currency: 'USD', minor: 1_000_000_000 },
        programId: 'local-fixture',
        reserved: { currency: 'USD', minor: 0 },
      });
    });

    it('deriveAvailable returns limit minus reserved', () => {
      expect(service.deriveAvailable({ currency: 'USD', minor: 100 }, { currency: 'USD', minor: 40 })).toEqual({
        currency: 'USD',
        minor: 60,
      });
    });
  });
});
