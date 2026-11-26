import { Test } from '@nestjs/testing';

import { AuthGuard } from '../../common/guards/auth.guard';
import { ReservationNotFoundError } from '../../error-handler/errors/release.errors';
import { ReleasesService } from '../../features/reservations/releases.service';
import { ReleasesController } from './releases.controller';

const reservationId = '550e8400-e29b-41d4-a716-446655440000';

describe('ReleasesController', () => {
  let controller: ReleasesController;
  let releasesService: { submitRelease: jest.Mock };

  beforeEach(async () => {
    releasesService = {
      submitRelease: jest.fn(),
    };

    const module = await Test.createTestingModule({
      controllers: [ReleasesController],
      providers: [{ provide: ReleasesService, useValue: releasesService }],
    })
      .overrideGuard(AuthGuard)
      .useValue({ canActivate: (): boolean => true })
      .compile();

    controller = module.get(ReleasesController);
  });

  describe('negative cases', () => {
    it('rethrows service errors', async () => {
      releasesService.submitRelease.mockRejectedValue(new ReservationNotFoundError(reservationId));

      await expect(
        controller.submitRelease(
          { reservationId },
          { amount: { currency: 'EUR', minor: 1 }, intent: 'repayment', repaymentId: 'repay-1' },
          { userId: 'user-1' },
        ),
      ).rejects.toThrow(ReservationNotFoundError);
    });
  });

  describe('positive cases', () => {
    it('returns the serialized submit body', async () => {
      releasesService.submitRelease.mockResolvedValue({
        amount: { currency: 'EUR', minor: 10_000_000 },
        intent: 'repayment',
        invoiceId: 'inv-1',
        programId: 'local-fixture',
        releaseId: 'release-1',
        repaymentId: 'repay-1',
        reservationId,
        status: 'pending_for_approval',
      });

      const result = await controller.submitRelease(
        { reservationId },
        { amount: { currency: 'EUR', minor: 10_000_000 }, intent: 'repayment', repaymentId: 'repay-1' },
        { userId: 'user-1' },
      );

      expect(result).toEqual({
        amount: { currency: 'EUR', minor: 10_000_000 },
        intent: 'repayment',
        invoiceId: 'inv-1',
        programId: 'local-fixture',
        releaseId: 'release-1',
        repaymentId: 'repay-1',
        reservationId,
        status: 'pending_for_approval',
      });
      expect(releasesService.submitRelease).toHaveBeenCalledWith({
        amountMinor: 10_000_000,
        currency: 'EUR',
        intent: 'repayment',
        repaymentId: 'repay-1',
        reservationId,
        userId: 'user-1',
      });
    });
  });
});
