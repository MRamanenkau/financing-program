<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ⏸ hold · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/features/money`, `src/error-handler`, config (`FX_RATES`)

# Specification: Money and FX

## Intent

Define money as integer minor units plus an ISO 4217 currency, currency exponents, configured FX rates from the environment, half-even conversion into the program currency, and the final-release rule that returns the remaining program-currency balance without converting again. Later application, release, and decision specifications call these operations. This document adds no HTTP route and no Kafka topic. It is not permission to build.

## Requirements covered

- **FR-2.** Limit, reserved, and available are in the program currency and in integer minor units. USD uses 2 decimal places, JPY uses 0, KWD uses 3.
- **FR-13.** A missing, zero, negative, or unsupported configured FX rate fails the approval and rejects the application.
- **FR-14.** When the invoice currency equals the program currency, no rate is required and the reserved amount is the invoice amount.
- **FR-17 (rate source).** On approval, conversion uses the configured exchange rate in force at that moment.
- **FR-28.** Reserving 200,000 EUR against a USD program at a configured rate of 1.08 holds 216,000 USD when approved.
- **FR-29.** Repaying 100,000 EUR releases the program amount converted at the rate then in force. The remaining repayment frees the remaining USD hold.
- **FR-30.** A JPY invoice reserves whole yen. Conversion rounding uses half-even to the program currency’s minor unit.
- **NFR-1.** Money is stored as an integer number of minor units plus an ISO 4217 currency. Floating-point amounts are rejected.
- **NFR-2.** Rounding is half-even to the destination currency’s minor unit. The final release removes any residue so a completed invoice has an outstanding balance of zero.
- **Invariant 3.** Amounts on applications and releases are greater than zero. A limit may be zero.
- **Invariant 4.** The rate recorded on an approved conversion is retained with that approval and is not rewritten. A later release reads the configured rate again.

## Out of scope

- Any HTTP route under `/api/v1` and any Kafka topic, consumer group, or client library.
- Persisting an application, reservation, release, program, inbox, or outbox row.
- A live FX provider. Rates come only from `FX_RATES`.
- Invoice approval, advance rates, interest, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- No earlier file under `docs/plans/001-program-capacity/specs/`.

## Model

### Amount

An amount is a pair `(minor, currency)`:

- `minor` — a non-negative integer number of minor units of `currency`.
- `currency` — an ISO 4217 alphabetic code from the closed set in Agent’s call AC-1.

A movement amount (application amount, repayment, release) must be greater than zero. A program limit may be zero and is constructed only through the limit constructor below.

### Currency exponents

| Currency | Exponent | Meaning |
| --- | --- | --- |
| EUR | 2 | 1 major unit = 100 minor units |
| JPY | 0 | 1 major unit = 1 minor unit (whole yen) |
| KWD | 3 | 1 major unit = 1,000 minor units |
| USD | 2 | 1 major unit = 100 minor units |

Major-unit value = `minor / 10^exponent`.

### Configured rate (`FX_RATES`)

Environment variable `FX_RATES` is a comma-separated list of pairs:

```
EUR/USD:1.08,JPY/USD:0.0067
```

Parse the value at approval time as follows:

1. Split on commas. Trim each entry. An empty entry after trim is ignored.
2. For each remaining entry, trim around `/` and `:`. A usable entry is `BASE/COUNTER:RATE` where:
   - `BASE` and `COUNTER` are codes from the closed uppercase set (Agent’s call AC-1).
   - `BASE` differs from `COUNTER`.
   - `RATE` is an optional leading `-` plus digits and at most one decimal point. A leading `+`, an exponent, or a second decimal point makes that entry unusable. An unusable entry is ignored for lookup of other pairs.
3. Process start still succeeds when the variable is missing, empty, or has no usable entry after this parse.
4. `RATE` is counter major units per 1 base major unit, parsed as the exact rational `coefficient / 10^scale` (never a binary floating-point value). The recorded rate string on an approved conversion is that trimmed `RATE` token (`1.0800` stays `1.0800`). Same-currency approval stores null and does not consult `FX_RATES`.

Same-currency conversions do not consult `FX_RATES`. The rate is read at approval time. A later env change can make a release use a different rate than the application approval.

### Conversion product

All arithmetic uses non-negative integers. Destination minor units are:

```
halfEven(sourceMinor * coefficient, sourceExponent + scale - destinationExponent)
```

where `halfEven(numer, exp)` divides `numer` by `10^exp` with banker’s rounding to an integer when `exp > 0`, multiplies when `exp < 0` (no rounding), and returns `numer` when `exp = 0`.

Half-even: remainder strictly below half keeps the truncated quotient; remainder strictly above half adds one; remainder exactly half goes to the even neighbor of the truncated quotient.

## Operations

### Construct movement amount

Input: integer minor-unit value and currency.

- Accept a non-negative integer in `[1, 9_007_199_254_740_991]` for an application or release amount.
- Reject a non-integer token (decimal point, exponent notation, string), a negative value, and zero.
- Reject a currency outside the closed set.

### Construct limit amount

Input: integer minor-unit value and currency.

- Accept a non-negative integer in `[0, 9_007_199_254_740_991]`, including zero.
- Reject the same non-integer and negative cases as above.
- Only the program layer uses this constructor. Application and release never call it.

### Add

Input: two amounts.

- Require the same currency. Otherwise refuse.
- Sum the minor units. Refuse if the sum exceeds `9_007_199_254_740_991`.
- Return an amount in that currency.

### Subtract

Input: minuend and subtrahend amounts.

- Require the same currency. Otherwise refuse.
- Refuse if the subtrahend is greater than the minuend (result would be negative).
- Return the difference in that currency. Zero is allowed as a result of subtract (for example after a final release clears the hold).

### Compare

Input: two amounts.

- Require the same currency. Otherwise refuse.
- Return whether the first is less than, equal to, or greater than the second by minor-unit order.

### Lookup rate

Input: invoice currency, program currency.

- Same currency: return no rate (null). Do not read `FX_RATES`.
- Different currencies: parse `FX_RATES` as in Model. Find usable entries whose base is the invoice currency and whose counter is the program currency.
  - No usable entry for that pair: refuse with `FX_RATE_MISSING`.
  - Two or more usable entries for the same pair: refuse with `FX_RATE_UNSUPPORTED`.
  - One usable entry whose `RATE` has a leading `-`: refuse with `FX_RATE_NOT_POSITIVE`.
  - One usable entry whose rate is zero: refuse with `FX_RATE_NOT_POSITIVE`.
  - One usable entry whose rate fails the unsupported criteria in R-8: refuse with `FX_RATE_UNSUPPORTED`.
  - Otherwise return that rate. The recorded token is the trimmed `RATE` string from the entry.

### Convert

Input: source amount, destination currency, optional rate from Lookup rate.

- Same currency: refuse if a rate is supplied; return the source minor units unchanged as the destination amount.
- Different currencies: require a rate from Lookup rate. Convert with the formula above.
- Refuse a zero, negative, or unsupported rate before converting.

### Final release program-currency amount

Input: the outstanding program-currency balance of the reservation.

- Return that balance as-is.
- Do not convert the remaining invoice amount again.
- After this amount is applied, the outstanding program-currency balance is zero.

## Rules

- **R-1 (NFR-1).** An amount is an integer number of minor units plus a currency from the closed set. Binary floating-point amounts are rejected.
- **R-2 (FR-2).** USD uses exponent 2, JPY uses 0, KWD uses 3. EUR uses exponent 2 (Agent’s call AC-1).
- **R-3 (invariant 3).** An application or release amount must be greater than zero. A program limit may be zero and is constructed only as a limit amount.
- **R-4.** Add, subtract, and compare require the same currency. Mixed currencies are refused.
- **R-5 (FR-14).** When invoice currency equals program currency, no rate is required and the program-currency amount equals the invoice amount.
- **R-6 (FR-17).** When currencies differ, Lookup rate reads `FX_RATES` at the moment of approval. The client never supplies a quote.
- **R-7.** The rate is counter major units per one base major unit. Conversion multiplies the source amount by that rate and half-even rounds to the destination minor unit (Agent’s call AC-7).
- **R-8 (FR-13).** A missing pair, a zero rate, a negative rate, a duplicate usable pair, or an unsupported rate is refused. Unsupported means scale above 10, a normalized coefficient outside signed 64-bit positive range, a rounded product outside the amount magnitude, or a pair whose base equals its counter (Agent’s call AC-8). A leading `-` on an otherwise usable rate is `FX_RATE_NOT_POSITIVE`. Two usable entries for the same pair are `FX_RATE_UNSUPPORTED`.
- **R-9 (NFR-2).** Rounding is half-even to the destination currency’s minor unit.
- **R-10 (NFR-2, FR-19).** The release that completes the reserved invoice amount frees the exact remaining program-currency balance. It does not run a new conversion.
- **R-11 (invariant 4).** Once a rate is recorded on an approved conversion, that recorded value is never replaced. A later release does not reuse it; it calls Lookup rate again. The recorded value is the trimmed `RATE` token. Same-currency approval stores null.
- **R-12.** Balance columns (limit, reserved, available) live in PostgreSQL as integer minor units plus currency. Redis is never their source.
- **R-13.** Add and subtract keep the magnitude ceiling `9_007_199_254_740_991`. A program amount that is within available cannot pass that ceiling, because available is limit minus reserved and the limit already sits inside it. No new overflow code for conversion that stays within available.

### Worked examples

#### FR-28 — EUR to USD hold

Invoice 200,000.00 EUR = 20,000,000 minor. `FX_RATES` contains `EUR/USD:1.08`. Program currency USD (exponent 2).

```
halfEven(20000000 * 108, 2 + 2 - 2) = halfEven(2160000000, 2) = 21600000
```

Approved hold is 216,000.00 USD = 21,600,000 minor.

#### FR-29 — two repayments

First repayment 100,000.00 EUR at the same rate frees 108,000.00 USD = 10,800,000 minor. Second repayment brings the invoice outstanding to zero and frees the remaining program balance (Final release), including any residue from a rate change.

#### FR-30 — JPY

A JPY invoice uses exponent 0. Conversion half-even rounds to the program currency’s minor unit.

## Contracts

### Error codes

`FX_RATE_MISSING`, `FX_RATE_NOT_POSITIVE`, and `FX_RATE_UNSUPPORTED` are not HTTP responses. Conversion runs when an invoice decision is applied. The application or release becomes `rejected`, the inbox disposition is `rejected`, and the position stays unchanged. Specification 09 names that path.

| Code | HTTP | When | Position |
| --- | --- | --- | --- |
| `AMOUNT_NOT_POSITIVE` | 422 | Integer zero or negative movement amount on submit. Stored under the idempotency key or repayment id. | Unchanged |
| `CURRENCY_UNSUPPORTED` | 422 | Currency outside the closed set on submit. | Unchanged |

A movement amount that is not an integer token is `DTO_VALIDATION_ERROR` on the submit route and is not stored. That split is Agent’s call AC-5 in [00-design.md](../00-design.md).

### Configuration

| Name | Shape | Notes |
| --- | --- | --- |
| `FX_RATES` | `BASE/COUNTER:rate` pairs, comma-separated | Read at approval time. Parse as in Model. Same-currency paths ignore it. A missing, empty, or unusable-only value does not stop process start (Agent’s call AC-8 in the design). |

## Acceptance criteria

- **AC-1.** Closed currency set is EUR, JPY, KWD, USD.
- **AC-2.** `FX_RATES` parsing accepts `EUR/USD:1.08` and rejects a missing pair for a cross-currency approval.
- **AC-3.** Maximum accepted rate scale is 10. The normalized coefficient must be in `1 .. 2^63-1`. Outside that is `FX_RATE_UNSUPPORTED`.
- **AC-4.** FR-28 numbers hold when `FX_RATES` includes `EUR/USD:1.08`.
- **AC-5.** Final release returns the outstanding program balance without a second conversion.
- **AC-6.** A rate recorded on an approval has no update path.
- **AC-7.** Conversion formula uses half-even as stated in Model.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Rate source | Environment `FX_RATES`, read at approval time. No client quote. | 2026-11-25 |
| Same currency | No rate consulted. Identity conversion. Stores null. | 2026-11-25 |
| `FX_RATES` parse | Split on commas, trim entries and around `/` and `:`. Empty entries ignored. Unusable shape ignored for other pairs. Missing pair `FX_RATE_MISSING`. Leading `-` is `FX_RATE_NOT_POSITIVE`. Duplicate usable pair is `FX_RATE_UNSUPPORTED`. Recorded token is the trimmed `RATE` string. | 2026-11-26 |
| Conversion overflow within available | No new overflow code. Available cannot exceed the limit magnitude. | 2026-11-26 |

## Agent's calls (to check)

- **AC-1.** Closed set EUR, JPY, KWD, USD.
- **AC-7.** Rate is counter major per one base major; multiply then half-even.
- **AC-8.** Unsupported rate criteria as in R-8.
- **AC-12.** Rate immutability is “no update path”, not a database trigger.
- **AC-13.** The three `FX_RATE_*` codes are apply-time rejection reasons, not HTTP statuses. Missing `FX_RATES` does not stop process start.
