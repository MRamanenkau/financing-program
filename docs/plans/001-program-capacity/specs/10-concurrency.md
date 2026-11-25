<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ⏸ hold · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** `src/features/programs`, `src/features/reservations`, `src/features/releases`, `src/features/treasury-inbox`, `src/features/outbox`, `database-manager` (lock and uniqueness notes only; the owner lands the migration)

# Specification: Concurrency and transactions

## Intent

Define the PostgreSQL transaction boundaries and the serialization that make the application submit, release submit, and invoice-decision apply specifications true under concurrency. This document does not change their business outcomes. It chooses one lock mechanism, names the rows each transaction reads and writes, and states when a refusal that FR-57 must replay is committed without moving the position. It is not permission to build.

## Requirements covered

- **FR-58.** Two approval transactions that together would exceed available capacity cannot both succeed. One creates the hold. The other rejects the application.
- **FR-59.** Two release approvals that together exceed the outstanding hold cannot both succeed. Two pending releases on the same reservation cannot both exist.
- **FR-60.** Applying a treasury decision and another capacity-changing approval for the same program are done one at a time.
- **FR-61.** Two requests with the same idempotency key are applied once. The other receives the stored result.
- **NFR-3.** An application submit, release submit, or invoice decision either completes entirely or leaves the previous stored state unchanged.
- **NFR-4.** After every commit, the invariants above are true.
- **NFR-5.** Concurrent approval updates to one program are serialized so FR-58 and FR-59 hold.
- **NFR-6.** The client that received a successful submit sees that pending row on its next applications read. The client sees the position change on availability only after the approved decision is applied.
- **NFR-26.** No numeric latency or throughput target is set. The required behavior is a correct position for concurrent approvals of one program.
- **Invariant 2.** A committed approved decision changes the hold, the reserved total, and available by the same program-currency amount.
- **Invariant 4.** The rate recorded on an approved conversion is retained and not rewritten. A later release reads the configured rate again.
- **Invariant 7.** Pending work does not change limit, reserved, or available.

## Out of scope

- Business rules for submit, letter payload, and decision apply (specifications 03, 04, 05, 08, 09). This document places their writes inside transactions and does not rewrite their outcomes.
- Any new HTTP route under `/api/v1`.
- Any new Kafka topic, consumer group, or client library.
- Any new `ErrorCodes` entry for a business refusal.
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [02-program-position.md](./02-program-position.md) for the `Program` row, derive-available, and committed availability reads.
- [03-reservation.md](./03-reservation.md) for the submit transaction’s rows and which refusals FR-57 stores.
- [04-release.md](./04-release.md) for the release submit transaction’s rows, including the pending-release exclusion.
- [05-outbound-letters.md](./05-outbound-letters.md) for `outbox_letter` insert inside the success submit transaction and publish outside it.
- [06-inbound-inbox.md](./06-inbound-inbox.md) for inbox uniqueness on `message_id` and ack after the storing transaction.
- [08-bulk-intake.md](./08-bulk-intake.md) and [09-bulk-application.md](./09-bulk-application.md) for decision store and apply outcomes.
- [01-money-and-fx.md](./01-money-and-fx.md) for rate recording immutability (invariant 4).

## Model

### Serialization unit

One program id is one serialization unit for position-changing writers. Two different programs do not share a lock and may commit in parallel.

Position-changing writers for one program are: approved application apply that opens a hold, approved release apply that frees capacity, and the insufficient-available reject path that still finalizes the application status while holding the program lock so two approvals cannot both pass the available check.

Writers that do not take the program lock for capacity: application submit (pending row only), release submit (pending row only, but see pending-release uniqueness below), inbox store with no apply yet, availability read, applications list, outbox publish.

### Lock mechanism (Agent’s call AC-1)

Inside every position-changing transaction for an existing program, the first statement that touches the program is:

```sql
SELECT ... FROM "Program" WHERE "id" = $1 FOR NO KEY UPDATE;
```

Default isolation stays Read Committed (Agent’s call AC-2). The balance columns (`limit_minor`, `reserved_minor`, `available_minor`) are read and written in PostgreSQL in that same transaction. Redis is never their source.

`FOR NO KEY UPDATE` blocks another `FOR NO KEY UPDATE` on the same row, so two approval applies cannot interleave on one program.

### Pending release exclusion

Release submit does not take the program capacity lock. It enforces at most one `pending_for_approval` release per reservation with a unique partial index or an equivalent transactional check under a reservation row lock:

```sql
SELECT ... FROM "Reservation" WHERE "id" = $1 FOR UPDATE;
```

A second concurrent submit then sees the pending row and returns `RELEASE_PENDING`.

### Lock order (Agent’s call AC-4)

1. Program primary key (`FOR NO KEY UPDATE`) when applying a decision that may move capacity.
2. Then child rows (application, reservation, release, repayment attempt, idempotency, inbox applied-record).

For release submit: reservation row first, then pending release insert and letter.

### Availability and applications reads

Specification 02’s availability read takes no row lock. Specification 03’s applications list takes no program lock. Both return the last committed rows.

### Submit transactions

**Application submit success:** insert application (`pending_for_approval`), insert outbox letter, insert idempotency success snapshot. No program balance update.

**Release submit success:** lock reservation, insert pending release, insert outbox letter, insert repayment snapshot. No program balance update and no outstanding update.

**Remembered refusals:** insert only the idempotency or repayment refusal snapshot when FR-57 requires it.

### Apply transaction

Specification 09 owns the write set. This document requires it to hold the program lock before reading available, converting, and writing reserved or outstanding columns. Inbox `appliedAt` and disposition are written in the same transaction as any position change.

### Outbox publish

Outside any HTTP or apply transaction. Setting `publishedAt` does not take the program lock.

## Rules

- **R-1 (FR-58, NFR-5).** Two approval applies that together exceed available cannot both succeed. Serialization is the program `FOR NO KEY UPDATE`.
- **R-2 (FR-59).** Two pending releases cannot both exist on one reservation. Two release approvals that together exceed outstanding cannot both succeed under the program lock.
- **R-3 (FR-60).** Decision apply and another capacity-changing apply for the same program do not interleave.
- **R-4 (FR-61).** Idempotency and repayment uniqueness return the stored result for duplicates.
- **R-5 (NFR-3, NFR-4).** Each named transaction commits entirely or rolls back. Invariants hold after every commit.
- **R-6 (invariant 7).** Submit transactions do not change limit, reserved, or available.
- **R-7 (invariant 4).** Apply never updates a previously recorded approval rate.
- **R-8 (NFR-6).** HTTP success is returned after the submit commit. Availability reflects capacity only after the apply commit.

## Acceptance criteria

- **AC-1.** Concurrent approved application applies on one program with insufficient combined available: one opens the hold, the other ends `rejected` for insufficient available.
- **AC-2.** Concurrent release submits on one reservation: one succeeds pending, the other is `RELEASE_PENDING`.
- **AC-3.** Application submit under concurrency does not change reserved when both succeed as pending.
- **AC-4.** Apply holds `FOR NO KEY UPDATE` on the program before reading available.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Capacity race site | Approval apply, not submit. | 2026-11-25 |
| Pending release exclusion | Reservation row lock plus unique pending status. | 2026-11-25 |

## Agent's calls (to check)

- **AC-1.** `FOR NO KEY UPDATE` on the program for capacity-changing apply.
- **AC-2.** Read Committed isolation.
- **AC-4.** Lock order program then children for apply; reservation then release for submit.
