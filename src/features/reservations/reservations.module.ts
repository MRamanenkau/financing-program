import { Module } from '@nestjs/common';

import { ApplicationsController } from '../../api/applications/applications.controller';
import { ReleasesController } from '../../api/reservations/releases.controller';
import { ReservationsController } from '../../api/reservations/reservations.controller';
import { AuthModule } from '../../modules/auth/auth.module';
import { PrismaModule } from '../../modules/prisma/prisma.module';
import { ProgramsModule } from '../programs/programs.module';
import { ReleasesRepository } from './releases.repository';
import { ReleasesService } from './releases.service';
import { ReservationsRepository } from './reservations.repository';
import { ReservationsService } from './reservations.service';

@Module({
  controllers: [ReservationsController, ApplicationsController, ReleasesController],
  exports: [ReservationsService, ReleasesService],
  imports: [AuthModule, PrismaModule, ProgramsModule],
  providers: [ReservationsRepository, ReservationsService, ReleasesRepository, ReleasesService],
})
export class ReservationsModule {}
