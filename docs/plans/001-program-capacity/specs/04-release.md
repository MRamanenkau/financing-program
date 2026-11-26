<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/api/reservations`, `src/features/reservations`, `src/error-handler`, `database-manager`

# Specification: Release submit

## Intent

Define partial release submit, final release submit, and cancellation submit of an open reservation. Capacity does not move here. Conversion uses the configured rate at approval time (specifications 01 and 09). While one release is pending, other releases of that reservation are blocked. Locking of approval applies is specification 10. It is not permission to build.

## Requirements covered

- **FR-16.** A client can submit a release of part of an open reservation, or all of it. The submit does not free capacity.
- **FR-17.** On approval, the service converts with the configured rate then in force. A rate stored on the reservation is not reused.
- **FR-18.** Partial releases may repeat until the outstanding balance is zero, but only after each previous release has left `pending_for_approval`.
- **FR-19.** The release that brings the outstanding invoice amount to zero frees the exact remaining program-currency balance.
- **FR-20.** A release larger than the outstanding invoice balance is refused. If there is a pending release, other releases of that reservation are blocked.
- **FR-21.** Cancellation of an approved invoice is a full release. A partial cancellation is refused.
- **FR-22.** A release for an unknown reservation is refused.
- **FR-23.** An approved release decreases reserved and increases available. A rejected release leaves the position unchanged.
- **FR-55.** A release identifies the repayment. Repeating the same repayment returns the original release submit.
- **FR-56.** A new repayment id after the hold is already zero is refused.
- **FR-57 (for a release).** Replaying a key whose original attempt was refused returns that refusal and still changes nothing.
- **FR-59 (as an outcome).** Two pending releases on the same reservation cannot both exist. Two release approvals that together exceed the outstanding hold cannot both succeed.
- **NFR-30.** The user id on the outbound letter is the token `sub`.

## Out of scope

- Creating an application (specification 03).
- Applying the approved or rejected release decision (specification 09). This document states the pending-row outcomes; 09 moves capacity.
- The outbox publisher, Kafka topic, consumer group, and client library (specification 05).
- Concurrent lock primitives (specification 10).
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [01-money-and-fx.md](./01-money-and-fx.md) for amount constructors and final-release program-currency amount.
- [02-program-position.md](./02-program-position.md) for the program row and the rule that Redis is never the source of limit, reserved, or available.
- [03-reservation.md](./03-reservation.md) for the open reservation row.
- [05-outbound-letters.md](./05-outbound-letters.md) for the `"OutboxLetter"` row this command inserts.

## Model

### Release command input

- `reservationId` — the reservation UUID from an approved application. The client takes it from `GET /api/v1/applications`.
- `repaymentId` — opaque external repayment identity. Length 1..128, no ASCII control character, and no `/`. Unique across all reservations, not only this one.
- `intent` — `repayment` or `cancellation`.
- `amount` — repaid amount in the invoice currency, as a movement amount from specification 01. Greater than zero. The currency must equal the reservation invoice currency.

A rate must not appear on the request. A user id must not appear on the request. Extra properties are `DTO_VALIDATION_ERROR`.

### Pending release

| Field | Meaning |
| --- | --- |
| `id` | UUID (`releaseId`). |
| `reservationId` | Open reservation. |
| `repaymentId` | External repayment id. |
| `intent` | `repayment` or `cancellation`. |
| `amount` | Invoice-currency minor units requested. |
| `invoiceCurrency` | Must match the reservation invoice currency. |
| `userId` | Token `sub` at submit. |
| `status` | `pending_for_approval`, `approved`, or `rejected`. |
| `occurredAt` | Submit commit time. |

At most one row per reservation with status `pending_for_approval`. While that status holds, `pendingReservationId` equals `reservationId` and the unique constraint on `pendingReservationId` blocks a second pending row. Specification 09 sets `pendingReservationId` null when the status leaves `pending_for_approval`.

### Outstanding balances (moved on approval in specification 09)

Each open reservation tracks both outstanding amounts. At approval of the application they equal the invoice amount and the program amount. They reach zero together when the completing release is approved.

## Operations

### Submit release

Input: path `reservationId`, body fields above, authenticated `userId`.

Any caller with a valid Bearer token may submit a release for any reservation id. Checks run in this order. Auth and structural failures do not insert a repayment snapshot. Business refusals do, except unknown reservation.

1. Require a valid Bearer token. Missing or bad token is `USER_IS_NOT_AUTHORIZED` and is not stored under the repayment id.
2. Structural failure, not stored: missing fields; any body property other than `repaymentId`, `intent`, and `amount`; forbidden rate or `userId`; a `repaymentId` that breaks the 1..128 character rules; a `reservationId` that is not a UUID (`DTO_VALIDATION_ERROR`); a non-integer `minor`; a `minor` outside `1 .. 9_007_199_254_740_991`; or a currency that is not an uppercase closed-set code (`CURRENCY_UNSUPPORTED`). Other structural failures are `DTO_VALIDATION_ERROR`.
3. If the repayment id already has a snapshot: when `reservationId`, `intent`, `amount.minor`, and `amount.currency` match, replay that snapshot and its original HTTP status (`200` on success, the refusal status otherwise). The body is the stored snapshot. When they differ, refuse with `REPAYMENT_CONFLICT`. The stored snapshot stays as it was. A unique-key conflict on insert re-reads the snapshot (specification 10). It is not a 500.
4. Load the reservation. Unknown is `RESERVATION_NOT_FOUND` and stores no attempt.
5. If `amount.currency` is a closed-set currency that differs from the reservation invoice currency, refuse with `CURRENCY_MISMATCH` and store the refusal.
6. If the reservation status is `closed`, refuse with `HOLD_ALREADY_CLOSED` and store the refusal.
7. If a release with status `pending_for_approval` already exists for this reservation, refuse with `RELEASE_PENDING` and store the refusal. If the `pendingReservationId` unique key loses a race on insert, store and return `RELEASE_PENDING` (specification 10). It is not a 500. A later replay of that repayment id still returns `RELEASE_PENDING` after the other release has left pending. The client uses a new repayment id.
8. If `amount` is greater than outstanding invoice, refuse with `RELEASE_EXCEEDS_OUTSTANDING` (not clamped) and store the refusal.
9. An integer zero or negative amount, including a zero cancellation, is `AMOUNT_NOT_POSITIVE` and is stored. This check runs before the cancellation check.
10. If `intent` is `cancellation` and `amount` is less than outstanding invoice, refuse with `PARTIAL_CANCELLATION` and store the refusal.
11. On success, in one transaction: insert pending release with status `pending_for_approval`, `userId` from the token, and `pendingReservationId` equal to `reservationId`; insert `"OutboxLetter"` of kind `release`; store the repayment success snapshot. Do not change outstanding balances or the program position. A refusal writes no letter.

## Rules

- **R-1 (FR-16, invariant 7).** Submit does not free capacity and does not change outstanding balances.
- **R-2 (FR-20).** Amount above outstanding is refused. A pending release blocks other releases of that reservation.
- **R-3 (FR-21).** Cancellation must be the full outstanding invoice amount.
- **R-4 (FR-17, FR-19).** Conversion and the completing-release residue rule belong to specification 09 on approval. This document only stores the requested invoice amount.
- **R-5 (FR-55, FR-56, FR-57).** Repayment id is a global duplicate key. Stored refusals replay as stored. A new repayment after the hold is zero is refused. Unknown reservation stores nothing.
- **R-6 (FR-46, FR-47, NFR-30).** The letter is written in the same transaction and carries the token user id.

## Contracts

### HTTP

`POST /api/v1/reservations/:reservationId/releases`

Request:

```json
{
  "repaymentId": "repay-1",
  "intent": "repayment",
  "amount": { "minor": 10000000, "currency": "EUR" }
}
```

Response `200`:

```json
{
  "data": {
    "releaseId": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "reservationId": "550e8400-e29b-41d4-a716-446655440000",
    "repaymentId": "repay-1",
    "intent": "repayment",
    "programId": "local-fixture",
    "invoiceId": "inv-1",
    "amount": { "minor": 10000000, "currency": "EUR" },
    "status": "pending_for_approval"
  }
}
```

### Error codes

| Code | HTTP | When | Position |
| --- | --- | --- | --- |
| `USER_IS_NOT_AUTHORIZED` | 401 | Missing or bad token. | Unchanged |
| `DTO_VALIDATION_ERROR` | 422 | Structural validation, including a non-integer amount, forbidden rate or userId. Not stored. | Aligned to live API (422) |
| `CURRENCY_UNSUPPORTED` | 422 | Currency outside the closed set. Not stored. | Unchanged |
| `RESERVATION_NOT_FOUND` | 404 | Unknown reservation. | Unchanged |
| `HOLD_ALREADY_CLOSED` | 409 | Reservation already closed. | Unchanged |
| `RELEASE_PENDING` | 409 | Another release is still pending for this reservation. | Unchanged |
| `RELEASE_EXCEEDS_OUTSTANDING` | 422 | Amount above outstanding invoice. | Unchanged |
| `PARTIAL_CANCELLATION` | 422 | Cancellation below outstanding. | Unchanged |
| `CURRENCY_MISMATCH` | 422 | Release currency differs from the reservation invoice currency. | Unchanged |
| `AMOUNT_NOT_POSITIVE` | 422 | Integer zero or negative amount. | Unchanged |
| `REPAYMENT_CONFLICT` | 409 | Same repayment id, different reservation, intent, amount, or currency. | Unchanged |

## Acceptance criteria

- **AC-1.** Success commit leaves reserved, available, and outstanding columns unchanged.
- **AC-2.** A second release while one is pending is `RELEASE_PENDING`.
- **AC-3.** Amount above outstanding is refused and not clamped.
- **AC-4.** Response status is `pending_for_approval`.
- **AC-5.** Letter insert happens in the same transaction as the pending release.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Pending release blocks others | One pending release per reservation, via `pendingReservationId`. | 2026-11-25 |
| Capacity on approval only | Specification 09 moves balances. | 2026-11-25 |
| HTTP status | `200`. The reservation already exists. | 2026-11-25 |
| Repayment id scope | Global. A stored `RELEASE_PENDING` stays stored for that id. | 2026-11-25 |
| Submit check order and storage | Auth and structural failures are not stored. Matching snapshot replays original status and body. `REPAYMENT_CONFLICT` leaves the snapshot. Zero cancellation is `AMOUNT_NOT_POSITIVE` before `PARTIAL_CANCELLATION`. Pending unique-key loser is `RELEASE_PENDING`. | 2026-11-26 |
| Who may release | Any caller with a valid token may submit for any reservation id. | 2026-11-26 |

## Agent's calls (to check)

- **AC-1.** `intent` is `repayment` or `cancellation` on one request shape. Success is HTTP 200.
- **AC-4.** Repayment id length and character rules match specification 02’s program id, and the id is unique across reservations.
- **AC-5.** `CURRENCY_MISMATCH` is stored. `RESERVATION_NOT_FOUND` is not.

## Conclusions

Implemented `POST /api/v1/reservations/:reservationId/releases` under `ReservationsModule` (`ReleasesController`, `ReleasesService`, `ReleasesRepository`). Submit writes a pending `Release` with `pendingReservationId`, a release `OutboxLetter`, and a `RepaymentAttempt` snapshot in one transaction without changing program reserved/available or reservation outstanding. Auth and structural failures (including `CURRENCY_UNSUPPORTED` and `DTO_VALIDATION_ERROR` 422) are not stored; business refusals are replayable except `RESERVATION_NOT_FOUND`. Unique conflicts re-read the snapshot or store `RELEASE_PENDING` and are not 500s. Unit and e2e coverage: AC-1 through AC-5. OpenAPI and `docs/architecture/api.md` include the route. Specs 05–12 remain on hold; approval apply and Kafka stay unbuilt.
