import type { Amount } from '../money/amount';
import type { Currency } from '../money/currencies';
import type { InvoiceDecisionVerdict } from './invoice-decision';

import {
  FxRateMissingError,
  FxRateNotPositiveError,
  FxRateUnsupportedError,
} from '../../error-handler/errors/fx-rate.errors';
import { add, compare, limitAmount, subtract } from '../money/amount';
import { convert, finalReleaseProgramAmount } from '../money/convert';
import { lookupRate } from '../money/fx-rate';
import { deriveAvailable } from '../programs/program-position';

export type ApplicationApplyOutcome =
  | {
      readonly availableMinor: bigint;
      readonly invoiceAmount: Amount;
      readonly kind: 'approve_application';
      readonly programAmount: Amount;
      readonly rate: null | string;
      readonly reservedMinor: bigint;
    }
  | {
      readonly disposition: 'rejected' | 'rejected_insufficient';
      readonly kind: 'reject_application';
    }
  | { readonly kind: 'skipped' };

export type LockedProgramForApply = {
  readonly availableMinor: bigint;
  readonly currency: string;
  readonly id: string;
  readonly limitMinor: bigint;
  readonly reservedMinor: bigint;
};

export type PendingApplicationForApply = {
  readonly amountMinor: bigint;
  readonly id: string;
  readonly invoiceCurrency: string;
  readonly invoiceId: string;
};

export type PendingReleaseForApply = {
  readonly amountMinor: bigint;
  readonly id: string;
  readonly invoiceCurrency: string;
  readonly reservation: {
    readonly id: string;
    readonly invoiceCurrency: string;
    readonly invoiceId: string;
    readonly outstandingInvoiceMinor: bigint;
    readonly outstandingProgramMinor: bigint;
    readonly programCurrency: string;
    readonly status: 'closed' | 'open';
  };
};

export type ReleaseApplyOutcome =
  | {
      readonly availableMinor: bigint;
      readonly closesReservation: boolean;
      readonly freedInvoiceMinor: bigint;
      readonly freedProgramMinor: bigint;
      readonly kind: 'approve_release';
      readonly rate: null | string;
      readonly reservedMinor: bigint;
    }
  | {
      readonly disposition: 'rejected' | 'skipped';
      readonly kind: 'reject_release';
    }
  | { readonly kind: 'skipped' };

type ConversionResult =
  | { readonly kind: 'fx_failure' }
  | { readonly kind: 'ok'; readonly programAmount: Amount; readonly rate: null | string }
  | { readonly kind: 'zero' };

export function decideApplicationApply(input: {
  readonly application: PendingApplicationForApply | undefined;
  readonly decision: InvoiceDecisionVerdict;
  readonly fxRatesSource: string | undefined;
  readonly program: LockedProgramForApply;
}): ApplicationApplyOutcome {
  if (input.application === undefined) {
    return { kind: 'skipped' };
  }

  if (input.decision === 'rejected') {
    return { disposition: 'rejected', kind: 'reject_application' };
  }

  const invoiceCurrency = trimCurrency(input.application.invoiceCurrency);
  const programCurrency = trimCurrency(input.program.currency);
  const invoiceAmount = limitAmount(Number(input.application.amountMinor), invoiceCurrency);

  const conversion = convertInvoiceAmount(invoiceAmount, programCurrency, input.fxRatesSource);

  if (conversion.kind === 'fx_failure' || conversion.kind === 'zero') {
    return { disposition: 'rejected', kind: 'reject_application' };
  }

  const available = limitAmount(Number(input.program.availableMinor), programCurrency);

  if (compare(conversion.programAmount, available) === 'greater') {
    return { disposition: 'rejected_insufficient', kind: 'reject_application' };
  }

  const limit = limitAmount(Number(input.program.limitMinor), programCurrency);
  const reservedBefore = limitAmount(Number(input.program.reservedMinor), programCurrency);
  const reserved = add(reservedBefore, conversion.programAmount);
  const availableAfter = deriveAvailable(limit, reserved);

  return {
    availableMinor: BigInt(availableAfter.minor),
    invoiceAmount,
    kind: 'approve_application',
    programAmount: conversion.programAmount,
    rate: conversion.rate,
    reservedMinor: BigInt(reserved.minor),
  };
}

export function decideReleaseApply(input: {
  readonly decision: InvoiceDecisionVerdict;
  readonly fxRatesSource: string | undefined;
  readonly program: LockedProgramForApply;
  readonly release: PendingReleaseForApply | undefined;
}): ReleaseApplyOutcome {
  if (input.release === undefined) {
    return { kind: 'skipped' };
  }

  if (input.decision === 'rejected') {
    return { disposition: 'rejected', kind: 'reject_release' };
  }

  if (input.release.reservation.status !== 'open') {
    return { disposition: 'skipped', kind: 'reject_release' };
  }

  const reservation = input.release.reservation;
  const invoiceCurrency = trimCurrency(input.release.invoiceCurrency);
  const programCurrency = trimCurrency(reservation.programCurrency);
  const releaseAmount = limitAmount(Number(input.release.amountMinor), invoiceCurrency);
  const outstandingInvoice = limitAmount(Number(reservation.outstandingInvoiceMinor), invoiceCurrency);
  const outstandingProgram = limitAmount(Number(reservation.outstandingProgramMinor), programCurrency);

  const isCompleting = compare(releaseAmount, outstandingInvoice) === 'equal';

  let freedProgram: Amount;
  let rate: null | string;

  if (isCompleting) {
    freedProgram = finalReleaseProgramAmount(outstandingProgram);
    rate = null;
  } else {
    const conversion = convertInvoiceAmount(releaseAmount, programCurrency, input.fxRatesSource);

    if (conversion.kind === 'fx_failure' || conversion.kind === 'zero') {
      return { disposition: 'rejected', kind: 'reject_release' };
    }

    if (compare(conversion.programAmount, outstandingProgram) === 'greater') {
      return { disposition: 'rejected', kind: 'reject_release' };
    }

    freedProgram = conversion.programAmount;
    rate = conversion.rate;
  }

  const limit = limitAmount(Number(input.program.limitMinor), programCurrency);
  const reservedBefore = limitAmount(Number(input.program.reservedMinor), programCurrency);
  const reserved = subtract(reservedBefore, freedProgram);
  const availableAfter = deriveAvailable(limit, reserved);
  const closesReservation =
    releaseAmount.minor === outstandingInvoice.minor && freedProgram.minor === outstandingProgram.minor;

  return {
    availableMinor: BigInt(availableAfter.minor),
    closesReservation,
    freedInvoiceMinor: BigInt(releaseAmount.minor),
    freedProgramMinor: BigInt(freedProgram.minor),
    kind: 'approve_release',
    rate,
    reservedMinor: BigInt(reserved.minor),
  };
}

function convertInvoiceAmount(
  invoiceAmount: Amount,
  programCurrency: Currency,
  fxRatesSource: string | undefined,
): ConversionResult {
  try {
    const rate =
      invoiceAmount.currency === programCurrency
        ? null
        : lookupRate(invoiceAmount.currency, programCurrency, fxRatesSource);
    const programAmount = convert(invoiceAmount, programCurrency, rate);

    if (programAmount.minor === 0) {
      return { kind: 'zero' };
    }

    return {
      kind: 'ok',
      programAmount,
      rate: rate?.token ?? null,
    };
  } catch (err) {
    if (
      err instanceof FxRateMissingError ||
      err instanceof FxRateNotPositiveError ||
      err instanceof FxRateUnsupportedError
    ) {
      return { kind: 'fx_failure' };
    }

    throw err;
  }
}

function trimCurrency(value: string): Currency {
  return limitAmount(0, value.trim()).currency;
}
