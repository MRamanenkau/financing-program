<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ⏸ hold · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** `src/features/bulk-application`, `src/features/reservations`, `src/features/programs`, `src/features/treasury-inbox`, `src/error-handler`, `database-manager` (proposed columns only; the owner lands the migration)

# Specification: Invoice decision application

## Intent

Define when a stored invoice decision becomes an application or release outcome, how conversion uses the current `FX_RATES` value, and when reserved and available move. The lock that keeps applies one at a time is specification 10; this document states the outcome and the rows the apply transaction writes. File name retained for links; subject is no longer bulk watermark replay. It is not permission to build.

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
- Release decision: the release for `reservation` of that invoice with `repaymentId` and status `pending_for_approval`.

### Dispositions

| Disposition | When | Position |
| --- | --- | --- |
| `applied` | Approved application with sufficient available, or approved release that frees capacity | Reserved and available updated |
| `rejected_insufficient` | Approved application whose converted amount exceeds available | Application `rejected`, unchanged |
| `rejected` | `decision` is `rejected`, or approved path failed FX lookup | Status rejected / pending cleared, unchanged |
| `skipped` | Unknown program, unknown pending work, or not pending | Unchanged |

## Operations

### Apply application decision

Under the program lock (specification 10):

1. If no pending application matches: set inbox disposition `skipped`, set `appliedAt`, commit. Position unchanged.
2. If `decision` is `rejected`: set application `rejected`, inbox `rejected`, `appliedAt`. Position unchanged.
3. If currencies differ: Lookup rate from `FX_RATES`. On failure: set application `rejected`, inbox `rejected`, `appliedAt`. Position unchanged.
4. Convert the full invoice amount. If the result is zero: set application `rejected`, inbox `rejected`, `appliedAt`. Position unchanged.
5. If program amount is greater than available: set application `rejected`, inbox `rejected_insufficient`, `appliedAt`. Position unchanged.
6. Otherwise in the same transaction:
   - Insert open reservation with invoice amount, program amount, rate (or null), outstanding equal to those amounts.
   - Set application `approved` and `reservationId`.
   - Increase `reserved_minor` by the program amount; Derive available; store it.
   - Write NFR-24 audit fields on the reservation or change row.
   - Set inbox disposition `applied` and `appliedAt`.

### Apply release decision

Under the program lock:

1. If no pending release matches: disposition `skipped`, `appliedAt`. Position unchanged.
2. If `decision` is `rejected`: set release `rejected` (pending cleared), inbox `rejected`, `appliedAt`. Position unchanged. Another release may now be submitted.
3. Load the open reservation. If closed: `skipped`.
4. If the release amount equals outstanding invoice (completing release): program amount freed is Final release (outstanding program). Do not convert.
5. Otherwise Lookup rate and Convert the repaid invoice amount. If conversion fails or the converted program amount exceeds outstanding program: set release `rejected`, inbox `rejected`, `appliedAt`. Position unchanged. Pending cleared so the client may retry.
6. Otherwise in the same transaction:
   - Decrease outstanding invoice and outstanding program by the freed amounts.
   - If both reach 0, set reservation `closed`.
   - Set release `approved`.
   - Decrease `reserved_minor` by the program amount freed; Derive available; store it.
   - Write audit fields.
   - Set inbox `applied` and `appliedAt`.

## Rules

- **R-1 (FR-36, NFR-3).** Apply commits entirely or rolls back. Inbox `appliedAt` is written with any status finalization and with any position change.
- **R-2 (FR-7, FR-38).** Application approval is the full amount only.
- **R-3 (FR-9, FR-13, FR-17).** Rates come from `FX_RATES` at apply time. Reservation stored rate is not reused for a later release.
- **R-4 (FR-11).** Insufficient available rejects the application without moving capacity.
- **R-5 (FR-19, FR-40).** Completing approved release uses Final release. Rejected release clears pending and leaves capacity unchanged.
- **R-6 (FR-35, FR-37).** Unknown or not-pending work is `skipped` and changes nothing. Redelivery is handled by specification 06 before apply.
- **R-7 (FR-58, FR-59, FR-60).** Program lock serializes applies. One approval wins the available check.
- **R-8 (invariant 2, invariant 4).** Position and hold move by the same program amount. Recorded rates are not rewritten.
- **R-9.** Approval never inserts an outbox letter.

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
- **AC-4.** Missing `FX_RATES` pair rejects the application and leaves the position unchanged.
- **AC-5.** Apply and letter insert are never in the same transaction path as approval.
- **AC-6.** Two concurrent approved applications that together exceed available: one `applied`, one `rejected_insufficient`.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Replace watermark replay | Per-invoice decision apply. | 2026-11-25 |
| Insufficient available | Reject application, no partial reserve. | 2026-11-25 |

## Agent's calls (to check)

- **AC-1.** Insufficient available uses disposition `rejected_insufficient` and application status `rejected`.
- **AC-2.** Completing release always uses Final release, even when the current env rate differs.
