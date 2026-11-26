<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/features/invoice-decisions`, `src/features/reservations`, `src/features/programs`, `src/features/treasury-inbox`, `src/error-handler`, `database-manager` (landed columns; no new migration)

# Specification: Invoice decision application

## Intent

Define when a stored invoice decision becomes an application or release outcome, how conversion uses the current `FX_RATES` value, and when reserved and available move. The lock that keeps applies one at a time is specification 10; this document states the outcome and the rows the apply transaction writes. File name retained for links. The module directory is `src/features/invoice-decisions`, not a bulk-application module. Subject is no longer bulk watermark replay. It is not permission to build.

## Requirements covered

- **FR-7.** Treasury can approve or reject only the full amount.
- **FR-9.** Conversion happens on approval using the configured rate then in force. The rate and program amount are stored on the approval.
- **FR-10.** An approved decision increases reserved and decreases available by the program-currency amount.
- **FR-11.** If the approved amount is greater than available, the application becomes `rejected` and the position stays unchanged.
- **FR-13.** A missing, zero, negative, or unsupported configured FX rate fails the approval and rejects the application.
- **FR-17.** An approved release converts with the configured rate then in force. The reservation’s stored rate is not reused.
- **FR-19.** The release that brings the outstanding invoice amount to zero frees the exact remaining program-currency balance.
- **FR-23.** An approved release decreases reserved and increases available. A rejected release leaves the position unchanged.
- **FR-35.** An inbound message for an unknown program, unknown invoice application or release, or work that is not `pending_for_approval`, is recorded and leaves the position unchanged.
- **FR-36.** Applying a decision commits in one transaction or leaves the previous position unchanged.
- **FR-37.** A redelivery or a decision for work that is no longer pending changes nothing.
- **FR-38.** An `approved` application decision converts the full amount and, when available is sufficient, creates the open reservation and updates reserved and available. When available is insufficient, the application becomes `rejected`.
- **FR-39.** A `rejected` application decision sets the application to `rejected` and does not change the position.
- **FR-40.** An `approved` release decision frees capacity. A `rejected` release decision leaves the position unchanged and clears the pending release so another release may be submitted.
- **FR-44.** The record that a decision was applied is written in the same transaction as any position change.
- **FR-58 (outcome).** Two approval transactions that together would exceed available cannot both succeed.
- **FR-59 (outcome).** Two release approvals that together exceed the outstanding hold cannot both succeed.
- **FR-60 (outcome).** Applies for the same program are done one at a time.
- **NFR-3.** The decision either completes entirely or leaves the previous stored state unchanged.
- **Invariant 2.** A committed approved decision changes the hold, the reserved total, and available by the same program-currency amount.
- **Invariant 4.** The rate recorded on an approved conversion is retained and not rewritten.

## Out of scope

- Storing the inbox row and poison handling (specifications 06 and 08).
- Fixed-limit rules (specification 07).
- HTTP submit of applications and releases (specifications 03 and 04).
- Outbox letters (specification 05). Approval never inserts a letter.
- The lock primitive (specification 10). This document names the rows written under that lock.
- Invoice approval policy outside the Kafka decision.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [01-money-and-fx.md](./01-money-and-fx.md) for Lookup rate, Convert, Final release, and FR-28 numbers.
- [02-program-position.md](./02-program-position.md) for Derive available and audit fields.
- [03-reservation.md](./03-reservation.md) for the pending application and the reservation row shape created here.
- [04-release.md](./04-release.md) for the pending release row.
- [06-inbound-inbox.md](./06-inbound-inbox.md) and [08-bulk-intake.md](./08-bulk-intake.md) for the stored decision.
- [10-concurrency.md](./10-concurrency.md) for the program lock.

## Model

### Match targets

- Application decision: the application for `programId` + `invoiceId` with status `pending_for_approval`.
- Release decision: a release with status `pending_for_approval` and that `repaymentId` whose reservation has the message’s `programId` and `invoiceId`. Any other hit is not a match.

### Dispositions

| Disposition | When | Position |
| --- | --- | --- |
| `applied` | Approved application with sufficient available, or approved release that frees capacity | Reserved and available updated |
| `rejected_insufficient` | Approved application whose converted amount exceeds available | Application `rejected`, unchanged |
| `rejected` | `decision` is `rejected`, approved path failed FX lookup or convert, or approved release failed FX / zero / overflow | Status rejected / pending cleared, unchanged |
| `skipped` | Unknown program, unknown pending work, or not pending | Unchanged |

A zero conversion and an `FX_RATE_*` failure use disposition `rejected`. Treasury `decision: rejected` uses that same disposition. The stored inbox payload still carries `rejected`. No new column and no new disposition value.

## Operations

### Before the program lock

1. If no `Program` row exists for the message `programId`: set inbox disposition `skipped`, set `appliedAt`, commit. Position unchanged. Do not insert a program. Do not take the program lock. Specification 07 R-2 points here.
2. If a `Program` row exists: take `FOR NO KEY UPDATE` on that row (specification 10), then match and apply below.

### Apply application decision

Under the program lock (specification 10):

1. If no pending application matches: set inbox disposition `skipped`, set `appliedAt`, commit. Position unchanged. Leave `InvoiceOccupancy` as it is.
2. If `decision` is `rejected`: set application `rejected`, delete `InvoiceOccupancy` for that invoice, inbox `rejected`, `appliedAt`. Position unchanged.
3. If currencies differ: Lookup rate from `FX_RATES`. On failure (`FX_RATE_MISSING`, `FX_RATE_NOT_POSITIVE`, or `FX_RATE_UNSUPPORTED`): set application `rejected`, delete `InvoiceOccupancy`, inbox `rejected`, `appliedAt`. Position unchanged. These codes are not HTTP statuses (specification 01).
4. Same currency: do not read `FX_RATES`. The program amount is the invoice amount. Different currencies: Convert the full invoice amount. If the result is zero: set application `rejected`, delete `InvoiceOccupancy`, inbox `rejected`, `appliedAt`. Position unchanged.
5. If program amount is greater than available: set application `rejected`, delete `InvoiceOccupancy`, inbox `rejected_insufficient`, `appliedAt`. Position unchanged.
6. Otherwise in the same transaction:
   - Insert open reservation with invoice amount, program amount, rate (or null), outstanding equal to those amounts, `causeId` equal to the decision `messageId`, and `occurredAt` equal to the commit time.
   - Set application `approved` and `reservationId`.
   - Set `InvoiceOccupancy.reservationId` to that reservation.
   - Increase `reservedMinor` by the program amount; Derive available; store `availableMinor`.
   - Set inbox disposition `applied` and `appliedAt`.

### Apply release decision

Under the program lock:

1. If no pending release matches (repayment id with reservation for this `programId` and `invoiceId`): disposition `skipped`, `appliedAt`. Position unchanged. Leave any other pending release in place.
2. If `decision` is `rejected`: set release `rejected`, set `pendingReservationId` null, set `decidedAt`, inbox `rejected`, `appliedAt`. Position unchanged. Another release may now be submitted.
3. Load the reservation. If it is not `open`: set release `rejected`, `pendingReservationId` null, `decidedAt`, inbox `skipped`, `appliedAt`. Position unchanged.
4. Apply does not read `intent`. Completing versus partial is the outstanding-invoice comparison only. If the release amount equals outstanding invoice (completing release): the program amount freed is Final release (outstanding program). Do not convert. The release `rate` stays null. Continue at step 6.
5. Otherwise resolve the program amount without reusing the reservation’s stored rate. Same currency: the program amount is the invoice amount and `FX_RATES` is not read. Different currencies: Lookup rate and Convert. If lookup or convert fails, or the program amount is zero, or the program amount is greater than outstanding program: set release `rejected`, `pendingReservationId` null, `decidedAt`, inbox `rejected`, `appliedAt`. Position unchanged. Pending is cleared so a new repayment id may be submitted. A replay of this repayment id still returns the stored submit, not this later rejection.
6. When step 4 or step 5 produced a program amount, commit this write set in one transaction:
   - Decrease outstanding invoice and outstanding program by the freed amounts.
   - If both reach 0, set reservation `closed` and delete `InvoiceOccupancy` for that invoice.
   - Set release `approved`, `pendingReservationId` null, `freedProgramMinor` to the program amount freed, `rate` to the rate string or null when no rate was used, `causeId` to the decision `messageId`, and `decidedAt` to the commit time.
   - Decrease `reservedMinor` by the program amount freed; Derive available; store `availableMinor`.
   - Set inbox `applied` and `appliedAt`.

The reservation’s approval `rate` and `causeId` are not rewritten. A partial release that rounds to zero program minor units, or whose converted amount exceeds outstanding program, is the rejection in step 5 (Agent’s call AC-3 in [00-design.md](../00-design.md)).

## Rules

- **R-1 (FR-36, NFR-3).** Apply commits entirely or rolls back. Inbox `appliedAt` is written with any status finalization and with any position change.
- **R-2 (FR-7, FR-38).** Application approval is the full amount only.
- **R-3 (FR-9, FR-13, FR-17).** Rates come from `FX_RATES` at apply time. Reservation stored rate is not reused for a later release.
- **R-4 (FR-11).** Insufficient available rejects the application without moving capacity.
- **R-5 (FR-19, FR-40).** Completing approved release uses Final release. Rejected release clears pending and leaves capacity unchanged. Completing versus partial does not read `intent`.
- **R-6 (FR-35, FR-37).** Unknown program, unknown pending work, or not-pending work is `skipped` and changes nothing. Unknown program skips without a program lock. Redelivery is handled by specification 06 before apply.
- **R-7 (FR-58, FR-59, FR-60).** Program lock serializes applies when the program row exists. One approval wins the available check.
- **R-8 (invariant 2, invariant 4).** Position and hold move by the same program amount. Recorded rates are not rewritten.
- **R-9.** Approval never inserts an outbox letter.
- **R-10.** A release matches only when `repaymentId`, reservation `programId`, and reservation `invoiceId` agree with the message. A non-match is `skipped` and leaves any other pending release in place.
- **R-11.** Zero conversion and `FX_RATE_*` failures use inbox disposition `rejected`, the same as treasury `decision: rejected`.

### Worked examples

#### Approved application, FR-28

Pending application 200,000.00 EUR. `FX_RATES` has `EUR/USD:1.08`. Available 1,000,000,000 minor. Apply converts to 21,600,000 USD minor, opens the reservation, reserved becomes 21,600,000, available 978,400,000.

#### Insufficient available

Pending application converts to 50. Available is 40. Application becomes `rejected`, reserved stays 40’s prior value, disposition `rejected_insufficient`.

#### Rejected application

`decision: rejected`. Application `rejected`. Reserved unchanged.

#### Completing release after rate change

Outstanding invoice 100,000.00 EUR, outstanding program 108,000.00 USD. Env rate now 1.10. Completing release still frees 108,000.00 USD via Final release, not 110,000.00.

#### Partial release refused on program overflow

Outstanding program 50. Partial repayment converts to 60 at the current rate. Release becomes `rejected`, pending cleared, position unchanged.

## Contracts

No HTTP contract. Inbox disposition values are operator-visible on the inbox row.

## Acceptance criteria

- **AC-1.** Insufficient available rejects the application and does not change reserved.
- **AC-2.** Completing release uses Final release and closes both outstanding columns at zero.
- **AC-3.** Rejected release clears pending so a new release submit is allowed.
- **AC-4.** Missing `FX_RATES` pair rejects the application, deletes `InvoiceOccupancy`, and leaves the position unchanged. Same-currency apply does not read `FX_RATES`.
- **AC-5.** Apply and letter insert are never in the same transaction path as approval.
- **AC-6.** Two concurrent approved applications that together exceed available: one `applied`, one `rejected_insufficient`.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Replace watermark replay | Per-invoice decision apply. | 2026-11-25 |
| Insufficient available | Reject application, delete occupancy, no partial reserve. | 2026-11-25 |
| Partial release overflow or zero | Reject the release, clear `pendingReservationId`, leave the position unchanged. | 2026-11-25 |
| Unknown program | Inbox `skipped`, `appliedAt` set, no program insert, no lock. | 2026-11-26 |
| Release match | Pending release for `repaymentId` whose reservation has message `programId` and `invoiceId`. | 2026-11-26 |
| Completing vs partial | Outstanding-invoice comparison only. `intent` is not read on apply. | 2026-11-26 |
| Rejected disposition | FX failure, zero conversion, and treasury `rejected` all use inbox `rejected`. | 2026-11-26 |

## Agent's calls (to check)

- **AC-1.** Insufficient available uses disposition `rejected_insufficient` and application status `rejected`.
- **AC-2.** Completing release always uses Final release, even when the current env rate differs.
- **AC-3.** A partial release that converts to zero or to more than outstanding program is rejected and does not move capacity. `pendingReservationId` is cleared on every path that leaves `pending_for_approval`.

## Conclusions

Replaced `UnavailableInvoiceDecisionApplier` with `InvoiceDecisionsService` under `src/features/invoice-decisions`. Apply parses the stored payload, skips an unknown program without a lock, then under `FOR NO KEY UPDATE` matches pending application or release work and writes status, occupancy, reservation outstanding, program reserved/available, and inbox `disposition` / `appliedAt` in one transaction. Conversion uses `FX_RATES` at apply time; same-currency paths do not read it; approval never inserts an outbox letter. Unit coverage: AC-1 through AC-5 outcomes and the lock-first repository path. Concurrent e2e covers AC-6 (one `applied`, one `rejected_insufficient`). Specs 10–12 remain on hold.
