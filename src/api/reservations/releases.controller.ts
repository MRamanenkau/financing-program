import { Body, Controller, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import type { UserInterface } from '../../shared/interfaces/user.interface';

import { ApiErrors, ApiOk } from '../../common/decorators/swagger.decorators';
import { User } from '../../common/decorators/user.decorator';
import { AuthGuard } from '../../common/guards/auth.guard';
import { InternalServerError } from '../../error-handler/errors/common.errors';
import { DtoValidationErrors } from '../../error-handler/errors/dto-validation.errors';
import { AmountNotPositiveError, CurrencyUnsupportedError } from '../../error-handler/errors/money.errors';
import {
  CurrencyMismatchError,
  HoldAlreadyClosedError,
  PartialCancellationError,
  ReleaseExceedsOutstandingError,
  ReleasePendingError,
  RepaymentConflictError,
  ReservationNotFoundError,
} from '../../error-handler/errors/release.errors';
import { UserIsNotAuthorizedError } from '../../error-handler/errors/user.errors';
import { ReleasesService } from '../../features/reservations/releases.service';
import { ReservationIdParamDto } from './dtos/requests/reservation-id-param.dto';
import { SubmitReleaseDto } from './dtos/requests/submit-release.dto';
import { SubmitReleaseResponseDto } from './dtos/responses/submit-release-response.dto';

@ApiTags('Reservations')
@Controller({
  path: 'reservations',
  version: '1',
})
export class ReleasesController {
  constructor(private readonly releasesService: ReleasesService) {}

  @ApiErrors(
    UserIsNotAuthorizedError,
    DtoValidationErrors,
    CurrencyUnsupportedError,
    ReservationNotFoundError,
    HoldAlreadyClosedError,
    ReleasePendingError,
    ReleaseExceedsOutstandingError,
    PartialCancellationError,
    CurrencyMismatchError,
    AmountNotPositiveError,
    RepaymentConflictError,
    InternalServerError,
  )
  @ApiOk(SubmitReleaseResponseDto, {
    access: true,
    description:
      'Creates a pending release for part or all of an open reservation. Does not free capacity. Identified by repaymentId.',
    title: 'Submit release',
  })
  @HttpCode(HttpStatus.OK)
  @Post(':reservationId/releases')
  @UseGuards(AuthGuard)
  async submitRelease(
    @Param() params: ReservationIdParamDto,
    @Body() body: SubmitReleaseDto,
    @User() user: UserInterface,
  ): Promise<SubmitReleaseResponseDto> {
    const result = await this.releasesService.submitRelease({
      amountMinor: body.amount.minor,
      currency: body.amount.currency,
      intent: body.intent,
      repaymentId: body.repaymentId,
      reservationId: params.reservationId,
      userId: user.userId,
    });

    return plainToInstance(SubmitReleaseResponseDto, result, { excludeExtraneousValues: true });
  }
}
