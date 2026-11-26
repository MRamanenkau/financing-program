import type { ConfigType } from '@nestjs/config';
import type { Consumer, EachBatchPayload } from 'kafkajs';

import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Kafka } from 'kafkajs';

import { kafkaConfig } from '../../config/kafka.config';
import { LoggerService } from '../../logger/logger.service';
import {
  KAFKA_CONNECTION_TIMEOUT_MS,
  KAFKA_REQUEST_TIMEOUT_MS,
  TREASURY_INBOUND_CONSUMER_GROUP,
  TREASURY_INBOUND_TOPIC,
} from './kafka.constants';

export type BatchHandler = (payload: EachBatchPayload) => Promise<void>;

@Injectable()
export class KafkaConsumerService implements OnApplicationShutdown {
  private readonly brokers: readonly string[];
  private client: Kafka | undefined;
  private consumer: Consumer | undefined;
  private runPromise: Promise<void> | undefined;

  constructor(
    @Inject(kafkaConfig.KEY)
    config: ConfigType<typeof kafkaConfig>,
    private readonly logger: LoggerService,
  ) {
    this.brokers = config.brokers;
  }

  isConfigured(): boolean {
    return this.brokers.length > 0;
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.consumer) {
      return;
    }

    try {
      await this.consumer.disconnect();
    } catch (err) {
      this.logger.error({
        ctx: KafkaConsumerService.name,
        details: err,
        msg: 'Kafka consumer disconnect failed',
      });
    } finally {
      this.consumer = undefined;
      this.client = undefined;
      this.runPromise = undefined;
    }
  }

  pauseInbound(): void {
    if (!this.consumer) {
      return;
    }

    this.consumer.pause([{ topic: TREASURY_INBOUND_TOPIC }]);
  }

  async run(handler: BatchHandler): Promise<void> {
    if (!this.isConfigured()) {
      throw new Error('KAFKA_BROKERS is empty');
    }

    const consumer = await this.getConsumer();

    await consumer.subscribe({
      fromBeginning: true,
      topic: TREASURY_INBOUND_TOPIC,
    });

    this.runPromise = consumer
      .run({
        autoCommit: false,
        eachBatch: handler,
        partitionsConsumedConcurrently: 1,
      })
      .catch((err: unknown) => {
        this.logger.error({
          ctx: KafkaConsumerService.name,
          details: err,
          msg: 'Kafka consumer run failed',
        });
        throw err;
      });
  }

  private async getConsumer(): Promise<Consumer> {
    const client = (this.client ??= new Kafka({
      brokers: [...this.brokers],
      clientId: 'financing-program',
      connectionTimeout: KAFKA_CONNECTION_TIMEOUT_MS,
      requestTimeout: KAFKA_REQUEST_TIMEOUT_MS,
      retry: { retries: 0 },
    }));

    if (!this.consumer) {
      this.consumer = client.consumer({
        allowAutoTopicCreation: false,
        groupId: TREASURY_INBOUND_CONSUMER_GROUP,
        retry: { retries: 0 },
      });

      await this.consumer.connect();
    }

    return this.consumer;
  }
}
