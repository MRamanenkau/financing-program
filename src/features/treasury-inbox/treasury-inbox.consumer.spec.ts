import type { EachBatchPayload, KafkaMessage } from 'kafkajs';

import type { LoggerService } from '../../logger/logger.service';
import type { KafkaConsumerService } from '../../modules/kafka/kafka-consumer.service';
import type { TreasuryInboxService } from './treasury-inbox.service';

import { TreasuryInboxConsumer } from './treasury-inbox.consumer';

function kafkaMessage(overrides: { offset: string }): KafkaMessage {
  return {
    attributes: 0,
    headers: {},
    key: Buffer.from('prog-usd-1'),
    offset: overrides.offset,
    timestamp: '0',
    value: Buffer.from('{}'),
  };
}

describe('TreasuryInboxConsumer', () => {
  const isConfigured = jest.fn();
  const run = jest.fn();
  const pauseInbound = jest.fn();
  const applyPending = jest.fn();
  const decide = jest.fn();
  const applyStored = jest.fn();
  const error = jest.fn();

  const kafkaConsumer = {
    isConfigured,
    pauseInbound,
    run,
  } as unknown as KafkaConsumerService;

  const treasuryInbox = {
    applyPending,
    applyStored,
    decide,
  } as unknown as TreasuryInboxService;

  const logger = { error } as unknown as LoggerService;

  let consumer: TreasuryInboxConsumer;

  beforeEach(() => {
    jest.resetAllMocks();
    isConfigured.mockReturnValue(true);
    applyPending.mockResolvedValue(undefined);
    run.mockResolvedValue(undefined);
    decide.mockResolvedValue({ kind: 'ack', programId: 'prog-usd-1' });
    applyStored.mockResolvedValue(undefined);
    consumer = new TreasuryInboxConsumer(kafkaConsumer, treasuryInbox, logger);
  });

  describe('negative cases', () => {
    it('does not subscribe when brokers are not configured', async () => {
      isConfigured.mockReturnValue(false);

      await consumer.onModuleInit();

      expect(applyPending).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
    });

    it('does not subscribe when the startup sweep throws', async () => {
      applyPending.mockRejectedValue(new Error('sweep failed'));

      await consumer.onModuleInit();

      expect(run).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalled();
    });

    it('does not commit when store returns retry', async () => {
      decide.mockResolvedValue({ kind: 'retry', programId: 'prog-usd-1' });
      const commitOffsetsIfNecessary = jest.fn();
      const resolveOffset = jest.fn();
      const payload = {
        batch: {
          messages: [kafkaMessage({ offset: '10' })],
          partition: 0,
          topic: 'treasury.inbound',
        },
        commitOffsetsIfNecessary,
        heartbeat: jest.fn(),
        isRunning: () => true,
        isStale: () => false,
        resolveOffset,
      } as unknown as EachBatchPayload;

      await expect(consumer.handleBatch(payload)).rejects.toThrow('Inbox store failed');
      expect(resolveOffset).not.toHaveBeenCalled();
      expect(commitOffsetsIfNecessary).not.toHaveBeenCalled();
    });

    it('pauses and skips later records when apply fails after commit', async () => {
      decide
        .mockResolvedValueOnce({ kind: 'ack-and-apply', messageId: 'msg-001', programId: 'prog-usd-1' })
        .mockResolvedValueOnce({ kind: 'ack-and-apply', messageId: 'msg-002', programId: 'prog-usd-1' });
      applyStored.mockRejectedValueOnce(new Error('apply failed'));

      const commitOffsetsIfNecessary = jest.fn();
      const resolveOffset = jest.fn();
      const payload = {
        batch: {
          messages: [kafkaMessage({ offset: '10' }), kafkaMessage({ offset: '11' })],
          partition: 0,
          topic: 'treasury.inbound',
        },
        commitOffsetsIfNecessary,
        heartbeat: jest.fn(),
        isRunning: () => true,
        isStale: () => false,
        resolveOffset,
      } as unknown as EachBatchPayload;

      await consumer.handleBatch(payload);

      expect(commitOffsetsIfNecessary).toHaveBeenCalledTimes(1);
      expect(applyStored).toHaveBeenCalledTimes(1);
      expect(pauseInbound).toHaveBeenCalled();
      expect(decide).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'Inbound apply failed; pausing topic',
          programId: 'prog-usd-1',
        }),
      );
    });
  });

  describe('positive cases', () => {
    it('runs the sweep then subscribes when brokers are configured', async () => {
      await consumer.onModuleInit();

      expect(applyPending).toHaveBeenCalled();
      expect(run).toHaveBeenCalledTimes(1);
    });

    it('commits then applies an applicable message', async () => {
      decide.mockResolvedValue({
        kind: 'ack-and-apply',
        messageId: 'msg-001',
        programId: 'prog-usd-1',
      });
      const commitOffsetsIfNecessary = jest.fn();
      const resolveOffset = jest.fn();
      const heartbeat = jest.fn();
      const payload = {
        batch: {
          messages: [kafkaMessage({ offset: '10' })],
          partition: 0,
          topic: 'treasury.inbound',
        },
        commitOffsetsIfNecessary,
        heartbeat,
        isRunning: () => true,
        isStale: () => false,
        resolveOffset,
      } as unknown as EachBatchPayload;

      await consumer.handleBatch(payload);

      expect(resolveOffset).toHaveBeenCalledWith('10');
      expect(commitOffsetsIfNecessary).toHaveBeenCalled();
      expect(applyStored).toHaveBeenCalledWith('msg-001');
      expect(pauseInbound).not.toHaveBeenCalled();
    });
  });
});
