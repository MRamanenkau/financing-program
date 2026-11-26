import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsString, Length, Matches, ValidateNested } from 'class-validator';

import {
  EXTERNAL_ID_MAX_LENGTH,
  EXTERNAL_ID_MIN_LENGTH,
  EXTERNAL_ID_PATTERN,
} from '../../../../common/validators/external-id';
import { AmountRequestDto } from './amount-request.dto';

export class SubmitApplicationDto {
  @ApiProperty({ type: AmountRequestDto })
  @Type(() => AmountRequestDto)
  @ValidateNested()
  amount: AmountRequestDto;

  @ApiProperty({
    description: 'Opaque invoice identifier. Length 1..128, no ASCII control character, no slash.',
    example: 'inv-1001',
    maxLength: EXTERNAL_ID_MAX_LENGTH,
    minLength: EXTERNAL_ID_MIN_LENGTH,
  })
  @IsString()
  @Length(EXTERNAL_ID_MIN_LENGTH, EXTERNAL_ID_MAX_LENGTH)
  @Matches(EXTERNAL_ID_PATTERN, {
    message: 'invoiceId must not contain ASCII control characters or /',
  })
  invoiceId: string;
}
