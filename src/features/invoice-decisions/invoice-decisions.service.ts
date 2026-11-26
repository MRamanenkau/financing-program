import { Injectable } from '@nestjs/common';

import type { InboxMessage } from '../../../database-manager/generated/client';
import type { InvoiceDecisionApplier } from '../treasury-inbox/invoice-decision-applier';

import { LoggerService } from '../../logger/logger.service';
import { readInvoiceDecision } from './invoice-decision';
import { AlreadyAppliedError, InvoiceDecisionsRepository } from './invoice-decisions.repository';

@Injectable()
export class InvoiceDecisionsService implements InvoiceDecisionApplier {
  constructor(
    private readonly repository: InvoiceDecisionsRepository,
    private readonly logger: LoggerService,
  ) {}

  async apply(row: InboxMessage): Promise<void> {
    const decision = readInvoiceDecision(row.payload);

    if (decision === undefined) {
      throw new Error(`Stored inbox payload is not a readable invoice decision for ${row.messageId}`);
    }

    try {
      const exists = await this.repository.programExists(decision.programId);

      if (!exists) {
        await this.repository.markSkippedWithoutLock(row.messageId);

        return;
      }

      const result = await this.repository.applyUnderProgramLock({
        decision,
        fxRatesSource: process.env.FX_RATES,
      });

      if (result.positionUpdated) {
        this.logger.log({
          ctx: InvoiceDecisionsService.name,
          msg: 'Program position updated',
          programId: decision.programId,
        });
      }
    } catch (err) {
      if (err instanceof AlreadyAppliedError) {
        return;
      }

      throw err;
    }
  }
}
