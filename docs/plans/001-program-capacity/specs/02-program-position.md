<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/api/programs`, `src/features/programs`, `src/error-handler`, `database-manager` (landed `Program` model and `local-fixture` seed; no new migration)

# Specification: Program position and availability

## Intent

Define the program record that later application-approval and release-approval specifications mutate, and the authenticated availability read of the committed PostgreSQL position. The limit is fixed. Pending applications and releases do not appear in availability. The only client operation in this document is that read. It is not permission to build.

## Requirements covered

- **FR-1.** The service stores, for each program, its identifier, one currency, the credit limit, the reserved total, and the available amount.
- **FR-3.** The program limit is fixed and does not change after the program exists. Available equals limit minus reserved.
- **FR-4.** A local fixture may create a program so the service can run without a live treasury. Treasury messages do not create a program and do not change its limit or currency.
- **FR-5.** The program currency never changes after the program has capacity recorded.
- **FR-24.** A client can read the current position of a program: currency, limit, reserved, and available.
- **FR-25.** The figures are always in the program currency.
- **FR-26.** An availability read does not include pending applications or pending releases. A read after an approved decision includes that change.
- **FR-27.** Treasury decisions appear after the service has applied them. Delay while messages wait is acceptable.
- **FR-32.** The program limit cannot be updated.
- **Invariant 1.** Reserved equals the sum of outstanding reservation balances, in the program currency. Pending work is not part of reserved.
- **Invariant 5.** The balance is read and written in PostgreSQL. A cache is not the source of those figures.
- **Invariant 7.** Pending work does not change limit, reserved, or available.
- **NFR-6.** The client sees the position change on availability only after the approved decision is applied.
- **NFR-7.** Availability is read from the committed database position.
- **NFR-24.** Every position change keeps the message or request id, the program-currency amount, the invoice amount and currency, the rate used at approval, and the time.

## Out of scope

- Creating, updating, or deleting a program through a client HTTP write.
- Application submit, release submit, and invoice-decision application (specifications 03, 04, 08, 09).
- How the operator starts PostgreSQL, Kafka, or the process (specification 11).
- Outbox letters. Specification 05 writes the submit letter and does not copy program-currency amount or rate onto it. Approval audit columns are specification 09.
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.
- Landing a migration file. The `Program` table is already in baseline `20261125150000_init`. An agent does not edit migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [01-money-and-fx.md](./01-money-and-fx.md) for amount constructors, subtract, currency exponents, and the closed currency set.

## Model

### Program

A program is one credit line:

- `id` — opaque external program identifier from another system.
- `currency` — one ISO 4217 code from the closed set in specification 01 (EUR, JPY, KWD, USD). Set when the program is created. Never replaced.
- `limit` — credit limit as a limit amount in `currency` (specification 01 construct limit amount), magnitude `0 .. 9_007_199_254_740_991` minor units. Fixed after insert.
- `reserved` — sum of outstanding reservation balances in `currency`, same magnitude.
- `available` — derived position amount in `currency`, same magnitude, stored on the row.

All three amounts are in the program currency and in integer minor units. There is no `appliedRevision` column.

### Position formulas

- `available` is `limit` minus `reserved` (specification 01 subtract).
- Because the limit is fixed and new approvals are refused when they would exceed available, reserved never exceeds the limit after a successful commit.

### Audit fields for every later position change (NFR-24)

One shape that specifications 09 embed on the row they commit with the position change. Specification 05 does not put program-currency amount or rate on the submit letter; those fields appear on the approval audit only.

| Field | Meaning |
| --- | --- |
| `causeId` | Message or request id that caused the change: inbound decision message id. Length 1..128. |
| `programCurrencyAmount` | Program-currency minor units for that change: amount added to reserved or amount removed from reserved. |
| `invoiceAmount` | Invoice-currency minor units of the movement. |
| `invoiceCurrency` | Invoice currency. |
| `rate` | Rate string from specification 01 Lookup rate at approval, or null when currencies matched. |
| `occurredAt` | Timestamp of the committing transaction. |

### Local fixture

One program row a developer can submit against without Kafka. Specification 11 cites these values. This document does not specify docker-compose.

| Field | Value |
| --- | --- |
| `id` | `local-fixture` |
| `currency` | `USD` |
| `limit` | 1,000,000,000 USD minor (10,000,000.00 USD) |
| `reserved` | 0 |
| `available` | 1,000,000,000 USD minor |

## Operations

### Read availability

Input: program id.

- Require a valid Bearer token (AuthGuard). A missing or bad token is refused and changes nothing.
- Validate the program id as an opaque string of length 1..128 that contains no ASCII control character and no `/`.
- Load the committed `Program` row from PostgreSQL by primary key.
- If no row exists, refuse with `PROGRAM_NOT_FOUND` and change nothing.
- Return currency, limit, reserved, and available from that row. Do not recompute `reserved` from reservation rows. Do not include pending applications or pending releases. Do not write. Do not read Redis for these figures.

### Derive available (for later writers)

Input: limit and reserved amounts in the same program currency.

- Same currency required (specification 01).
- Return limit minus reserved.

Writers in specification 09 call this after they change reserved, and store the result on the program row in the same transaction.

## Rules

- **R-1 (FR-1).** A program stores its id, one currency, limit, reserved, and available.
- **R-2 (FR-2 via 01).** Limit, reserved, and available are integer minor units in the program currency. Magnitudes are `0 .. 9_007_199_254_740_991`. USD exponent 2, JPY 0, KWD 3, EUR 2 as in specification 01.
- **R-3 (FR-3, FR-32).** Available equals limit minus reserved. The limit is fixed after the program exists and has no update path.
- **R-4 (FR-5).** The program currency is set when the program is created and has no update path after that. Immutability is “no update path”, not a database trigger (Agent’s call AC-12).
- **R-5 (invariant 1, invariant 7).** Reserved equals the sum of outstanding reservation balances in the program currency. Pending applications and pending releases are not part of reserved. Specification 09 preserves this when it writes. The availability read returns the stored column and does not recompute the sum (Agent’s call AC-13).
- **R-6 (FR-24, FR-25).** A read returns currency, limit, reserved, and available, always in the program currency.
- **R-7 (FR-26, NFR-6, NFR-7).** A read does not include pending work. A read after a committed approved decision includes that change. The figures come from the committed PostgreSQL row.
- **R-8 (FR-27).** Delay while treasury decision messages wait is acceptable.
- **R-9 (invariant 5, NFR-7).** Limit, reserved, and available live in PostgreSQL. Redis is never their source. This specification uses no availability cache (Agent’s call AC-6).
- **R-10 (FR-4).** Treasury messages do not create a program and do not change its limit or currency. The local fixture row above is the one program a developer can use without Kafka.
- **R-11 (NFR-24).** Every later position change keeps the audit fields in Model.
- **R-12.** An unknown program on the availability read is a stable error and changes nothing.

### Worked examples

#### Within limit (USD)

Major units: limit 10,000,000 USD, reserved 216,000 USD (the FR-28 hold from specification 01 after approval), available 9,784,000 USD.

Minor units: limit 1,000,000,000, reserved 21,600,000, available 978,400,000.

#### Pending does not move availability

After a successful application submit and before the approved decision, reserved stays 0 and available stays 1,000,000,000 for `local-fixture`.

## Contracts

### HTTP

`GET /api/v1/programs/:programId/availability`

Success `200`:

```json
{
  "data": {
    "programId": "local-fixture",
    "currency": "USD",
    "limit": { "minor": 1000000000, "currency": "USD" },
    "reserved": { "minor": 0, "currency": "USD" },
    "available": { "minor": 1000000000, "currency": "USD" }
  }
}
```

### Error codes

| Code | HTTP | When | Position |
| --- | --- | --- | --- |
| `USER_IS_NOT_AUTHORIZED` | 401 | Missing or bad Bearer token. | Unchanged |
| `PROGRAM_NOT_FOUND` | 404 | No program row for the path id. | Unchanged |

### Landed columns

Prisma model `Program`, table `"Program"`. Names are the field names below. There is no snake_case mapping.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `VARCHAR(128)` PK | External program id. |
| `currency` | `CHAR(3)` | Immutable after insert. |
| `limitMinor` | `BIGINT` | Fixed after insert. |
| `reservedMinor` | `BIGINT` | Sum of open holds. |
| `availableMinor` | `BIGINT` | Derived and stored. |
| `createdAt` | `TIMESTAMPTZ` | Insert time. |
| `updatedAt` | `TIMESTAMPTZ` | Last position write. |

## Acceptance criteria

- **AC-1.** Fixture `local-fixture` has the values in Model.
- **AC-2.** Availability response has no `appliedRevision` field.
- **AC-3.** Pending applications do not change the availability body.
- **AC-4.** After an approved decision commits, the next availability read includes the new reserved and available.
- **AC-5.** There is no HTTP route that updates `limitMinor`.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Fixed limit | Set at fixture/seed insert. Never updated. | 2026-11-25 |
| No appliedRevision | Client availability has no treasury revision field. | 2026-11-25 |
| Audit rate when same currency | Null, not an empty string. Matches the landed nullable column. | 2026-11-26 |

## Agent's calls (to check)

- **AC-6.** No availability cache.
- **AC-12.** Currency and limit immutability are “no update path”.
- **AC-13.** Availability returns the stored reserved column, not a live sum.

## Conclusions

Implemented `GET /api/v1/programs/:programId/availability` under `ProgramsModule`. Auth is `AuthGuard`; unknown programs return `PROGRAM_NOT_FOUND` 404; invalid path ids return `DTO_VALIDATION_ERROR` 422. The handler returns the stored `Program` columns (no reservation sum, no Redis). `deriveAvailable` wraps money `subtract` for later writers and is unused by the read. Unit and e2e coverage: fixture body, pending application does not move availability, committed reserved/available update, and no HTTP write route for the limit. OpenAPI and `docs/architecture/api.md` include the route. Specs 03–12 remain on hold.
