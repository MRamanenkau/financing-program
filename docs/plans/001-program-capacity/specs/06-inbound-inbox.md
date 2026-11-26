<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/features/treasury-inbox`, `src/modules/kafka`

# Specification: Inbound inbox

## Intent

Define how treasury messages are consumed from Kafka, ordered by program id, stored once by message id, and set aside when they cannot be decoded. Define the shared envelope for one invoice decision per message, and the inbox columns that later apply transactions must write with any position change. This document does not specify approval business rules. It is not permission to build.

## Requirements covered

- **FR-31.** The service consumes treasury messages from Kafka.
- **FR-33.** Each inbound message is one invoice decision for one program.
- **FR-34.** The service receives from Kafka one invoice decision per message.
- **FR-43.** All messages for one program are consumed in order.
- **FR-44.** Every stored treasury message is recorded by its message id. A redelivery of that id changes nothing. The record that a decision was applied is written in the same transaction as any position change.
- **FR-45.** A malformed message is set aside and consumption of later valid messages continues.
- **NFR-8.** Inbound delivery is at least once. The inbox makes application exactly once per message id.
- **NFR-10.** Inbound messages for one program share one ordering key, the program id.
- **NFR-12.** Consumer lag delays treasury decisions only. Client submits and availability reads continue on the last committed position.
- **NFR-13.** If the database is unavailable, inbound offsets are not acknowledged.
- **NFR-16.** A poison inbound message is retained for inspection and does not block later valid messages forever.
- **NFR-27.** Each inbound message decides one invoice. Parts, bulks, and watermarks are not used.
- **Invariant 6.** A Kafka offset for an inbound message is acknowledged after the database transaction that stores it commits. The program position changes only in the transaction that applies an approved decision that moves capacity.

## Out of scope

- Decision apply business rules (specifications 08 and 09).
- Fixed-limit rules (specification 07).
- Any HTTP route under `/api/v1`.
- Outbound letters and the sender (specification 05).
- Application and release submit commands (specifications 03 and 04).
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [02-program-position.md](./02-program-position.md) for program id rules.
- Specifications 08 and 09 for apply after store.

## Model

### Envelope

Topic `treasury.inbound`, consumer group `financing-program.treasury-inbound`, key = `programId`.

```json
{
  "messageId": "msg-001",
  "programId": "prog-usd-1",
  "type": "invoice_decision",
  "invoiceId": "inv-1001",
  "decision": "approved",
  "subject": "application"
}
```

| Field | Meaning |
| --- | --- |
| `messageId` | Duplicate key. Length 1..128. |
| `programId` | Ordering key and program. |
| `type` | Always `invoice_decision`. |
| `invoiceId` | Invoice under decision. |
| `decision` | `approved` or `rejected`. |
| `subject` | `application` or `release`. |
| `repaymentId` | Required when `subject` is `release`. |

There is no `limit_update` type and no `bulk_part` type.

### Inbox row

| Field | Meaning |
| --- | --- |
| `messageId` | Primary key. |
| `programId` | Program. |
| `type` | `invoice_decision` for applicable rows. For poison, the body `type` when that value passes the id character rules, otherwise `unknown`. |
| `payload` | Stored JSON body. |
| `storedAt` | Insert time. |
| `appliedAt` | Null until the apply transaction commits, including skip and reject dispositions that finish handling. Poison rows keep `appliedAt` null. |
| `disposition` | Null until apply; then `applied`, `rejected`, `rejected_insufficient`, or `skipped`. Poison rows keep `disposition` null. |
| `poison` | True when the payload could not be decoded or the key disagreed with body `programId`. |

## Operations

### Consume

1. On startup, before new records are applied, select `"InboxMessage"` rows with `appliedAt` null and `poison` false and apply them in (`programId`, `storedAt`, `messageId`) order. Specification 09 performs each apply. Poison rows are not selected.
2. Read records in partition order. The Kafka key is the program id when the producer set it. A missing Kafka key stays applicable: the body `programId` is the program id.
3. If the payload is not JSON, or `type` is not `invoice_decision`, or a required field is missing or not in its enum: insert one poison row when that message id is new, acknowledge the offset, and continue. Do not apply it. Poison `type` is the body `type` when that value passes the id character rules, otherwise `unknown`. `disposition` and `appliedAt` stay null.
4. Poison identity. `messageId` is the body value when it is a string of length 1..128 with no ASCII control character and no `/`. Otherwise the id is `poison:<topic>:<partition>:<offset>`. `programId` is the body value when it passes the same character rules, otherwise the Kafka key when that key passes them, otherwise `unknown`. `payload` is the JSON body when the body is JSON. When it is not, `payload` is `{ "raw": "<utf8 body>" }` so the JSONB column can store it. Truncate `raw` at 8192 bytes. If the synthetic message id is longer than 128 characters, keep the last 128.
5. If the Kafka key and the body `programId` are both present, both pass the character rules, and they differ: store poison as above and do not apply. A missing key alone is not poison.
6. If `messageId` is already stored: acknowledge the offset; change nothing. Specification 08 does not insert a second row.
7. Otherwise insert the inbox row with `appliedAt` null and `poison` false in one transaction. Acknowledge only after that commit.
8. Apply that stored message (specification 09) before reading the next record on the partition. Apply may use its own transaction. It sets `appliedAt` and, when capacity moves, updates the program in that same apply transaction. If apply fails, do not read the next record. Leave `appliedAt` null. The restart sweep applies the row when `poison` is false.

### Database unavailable

Do not acknowledge the offset. The message is redelivered. A non-poison row left with `appliedAt` null is applied on the next start (step 1), so an ack that already happened is not a lost decision.

## Rules

- **R-1 (FR-31, FR-34, NFR-27).** Only `invoice_decision` messages are consumed. One invoice per message.
- **R-2 (FR-43, NFR-10).** Ordering key is the program id.
- **R-3 (FR-44, NFR-8).** Message id uniqueness makes handling exactly once.
- **R-4 (FR-45, NFR-16).** Poison rows are retained; later valid messages continue. Poison keeps `disposition` and `appliedAt` null and is excluded from the restart sweep.
- **R-5 (invariant 6, NFR-13).** Ack after the store commit. Position changes only in the apply transaction. Apply of one record finishes before the next record on that partition is read. Restart applies leftover rows with `appliedAt` null and `poison` false in store order.
- **R-6 (NFR-12).** Consumer lag does not block client submits or availability reads.
- **R-7.** A missing Kafka key is applicable. Poison for key mismatch requires both the key and the body `programId` to be present, to pass the id rules, and to differ.

## Acceptance criteria

- **AC-1.** Unknown `type`, missing required fields, a key/`programId` mismatch, or a non-JSON body becomes one poison row and is acked. A non-JSON body is stored as `{ "raw": "<utf8>" }`. Poison `type` is the body `type` when usable, otherwise `unknown`.
- **AC-2.** Redelivery of a known `messageId` inserts nothing.
- **AC-3.** Offset is not acked when the store transaction fails.
- **AC-4.** Envelope has no bulk or limit-update fields.
- **AC-5.** Startup sweep selects only `appliedAt` null and `poison` false.
- **AC-6.** A missing Kafka key with a valid body `programId` is stored and applied.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Inbound shape | One `invoice_decision` per message. | 2026-11-25 |
| Topic | `treasury.inbound`. | 2026-11-25 |
| Missing Kafka key | Applicable; body `programId` is the program id. | 2026-11-26 |
| Poison sweep | Restart selects `appliedAt` null and `poison` false. Poison keeps `disposition` and `appliedAt` null. | 2026-11-26 |
| Poison `type` | Body `type` when it passes id rules, otherwise `unknown`. | 2026-11-26 |

## Agent's calls (to check)

- **AC-1.** Consumer group id is `financing-program.treasury-inbound`.
- **AC-2.** Poison ids and the `{ "raw" }` payload are as in Consume step 4. A key that disagrees with body `programId` is poison.

## Conclusions

Implemented the inbound path under `TreasuryInboxModule` (`classify-inbound`, `InboxRepository`, `TreasuryInboxService`, `TreasuryInboxConsumer`) and a kafkajs consumer under `KafkaModule`. Topic is `treasury.inbound`, group id `financing-program.treasury-inbound`. Decode follows Consume steps 3–5: poison for non-JSON (stored as `{ "raw" }` truncated at 8192 bytes), unknown type, missing or bad fields, and key/`programId` mismatch; synthetic ids use `poison:<topic>:<partition>:<offset>` (last 128 characters). Ack is only after the store commit; duplicates and poison ack without apply. A new applicable row is applied before the next record; apply uses `INVOICE_DECISION_APPLIER`, which throws until specification 09 replaces it, and on that failure the consumer pauses the topic without redelivering the already-acked offset. Startup sweeps `appliedAt` null and `poison` false in store order before subscribe. Empty `KAFKA_BROKERS` leaves the consumer idle. Unit coverage: AC-1 through AC-6. Specs 07–12 remain on hold.
