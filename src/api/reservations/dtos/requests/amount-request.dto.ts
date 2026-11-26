import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Length, Max, Min } from 'class-validator';

import { AMOUNT_MAX_MINOR } from '../../../../features/money/currencies';

export class AmountRequestDto {
  @ApiProperty({ example: 'EUR', maxLength: 3, minLength: 3 })
  @IsString()
  @Length(3, 3)
  currency: string;

  @ApiProperty({
    description: 'Integer minor units. Zero and negative are business refusals; non-integers fail validation.',
    example: 20_000_000,
    maximum: AMOUNT_MAX_MINOR,
    minimum: -AMOUNT_MAX_MINOR,
    type: Number,
  })
  @IsInt()
  @Max(AMOUNT_MAX_MINOR)
  @Min(-AMOUNT_MAX_MINOR)
  minor: number;
}
