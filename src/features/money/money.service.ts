import { Injectable } from '@nestjs/common';

import type { Currency } from './currencies';

import { add, type Amount, type AmountComparison, compare, limitAmount, movementAmount, subtract } from './amount';
import { convert, finalReleaseProgramAmount } from './convert';
import { type FxRate, lookupRate } from './fx-rate';

@Injectable()
export class MoneyService {
  add(left: Amount, right: Amount): Amount {
    return add(left, right);
  }

  compare(left: Amount, right: Amount): AmountComparison {
    return compare(left, right);
  }

  convert(source: Amount, destination: Currency, rate: FxRate | null): Amount {
    return convert(source, destination, rate);
  }

  finalReleaseProgramAmount(outstanding: Amount): Amount {
    return finalReleaseProgramAmount(outstanding);
  }

  limitAmount(minor: unknown, currency: string): Amount {
    return limitAmount(minor, currency);
  }

  lookupRate(invoiceCurrency: Currency, programCurrency: Currency): FxRate | null {
    if (invoiceCurrency === programCurrency) {
      return null;
    }

    return lookupRate(invoiceCurrency, programCurrency, process.env.FX_RATES);
  }

  movementAmount(minor: unknown, currency: string): Amount {
    return movementAmount(minor, currency);
  }

  subtract(minuend: Amount, subtrahend: Amount): Amount {
    return subtract(minuend, subtrahend);
  }
}
