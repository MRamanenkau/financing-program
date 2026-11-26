import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import type { UserInterface } from '../../shared/interfaces/user.interface';

import { ApiErrors, ApiOk } from '../../common/decorators/swagger.decorators';
import { User } from '../../common/decorators/user.decorator';
import { AuthGuard } from '../../common/guards/auth.guard';
import { InternalServerError } from '../../error-handler/errors/common.errors';
import { UserIsNotAuthorizedError } from '../../error-handler/errors/user.errors';
import { ReservationsService } from '../../features/reservations/reservations.service';
import { ApplicationsListResponseDto } from './dtos/responses/applications-list-response.dto';

@ApiTags('Applications')
@Controller({
  path: 'applications',
  version: '1',
})
export class ApplicationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @ApiErrors(UserIsNotAuthorizedError, InternalServerError)
  @ApiOk(ApplicationsListResponseDto, {
    access: true,
    description:
      "Returns the caller's applications, newest first. Each item includes reservationId (null while pending or rejected).",
    title: 'List applications',
  })
  @Get()
  @UseGuards(AuthGuard)
  async listApplications(@User() user: UserInterface): Promise<ApplicationsListResponseDto> {
    const items = await this.reservationsService.listApplications(user.userId);

    return plainToInstance(ApplicationsListResponseDto, { items }, { excludeExtraneousValues: true });
  }
}
