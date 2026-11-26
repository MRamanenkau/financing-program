import { INVOICE_DECISION_TYPE, readInvoiceDecision } from './invoice-decision';

function applicationBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    decision: 'approved',
    invoiceId: 'inv-1001',
    messageId: 'msg-001',
    programId: 'local-fixture',
    subject: 'application',
    type: INVOICE_DECISION_TYPE,
    ...overrides,
  };
}

describe('readInvoiceDecision', () => {
  describe('negative cases', () => {
    it('returns undefined when a required field is missing', () => {
      expect(
        readInvoiceDecision({
          messageId: 'msg-001',
          programId: 'local-fixture',
          type: INVOICE_DECISION_TYPE,
        }),
      ).toBeUndefined();
    });

    it('returns undefined when type is not invoice_decision', () => {
      expect(readInvoiceDecision(applicationBody({ type: 'bulk_part' }))).toBeUndefined();
    });

    it('returns undefined when decision is not an allowed enum', () => {
      expect(readInvoiceDecision(applicationBody({ decision: 'maybe' }))).toBeUndefined();
    });

    it('returns undefined when subject is not an allowed enum', () => {
      expect(readInvoiceDecision(applicationBody({ subject: 'bulk' }))).toBeUndefined();
    });

    it('returns undefined when a release has no repaymentId', () => {
      expect(readInvoiceDecision(applicationBody({ subject: 'release' }))).toBeUndefined();
    });

    it('returns undefined for a non-object body', () => {
      expect(readInvoiceDecision(null)).toBeUndefined();
      expect(readInvoiceDecision('invoice_decision')).toBeUndefined();
    });
  });

  describe('positive cases', () => {
    it('returns the canonical application decision', () => {
      expect(readInvoiceDecision(applicationBody())).toEqual({
        decision: 'approved',
        invoiceId: 'inv-1001',
        messageId: 'msg-001',
        programId: 'local-fixture',
        subject: 'application',
        type: INVOICE_DECISION_TYPE,
      });
    });

    it('returns the canonical release decision with repaymentId', () => {
      expect(
        readInvoiceDecision(
          applicationBody({
            decision: 'approved',
            messageId: 'msg-002',
            repaymentId: 'repay-1',
            subject: 'release',
          }),
        ),
      ).toEqual({
        decision: 'approved',
        invoiceId: 'inv-1001',
        messageId: 'msg-002',
        programId: 'local-fixture',
        repaymentId: 'repay-1',
        subject: 'release',
        type: INVOICE_DECISION_TYPE,
      });
    });

    it('omits bulk field names from the canonical record', () => {
      const body = applicationBody({
        bulkId: 'bulk-1',
        lines: [{ invoiceId: 'inv-2' }],
        partCount: 3,
        partIndex: 1,
        reservedTotal: 100,
        revision: 9,
        watermark: 'wm-1',
      });

      expect(readInvoiceDecision(body)).toEqual({
        decision: 'approved',
        invoiceId: 'inv-1001',
        messageId: 'msg-001',
        programId: 'local-fixture',
        subject: 'application',
        type: INVOICE_DECISION_TYPE,
      });
    });
  });
});
