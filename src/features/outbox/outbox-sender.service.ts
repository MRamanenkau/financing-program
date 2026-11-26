import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';

import { runKafkaHandling } from '../../logger/context/run-kafka-handling';
import { LoggerService } from '../../logger/logger.service';
import { KafkaProducerService } from '../../modules/kafka/kafka-producer.service';
import { toLetterPayload } from './letter-payload';
import { OutboxRepository } from './outbox.repository';

export const OUTBOX_POLL_INTERVAL_MS = 1000;

@Injectable()
export class OutboxSenderService implements OnApplicationShutdown, OnModuleInit {
  private tickInProgress = false;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly kafkaProducer: KafkaProducerService,
    private readonly logger: LoggerService,
    private readonly outboxRepository: OutboxRepository,
  ) {}

  onApplicationShutdown(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  onModuleInit(): void {
    if (!this.kafkaProducer.isConfigured()) {
      return;
    }

    this.timer = setInterval(() => {
      void this.poll();
    }, OUTBOX_POLL_INTERVAL_MS);
  }

  async poll(): Promise<void> {
    if (this.tickInProgress) {
      return;
    }

    this.tickInProgress = true;

    try {
      const letters = await this.outboxRepository.listUnsent();

      for (const letter of letters) {
        const published = await runKafkaHandling(async () => {
          try {
            const payload = toLetterPayload(letter);

            await this.kafkaProducer.produce({
              key: letter.programId,
              value: JSON.stringify(payload),
            });

            await this.outboxRepository.markPublished(letter.id);

            this.logger.log({
              ctx: OutboxSenderService.name,
              msg: 'Outbox letter published',
              programId: letter.programId,
            });

            return true;
          } catch (err) {
            this.logger.error({
              ctx: OutboxSenderService.name,
              details: err,
              msg: 'Outbox publish failed',
              programId: letter.programId,
            });

            return false;
          }
        });

        if (!published) {
          return;
        }
      }
    } catch (err) {
      this.logger.error({
        ctx: OutboxSenderService.name,
        details: err,
        msg: 'Outbox poll failed',
      });
    } finally {
      this.tickInProgress = false;
    }
  }
}
