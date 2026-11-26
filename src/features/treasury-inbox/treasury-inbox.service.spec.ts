import type { InboxMessage } from '../../../database-manager/generated/client';
import type { LoggerService } from '../../logger/logger.service';
import type { InboxRepository } from './inbox.repository';
import type { InvoiceDecisionApplier } from './invoice-decision-applier';

import { INVOICE_DECISION_TYPE } from './classify-inbound';
import { TreasuryInboxService } from './treasury-inbox.service';

function inboxRow(overrides: Partial<InboxMessage> = {}): InboxMessage {
  return {
    appliedAt: null,
    disposition: null,
    messageId: 'msg-001',
    payload: {
      decision: 'approved',
      invoiceId: 'inv-1001',
      messageId: 'msg-001',
      programId: 'prog-usd-1',
      subject: 'application',
      type: INVOICE_DECISION_TYPE,
    },
    poison: false,
    programId: 'prog-usd-1',
    storedAt: new Date('2026-11-26T12:00:00.000Z'),
    type: INVOICE_DECISION_TYPE,
    ...overrides,
  };
}

describe('TreasuryInboxService', () => {
  const insert = jest.fn();
  const listUnapplied = jest.fn();
  const findByMessageId = jest.fn();
  const apply = jest.fn();
  const error = jest.fn();
  const log = jest.fn();

  const repository = {
    findByMessageId,
    insert,
    listUnapplied,
  } as unknown as InboxRepository;

  const applier = { apply } as unknown as InvoiceDecisionApplier;
  const logger = { error, log } as unknown as LoggerService;

  let service: TreasuryInboxService;

  beforeEach(() => {
    jest.clearAllMocks();
    insert.mockResolvedValue('inserted');
    listUnapplied.mockResolvedValue([]);
    findByMessageId.mockResolvedValue(undefined);
    apply.mockResolvedValue(undefined);
    service = new TreasuryInboxService(repository, applier, logger);
  });

  describe('negative cases', () => {
    it('returns retry when the store throws', async () => {
      insert.mockRejectedValue(new Error('db down'));

      const decision = await service.decide({
        key: 'prog-usd-1',
        offset: '1',
        partition: 0,
        topic: 'treasury.inbound',
        value: JSON.stringify({
          decision: 'approved',
          invoiceId: 'inv-1001',
          messageId: 'msg-001',
          programId: 'prog-usd-1',
          subject: 'application',
          type: INVOICE_DECISION_TYPE,
        }),
      });

      expect(decision).toEqual({ kind: 'retry', programId: 'prog-usd-1' });
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'Inbox store failed',
          programId: 'prog-usd-1',
        }),
      );
    });

    it('acks without inserting again when messageId is already stored', async () => {
      insert.mockResolvedValue('duplicate');

      const decision = await service.decide({
        key: 'prog-usd-1',
        offset: '1',
        partition: 0,
        topic: 'treasury.inbound',
        value: JSON.stringify({
          decision: 'approved',
          invoiceId: 'inv-1001',
          messageId: 'msg-001',
          programId: 'prog-usd-1',
          subject: 'application',
          type: INVOICE_DECISION_TYPE,
        }),
      });

      expect(decision).toEqual({ kind: 'ack', programId: 'prog-usd-1' });
      expect(insert).toHaveBeenCalledTimes(1);
    });

    it('stops the startup sweep on the first apply failure', async () => {
      const first = inboxRow({ messageId: 'msg-001' });
      const second = inboxRow({ messageId: 'msg-002' });
      listUnapplied.mockResolvedValue([first, second]);
      apply.mockRejectedValueOnce(new Error('apply failed'));

      await expect(service.applyPending()).rejects.toThrow('apply failed');
      expect(apply).toHaveBeenCalledTimes(1);
      expect(apply).toHaveBeenCalledWith(first);
    });

    it('acks a limit_update payload as poison without apply', async () => {
      const body = {
        messageId: 'msg-limit-1',
        programId: 'prog-usd-1',
        type: 'limit_update',
      };

      const decision = await service.decide({
        key: 'prog-usd-1',
        offset: '3',
        partition: 0,
        topic: 'treasury.inbound',
        value: JSON.stringify(body),
      });

      expect(decision).toEqual({ kind: 'ack', programId: 'prog-usd-1' });
      expect(insert).toHaveBeenCalledWith({
        messageId: 'msg-limit-1',
        payload: body,
        poison: true,
        programId: 'prog-usd-1',
        type: 'limit_update',
      });
      expect(apply).not.toHaveBeenCalled();
    });
  });

  describe('positive cases', () => {
    it('acks a newly inserted poison row without apply', async () => {
      const decision = await service.decide({
        key: null,
        offset: '9',
        partition: 0,
        topic: 'treasury.inbound',
        value: 'not-json',
      });

      expect(decision).toEqual({ kind: 'ack', programId: 'unknown' });
      expect(insert).toHaveBeenCalledWith({
        messageId: 'poison:treasury.inbound:0:9',
        payload: { raw: 'not-json' },
        poison: true,
        programId: 'unknown',
        type: 'unknown',
      });
    });

    it('returns ack-and-apply for a newly stored applicable row', async () => {
      const decision = await service.decide({
        key: null,
        offset: '1',
        partition: 0,
        topic: 'treasury.inbound',
        value: JSON.stringify({
          decision: 'approved',
          invoiceId: 'inv-1001',
          messageId: 'msg-001',
          programId: 'prog-usd-1',
          subject: 'application',
          type: INVOICE_DECISION_TYPE,
        }),
      });

      expect(decision).toEqual({
        kind: 'ack-and-apply',
        messageId: 'msg-001',
        programId: 'prog-usd-1',
      });
    });

    it('stores a new application decision without calling apply', async () => {
      const body = {
        decision: 'approved',
        invoiceId: 'inv-1001',
        messageId: 'msg-001',
        programId: 'prog-usd-1',
        subject: 'application',
        type: INVOICE_DECISION_TYPE,
      };

      const decision = await service.decide({
        key: 'prog-usd-1',
        offset: '1',
        partition: 0,
        topic: 'treasury.inbound',
        value: JSON.stringify(body),
      });

      expect(decision).toEqual({
        kind: 'ack-and-apply',
        messageId: 'msg-001',
        programId: 'prog-usd-1',
      });
      expect(insert).toHaveBeenCalledWith({
        messageId: 'msg-001',
        payload: body,
        poison: false,
        programId: 'prog-usd-1',
        type: INVOICE_DECISION_TYPE,
      });
      expect(apply).not.toHaveBeenCalled();
    });

    it('applies unapplied rows in repository order', async () => {
      const first = inboxRow({ messageId: 'msg-001', programId: 'a' });
      const second = inboxRow({ messageId: 'msg-002', programId: 'b' });
      listUnapplied.mockResolvedValue([first, second]);

      await service.applyPending();

      expect(apply).toHaveBeenNthCalledWith(1, first);
      expect(apply).toHaveBeenNthCalledWith(2, second);
      expect(log).toHaveBeenCalledWith({
        ctx: TreasuryInboxService.name,
        msg: 'Inbound startup apply',
        programId: 'a',
      });
      expect(log).toHaveBeenCalledWith({
        ctx: TreasuryInboxService.name,
        msg: 'Inbound startup apply',
        programId: 'b',
      });
    });

    it('applies a stored row by message id', async () => {
      const row = inboxRow();
      findByMessageId.mockResolvedValue(row);

      await service.applyStored('msg-001');

      expect(apply).toHaveBeenCalledWith(row);
    });
  });
});
