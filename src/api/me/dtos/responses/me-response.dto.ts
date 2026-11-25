import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

export class MeResponseDto {
  @ApiProperty({ format: 'uuid' })
  @Expose()
  userId: string;
}
