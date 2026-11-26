import { isExternalId } from '../../common/validators/external-id';

export const INVOICE_DECISION_TYPE = 'invoice_decision';

export type InvoiceDecision = {
  readonly decision: InvoiceDecisionVerdict;
  readonly invoiceId: string;
  readonly messageId: string;
  readonly programId: string;
  readonly repaymentId?: string;
  readonly subject: InvoiceDecisionSubject;
  readonly type: typeof INVOICE_DECISION_TYPE;
};
export type InvoiceDecisionSubject = 'application' | 'release';

export type InvoiceDecisionVerdict = 'approved' | 'rejected';

export function readInvoiceDecision(body: unknown): InvoiceDecision | undefined {
  if (!isPlainObject(body)) {
    return undefined;
  }

  if (body.type !== INVOICE_DECISION_TYPE) {
    return undefined;
  }

  if (!isExternalId(body.messageId) || !isExternalId(body.programId) || !isExternalId(body.invoiceId)) {
    return undefined;
  }

  if (body.decision !== 'approved' && body.decision !== 'rejected') {
    return undefined;
  }

  if (body.subject !== 'application' && body.subject !== 'release') {
    return undefined;
  }

  if (body.subject === 'application') {
    return {
      decision: body.decision,
      invoiceId: body.invoiceId,
      messageId: body.messageId,
      programId: body.programId,
      subject: 'application',
      type: INVOICE_DECISION_TYPE,
    };
  }

  if (!isExternalId(body.repaymentId)) {
    return undefined;
  }

  return {
    decision: body.decision,
    invoiceId: body.invoiceId,
    messageId: body.messageId,
    programId: body.programId,
    repaymentId: body.repaymentId,
    subject: 'release',
    type: INVOICE_DECISION_TYPE,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
