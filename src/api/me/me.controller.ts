import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import { ApiErrors, ApiOk } from '../../common/decorators/swagger.decorators';
import { User } from '../../common/decorators/user.decorator';
import { AuthGuard } from '../../common/guards/auth.guard';
import { InternalServerError } from '../../error-handler/errors/common.errors';
import { UserIsNotAuthorizedError } from '../../error-handler/errors/user.errors';
import { MeResponseDto } from './dtos/responses/me-response.dto';

@ApiTags('Me')
@Controller({
  path: 'me',
  version: '1',
})
export class MeController {
  @ApiErrors(UserIsNotAuthorizedError, InternalServerError)
  @ApiOk(MeResponseDto, {
    access: true,
    description: 'Returns the caller id from the verified Bearer token. Platform probe only.',
    title: 'Caller identity',
  })
  @Get()
  @UseGuards(AuthGuard)
  getMe(@User() user: { userId: string }): MeResponseDto {
    return plainToInstance(MeResponseDto, { userId: user.userId }, { excludeExtraneousValues: true });
  }
}
