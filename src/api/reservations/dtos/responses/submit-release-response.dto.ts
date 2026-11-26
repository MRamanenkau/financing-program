import { ApiProperty } from '@nestjs/swagger';
import { Expose, Type } from 'class-transformer';

import { AmountResponseDto } from '../../../programs/dtos/responses/amount-response.dto';

export class SubmitReleaseResponseDto {
  @ApiProperty({ type: AmountResponseDto })
  @Expose()
  @Type(() => AmountResponseDto)
  amount: AmountResponseDto;

  @ApiProperty({ enum: ['repayment', 'cancellation'], example: 'repayment' })
  @Expose()
  intent: string;

  @ApiProperty({ example: 'inv-1' })
  @Expose()
  invoiceId: string;

  @ApiProperty({ example: 'local-fixture' })
  @Expose()
  programId: string;

  @ApiProperty({ example: '7c9e6679-7425-40de-944b-e07fc1f90ae7' })
  @Expose()
  releaseId: string;

  @ApiProperty({ example: 'repay-1' })
  @Expose()
  repaymentId: string;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @Expose()
  reservationId: string;

  @ApiProperty({ example: 'pending_for_approval' })
  @Expose()
  status: string;
}
