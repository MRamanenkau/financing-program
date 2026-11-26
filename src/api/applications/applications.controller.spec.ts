import { Test } from '@nestjs/testing';

import { AuthGuard } from '../../common/guards/auth.guard';
import { ReservationsService } from '../../features/reservations/reservations.service';
import { ApplicationsController } from './applications.controller';

describe('ApplicationsController', () => {
  let controller: ApplicationsController;
  let reservationsService: { listApplications: jest.Mock };

  beforeEach(async () => {
    reservationsService = {
      listApplications: jest.fn(),
    };

    const module = await Test.createTestingModule({
      controllers: [ApplicationsController],
      providers: [{ provide: ReservationsService, useValue: reservationsService }],
    })
      .overrideGuard(AuthGuard)
      .useValue({ canActivate: (): boolean => true })
      .compile();

    controller = module.get(ApplicationsController);
  });

  describe('negative cases', () => {
    it('rethrows service errors', async () => {
      reservationsService.listApplications.mockRejectedValue(new Error('boom'));

      await expect(controller.listApplications({ userId: 'user-1' })).rejects.toThrow('boom');
    });
  });

  describe('positive cases', () => {
    it('returns items with reservationId', async () => {
      reservationsService.listApplications.mockResolvedValue([
        {
          amount: { currency: 'EUR', minor: 20_000_000 },
          applicationId: 'app-1',
          invoiceId: 'inv-1001',
          programId: 'local-fixture',
          reservationId: null,
          status: 'pending_for_approval',
        },
      ]);

      const result = await controller.listApplications({ userId: 'user-1' });

      expect(result).toEqual({
        items: [
          {
            amount: { currency: 'EUR', minor: 20_000_000 },
            applicationId: 'app-1',
            invoiceId: 'inv-1001',
            programId: 'local-fixture',
            reservationId: null,
            status: 'pending_for_approval',
          },
        ],
      });
      expect(reservationsService.listApplications).toHaveBeenCalledWith('user-1');
    });

    it('returns an empty items array', async () => {
      reservationsService.listApplications.mockResolvedValue([]);

      await expect(controller.listApplications({ userId: 'user-1' })).resolves.toEqual({ items: [] });
    });
  });
});
