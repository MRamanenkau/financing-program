import { ApiProperty } from '@nestjs/swagger';
import { Expose, Type } from 'class-transformer';

import { AmountResponseDto } from './amount-response.dto';

export class AvailabilityResponseDto {
  @ApiProperty({ type: AmountResponseDto })
  @Expose()
  @Type(() => AmountResponseDto)
  available: AmountResponseDto;

  @ApiProperty({ example: 'USD', maxLength: 3, minLength: 3 })
  @Expose()
  currency: string;

  @ApiProperty({ type: AmountResponseDto })
  @Expose()
  @Type(() => AmountResponseDto)
  limit: AmountResponseDto;

  @ApiProperty({ example: 'local-fixture' })
  @Expose()
  programId: string;

  @ApiProperty({ type: AmountResponseDto })
  @Expose()
  @Type(() => AmountResponseDto)
  reserved: AmountResponseDto;
}
