import { Test } from '@nestjs/testing';

import { AuthGuard } from '../../common/guards/auth.guard';
import { ProgramNotFoundError } from '../../error-handler/errors/program.errors';
import { ReservationsService } from '../../features/reservations/reservations.service';
import { ReservationsController } from './reservations.controller';

describe('ReservationsController', () => {
  let controller: ReservationsController;
  let reservationsService: { submitApplication: jest.Mock };

  beforeEach(async () => {
    reservationsService = {
      submitApplication: jest.fn(),
    };

    const module = await Test.createTestingModule({
      controllers: [ReservationsController],
      providers: [{ provide: ReservationsService, useValue: reservationsService }],
    })
      .overrideGuard(AuthGuard)
      .useValue({ canActivate: (): boolean => true })
      .compile();

    controller = module.get(ReservationsController);
  });

  describe('negative cases', () => {
    it('rethrows service errors', async () => {
      reservationsService.submitApplication.mockRejectedValue(new ProgramNotFoundError('missing'));

      await expect(
        controller.submitApplication(
          { programId: 'missing' },
          { amount: { currency: 'EUR', minor: 1 }, invoiceId: 'inv-1' },
          'idem-1',
          { userId: 'user-1' },
        ),
      ).rejects.toThrow(ProgramNotFoundError);
    });
  });

  describe('positive cases', () => {
    it('returns the serialized submit body without available', async () => {
      reservationsService.submitApplication.mockResolvedValue({
        amount: { currency: 'EUR', minor: 20_000_000 },
        applicationId: 'app-1',
        invoiceId: 'inv-1001',
        programId: 'local-fixture',
        status: 'pending_for_approval',
      });

      const result = await controller.submitApplication(
        { programId: 'local-fixture' },
        { amount: { currency: 'EUR', minor: 20_000_000 }, invoiceId: 'inv-1001' },
        'idem-1',
        { userId: 'user-1' },
      );

      expect(result).toEqual({
        amount: { currency: 'EUR', minor: 20_000_000 },
        applicationId: 'app-1',
        invoiceId: 'inv-1001',
        programId: 'local-fixture',
        status: 'pending_for_approval',
      });
      expect(result).not.toHaveProperty('available');
      expect(reservationsService.submitApplication).toHaveBeenCalledWith({
        amountMinor: 20_000_000,
        currency: 'EUR',
        idempotencyKey: 'idem-1',
        invoiceId: 'inv-1001',
        programId: 'local-fixture',
        userId: 'user-1',
      });
    });
  });
});
