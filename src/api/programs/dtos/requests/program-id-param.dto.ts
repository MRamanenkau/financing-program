import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

export class ProgramIdParamDto {
  @ApiProperty({
    description: 'Opaque program identifier. Length 1..128, no ASCII control character, no slash.',
    example: 'local-fixture',
    maxLength: 128,
    minLength: 1,
  })
  @IsString()
  @Length(1, 128)
  // Spec 02: refuse ASCII controls (U+0000–U+001F, U+007F) and '/'.
  // eslint-disable-next-line no-control-regex -- intentional control-character check
  @Matches(/^[^\u0000-\u001F\u007F/]+$/, {
    message: 'programId must not contain ASCII control characters or /',
  })
  programId: string;
}
