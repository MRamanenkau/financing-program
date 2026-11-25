<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ⏸ hold · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** `src/features/outbox`, `src/modules/kafka`, `database-manager` (proposed model only; the owner lands the migration)

# Specification: Outbound letters

## Intent

Define the outbox letter written with every successful application submit and release submit, the payload treasury receives, the sender that publishes unsent letters to Kafka, and the retry and operator-visibility rules for that send state. Application and release decide when a letter is created. This document owns the record, the payload, publication, and retries. It is not permission to build.

## Requirements covered

- **FR-46.** Every successful application submit and every successful release submit creates a letter to treasury.
- **FR-47.** The letter is saved in the same database transaction as the pending application or pending release. The later balance change on approval does not create a second letter.
- **FR-48.** A letter contains its own id, the program, the invoice, whether it is an application or a release, the invoice amount and currency, the user id from the caller’s token, and the time of the submit. It does not carry a program-currency amount or a rate.
- **FR-49.** A sender publishes unsent letters to Kafka. A failure to publish leaves the letter stored. The pending row remains committed.
- **FR-50.** Publishing the same letter twice is safe. The letter id is the duplicate key for treasury.
- **FR-51.** The service does not publish limit changes or bulk reconciliations. Those messages do not exist in this domain.
- **NFR-9.** Outbound delivery is at least once. The letter id makes treasury’s handling safe for duplicates.
- **NFR-11.** The outbound sender retries until the letter is published. A crash leaves the letter available for the next attempt.
- **NFR-14 (outbound).** If Kafka is unavailable, client commands and availability reads continue. Outbox letters wait.
- **NFR-23 (unsent letters).** Outbox send state is queryable so an operator can see unsent letters.
- **NFR-30.** The user id on the letter is the Bearer token’s `sub` claim.

## Out of scope

- When an application or release submit succeeds or is refused (specifications 03 and 04). Those documents write the letter row; this document defines the row and the sender.
- Invoice decisions and inbound inbox (specifications 06–09).
- Any HTTP route under `/api/v1`. Letters leave only through Kafka.
- An HTTP admin API for operators (rejected as Agent’s call AC-12).
- Adding the Kafka client dependency to the repository in this change.
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [03-reservation.md](./03-reservation.md) for when an application letter is inserted.
- [04-release.md](./04-release.md) for when a release letter is inserted.

## Model

### Outbox letter row

| Field | Meaning |
| --- | --- |
| `id` | UUID. Treasury’s duplicate key. |
| `kind` | `application` or `release`. |
| `programId` | Program. |
| `invoiceId` | Invoice. |
| `applicationId` | Set for application letters. |
| `releaseId` | Set for release letters. |
| `reservationId` | Set for release letters. |
| `causeId` | Idempotency key or repayment id. |
| `userId` | Token `sub` at submit. |
| `invoiceAmountMinor` | Invoice-currency minor units. |
| `invoiceCurrency` | Invoice currency. |
| `occurredAt` | Submit commit time. |
| `publishedAt` | Null until the broker accepts the record. |

No `programCurrencyAmount` and no `rate` columns on the submit letter.

### Kafka payload

Topic `capacity.letters`, key = `programId`.

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "kind": "application",
  "programId": "local-fixture",
  "invoiceId": "inv-100",
  "applicationId": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "causeId": "idem-reserve-1",
  "userId": "user-1",
  "invoiceAmount": { "minor": 20000000, "currency": "EUR" },
  "occurredAt": "2026-11-25T12:00:00.000Z"
}
```

Send-state columns stay off the wire.

## Operations

### Insert letter

Called inside the application or release submit transaction.

- Insert one row with `publishedAt` null.
- A refusal path inserts none.
- An approval decision path inserts none.

### Publish unsent

In-process poll every 1000 ms.

1. Select unsent letters ordered by `programId`, then `occurredAt`, then `id`.
2. Produce to `capacity.letters` with key `programId`.
3. On broker accept, set `publishedAt`.
4. On failure, leave `publishedAt` null and retry on the next poll.

## Rules

- **R-1 (FR-46, FR-47).** One letter per successful submit, same transaction as the pending row. Approval does not create a second letter.
- **R-2 (FR-48, NFR-30).** Payload includes `userId` from the token and omits program-currency amount and rate.
- **R-3 (FR-49, NFR-11, NFR-14).** Publish is outside the HTTP request. Broker failure leaves the letter unsent and the pending row committed.
- **R-4 (FR-50, NFR-9).** Letter id is the duplicate key. At-least-once produce is safe.
- **R-5 (FR-51).** No outbound limit or bulk messages.
- **R-6 (NFR-23).** Operators read unsent rows from `outbox_letter`. No admin HTTP route.

## Acceptance criteria

- **AC-1.** Letter JSON includes `userId` and excludes `programCurrencyAmount` and `rate`.
- **AC-2.** `publishedAt` is set only after broker accept.
- **AC-3.** Poll interval is 1000 ms.
- **AC-4.** Approval of an application does not insert an outbox row.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Letter on submit | Pending row transaction, not approval. | 2026-11-25 |
| User id on wire | Token `sub`. | 2026-11-25 |

## Agent's calls (to check)

- **AC-12.** No admin HTTP API for unsent letters.
