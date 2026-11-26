import { Module } from '@nestjs/common';

import { KafkaModule } from '../../modules/kafka/kafka.module';
import { PrismaModule } from '../../modules/prisma/prisma.module';
import { OutboxSenderService } from './outbox-sender.service';
import { OutboxRepository } from './outbox.repository';

@Module({
  imports: [KafkaModule, PrismaModule],
  providers: [OutboxRepository, OutboxSenderService],
})
export class OutboxModule {}
