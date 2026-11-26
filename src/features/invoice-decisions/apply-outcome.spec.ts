import { AmountUnderflowError } from '../money/amount';
import { decideApplicationApply, decideReleaseApply } from './apply-outcome';

const program = {
  availableMinor: 1_000_000_000n,
  currency: 'USD',
  id: 'local-fixture',
  limitMinor: 1_000_000_000n,
  reservedMinor: 0n,
};

const pendingApplication = {
  amountMinor: 20_000_000n,
  id: 'app-1',
  invoiceCurrency: 'EUR',
  invoiceId: 'inv-1',
};

describe('decideApplicationApply', () => {
  describe('negative cases', () => {
    it('skips when no pending application matches', () => {
      expect(
        decideApplicationApply({
          application: undefined,
          decision: 'approved',
          fxRatesSource: 'EUR/USD:1.08',
          program,
        }),
      ).toEqual({ kind: 'skipped' });
    });

    it('rejects a treasury rejection without moving capacity', () => {
      expect(
        decideApplicationApply({
          application: pendingApplication,
          decision: 'rejected',
          fxRatesSource: 'EUR/USD:1.08',
          program,
        }),
      ).toEqual({ disposition: 'rejected', kind: 'reject_application' });
    });

    it('rejects when FX_RATES is missing for the pair', () => {
      expect(
        decideApplicationApply({
          application: pendingApplication,
          decision: 'approved',
          fxRatesSource: undefined,
          program,
        }),
      ).toEqual({ disposition: 'rejected', kind: 'reject_application' });
    });

    it('rejects a zero conversion', () => {
      expect(
        decideApplicationApply({
          application: {
            amountMinor: 1n,
            id: 'app-1',
            invoiceCurrency: 'JPY',
            invoiceId: 'inv-1',
          },
          decision: 'approved',
          fxRatesSource: 'JPY/USD:0.00001',
          program,
        }),
      ).toEqual({ disposition: 'rejected', kind: 'reject_application' });
    });

    it('rejects insufficient available with rejected_insufficient', () => {
      expect(
        decideApplicationApply({
          application: {
            amountMinor: 50n,
            id: 'app-1',
            invoiceCurrency: 'USD',
            invoiceId: 'inv-1',
          },
          decision: 'approved',
          fxRatesSource: undefined,
          program: {
            ...program,
            availableMinor: 40n,
            limitMinor: 40n,
            reservedMinor: 0n,
          },
        }),
      ).toEqual({ disposition: 'rejected_insufficient', kind: 'reject_application' });
    });
  });

  describe('positive cases', () => {
    it('converts FR-28 EUR to USD at 1.08 and opens the hold', () => {
      expect(
        decideApplicationApply({
          application: pendingApplication,
          decision: 'approved',
          fxRatesSource: 'EUR/USD:1.08',
          program,
        }),
      ).toEqual({
        availableMinor: 978_400_000n,
        invoiceAmount: { currency: 'EUR', minor: 20_000_000 },
        kind: 'approve_application',
        programAmount: { currency: 'USD', minor: 21_600_000 },
        rate: '1.08',
        reservedMinor: 21_600_000n,
      });
    });

    it('uses the invoice amount for same-currency apply without reading FX_RATES', () => {
      expect(
        decideApplicationApply({
          application: {
            amountMinor: 100n,
            id: 'app-1',
            invoiceCurrency: 'USD',
            invoiceId: 'inv-1',
          },
          decision: 'approved',
          fxRatesSource: undefined,
          program,
        }),
      ).toEqual({
        availableMinor: 999_999_900n,
        invoiceAmount: { currency: 'USD', minor: 100 },
        kind: 'approve_application',
        programAmount: { currency: 'USD', minor: 100 },
        rate: null,
        reservedMinor: 100n,
      });
    });
  });
});

describe('decideReleaseApply', () => {
  const openReservation = {
    id: 'res-1',
    invoiceCurrency: 'EUR',
    invoiceId: 'inv-1',
    outstandingInvoiceMinor: 10_000_000n,
    outstandingProgramMinor: 10_800_000n,
    programCurrency: 'USD',
    status: 'open' as const,
  };

  const pendingRelease = {
    amountMinor: 10_000_000n,
    id: 'rel-1',
    invoiceCurrency: 'EUR',
    reservation: openReservation,
  };

  describe('negative cases', () => {
    it('skips when no pending release matches', () => {
      expect(
        decideReleaseApply({
          decision: 'approved',
          fxRatesSource: 'EUR/USD:1.10',
          program,
          release: undefined,
        }),
      ).toEqual({ kind: 'skipped' });
    });

    it('rejects a treasury rejection and clears pending', () => {
      expect(
        decideReleaseApply({
          decision: 'rejected',
          fxRatesSource: 'EUR/USD:1.10',
          program: { ...program, availableMinor: 978_400_000n, reservedMinor: 21_600_000n },
          release: pendingRelease,
        }),
      ).toEqual({ disposition: 'rejected', kind: 'reject_release' });
    });

    it('rejects a closed reservation with skipped disposition', () => {
      expect(
        decideReleaseApply({
          decision: 'approved',
          fxRatesSource: 'EUR/USD:1.10',
          program,
          release: {
            ...pendingRelease,
            reservation: { ...openReservation, status: 'closed' },
          },
        }),
      ).toEqual({ disposition: 'skipped', kind: 'reject_release' });
    });

    it('rejects a partial release that overflows outstanding program', () => {
      expect(
        decideReleaseApply({
          decision: 'approved',
          fxRatesSource: 'EUR/USD:1.20',
          program: { ...program, availableMinor: 999_999_950n, reservedMinor: 50n },
          release: {
            amountMinor: 50n,
            id: 'rel-1',
            invoiceCurrency: 'EUR',
            reservation: {
              id: 'res-1',
              invoiceCurrency: 'EUR',
              invoiceId: 'inv-1',
              outstandingInvoiceMinor: 100n,
              outstandingProgramMinor: 50n,
              programCurrency: 'USD',
              status: 'open',
            },
          },
        }),
      ).toEqual({ disposition: 'rejected', kind: 'reject_release' });
    });

    it('throws when reserved is below the freed program amount', () => {
      expect(() =>
        decideReleaseApply({
          decision: 'approved',
          fxRatesSource: undefined,
          program: {
            ...program,
            availableMinor: 1_000_000_000n,
            reservedMinor: 10n,
          },
          release: {
            amountMinor: 100n,
            id: 'rel-1',
            invoiceCurrency: 'USD',
            reservation: {
              id: 'res-1',
              invoiceCurrency: 'USD',
              invoiceId: 'inv-1',
              outstandingInvoiceMinor: 100n,
              outstandingProgramMinor: 100n,
              programCurrency: 'USD',
              status: 'open',
            },
          },
        }),
      ).toThrow(AmountUnderflowError);
    });
  });

  describe('positive cases', () => {
    it('frees outstanding program via Final release even when the env rate changed', () => {
      expect(
        decideReleaseApply({
          decision: 'approved',
          fxRatesSource: 'EUR/USD:1.10',
          program: {
            ...program,
            availableMinor: 989_200_000n,
            reservedMinor: 10_800_000n,
          },
          release: pendingRelease,
        }),
      ).toEqual({
        availableMinor: 1_000_000_000n,
        closesReservation: true,
        freedInvoiceMinor: 10_000_000n,
        freedProgramMinor: 10_800_000n,
        kind: 'approve_release',
        rate: null,
        reservedMinor: 0n,
      });
    });

    it('converts a partial same-currency release without reading FX_RATES', () => {
      expect(
        decideReleaseApply({
          decision: 'approved',
          fxRatesSource: undefined,
          program: {
            ...program,
            availableMinor: 999_999_900n,
            reservedMinor: 100n,
          },
          release: {
            amountMinor: 40n,
            id: 'rel-1',
            invoiceCurrency: 'USD',
            reservation: {
              id: 'res-1',
              invoiceCurrency: 'USD',
              invoiceId: 'inv-1',
              outstandingInvoiceMinor: 100n,
              outstandingProgramMinor: 100n,
              programCurrency: 'USD',
              status: 'open',
            },
          },
        }),
      ).toEqual({
        availableMinor: 999_999_940n,
        closesReservation: false,
        freedInvoiceMinor: 40n,
        freedProgramMinor: 40n,
        kind: 'approve_release',
        rate: null,
        reservedMinor: 60n,
      });
    });
  });
});
