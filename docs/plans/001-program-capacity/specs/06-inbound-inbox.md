<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ⏸ hold · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** `src/features/treasury-inbox`, `src/modules/kafka`, `src/error-handler`, proposed `database-manager` models (no migration file)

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
| `type` | `invoice_decision`. |
| `payload` | Stored JSON body. |
| `storedAt` | Insert time. |
| `appliedAt` | Null until the apply transaction commits, including skip and reject dispositions that finish handling. |
| `disposition` | Null until apply; then `applied`, `rejected`, `rejected_insufficient`, or `skipped`. |
| `poison` | True when the payload could not be decoded. |

## Operations

### Consume

1. Read records for one program in partition order (ordering key = program id).
2. If the payload cannot be decoded: insert a poison inbox row when the message id is new; acknowledge the offset; continue.
3. If `messageId` is already stored: acknowledge the offset; change nothing.
4. Otherwise insert the inbox row with `appliedAt` null in one transaction; acknowledge only after that commit.
5. Hand the stored message to specification 08/09 apply. Apply may run in a follow-on transaction that sets `appliedAt` and, when capacity moves, updates the program in the same transaction.

### Database unavailable

Do not acknowledge the offset. The message is redelivered.

## Rules

- **R-1 (FR-31, FR-34, NFR-27).** Only `invoice_decision` messages are consumed. One invoice per message.
- **R-2 (FR-43, NFR-10).** Ordering key is the program id.
- **R-3 (FR-44, NFR-8).** Message id uniqueness makes handling exactly once.
- **R-4 (FR-45, NFR-16).** Poison rows are retained; later valid messages continue.
- **R-5 (invariant 6, NFR-13).** Ack after the store commit. Position changes only in the apply transaction.
- **R-6 (NFR-12).** Consumer lag does not block client submits or availability reads.

## Acceptance criteria

- **AC-1.** Unknown `type` or undecodable JSON becomes a poison row and is acked.
- **AC-2.** Redelivery of a known `messageId` inserts nothing.
- **AC-3.** Offset is not acked when the store transaction fails.
- **AC-4.** Envelope has no bulk or limit-update fields.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Inbound shape | One `invoice_decision` per message. | 2026-11-25 |
| Topic | `treasury.inbound`. | 2026-11-25 |

## Agent's calls (to check)

- **AC-1.** Consumer group id is `financing-program.treasury-inbound`.
