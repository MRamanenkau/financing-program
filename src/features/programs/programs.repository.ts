import { Injectable } from '@nestjs/common';

import type { ProgramPositionRow } from './program-position';

import { PrismaService } from '../../modules/prisma/prisma.service';

@Injectable()
export class ProgramsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<ProgramPositionRow | undefined> {
    const program = await this.prisma.program.findUnique({
      select: {
        availableMinor: true,
        currency: true,
        id: true,
        limitMinor: true,
        reservedMinor: true,
      },
      where: { id },
    });

    return program ?? undefined;
  }
}
