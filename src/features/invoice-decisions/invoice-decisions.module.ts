import { Module } from '@nestjs/common';

import { PrismaModule } from '../../modules/prisma/prisma.module';
import { INVOICE_DECISION_APPLIER } from '../treasury-inbox/invoice-decision-applier';
import { InvoiceDecisionsRepository } from './invoice-decisions.repository';
import { InvoiceDecisionsService } from './invoice-decisions.service';

@Module({
  exports: [INVOICE_DECISION_APPLIER],
  imports: [PrismaModule],
  providers: [
    InvoiceDecisionsRepository,
    InvoiceDecisionsService,
    {
      provide: INVOICE_DECISION_APPLIER,
      useExisting: InvoiceDecisionsService,
    },
  ],
})
export class InvoiceDecisionsModule {}
