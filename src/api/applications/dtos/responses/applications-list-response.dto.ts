import { ApiProperty } from '@nestjs/swagger';
import { Expose, Type } from 'class-transformer';

import { ApplicationItemResponseDto } from './application-item-response.dto';

export class ApplicationsListResponseDto {
  @ApiProperty({ type: [ApplicationItemResponseDto] })
  @Expose()
  @Type(() => ApplicationItemResponseDto)
  items: ApplicationItemResponseDto[];
}
