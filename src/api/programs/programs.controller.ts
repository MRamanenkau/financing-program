import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import { ApiErrors, ApiOk } from '../../common/decorators/swagger.decorators';
import { AuthGuard } from '../../common/guards/auth.guard';
import { InternalServerError } from '../../error-handler/errors/common.errors';
import { DtoValidationErrors } from '../../error-handler/errors/dto-validation.errors';
import { ProgramNotFoundError } from '../../error-handler/errors/program.errors';
import { UserIsNotAuthorizedError } from '../../error-handler/errors/user.errors';
import { ProgramsService } from '../../features/programs/programs.service';
import { ProgramIdParamDto } from './dtos/requests/program-id-param.dto';
import { AvailabilityResponseDto } from './dtos/responses/availability-response.dto';

@ApiTags('Programs')
@Controller({
  path: 'programs',
  version: '1',
})
export class ProgramsController {
  constructor(private readonly programsService: ProgramsService) {}

  @ApiErrors(UserIsNotAuthorizedError, ProgramNotFoundError, DtoValidationErrors, InternalServerError)
  @ApiOk(AvailabilityResponseDto, {
    access: true,
    description:
      'Returns the committed program position: currency, limit, reserved, and available. Pending applications and releases are not included.',
    title: 'Program availability',
  })
  @Get(':programId/availability')
  @UseGuards(AuthGuard)
  async getAvailability(@Param() params: ProgramIdParamDto): Promise<AvailabilityResponseDto> {
    const position = await this.programsService.getAvailability(params.programId);

    return plainToInstance(AvailabilityResponseDto, position, { excludeExtraneousValues: true });
  }
}
