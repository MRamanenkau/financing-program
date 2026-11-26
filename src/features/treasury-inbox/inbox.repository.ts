import { Injectable } from '@nestjs/common';

import type { InboxMessage } from '../../../database-manager/generated/client';

import { Prisma } from '../../../database-manager/generated/client';
import { PrismaService } from '../../modules/prisma/prisma.service';

export type InsertInboxInput = {
  readonly messageId: string;
  readonly payload: unknown;
  readonly poison: boolean;
  readonly programId: string;
  readonly type: string;
};

export type InsertInboxResult = 'duplicate' | 'inserted';

@Injectable()
export class InboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByMessageId(messageId: string): Promise<InboxMessage | undefined> {
    const row = await this.prisma.inboxMessage.findUnique({
      where: { messageId },
    });

    return row ?? undefined;
  }

  async insert(input: InsertInboxInput): Promise<InsertInboxResult> {
    try {
      await this.prisma.inboxMessage.create({
        data: {
          messageId: input.messageId,
          payload: toJsonValue(input.payload),
          poison: input.poison,
          programId: input.programId,
          type: input.type,
        },
      });

      return 'inserted';
    } catch (err) {
      if (isUniqueViolation(err)) {
        return 'duplicate';
      }

      throw err;
    }
  }

  async listUnapplied(): Promise<InboxMessage[]> {
    return this.prisma.inboxMessage.findMany({
      orderBy: [{ programId: 'asc' }, { storedAt: 'asc' }, { messageId: 'asc' }],
      where: { appliedAt: null, poison: false },
    });
  }
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

function toJsonValue(payload: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (payload === null) {
    return Prisma.JsonNull;
  }

  return payload as Prisma.InputJsonValue;
}
