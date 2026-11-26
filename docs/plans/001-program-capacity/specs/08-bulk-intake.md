<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/features/invoice-decisions`, `src/features/treasury-inbox`, `database-manager` (landed inbox model; no new migration)

# Specification: Invoice decision intake

## Intent

Define how the service stores one treasury invoice decision without changing the program position until apply runs. Applying the decision is specification 09. Consume, order, offset acknowledgement, and the poison path are specification 06. File name retained for links. The module directory is `src/features/invoice-decisions`, not a bulk-intake module. Subject is no longer bulk parts. This document adds no HTTP route. It is not permission to build.

## Requirements covered

- **FR-33.** Each inbound message is one invoice decision for one program. It names the message id, the program, the invoice, and whether the decision is `approved` or `rejected`.
- **FR-34.** The service receives from Kafka one invoice decision per message.
- **FR-35 (intake half).** An inbound message is stored even when the program or pending work is unknown; apply decides skip.
- **FR-37 (intake half).** A redelivery of the same message id stores nothing new.
- **NFR-27.** Each inbound message decides one invoice. Parts, bulks, and watermarks are not used.

## Out of scope

- Applying the decision, converting amounts, and moving capacity (specification 09).
- Fixed-limit rules (specification 07).
- Consume, ordering, offset acknowledgement, and the poison record for undecodable payloads (specification 06).
- Application and release submits and outbound letters (specifications 03, 04, 05).
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [06-inbound-inbox.md](./06-inbound-inbox.md) for the envelope, inbox row, ack, and poison path.
- [03-reservation.md](./03-reservation.md) and [04-release.md](./04-release.md) for pending application and pending release rows that apply will match.
- [09-bulk-application.md](./09-bulk-application.md) for apply after a successful store.

## Model

### Decision record

Stored as the inbox payload from specification 06:

| Field | Required | Meaning |
| --- | --- | --- |
| `messageId` | yes | Duplicate key. |
| `programId` | yes | Program. |
| `type` | yes | `invoice_decision`. |
| `invoiceId` | yes | Invoice. |
| `decision` | yes | `approved` or `rejected`. |
| `subject` | yes | `application` or `release`. |
| `repaymentId` | when `subject` is `release` | Matches the pending release. |

No `bulkId`, `partIndex`, `partCount`, `watermark`, `revision`, `limit`, `reservedTotal`, or `lines`.

### Store outcome

| Outcome | When | Position |
| --- | --- | --- |
| Stored | New message id, decodable `invoice_decision` | Unchanged |
| Duplicate | Known message id | Unchanged |
| Poison | Undecodable or wrong type | Unchanged (specification 06) |

Storing never locks the program for capacity and never updates reserved or available.

## Operations

### Store decision

Specification 06 inserts the inbox row. This specification does not insert a second one.

After specification 06 has accepted the envelope:

1. The stored row has `appliedAt` null and `poison` false.
2. Storing does not open or close applications, reservations, or releases.
3. Storing does not read or write program balance columns.
4. Specification 09 applies the stored row. Extra JSON properties are ignored. A missing required field, a bad enum, or a release without `repaymentId` is poison in specification 06, not a later validation-pipe choice.

## Rules

- **R-1 (FR-33, FR-34, NFR-27).** One invoice decision per stored message. No multi-part bulk.
- **R-2.** Store leaves the program position unchanged.
- **R-3 (FR-37).** Redelivery inserts nothing.
- **R-4.** `subject` and `decision` must be the enums above; otherwise poison via specification 06.
- **R-5.** A release decision without `repaymentId` is poison.

## Contracts

Kafka value example (application):

```json
{
  "messageId": "msg-001",
  "programId": "local-fixture",
  "type": "invoice_decision",
  "invoiceId": "inv-1001",
  "decision": "approved",
  "subject": "application"
}
```

Kafka value example (release):

```json
{
  "messageId": "msg-002",
  "programId": "local-fixture",
  "type": "invoice_decision",
  "invoiceId": "inv-1001",
  "decision": "approved",
  "subject": "release",
  "repaymentId": "repay-1"
}
```

## Acceptance criteria

- **AC-1.** Store does not change limit, reserved, or available.
- **AC-2.** A payload that is missing a required field, or whose `type` is not `invoice_decision`, is poison. Extra JSON properties are ignored. Bulk field names are not a second message type.
- **AC-3.** Duplicate `messageId` stores nothing.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Replace bulk intake | One invoice decision per message. | 2026-11-25 |

## Agent's calls (to check)

- **AC-1.** `subject` is `application` or `release`; `decision` is `approved` or `rejected`.

## Conclusions

Added `readInvoiceDecision` under `src/features/invoice-decisions` and routed applicable classification through it from `classifyInbound`. Store still uses the single inbox insert from specification 06: one `invoice_decision` per message, duplicates insert nothing, poison for a missing field or wrong type, and extra JSON (including bulk field names) is ignored. Storing does not write program balance columns; apply is specification 09. Agent call AC-1 confirmed by the reader enums.
