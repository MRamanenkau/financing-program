import type { PrismaService } from '../../modules/prisma/prisma.service';

import { Prisma } from '../../../database-manager/generated/client';
import { InboxRepository } from './inbox.repository';

describe('InboxRepository', () => {
  const create = jest.fn();
  const findMany = jest.fn();
  const findUnique = jest.fn();

  const repository = new InboxRepository({
    inboxMessage: { create, findMany, findUnique },
  } as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  describe('negative cases', () => {
    it('returns duplicate when create hits a unique constraint', async () => {
      create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          clientVersion: 'test',
          code: 'P2002',
        }),
      );

      await expect(
        repository.insert({
          messageId: 'msg-001',
          payload: { type: 'invoice_decision' },
          poison: false,
          programId: 'prog-usd-1',
          type: 'invoice_decision',
        }),
      ).resolves.toBe('duplicate');
    });

    it('rethrows non-unique database errors', async () => {
      create.mockRejectedValue(new Error('db down'));

      await expect(
        repository.insert({
          messageId: 'msg-001',
          payload: { type: 'invoice_decision' },
          poison: false,
          programId: 'prog-usd-1',
          type: 'invoice_decision',
        }),
      ).rejects.toThrow('db down');
    });
  });

  describe('positive cases', () => {
    it('inserts a row and returns inserted', async () => {
      create.mockResolvedValue({});

      await expect(
        repository.insert({
          messageId: 'msg-001',
          payload: null,
          poison: true,
          programId: 'prog-usd-1',
          type: 'unknown',
        }),
      ).resolves.toBe('inserted');

      expect(create).toHaveBeenCalledWith({
        data: {
          messageId: 'msg-001',
          payload: Prisma.JsonNull,
          poison: true,
          programId: 'prog-usd-1',
          type: 'unknown',
        },
      });
    });

    it('lists unapplied rows with appliedAt null and poison false in store order', async () => {
      findMany.mockResolvedValue([]);

      await repository.listUnapplied();

      expect(findMany).toHaveBeenCalledWith({
        orderBy: [{ programId: 'asc' }, { storedAt: 'asc' }, { messageId: 'asc' }],
        where: { appliedAt: null, poison: false },
      });
    });

    it('returns undefined when findByMessageId misses', async () => {
      findUnique.mockResolvedValue(null);

      await expect(repository.findByMessageId('missing')).resolves.toBeUndefined();
    });
  });
});
