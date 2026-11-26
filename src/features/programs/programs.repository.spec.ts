import type { PrismaService } from '../../modules/prisma/prisma.service';

import { ProgramsRepository } from './programs.repository';

describe('ProgramsRepository', () => {
  const findUnique = jest.fn();
  const repository = new ProgramsRepository({
    program: { findUnique },
  } as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  describe('negative cases', () => {
    it('returns undefined when no row exists', async () => {
      findUnique.mockResolvedValue(null);

      await expect(repository.findById('missing')).resolves.toBeUndefined();
      expect(findUnique).toHaveBeenCalledWith({
        select: {
          availableMinor: true,
          currency: true,
          id: true,
          limitMinor: true,
          reservedMinor: true,
        },
        where: { id: 'missing' },
      });
    });
  });

  describe('positive cases', () => {
    it('returns the selected program row', async () => {
      const row = {
        availableMinor: 1_000_000_000n,
        currency: 'USD',
        id: 'local-fixture',
        limitMinor: 1_000_000_000n,
        reservedMinor: 0n,
      };
      findUnique.mockResolvedValue(row);

      await expect(repository.findById('local-fixture')).resolves.toEqual(row);
    });
  });
});
