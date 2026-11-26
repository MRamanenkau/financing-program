import { ApiProperty } from '@nestjs/swagger';
import { Expose, Type } from 'class-transformer';

import { AmountResponseDto } from '../../../programs/dtos/responses/amount-response.dto';

export class SubmitApplicationResponseDto {
  @ApiProperty({ type: AmountResponseDto })
  @Expose()
  @Type(() => AmountResponseDto)
  amount: AmountResponseDto;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @Expose()
  applicationId: string;

  @ApiProperty({ example: 'inv-1001' })
  @Expose()
  invoiceId: string;

  @ApiProperty({ example: 'local-fixture' })
  @Expose()
  programId: string;

  @ApiProperty({ example: 'pending_for_approval' })
  @Expose()
  status: string;
}
