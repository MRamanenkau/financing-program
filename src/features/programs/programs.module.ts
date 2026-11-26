import { Module } from '@nestjs/common';

import { ProgramsController } from '../../api/programs/programs.controller';
import { AuthModule } from '../../modules/auth/auth.module';
import { PrismaModule } from '../../modules/prisma/prisma.module';
import { ProgramsRepository } from './programs.repository';
import { ProgramsService } from './programs.service';

@Module({
  controllers: [ProgramsController],
  exports: [ProgramsService],
  imports: [AuthModule, PrismaModule],
  providers: [ProgramsRepository, ProgramsService],
})
export class ProgramsModule {}
