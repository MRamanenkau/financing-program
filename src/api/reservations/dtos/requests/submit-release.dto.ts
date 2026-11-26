import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsString, Length, Matches, ValidateNested } from 'class-validator';

import {
  EXTERNAL_ID_MAX_LENGTH,
  EXTERNAL_ID_MIN_LENGTH,
  EXTERNAL_ID_PATTERN,
} from '../../../../common/validators/external-id';
import { AmountRequestDto } from './amount-request.dto';

export const RELEASE_INTENTS = ['repayment', 'cancellation'] as const;

export type ReleaseIntentValue = (typeof RELEASE_INTENTS)[number];

export class SubmitReleaseDto {
  @ApiProperty({ type: AmountRequestDto })
  @Type(() => AmountRequestDto)
  @ValidateNested()
  amount: AmountRequestDto;

  @ApiProperty({
    description: 'Release intent. Cancellation must equal the outstanding invoice amount.',
    enum: RELEASE_INTENTS,
    example: 'repayment',
  })
  @IsIn(RELEASE_INTENTS)
  intent: ReleaseIntentValue;

  @ApiProperty({
    description: 'Opaque repayment identifier. Length 1..128, no ASCII control character, no slash.',
    example: 'repay-1',
    maxLength: EXTERNAL_ID_MAX_LENGTH,
    minLength: EXTERNAL_ID_MIN_LENGTH,
  })
  @IsString()
  @Length(EXTERNAL_ID_MIN_LENGTH, EXTERNAL_ID_MAX_LENGTH)
  @Matches(EXTERNAL_ID_PATTERN, {
    message: 'repaymentId must not contain ASCII control characters or /',
  })
  repaymentId: string;
}
