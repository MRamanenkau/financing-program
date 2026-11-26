import { Inject, Injectable } from '@nestjs/common';

import type { ClassifiedInbound, ClassifyInboundInput } from './classify-inbound';
import type { InvoiceDecisionApplier } from './invoice-decision-applier';

import { runKafkaHandling } from '../../logger/context/run-kafka-handling';
import { LoggerService } from '../../logger/logger.service';
import { classifyInbound } from './classify-inbound';
import { InboxRepository } from './inbox.repository';
import { INVOICE_DECISION_APPLIER } from './invoice-decision-applier';

export type StoreDecision =
  | { readonly kind: 'ack'; readonly programId: string }
  | { readonly kind: 'ack-and-apply'; readonly messageId: string; readonly programId: string }
  | { readonly kind: 'retry'; readonly programId: string };

@Injectable()
export class TreasuryInboxService {
  constructor(
    private readonly inboxRepository: InboxRepository,
    @Inject(INVOICE_DECISION_APPLIER)
    private readonly applier: InvoiceDecisionApplier,
    private readonly logger: LoggerService,
  ) {}

  async applyPending(): Promise<void> {
    const rows = await this.inboxRepository.listUnapplied();

    for (const row of rows) {
      await runKafkaHandling(async () => {
        this.logger.log({
          ctx: TreasuryInboxService.name,
          msg: 'Inbound startup apply',
          programId: row.programId,
        });
        await this.applier.apply(row);
      });
    }
  }

  async applyStored(messageId: string): Promise<void> {
    const row = await this.inboxRepository.findByMessageId(messageId);

    if (!row || row.poison || row.appliedAt !== null) {
      return;
    }

    await this.applier.apply(row);
  }

  async decide(input: ClassifyInboundInput): Promise<StoreDecision> {
    const classified = classifyInbound(input);

    return this.store(classified);
  }

  private async store(classified: ClassifiedInbound): Promise<StoreDecision> {
    try {
      const result = await this.inboxRepository.insert({
        messageId: classified.messageId,
        payload: classified.payload,
        poison: classified.poison,
        programId: classified.programId,
        type: classified.type,
      });

      if (result === 'duplicate') {
        this.logger.log({
          ctx: TreasuryInboxService.name,
          msg: 'Inbound message duplicate',
          programId: classified.programId,
        });

        return { kind: 'ack', programId: classified.programId };
      }

      if (classified.kind === 'poison') {
        this.logger.log({
          ctx: TreasuryInboxService.name,
          msg: 'Inbound message poison',
          programId: classified.programId,
        });

        return { kind: 'ack', programId: classified.programId };
      }

      this.logger.log({
        ctx: TreasuryInboxService.name,
        msg: 'Inbound message stored',
        programId: classified.programId,
      });

      return {
        kind: 'ack-and-apply',
        messageId: classified.messageId,
        programId: classified.programId,
      };
    } catch (err) {
      this.logger.error({
        ctx: TreasuryInboxService.name,
        details: err,
        msg: 'Inbox store failed',
        programId: classified.programId,
      });

      return { kind: 'retry', programId: classified.programId };
    }
  }
}
