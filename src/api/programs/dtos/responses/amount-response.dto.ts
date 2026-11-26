import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

export class AmountResponseDto {
  @ApiProperty({ example: 'USD', maxLength: 3, minLength: 3 })
  @Expose()
  currency: string;

  @ApiProperty({ example: 1_000_000_000, type: Number })
  @Expose()
  minor: number;
}
