import type { EachBatchPayload, KafkaMessage } from 'kafkajs';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { runKafkaHandling } from '../../logger/context/run-kafka-handling';
import { LoggerService } from '../../logger/logger.service';
import { KafkaConsumerService } from '../../modules/kafka/kafka-consumer.service';
import { TreasuryInboxService } from './treasury-inbox.service';

@Injectable()
export class TreasuryInboxConsumer implements OnModuleInit {
  constructor(
    private readonly kafkaConsumer: KafkaConsumerService,
    private readonly treasuryInbox: TreasuryInboxService,
    private readonly logger: LoggerService,
  ) {}

  async handleBatch(payload: EachBatchPayload): Promise<void> {
    const { batch } = payload;

    for (const message of batch.messages) {
      if (!payload.isRunning() || payload.isStale()) {
        break;
      }

      const outcome = await runKafkaHandling(async () => {
        const decision = await this.treasuryInbox.decide(toClassifyInput(batch.topic, batch.partition, message));

        if (decision.kind === 'retry') {
          throw new Error('Inbox store failed; offset not acknowledged');
        }

        payload.resolveOffset(message.offset);
        await payload.commitOffsetsIfNecessary();
        await payload.heartbeat();

        if (decision.kind === 'ack-and-apply') {
          try {
            await this.treasuryInbox.applyStored(decision.messageId);
          } catch (err) {
            this.logger.error({
              ctx: TreasuryInboxConsumer.name,
              details: err,
              msg: 'Inbound apply failed; pausing topic',
              programId: decision.programId,
            });
            this.kafkaConsumer.pauseInbound();

            return 'paused' as const;
          }
        }

        return 'continue' as const;
      });

      if (outcome === 'paused') {
        return;
      }
    }
  }

  async onModuleInit(): Promise<void> {
    if (!this.kafkaConsumer.isConfigured()) {
      return;
    }

    try {
      await this.treasuryInbox.applyPending();
    } catch (err) {
      this.logger.error({
        ctx: TreasuryInboxConsumer.name,
        details: err,
        msg: 'Inbound startup sweep failed',
      });

      return;
    }

    await this.kafkaConsumer.run((payload) => this.handleBatch(payload));
  }
}

function decodeNullable(value: Buffer | null): null | string {
  if (value === null) {
    return null;
  }

  return value.toString('utf8');
}

function toClassifyInput(
  topic: string,
  partition: number,
  message: KafkaMessage,
): {
  readonly key: null | string;
  readonly offset: string;
  readonly partition: number;
  readonly topic: string;
  readonly value: null | string;
} {
  return {
    key: decodeNullable(message.key),
    offset: message.offset,
    partition,
    topic,
    value: decodeNullable(message.value),
  };
}
