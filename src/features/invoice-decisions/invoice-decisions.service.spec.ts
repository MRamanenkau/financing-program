import type { InboxMessage } from '../../../database-manager/generated/client';
import type { LoggerService } from '../../logger/logger.service';
import type { InvoiceDecisionsRepository } from './invoice-decisions.repository';

import { INVOICE_DECISION_TYPE } from './invoice-decision';
import { AlreadyAppliedError } from './invoice-decisions.repository';
import { InvoiceDecisionsService } from './invoice-decisions.service';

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

describe('InvoiceDecisionsService', () => {
  const programExists = jest.fn();
  const markSkippedWithoutLock = jest.fn();
  const applyUnderProgramLock = jest.fn();
  const log = jest.fn();

  const repository = {
    applyUnderProgramLock,
    markSkippedWithoutLock,
    programExists,
  } as unknown as InvoiceDecisionsRepository;

  const logger = { log } as unknown as LoggerService;

  const service = new InvoiceDecisionsService(repository, logger);

  beforeEach(() => {
    jest.clearAllMocks();
    programExists.mockResolvedValue(true);
    markSkippedWithoutLock.mockResolvedValue(undefined);
    applyUnderProgramLock.mockResolvedValue({ positionUpdated: false });
  });

  describe('negative cases', () => {
    it('throws when the stored payload is not a readable invoice decision', async () => {
      await expect(service.apply(inboxRow({ payload: { type: 'unknown' } }))).rejects.toThrow(
        /not a readable invoice decision/,
      );

      expect(programExists).not.toHaveBeenCalled();
    });

    it('skips without a program lock when the program is unknown', async () => {
      programExists.mockResolvedValue(false);

      await service.apply(inboxRow());

      expect(markSkippedWithoutLock).toHaveBeenCalledWith('msg-001');
      expect(applyUnderProgramLock).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    });

    it('swallows AlreadyAppliedError so the consumer does not pause', async () => {
      applyUnderProgramLock.mockRejectedValue(new AlreadyAppliedError('msg-001'));

      await expect(service.apply(inboxRow())).resolves.toBeUndefined();
      expect(log).not.toHaveBeenCalled();
    });

    it('does not log when the position is unchanged', async () => {
      applyUnderProgramLock.mockResolvedValue({ positionUpdated: false });

      await service.apply(inboxRow());

      expect(log).not.toHaveBeenCalled();
    });
  });

  describe('positive cases', () => {
    it('applies under the program lock when the program exists', async () => {
      await service.apply(inboxRow());

      expect(applyUnderProgramLock).toHaveBeenCalledWith({
        decision: {
          decision: 'approved',
          invoiceId: 'inv-1001',
          messageId: 'msg-001',
          programId: 'prog-usd-1',
          subject: 'application',
          type: INVOICE_DECISION_TYPE,
        },
        fxRatesSource: process.env.FX_RATES,
      });
    });

    it('logs the program id when reserved and available move', async () => {
      applyUnderProgramLock.mockResolvedValue({ positionUpdated: true });

      await service.apply(inboxRow());

      expect(log).toHaveBeenCalledWith({
        ctx: InvoiceDecisionsService.name,
        msg: 'Program position updated',
        programId: 'prog-usd-1',
      });
    });
  });
});
