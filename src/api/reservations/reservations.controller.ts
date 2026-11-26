import { Body, Controller, Headers, Param, Post, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import type { UserInterface } from '../../shared/interfaces/user.interface';

import { ApiCreated, ApiErrors } from '../../common/decorators/swagger.decorators';
import { User } from '../../common/decorators/user.decorator';
import { AuthGuard } from '../../common/guards/auth.guard';
import { requireIdempotencyKey } from '../../common/pipes/idempotency-key.pipe';
import { InternalServerError } from '../../error-handler/errors/common.errors';
import { DtoValidationErrors } from '../../error-handler/errors/dto-validation.errors';
import { AmountNotPositiveError, CurrencyUnsupportedError } from '../../error-handler/errors/money.errors';
import { ProgramNotFoundError } from '../../error-handler/errors/program.errors';
import { IdempotencyKeyReusedError, InvoiceAlreadyReservedError } from '../../error-handler/errors/reservation.errors';
import { UserIsNotAuthorizedError } from '../../error-handler/errors/user.errors';
import { ReservationsService } from '../../features/reservations/reservations.service';
import { ProgramIdParamDto } from '../programs/dtos/requests/program-id-param.dto';
import { SubmitApplicationDto } from './dtos/requests/submit-application.dto';
import { SubmitApplicationResponseDto } from './dtos/responses/submit-application-response.dto';

@ApiTags('Reservations')
@Controller({
  path: 'programs',
  version: '1',
})
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @ApiCreated(SubmitApplicationResponseDto, {
    access: true,
    description:
      'Creates a pending application for the full invoice amount. Does not change program reserved or available. Requires Idempotency-Key.',
    title: 'Submit application',
  })
  @ApiErrors(
    UserIsNotAuthorizedError,
    DtoValidationErrors,
    CurrencyUnsupportedError,
    ProgramNotFoundError,
    AmountNotPositiveError,
    InvoiceAlreadyReservedError,
    IdempotencyKeyReusedError,
    InternalServerError,
  )
  @ApiHeader({
    description: 'Client duplicate key. Length 1..128, no ASCII control character, no slash.',
    name: 'Idempotency-Key',
    required: true,
  })
  @Post(':programId/reservations')
  @UseGuards(AuthGuard)
  async submitApplication(
    @Param() params: ProgramIdParamDto,
    @Body() body: SubmitApplicationDto,
    @Headers('idempotency-key') idempotencyKeyHeader: string | undefined,
    @User() user: UserInterface,
  ): Promise<SubmitApplicationResponseDto> {
    const idempotencyKey = requireIdempotencyKey(idempotencyKeyHeader);
    const result = await this.reservationsService.submitApplication({
      amountMinor: body.amount.minor,
      currency: body.amount.currency,
      idempotencyKey,
      invoiceId: body.invoiceId,
      programId: params.programId,
      userId: user.userId,
    });

    return plainToInstance(SubmitApplicationResponseDto, result, { excludeExtraneousValues: true });
  }
}
