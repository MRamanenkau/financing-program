**Status:** ✅ approved · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** docs (capacity specs), `database-manager` (landed schema, no new migration)

# Design: Program capacity

## Intent

Specify the financing capacity rules and the local operator sequence, and keep that specification aligned with the schema already in `database-manager/schema.prisma`. The capacity module stays unbuilt until a later approved implementation plan.

## Goals

- One program, a fixed limit, pending applications and releases, and capacity movement only when an approved treasury decision is applied.
- Conversion from `FX_RATES` at approval time, half-even, with the completing release returning the remaining program balance.
- The token `sub` is the user id on the application, the release, and the outbound letter.
- The local sequence can be proved later by one e2e suite. That suite is specified and not written.

## Non-goals

- Building controllers, consumers, the sender, or the e2e harness in this design.
- Limit updates, bulk parts, watermarks, client FX quotes, and `appliedRevision`.
- A new migration. The baseline `20261125150000_init` already has the capacity tables. An agent does not edit files under `database-manager/migrations/`.

## Design

The data flow is [architecture.md](./architecture.md). The rules are [specs/](./specs/01-money-and-fx.md). The local suite is [01-local-sequence-e2e/](./01-local-sequence-e2e/readme.md).

Landed table and column names are the Prisma names (`"Program"."limitMinor"`, `"OutboxLetter"."publishedAt"`, and the rest in [docs/architecture/data-schema.md](../../architecture/data-schema.md)). Specs name those columns when they describe a write.

`InvoiceOccupancy` is inserted on a successful application submit, points at the reservation after approval, and is deleted when the application is rejected or the reservation closes. `Release.pendingReservationId` is set to the reservation id while the release is `pending_for_approval` and set null when that status ends.

Application idempotency is `(userId, idempotencyKey)`. A repayment id is global. The applications list returns `reservationId`, null while pending or rejected and kept after the reservation closes, so the client can submit a release without reading the database.

Inbound offsets are acknowledged after the store commit. The consumer applies that message before the next record on the partition. A restart applies inbox rows with `appliedAt` null and `poison` false in store order per program before newer records. Poison handling for non-JSON bodies and for a Kafka key that disagrees with body `programId` is specification 06. A missing Kafka key stays applicable when the body `programId` is usable.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Where the rules live | `architecture.md` and `specs/01`–`12`. This file is the design index. | 2026-11-25 |
| Schema names | Use the landed Prisma names. Do not describe a second snake_case model. | 2026-11-25 |
| `reservationId` on the list | Present on every applications-list item. Null while pending or rejected; kept after the reservation closes. | 2026-11-25 |
| Idempotency scope | Primary key `(userId, idempotencyKey)`, user id from the token `sub`. | 2026-11-25 |
| Repayment id | Globally unique. A replayed refusal stays stored, including `RELEASE_PENDING`. | 2026-11-25 |
| Release HTTP status | `200`. The reservation already exists. | 2026-11-25 |
| When a zero conversion is refused | At apply, not at submit. The rate is not known until approval. | 2026-11-25 |
| Outbound timing | Letter row in the submit transaction. Kafka publish is the 1000 ms poll, not a synchronous produce. | 2026-11-25 |
| Ack and apply | Ack after store. Apply before the next record. Restart sweeps `appliedAt` null and `poison` false in order. | 2026-11-26 |
| Capacity edge closures | Specs 01–10 close FX parse, submit storage order, poison sweep, unknown-program skip, release match, and outbox stop-on-first-failure. | 2026-11-26 |
| Plan approval | The user approved this plan. Design AC-1 through AC-8 below are confirmed and are not revisited. Specs 01–12 stay on hold and are not permission to build. | 2026-11-26 |
| AC-1 Poison body | A non-JSON inbound body is stored as `{ "raw": "<utf8>" }`. The message id is the body id when that id is usable, otherwise `poison:<topic>:<partition>:<offset>`. `programId` is the body value, else the Kafka key, else `unknown`. | 2026-11-26 |
| AC-2 Key mismatch | If the Kafka key and the body `programId` are both present and differ, the message is poison and is not applied. | 2026-11-26 |
| AC-3 Partial release | A partial release whose converted program amount is zero or greater than outstanding program is rejected, pending is cleared, and the position stays unchanged. | 2026-11-26 |
| AC-4 FX apply reasons | `FX_RATE_MISSING`, `FX_RATE_NOT_POSITIVE`, and `FX_RATE_UNSUPPORTED` are apply-time rejection reasons. They are not HTTP statuses. The application status is `rejected` and the inbox disposition is `rejected`. | 2026-11-26 |
| AC-5 Amount shape | Integer zero or negative movement amounts are `AMOUNT_NOT_POSITIVE` and are stored under the idempotency key or repayment id. A non-integer amount is `DTO_VALIDATION_ERROR` and is not stored. | 2026-11-26 |
| AC-6 Currency mismatch | A release amount whose currency differs from the reservation is `CURRENCY_MISMATCH` and is stored. | 2026-11-26 |
| AC-7 Unique-key replay | A unique-key conflict on idempotency or repayment id re-reads the stored snapshot and returns that result. It is not a 500. | 2026-11-26 |
| AC-8 FX startup | Missing `FX_RATES` does not stop process start. Same-currency conversion does not read it. A missing pair fails only a cross-currency approval. | 2026-11-26 |

## Agent's calls (to check)

None. AC-1 through AC-8 were confirmed with plan approval on 2026-11-26 and are listed under Decisions.
