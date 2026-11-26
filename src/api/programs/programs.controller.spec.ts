import { Test } from '@nestjs/testing';

import { AuthGuard } from '../../common/guards/auth.guard';
import { ProgramNotFoundError } from '../../error-handler/errors/program.errors';
import { ProgramsService } from '../../features/programs/programs.service';
import { ProgramsController } from './programs.controller';

describe('ProgramsController', () => {
  let controller: ProgramsController;
  let programsService: { getAvailability: jest.Mock };

  beforeEach(async () => {
    programsService = {
      getAvailability: jest.fn(),
    };

    const module = await Test.createTestingModule({
      controllers: [ProgramsController],
      providers: [{ provide: ProgramsService, useValue: programsService }],
    })
      .overrideGuard(AuthGuard)
      .useValue({ canActivate: (): boolean => true })
      .compile();

    controller = module.get(ProgramsController);
  });

  describe('negative cases', () => {
    it('rethrows ProgramNotFoundError from the service', async () => {
      const error = new ProgramNotFoundError('missing');
      programsService.getAvailability.mockRejectedValue(error);

      await expect(controller.getAvailability({ programId: 'missing' })).rejects.toThrow(ProgramNotFoundError);
      expect(programsService.getAvailability).toHaveBeenCalledWith('missing');
    });
  });

  describe('positive cases', () => {
    it('returns the serialized availability body', async () => {
      programsService.getAvailability.mockResolvedValue({
        available: { currency: 'USD', minor: 1_000_000_000 },
        currency: 'USD',
        limit: { currency: 'USD', minor: 1_000_000_000 },
        programId: 'local-fixture',
        reserved: { currency: 'USD', minor: 0 },
      });

      const result = await controller.getAvailability({ programId: 'local-fixture' });

      expect(result).toEqual({
        available: { currency: 'USD', minor: 1_000_000_000 },
        currency: 'USD',
        limit: { currency: 'USD', minor: 1_000_000_000 },
        programId: 'local-fixture',
        reserved: { currency: 'USD', minor: 0 },
      });
      expect(programsService.getAvailability).toHaveBeenCalledWith('local-fixture');
    });
  });
});
