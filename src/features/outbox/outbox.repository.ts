import { Injectable } from '@nestjs/common';

import type { OutboxLetter } from '../../../database-manager/generated/client';

import { PrismaService } from '../../modules/prisma/prisma.service';

@Injectable()
export class OutboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listUnsent(): Promise<OutboxLetter[]> {
    return this.prisma.outboxLetter.findMany({
      orderBy: [{ programId: 'asc' }, { occurredAt: 'asc' }, { id: 'asc' }],
      where: { publishedAt: null },
    });
  }

  async markPublished(id: string): Promise<void> {
    await this.prisma.outboxLetter.update({
      data: { publishedAt: new Date() },
      where: { id },
    });
  }
}
