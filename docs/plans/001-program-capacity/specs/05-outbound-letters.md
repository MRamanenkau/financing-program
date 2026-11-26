<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/features/outbox`, `src/modules/kafka`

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

Application letter. `id` is the letter id, not the application id. `releaseId` and `reservationId` are omitted.

```json
{
  "id": "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
  "kind": "application",
  "programId": "local-fixture",
  "invoiceId": "inv-100",
  "applicationId": "550e8400-e29b-41d4-a716-446655440000",
  "causeId": "idem-reserve-1",
  "userId": "user-1",
  "invoiceAmount": { "minor": 20000000, "currency": "EUR" },
  "occurredAt": "2026-11-25T12:00:00.000Z"
}
```

Release letter. `applicationId` is omitted. `causeId` is the repayment id.

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "kind": "release",
  "programId": "local-fixture",
  "invoiceId": "inv-100",
  "releaseId": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "reservationId": "550e8400-e29b-41d4-a716-446655440000",
  "causeId": "repay-1",
  "userId": "user-1",
  "invoiceAmount": { "minor": 10000000, "currency": "EUR" },
  "occurredAt": "2026-11-25T12:05:00.000Z"
}
```

Send-state columns stay off the wire. The table is `"OutboxLetter"`. Operators query `"publishedAt" IS NULL`. Publish is the 1000 ms poll. The submit HTTP response does not wait for the broker, so FR-34’s “immediately” means the letter row is committed with the pending submit, not that the produce call runs inside the request.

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
3. On broker accept, set `publishedAt`. Continue with the next unsent letter in that order.
4. On the first broker failure, leave that letter’s `publishedAt` null and end this poll. Later unsent letters wait. The next poll starts again at the oldest unsent row. `publishedAt` is set only for a record the broker accepted.

## Rules

- **R-1 (FR-46, FR-47).** One letter per successful submit, same transaction as the pending row. Approval does not create a second letter.
- **R-2 (FR-48, NFR-30).** Payload includes `userId` from the token and omits program-currency amount and rate.
- **R-3 (FR-49, NFR-11, NFR-14).** Publish is outside the HTTP request. Broker failure leaves the letter unsent and the pending row committed. The first failure ends that poll; later letters wait for the next poll.
- **R-4 (FR-50, NFR-9).** Letter id is the duplicate key. At-least-once produce is safe.
- **R-5 (FR-51).** No outbound limit or bulk messages.
- **R-6 (NFR-23).** Operators read unsent rows from `"OutboxLetter"`. No admin HTTP route.

## Acceptance criteria

- **AC-1.** Letter JSON includes `userId` and excludes `programCurrencyAmount` and `rate`. A release letter includes `releaseId` and `reservationId` and omits `applicationId`.
- **AC-2.** `publishedAt` is set only after broker accept.
- **AC-3.** Poll interval is 1000 ms.
- **AC-4.** Approval of an application does not insert an outbox row.
- **AC-5.** The first broker failure ends that poll. The next poll starts at the oldest unsent row.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Letter on submit | Pending row transaction, not approval. | 2026-11-25 |
| User id on wire | Token `sub`. | 2026-11-25 |
| Poll on broker failure | First failure ends the poll. Next poll starts at the oldest unsent row. | 2026-11-26 |

## Agent's calls (to check)

- **AC-12.** No admin HTTP API for unsent letters.

## Conclusions

Implemented the outbound sender under `OutboxModule` (`letter-payload`, `OutboxRepository`, `OutboxSenderService`) and a kafkajs producer under `KafkaModule`. Application and release submit already insert `"OutboxLetter"` rows; this change publishes them to `capacity.letters` with key `programId`. Empty `KAFKA_BROKERS` leaves the sender idle so HTTP and existing e2e suites stay independent of a broker. Produce uses `acks: -1`, client and producer `retry.retries: 0`, connection timeout 1000 ms, and request timeout 3000 ms. The first broker or mark failure ends that poll; the next poll starts at the oldest unsent row. Unit coverage: AC-1, AC-2, AC-3, AC-5. AC-4 holds because no approval writer creates outbox rows. Specs 06–12 remain on hold.
