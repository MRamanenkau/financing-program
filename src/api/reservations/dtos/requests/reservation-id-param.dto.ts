import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ReservationIdParamDto {
  @ApiProperty({
    description: 'Reservation UUID from an approved application.',
    example: '550e8400-e29b-41d4-a716-446655440000',
    format: 'uuid',
  })
  @IsUUID('4')
  reservationId: string;
}
