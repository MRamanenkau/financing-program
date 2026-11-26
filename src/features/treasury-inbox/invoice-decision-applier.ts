import type { InboxMessage } from '../../../database-manager/generated/client';

export const INVOICE_DECISION_APPLIER = Symbol('INVOICE_DECISION_APPLIER');

export type InvoiceDecisionApplier = {
  apply(row: InboxMessage): Promise<void>;
};
