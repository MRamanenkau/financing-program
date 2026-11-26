import {
  classifyInbound,
  INVOICE_DECISION_TYPE,
  POISON_RAW_MAX_BYTES,
  truncateUtf8,
  UNKNOWN_ID,
} from './classify-inbound';

const baseMeta = {
  offset: '42',
  partition: 0,
  topic: 'treasury.inbound',
};

function applicableBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    decision: 'approved',
    invoiceId: 'inv-1001',
    messageId: 'msg-001',
    programId: 'prog-usd-1',
    subject: 'application',
    type: INVOICE_DECISION_TYPE,
    ...overrides,
  };
}

describe('classifyInbound', () => {
  describe('negative cases', () => {
    it('stores a non-JSON body as truncated raw utf8', () => {
      const raw = 'not-json';
      const classified = classifyInbound({
        ...baseMeta,
        key: 'prog-usd-1',
        value: raw,
      });

      expect(classified).toEqual({
        kind: 'poison',
        messageId: 'poison:treasury.inbound:0:42',
        payload: { raw },
        poison: true,
        programId: 'prog-usd-1',
        type: UNKNOWN_ID,
      });
    });

    it('truncates raw payload at 8192 bytes', () => {
      const raw = 'x'.repeat(POISON_RAW_MAX_BYTES + 100);
      const classified = classifyInbound({
        ...baseMeta,
        key: null,
        value: raw,
      });

      expect(classified.kind).toBe('poison');
      expect(classified.payload).toEqual({ raw: truncateUtf8(raw, POISON_RAW_MAX_BYTES) });
      expect(Buffer.from((classified.payload as { raw: string }).raw, 'utf8')).toHaveLength(POISON_RAW_MAX_BYTES);
    });

    it('treats unknown type including limit_update as poison', () => {
      const body = applicableBody({ type: 'limit_update' });
      const classified = classifyInbound({
        ...baseMeta,
        key: 'prog-usd-1',
        value: JSON.stringify(body),
      });

      expect(classified).toEqual({
        kind: 'poison',
        messageId: 'msg-001',
        payload: body,
        poison: true,
        programId: 'prog-usd-1',
        type: 'limit_update',
      });
    });

    it('treats missing required fields as poison', () => {
      const body = {
        messageId: 'msg-001',
        programId: 'prog-usd-1',
        type: INVOICE_DECISION_TYPE,
      };
      const classified = classifyInbound({
        ...baseMeta,
        key: null,
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('poison');
      expect(classified.messageId).toBe('msg-001');
      expect(classified.type).toBe(INVOICE_DECISION_TYPE);
    });

    it('treats a release without repaymentId as poison', () => {
      const body = applicableBody({ subject: 'release' });
      const classified = classifyInbound({
        ...baseMeta,
        key: 'prog-usd-1',
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('poison');
      expect(classified.poison).toBe(true);
    });

    it('treats a bad decision enum as poison', () => {
      const body = applicableBody({ decision: 'maybe' });
      const classified = classifyInbound({
        ...baseMeta,
        key: 'prog-usd-1',
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('poison');
      expect(classified.poison).toBe(true);
    });

    it('treats a bad subject enum as poison', () => {
      const body = applicableBody({ subject: 'bulk' });
      const classified = classifyInbound({
        ...baseMeta,
        key: 'prog-usd-1',
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('poison');
      expect(classified.poison).toBe(true);
    });

    it('treats bulk_part type as poison', () => {
      const body = applicableBody({ type: 'bulk_part' });
      const classified = classifyInbound({
        ...baseMeta,
        key: 'prog-usd-1',
        value: JSON.stringify(body),
      });

      expect(classified).toEqual({
        kind: 'poison',
        messageId: 'msg-001',
        payload: body,
        poison: true,
        programId: 'prog-usd-1',
        type: 'bulk_part',
      });
    });

    it('treats key and body programId mismatch as poison', () => {
      const body = applicableBody();
      const classified = classifyInbound({
        ...baseMeta,
        key: 'other-program',
        value: JSON.stringify(body),
      });

      expect(classified).toEqual({
        kind: 'poison',
        messageId: 'msg-001',
        payload: body,
        poison: true,
        programId: 'prog-usd-1',
        type: INVOICE_DECISION_TYPE,
      });
    });

    it('keeps the last 128 characters of a long synthetic poison id', () => {
      const longTopic = 't'.repeat(200);
      const classified = classifyInbound({
        key: null,
        offset: '999',
        partition: 7,
        topic: longTopic,
        value: 'not-json',
      });

      expect(classified.messageId).toBe(`poison:${longTopic}:7:999`.slice(-128));
      expect(classified.messageId).toHaveLength(128);
      expect(classified.messageId.endsWith(':7:999')).toBe(true);
    });

    it('falls back poison type to unknown when body type is unusable', () => {
      const body = { messageId: 'msg-001', programId: 'prog-usd-1', type: 'bad/type' };
      const classified = classifyInbound({
        ...baseMeta,
        key: null,
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('poison');
      expect(classified.type).toBe(UNKNOWN_ID);
      expect(classified.programId).toBe('prog-usd-1');
    });

    it('falls back poison programId to unknown when body and key are unusable', () => {
      const classified = classifyInbound({
        ...baseMeta,
        key: 'bad/key',
        value: 'not-json',
      });

      expect(classified.programId).toBe(UNKNOWN_ID);
    });
  });

  describe('positive cases', () => {
    it('classifies a valid application decision', () => {
      const body = applicableBody();
      const classified = classifyInbound({
        ...baseMeta,
        key: 'prog-usd-1',
        value: JSON.stringify(body),
      });

      expect(classified).toEqual({
        kind: 'applicable',
        messageId: 'msg-001',
        payload: body,
        poison: false,
        programId: 'prog-usd-1',
        type: INVOICE_DECISION_TYPE,
      });
    });

    it('classifies a valid release decision with repaymentId', () => {
      const body = applicableBody({
        repaymentId: 'repay-1',
        subject: 'release',
      });
      const classified = classifyInbound({
        ...baseMeta,
        key: 'prog-usd-1',
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('applicable');
      expect(classified.poison).toBe(false);
    });

    it('accepts a missing Kafka key when body programId is usable', () => {
      const body = applicableBody();
      const classified = classifyInbound({
        ...baseMeta,
        key: null,
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('applicable');
      expect(classified.programId).toBe('prog-usd-1');
    });

    it('ignores extra JSON properties on an applicable body', () => {
      const body = applicableBody({ extra: 'ignored', revision: 9 });
      const classified = classifyInbound({
        ...baseMeta,
        key: null,
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('applicable');
      expect(classified.payload).toEqual(body);
    });

    it('keeps bulk field names on an applicable invoice_decision body', () => {
      const body = applicableBody({
        bulkId: 'bulk-1',
        partCount: 2,
        partIndex: 0,
        watermark: 'wm-1',
      });
      const classified = classifyInbound({
        ...baseMeta,
        key: null,
        value: JSON.stringify(body),
      });

      expect(classified.kind).toBe('applicable');
      expect(classified.poison).toBe(false);
      expect(classified.payload).toEqual(body);
    });
  });
});
