import { Module } from '@nestjs/common';

import { KafkaModule } from '../../modules/kafka/kafka.module';
import { PrismaModule } from '../../modules/prisma/prisma.module';
import { InvoiceDecisionsModule } from '../invoice-decisions/invoice-decisions.module';
import { InboxRepository } from './inbox.repository';
import { TreasuryInboxConsumer } from './treasury-inbox.consumer';
import { TreasuryInboxService } from './treasury-inbox.service';

@Module({
  imports: [KafkaModule, PrismaModule, InvoiceDecisionsModule],
  providers: [InboxRepository, TreasuryInboxService, TreasuryInboxConsumer],
})
export class TreasuryInboxModule {}
