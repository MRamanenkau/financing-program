import type { OutboxLetter } from '../../../database-manager/generated/client';
import type { LoggerService } from '../../logger/logger.service';
import type { KafkaProducerService } from '../../modules/kafka/kafka-producer.service';
import type { OutboxRepository } from './outbox.repository';

import { LetterKind } from '../../../database-manager/generated/client';
import { OUTBOX_POLL_INTERVAL_MS, OutboxSenderService } from './outbox-sender.service';

const occurredAt = new Date('2026-11-25T12:00:00.000Z');

function letter(overrides: Partial<OutboxLetter> = {}): OutboxLetter {
  return {
    applicationId: '550e8400-e29b-41d4-a716-446655440000',
    causeId: 'idem-reserve-1',
    id: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    invoiceAmountMinor: 20_000_000n,
    invoiceCurrency: 'EUR',
    invoiceId: 'inv-100',
    kind: LetterKind.application,
    occurredAt,
    programId: 'local-fixture',
    publishedAt: null,
    releaseId: null,
    reservationId: null,
    userId: 'user-1',
    ...overrides,
  };
}

describe('OutboxSenderService', () => {
  const listUnsent = jest.fn();
  const markPublished = jest.fn<Promise<void>, [string]>();
  const produce = jest.fn<Promise<void>, [{ key: string; value: string }]>();
  const isConfigured = jest.fn();
  const error = jest.fn();
  const log = jest.fn();

  const repository = {
    listUnsent,
    markPublished,
  } as unknown as OutboxRepository;

  const kafkaProducer = {
    isConfigured,
    produce,
  } as unknown as KafkaProducerService;

  const logger = {
    error,
    log,
  } as unknown as LoggerService;

  let service: OutboxSenderService;

  beforeEach(() => {
    jest.clearAllMocks();
    listUnsent.mockResolvedValue([]);
    markPublished.mockResolvedValue(undefined);
    produce.mockResolvedValue(undefined);
    isConfigured.mockReturnValue(true);
    service = new OutboxSenderService(kafkaProducer, logger, repository);
  });

  describe('negative cases', () => {
    it('does not start a timer when brokers are not configured', () => {
      isConfigured.mockReturnValue(false);
      const setIntervalSpy = jest.spyOn(global, 'setInterval');

      service.onModuleInit();

      expect(setIntervalSpy).not.toHaveBeenCalled();
      setIntervalSpy.mockRestore();
    });

    it('leaves publishedAt unset and stops the poll when produce rejects', async () => {
      const first = letter({ id: 'letter-1' });
      const second = letter({
        id: 'letter-2',
        occurredAt: new Date('2026-11-25T12:01:00.000Z'),
      });
      listUnsent.mockResolvedValue([first, second]);
      produce.mockRejectedValue(new Error('broker down'));

      await service.poll();

      expect(produce).toHaveBeenCalledTimes(1);
      expect(markPublished).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'Outbox publish failed',
          programId: 'local-fixture',
        }),
      );
    });

    it('marks only the accepted letter when a later produce rejects', async () => {
      const first = letter({ id: 'letter-1' });
      const second = letter({
        id: 'letter-2',
        occurredAt: new Date('2026-11-25T12:01:00.000Z'),
      });
      listUnsent.mockResolvedValue([first, second]);
      produce.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('broker down'));

      await service.poll();

      expect(produce).toHaveBeenCalledTimes(2);
      expect(markPublished).toHaveBeenCalledTimes(1);
      expect(markPublished).toHaveBeenCalledWith('letter-1');
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'Outbox publish failed',
          programId: 'local-fixture',
        }),
      );
    });

    it('stops the poll when markPublished rejects after produce accepts', async () => {
      const first = letter({ id: 'letter-1' });
      const second = letter({
        id: 'letter-2',
        occurredAt: new Date('2026-11-25T12:01:00.000Z'),
      });
      listUnsent.mockResolvedValue([first, second]);
      markPublished.mockRejectedValue(new Error('db down'));

      await service.poll();

      expect(produce).toHaveBeenCalledTimes(1);
      expect(markPublished).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'Outbox publish failed',
          programId: 'local-fixture',
        }),
      );
    });
  });

  describe('positive cases', () => {
    it('uses a 1000 ms poll interval', () => {
      expect(OUTBOX_POLL_INTERVAL_MS).toBe(1000);
    });

    it('marks published letters in list order after broker accept', async () => {
      const first = letter({ id: 'letter-1' });
      const second = letter({
        id: 'letter-2',
        occurredAt: new Date('2026-11-25T12:01:00.000Z'),
      });
      listUnsent.mockResolvedValue([first, second]);

      await service.poll();

      expect(produce).toHaveBeenCalledTimes(2);
      expect(produce.mock.calls[0]?.[0]).toEqual({
        key: 'local-fixture',
        value: JSON.stringify({
          applicationId: '550e8400-e29b-41d4-a716-446655440000',
          causeId: 'idem-reserve-1',
          id: 'letter-1',
          invoiceAmount: { currency: 'EUR', minor: 20_000_000 },
          invoiceId: 'inv-100',
          kind: 'application',
          occurredAt: '2026-11-25T12:00:00.000Z',
          programId: 'local-fixture',
          userId: 'user-1',
        }),
      });
      expect(markPublished.mock.calls.map((call) => call[0])).toEqual(['letter-1', 'letter-2']);
      expect(log).toHaveBeenCalledWith({
        ctx: OutboxSenderService.name,
        msg: 'Outbox letter published',
        programId: 'local-fixture',
      });
    });

    it('skips overlapping ticks while a poll is in progress', async () => {
      let resolveList: ((value: OutboxLetter[]) => void) | undefined;
      listUnsent.mockImplementation(
        () =>
          new Promise<OutboxLetter[]>((resolve) => {
            resolveList = resolve;
          }),
      );

      const firstPoll = service.poll();
      const secondPoll = service.poll();

      resolveList?.([]);
      await Promise.all([firstPoll, secondPoll]);

      expect(listUnsent).toHaveBeenCalledTimes(1);
    });
  });
});
