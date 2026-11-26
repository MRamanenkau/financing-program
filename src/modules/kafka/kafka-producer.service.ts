import type { ConfigType } from '@nestjs/config';
import type { Producer } from 'kafkajs';

import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Kafka } from 'kafkajs';

import { kafkaConfig } from '../../config/kafka.config';
import { LoggerService } from '../../logger/logger.service';
import { CAPACITY_LETTERS_TOPIC, KAFKA_CONNECTION_TIMEOUT_MS, KAFKA_REQUEST_TIMEOUT_MS } from './kafka.constants';

export type ProduceLetterInput = {
  readonly key: string;
  readonly value: string;
};

@Injectable()
export class KafkaProducerService implements OnApplicationShutdown {
  private readonly brokers: readonly string[];
  private client: Kafka | undefined;
  private connectPromise: Promise<void> | undefined;
  private producer: Producer | undefined;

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
    if (!this.producer) {
      return;
    }

    try {
      await this.producer.disconnect();
    } catch (err) {
      this.logger.error({
        ctx: KafkaProducerService.name,
        details: err,
        msg: 'Kafka producer disconnect failed',
      });
    } finally {
      this.producer = undefined;
      this.client = undefined;
      this.connectPromise = undefined;
    }
  }

  async produce(input: ProduceLetterInput): Promise<void> {
    const producer = await this.getProducer();

    await producer.send({
      acks: -1,
      messages: [{ key: input.key, value: input.value }],
      topic: CAPACITY_LETTERS_TOPIC,
    });
  }

  private async getProducer(): Promise<Producer> {
    if (!this.isConfigured()) {
      throw new Error('KAFKA_BROKERS is empty');
    }

    const client = (this.client ??= new Kafka({
      brokers: [...this.brokers],
      clientId: 'financing-program',
      connectionTimeout: KAFKA_CONNECTION_TIMEOUT_MS,
      requestTimeout: KAFKA_REQUEST_TIMEOUT_MS,
      retry: { retries: 0 },
    }));

    const producer = (this.producer ??= client.producer({
      allowAutoTopicCreation: false,
      retry: { retries: 0 },
    }));

    const connectPromise = (this.connectPromise ??= producer.connect().catch((err: unknown) => {
      this.connectPromise = undefined;
      throw err;
    }));

    await connectPromise;

    return producer;
  }
}
