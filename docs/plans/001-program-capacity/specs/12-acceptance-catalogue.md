**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** none (catalogue only; a later implementation would touch the modules named in specifications 01–11)

# Specification: Acceptance catalogue

## Intent

Map every accepted requirement onto the specification that owns it and the test name that proves it. Index every open question and every agent’s call from specifications 01–11 so a reviewer can accept or overrule them in one pass. This document adds no new behavior. It is not permission to build.

## Requirements covered

- **NFR-28.** Assumptions that go beyond the assessment text are listed in the Decisions section of `docs/requirements.md`. This catalogue checks that each closed decision is applied in at least one specification section, and indexes every agent’s call from specifications 01–11.
- **NFR-29.** Automated tests cover refusal cases before success cases, including insufficient capacity on approval, duplicate keys, duplicate Kafka delivery, a pending release that blocks another release, a partial then final repayment, a foreign-currency conversion from `FX_RATES`, and two concurrent approvals.

## Out of scope

- Specifying new capacity behavior, or copying models, rules, or contracts from specifications 01–11.
- Filling a coverage gap by inventing a rule or a test name.
- Implementation of any capacity feature.
- Editing application code, tests, Prisma schema, `database-manager/migrations`, `docs/openapi.json`, or docker-compose.
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.

## Depends on

- [01-money-and-fx.md](./01-money-and-fx.md)
- [02-program-position.md](./02-program-position.md)
- [03-reservation.md](./03-reservation.md)
- [04-release.md](./04-release.md)
- [05-outbound-letters.md](./05-outbound-letters.md)
- [06-inbound-inbox.md](./06-inbound-inbox.md)
- [07-limit-updates.md](./07-limit-updates.md)
- [08-bulk-intake.md](./08-bulk-intake.md)
- [09-bulk-application.md](./09-bulk-application.md)
- [10-concurrency.md](./10-concurrency.md)
- [11-local-operations.md](./11-local-operations.md)

## Requirement ownership

| Id | Owner | Notes |
| --- | --- | --- |
| FR-1 | 02 | Program columns without appliedRevision |
| FR-2 | 01, 02 | Minor units and exponents |
| FR-3 | 02, 07 | Fixed limit; available = limit − reserved |
| FR-4 | 02, 07 | Fixture creates program; treasury does not |
| FR-5 | 02, 07 | Currency immutable |
| FR-6 | 03 | Full invoice amount submit |
| FR-7 | 03, 09 | Full amount only on approval |
| FR-8 | 03 | One pending or open hold per invoice |
| FR-9 | 01, 09 | Convert at approval with `FX_RATES` |
| FR-10 | 03, 09 | Submit no move; approve moves |
| FR-11 | 09 | Insufficient available rejects application |
| FR-12 | 03, 09 | Unknown program and non-positive amount on submit. Zero program-currency conversion is rejected at apply, because the rate is read then |
| FR-13 | 01, 09 | Missing or bad env rate rejects approval |
| FR-14 | 01 | Same currency identity |
| FR-15 | 03 | Pending response and applications list |
| FR-16 | 04 | Release submit pending |
| FR-17 | 01, 09 | Env rate at release approval |
| FR-18 | 04, 09 | Partial releases after pending clears |
| FR-19 | 01, 09 | Completing release frees remaining program balance |
| FR-20 | 04 | Exceeds outstanding refused; pending blocks others |
| FR-21 | 04 | Full cancellation only |
| FR-22 | 04 | Unknown reservation |
| FR-23 | 09 | Approved release moves capacity |
| FR-24 | 02 | Availability read |
| FR-25 | 02 | Program currency figures |
| FR-26 | 02 | Pending excluded from availability |
| FR-27 | 02, 06 | Decisions visible after apply |
| FR-28 | 01 | EUR/USD 1.08 example |
| FR-29 | 01, 09 | Two repayments; final frees residue |
| FR-30 | 01 | JPY half-even |
| FR-31 | 06 | Consume Kafka |
| FR-32 | 07 | Limit cannot be updated |
| FR-33 | 06, 08 | One invoice decision per message |
| FR-34 | 05, 06 | Letter row committed with the submit. Kafka publish is the outbox poll, not a synchronous produce. Inbound is one invoice per message |
| FR-35 | 08, 09 | Unknown or not-pending skipped |
| FR-36 | 09 | Apply one transaction |
| FR-37 | 06, 09 | Redelivery and not-pending change nothing |
| FR-38 | 09 | Approved application converts and reserves or rejects |
| FR-39 | 09 | Rejected application, position unchanged |
| FR-40 | 09 | Release decision outcomes |
| FR-41 | 06 | Malformed set aside |
| FR-42 | 07 | No currency change from inbound |
| FR-43 | 06 | Per-program order |
| FR-44 | 06, 09 | Message id exactly once; appliedAt with position |
| FR-45 | 06 | Poison path |
| FR-46 | 05 | Letter on submit |
| FR-47 | 05 | Letter with pending row; no second letter on approve |
| FR-48 | 05 | Letter fields including userId; no program amount |
| FR-49 | 05 | Sender retries |
| FR-50 | 05 | Letter id duplicate key |
| FR-51 | 05, 07 | No limit or bulk outbound |
| FR-52 | 03 | Application idempotency |
| FR-53 | 03 | Key reuse with different body |
| FR-54 | 03 | Second application refused |
| FR-55 | 04 | Repayment idempotency |
| FR-56 | 04 | New repayment after closed |
| FR-57 | 03, 04, 10 | Replay stored refusal |
| FR-58 | 09, 10 | Concurrent approvals |
| FR-59 | 04, 09, 10 | Pending release exclusion; concurrent release approvals |
| FR-60 | 10 | Serialize applies per program |
| FR-61 | 03, 04, 10 | Duplicate key once |
| FR-62 | 11 | Bearer required |
| FR-63 | 03, 11 | Any token; list scoped to user |
| FR-64 | 11 | Health unauthenticated |
| FR-65 | 11 | Local stack with fixture. `FX_RATES` is available for cross-currency approval and is not required to boot |
| NFR-1 | 01, 09, 10 | Integer minor units; floating-point rejected |
| NFR-2 | 01, 09 | Half-even; final release removes residue |
| NFR-3 | 01, 09, 10 | Atomic submit/apply; rate at approval |
| NFR-4 | 01, 09, 10 | Invariants after commit |
| NFR-5 | 02, 10 | Concurrent approvals serialized |
| NFR-6 | 02, 03, 10 | Pending visible; position after apply |
| NFR-7 | 02, 10 | Availability from committed position |
| NFR-8 | 06 | Inbox exactly once per message id |
| NFR-9 | 05 | Outbound at least once; letter id |
| NFR-10 | 06 | Inbound ordering key is program id |
| NFR-11 | 05 | Sender retries until published |
| NFR-12 | 05, 06 | Lag delays decisions only |
| NFR-13 | 06 | Database down: no inbound ack |
| NFR-14 | 05, 11 | Kafka down: submits and reads continue, letters wait |
| NFR-15 | 03, 04 | Stable refusal codes, position unchanged |
| NFR-16 | 06 | Poison retained, later messages continue |
| NFR-17 | 11 | Bearer on business endpoints |
| NFR-18 | 11 | Tokens redacted from logs |
| NFR-19 | 11 | Local Kafka without broker auth (documented) |
| NFR-20 | 11 | Local operator sequence |
| NFR-21 | 11 | Health readiness |
| NFR-22 | 11 | Trace id and program id in logs |
| NFR-23 | 05, 11 | Outbox send state queryable |
| NFR-24 | 02, 05, 09 | Audit fields on position change |
| NFR-25 | 05, 06, 09 | Retention of rates, message ids, letter ids |
| NFR-26 | 06, 10 | Correct concurrent position; consume order |
| NFR-27 | 06, 08 | One invoice per message; no parts/bulks/watermarks |
| NFR-28 | 12 | Catalogue indexes decisions and agent calls |
| NFR-29 | 12, 11 | Automated coverage named below |
| NFR-30 | 03, 05, 11 | User id from token `sub` |

## Proof

Each row cites an existing `it` title. Uncovered means no `it` proves that requirement; closest tests are noted only when they do not satisfy the requirement as written.

| Id | Proof |
| --- | --- |
| FR-1 | `test/programs.e2e-spec.ts` · `returns the local-fixture position without appliedRevision` |
| FR-2 | `src/features/money/amount.spec.ts` · `constructs a movement amount`; `src/features/money/convert.spec.ts` · `converts a JPY invoice with exponent 0` |
| FR-3 | `src/features/programs/programs.service.spec.ts` · `deriveAvailable returns limit minus reserved`; `test/programs.e2e-spec.ts` · `returns 404 for POST, PUT, and PATCH on the program path` |
| FR-4 | `test/programs.e2e-spec.ts` · `returns the local-fixture position without appliedRevision`; `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks a limit_update payload as poison without apply` |
| FR-5 | `test/programs.e2e-spec.ts` · `returns 404 for POST, PUT, and PATCH on the program path` |
| FR-6 | `test/applications.e2e-spec.ts` · `submits a pending application without moving reserved or available` |
| FR-7 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `converts FR-28 EUR to USD at 1.08 and opens the hold` |
| FR-8 | `test/applications.e2e-spec.ts` · `returns 409 when the invoice is already occupied` |
| FR-9 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `converts FR-28 EUR to USD at 1.08 and opens the hold` |
| FR-10 | `test/applications.e2e-spec.ts` · `submits a pending application without moving reserved or available`; `test/invoice-decisions.e2e-spec.ts` · `applies an approved same-currency application and moves reserved` |
| FR-11 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `rejects insufficient available with rejected_insufficient`; `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `rejects insufficient available without updating program balances` |
| FR-12 | `test/applications.e2e-spec.ts` · `stores PROGRAM_NOT_FOUND and replays it`; `stores AMOUNT_NOT_POSITIVE for zero and replays it`; `src/features/invoice-decisions/apply-outcome.spec.ts` · `rejects a zero conversion` |
| FR-13 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `rejects when FX_RATES is missing for the pair`; `src/features/money/fx-rate.spec.ts` · `throws FX_RATE_NOT_POSITIVE for a leading minus or a zero rate` |
| FR-14 | `src/features/money/convert.spec.ts` · `returns the source amount for the same currency without reading FX_RATES` |
| FR-15 | `test/applications.e2e-spec.ts` · `submits a pending application without moving reserved or available`; `lists only the caller applications with reservationId null while pending` |
| FR-16 | `test/releases.e2e-spec.ts` · `submits a pending release without moving reserved, available, or outstanding` |
| FR-17 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `converts a partial same-currency release without reading FX_RATES`; `frees outstanding program via Final release even when the env rate changed` |
| FR-18 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `rejects a treasury rejection and clears pending`; `converts a partial same-currency release without reading FX_RATES` |
| FR-19 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `frees outstanding program via Final release even when the env rate changed`; `src/features/money/convert.spec.ts` · `returns the outstanding program balance without converting again` |
| FR-20 | `test/releases.e2e-spec.ts` · `refuses an amount above outstanding without clamping`; `returns RELEASE_PENDING for a second release while one is pending` |
| FR-21 | `test/releases.e2e-spec.ts` · `stores PARTIAL_CANCELLATION when cancellation is below outstanding`; `accepts a full cancellation equal to outstanding` |
| FR-22 | `test/releases.e2e-spec.ts` · `returns RESERVATION_NOT_FOUND without storing a snapshot` |
| FR-23 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `frees outstanding program via Final release even when the env rate changed`; `converts a partial same-currency release without reading FX_RATES` |
| FR-24 | `test/programs.e2e-spec.ts` · `returns the local-fixture position without appliedRevision` |
| FR-25 | `test/programs.e2e-spec.ts` · `returns the local-fixture position without appliedRevision` |
| FR-26 | `test/programs.e2e-spec.ts` · `does not change availability when a pending application exists` |
| FR-27 | `test/programs.e2e-spec.ts` · `returns the committed reserved and available after a position update`; `test/invoice-decisions.e2e-spec.ts` · `applies an approved same-currency application and moves reserved` |
| FR-28 | `src/features/money/convert.spec.ts` · `holds FR-28 EUR to USD at 1.08`; `src/features/invoice-decisions/apply-outcome.spec.ts` · `converts FR-28 EUR to USD at 1.08 and opens the hold` |
| FR-29 | Uncovered. Closest separate tests: `converts a partial same-currency release without reading FX_RATES` and `frees outstanding program via Final release even when the env rate changed` in `src/features/invoice-decisions/apply-outcome.spec.ts`. Neither runs a partial repayment and then a final repayment that frees the residue |
| FR-30 | `src/features/money/convert.spec.ts` · `rounds half-even ties to the even neighbor`; `converts a JPY invoice with exponent 0` |
| FR-31 | `src/features/treasury-inbox/treasury-inbox.consumer.spec.ts` · `commits then applies an applicable message`; `runs the sweep then subscribes when brokers are configured` |
| FR-32 | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks a limit_update payload as poison without apply`; `src/features/treasury-inbox/classify-inbound.spec.ts` · `treats unknown type including limit_update as poison`; `test/programs.e2e-spec.ts` · `returns 404 for POST, PUT, and PATCH on the program path` |
| FR-33 | `src/features/invoice-decisions/invoice-decision.spec.ts` · `returns the canonical application decision`; `src/features/treasury-inbox/classify-inbound.spec.ts` · `classifies a valid application decision` |
| FR-34 | `src/features/reservations/reservations.repository.spec.ts` · `writes application, occupancy, letter, and success snapshot in one transaction`; `src/features/outbox/outbox-sender.service.spec.ts` · `marks published letters in list order after broker accept`; `src/features/treasury-inbox/classify-inbound.spec.ts` · `classifies a valid application decision` |
| FR-35 | `src/features/invoice-decisions/invoice-decisions.service.spec.ts` · `skips without a program lock when the program is unknown`; `src/features/invoice-decisions/apply-outcome.spec.ts` · `skips when no pending application matches`; `skips when no pending release matches` |
| FR-36 | `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `opens a reservation and updates reserved under the program lock`; `rolls back when the inbox row was already applied` |
| FR-37 | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks without inserting again when messageId is already stored`; `src/features/invoice-decisions/apply-outcome.spec.ts` · `skips when no pending application matches` |
| FR-38 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `converts FR-28 EUR to USD at 1.08 and opens the hold`; `rejects insufficient available with rejected_insufficient` |
| FR-39 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `rejects a treasury rejection without moving capacity` |
| FR-40 | `src/features/invoice-decisions/apply-outcome.spec.ts` · `frees outstanding program via Final release even when the env rate changed`; `rejects a treasury rejection and clears pending` |
| FR-41 | `src/features/treasury-inbox/classify-inbound.spec.ts` · `stores a non-JSON body as truncated raw utf8`; `treats missing required fields as poison`; `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks a newly inserted poison row without apply` |
| FR-42 | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks a limit_update payload as poison without apply`; `src/features/treasury-inbox/classify-inbound.spec.ts` · `treats unknown type including limit_update as poison` |
| FR-43 | Uncovered as Kafka consume-order proof. Closest: `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `applies unapplied rows in repository order` (startup sweep only) |
| FR-44 | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks without inserting again when messageId is already stored`; `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `opens a reservation and updates reserved under the program lock` (`appliedAt` with disposition in the same apply) |
| FR-45 | `src/features/treasury-inbox/classify-inbound.spec.ts` · `stores a non-JSON body as truncated raw utf8`; `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks a newly inserted poison row without apply` |
| FR-46 | `src/features/reservations/reservations.repository.spec.ts` · `writes application, occupancy, letter, and success snapshot in one transaction`; `src/features/reservations/releases.repository.spec.ts` · `locks the reservation then writes release, letter, and success snapshot under Read Committed` |
| FR-47 | `src/features/reservations/reservations.repository.spec.ts` · `writes application, occupancy, letter, and success snapshot in one transaction`; `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `opens a reservation and updates reserved under the program lock` (`createOutboxLetter` not called) |
| FR-48 | `src/features/outbox/letter-payload.spec.ts` · `maps an application letter without release fields, programCurrencyAmount, or rate`; `maps a release letter without applicationId, programCurrencyAmount, or rate`; `test/applications.e2e-spec.ts` · `submits a pending application without moving reserved or available` (`userId` on the letter) |
| FR-49 | `src/features/outbox/outbox-sender.service.spec.ts` · `leaves publishedAt unset and stops the poll when produce rejects`; `marks only the accepted letter when a later produce rejects` |
| FR-50 | Uncovered. No `it` asserts that republishing the same letter id is safe for treasury as a duplicate key |
| FR-51 | `src/features/outbox/letter-payload.spec.ts` · `maps an application letter without release fields, programCurrencyAmount, or rate`; `src/features/treasury-inbox/classify-inbound.spec.ts` · `treats bulk_part type as poison`; `treats unknown type including limit_update as poison` (negative proof that limit/bulk outbound kinds do not exist) |
| FR-52 | `test/applications.e2e-spec.ts` · `replays the original success body and status for the same key and body` |
| FR-53 | `test/applications.e2e-spec.ts` · `returns 409 when the same key is reused with a different body` |
| FR-54 | `test/applications.e2e-spec.ts` · `returns 409 when the invoice is already occupied` |
| FR-55 | `test/releases.e2e-spec.ts` · `replays a matching success snapshot at 200` |
| FR-56 | `src/features/reservations/releases.service.spec.ts` · `stores HOLD_ALREADY_CLOSED for a closed reservation` |
| FR-57 | `src/features/reservations/reservations.service.spec.ts` · `replays a stored refusal snapshot`; `src/features/reservations/releases.service.spec.ts` · `replays a stored refusal snapshot`; `test/applications.e2e-spec.ts` · `stores PROGRAM_NOT_FOUND and replays it` |
| FR-58 | `test/invoice-decisions.e2e-spec.ts` · `leaves reserved unchanged when both approvals would exceed available under concurrency` |
| FR-59 | `test/releases.e2e-spec.ts` · `returns RELEASE_PENDING for a second release while one is pending`; `under concurrency one release submit succeeds and the other is RELEASE_PENDING`. Concurrent release *approvals* that together exceed the hold: uncovered |
| FR-60 | `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `opens a reservation and updates reserved under the program lock` (`FOR NO KEY UPDATE`); `test/invoice-decisions.e2e-spec.ts` · `leaves reserved unchanged when both approvals would exceed available under concurrency` |
| FR-61 | `test/applications.e2e-spec.ts` · `replays the original success body and status for the same key and body`; `src/features/reservations/reservations.service.spec.ts` · `on submit unique conflict re-reads and returns the committed snapshot`; `src/features/reservations/releases.service.spec.ts` · `on submit unique conflict re-reads and returns the committed snapshot` |
| FR-62 | `test/programs.e2e-spec.ts` · `returns 401 without a Bearer token`; `returns 401 for a tampered token`; `test/applications.e2e-spec.ts` · `returns 401 without a Bearer token`; `test/releases.e2e-spec.ts` · `returns 401 without a Bearer token` |
| FR-63 | `test/applications.e2e-spec.ts` · `lists only the caller applications with reservationId null while pending`; `src/common/guards/auth.guard.spec.ts` · `sets userId on request from a valid Bearer token` |
| FR-64 | `test/health.e2e-spec.ts` · `returns 200 with a status field`; `src/common/guards/auth.guard.spec.ts` · `returns true for public routes without checking auth` |
| FR-65 | Partial: `src/config/fx.config.spec.ts` · `loads when FX_RATES is unset`; fixture read in `test/programs.e2e-spec.ts` · `returns the local-fixture position without appliedRevision`. Full local operator walk as one automated sequence: uncovered (`test/capacity-flow.e2e-spec.ts` not in the tree) |
| NFR-1 | `src/features/money/amount.spec.ts` · `rejects a non-integer movement amount`; `constructs a movement amount` |
| NFR-2 | `src/features/money/convert.spec.ts` · `rounds half-even ties to the even neighbor`; `returns the outstanding program balance without converting again` |
| NFR-3 | `src/features/reservations/reservations.repository.spec.ts` · `writes application, occupancy, letter, and success snapshot in one transaction`; `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `opens a reservation and updates reserved under the program lock`; `src/features/invoice-decisions/apply-outcome.spec.ts` · `rejects when FX_RATES is missing for the pair` |
| NFR-4 | `src/features/programs/program-position.spec.ts` · `deriveAvailable throws when reserved exceeds limit`; `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `rejects insufficient available without updating program balances` |
| NFR-5 | `test/invoice-decisions.e2e-spec.ts` · `leaves reserved unchanged when both approvals would exceed available under concurrency` |
| NFR-6 | `test/applications.e2e-spec.ts` · `lists only the caller applications with reservationId null while pending`; `test/programs.e2e-spec.ts` · `does not change availability when a pending application exists`; `returns the committed reserved and available after a position update` |
| NFR-7 | `test/programs.e2e-spec.ts` · `returns the committed reserved and available after a position update` |
| NFR-8 | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks without inserting again when messageId is already stored`; `src/features/treasury-inbox/inbox.repository.spec.ts` · `returns duplicate when create hits a unique constraint` |
| NFR-9 | Uncovered for letter-id duplicate-key safety (same gap as FR-50). Closest outbound at-least-once: `src/features/outbox/outbox-sender.service.spec.ts` · `leaves publishedAt unset and stops the poll when produce rejects` |
| NFR-10 | Uncovered as Kafka ordering-key proof. Closest: `src/features/outbox/outbox-sender.service.spec.ts` · `marks published letters in list order after broker accept` (outbound key equals `programId`); inbound consume order gap is FR-43 |
| NFR-11 | `src/features/outbox/outbox-sender.service.spec.ts` · `leaves publishedAt unset and stops the poll when produce rejects`; `marks published letters in list order after broker accept` |
| NFR-12 | `src/features/outbox/outbox-sender.service.spec.ts` · `does not start a timer when brokers are not configured`; `test/applications.e2e-spec.ts` · `submits a pending application without moving reserved or available`; `test/programs.e2e-spec.ts` · `returns the local-fixture position without appliedRevision` |
| NFR-13 | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `returns retry when the store throws`; `src/features/treasury-inbox/treasury-inbox.consumer.spec.ts` · `does not commit when store returns retry` |
| NFR-14 | `src/features/outbox/outbox-sender.service.spec.ts` · `does not start a timer when brokers are not configured`; `leaves publishedAt unset and stops the poll when produce rejects`; `src/features/treasury-inbox/treasury-inbox.consumer.spec.ts` · `does not subscribe when brokers are not configured`; `test/applications.e2e-spec.ts` · `submits a pending application without moving reserved or available` |
| NFR-15 | `test/applications.e2e-spec.ts` · `stores PROGRAM_NOT_FOUND and replays it`; `test/releases.e2e-spec.ts` · `refuses an amount above outstanding without clamping`; `returns RELEASE_PENDING for a second release while one is pending` |
| NFR-16 | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks a newly inserted poison row without apply`; `src/features/treasury-inbox/classify-inbound.spec.ts` · `stores a non-JSON body as truncated raw utf8` |
| NFR-17 | `src/common/guards/auth.guard.spec.ts` · `throws when Authorization header is absent`; `test/programs.e2e-spec.ts` · `returns 401 without a Bearer token` |
| NFR-18 | `src/logger/log-redact.spec.ts` · `redacts Authorization headers and accessToken values`; `src/logger/log-redact.spec.ts` · `redacts password, email and token inside req.body` |
| NFR-19 | Uncovered as an automated test. Documented in `docs/commands.md` and specification 11 AC-9 |
| NFR-20 | Uncovered as one automated operator walk (`test/capacity-flow.e2e-spec.ts` not in the tree). Documented in `docs/commands.md` |
| NFR-21 | `test/health.e2e-spec.ts` · `returns 200 with a status field`; `reports status as "ok"`; `src/modules/health/health.checks.spec.ts` · `runCritical runs database and shutdown checks and does not ping redis` |
| NFR-22 | `src/logger/middlewares/trace-id.middleware.spec.ts` · `sets the traceId as response header`; `src/logger/context/run-kafka-handling.spec.ts` · `uses the active span id when a span is present`; `src/features/invoice-decisions/invoice-decisions.service.spec.ts` · `logs the program id when reserved and available move` |
| NFR-23 | Uncovered as an operator HTTP API (specification 05 AC-12: none). Closest readable send state: `test/applications.e2e-spec.ts` · `submits a pending application without moving reserved or available` (`publishedAt` null on the letter); `src/features/outbox/outbox-sender.service.spec.ts` · `marks published letters in list order after broker accept` |
| NFR-24 | `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `opens a reservation and updates reserved under the program lock` (cause id, invoice and program amounts, rate, times on the reservation) |
| NFR-25 | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks without inserting again when messageId is already stored`; `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `opens a reservation and updates reserved under the program lock` (stored rate); outbox letter id unique path exercised by insert in reservation/release repository specs |
| NFR-26 | `test/invoice-decisions.e2e-spec.ts` · `leaves reserved unchanged when both approvals would exceed available under concurrency`. Kafka consume-order portion: same gap as FR-43 |
| NFR-27 | `src/features/treasury-inbox/classify-inbound.spec.ts` · `treats bulk_part type as poison`; `classifies a valid application decision`; `src/features/invoice-decisions/invoice-decision.spec.ts` · `omits bulk field names from the canonical record` |
| NFR-28 | This catalogue: Requirement ownership, Decisions coverage, and Agent’s calls index |
| NFR-29 | See NFR-29 coverage below |
| NFR-30 | `src/common/guards/auth.guard.spec.ts` · `sets userId on request from a valid Bearer token`; `test/applications.e2e-spec.ts` · `returns 422 when userId is present on the body`; `submits a pending application without moving reserved or available` (letter `userId`) |

## NFR-29 coverage

| Named case | Proof |
| --- | --- |
| Insufficient capacity on approval | `src/features/invoice-decisions/apply-outcome.spec.ts` · `rejects insufficient available with rejected_insufficient`; `src/features/invoice-decisions/invoice-decisions.repository.spec.ts` · `rejects insufficient available without updating program balances` |
| Duplicate keys | `test/applications.e2e-spec.ts` · `returns 409 when the same key is reused with a different body`; `replays the original success body and status for the same key and body` |
| Duplicate Kafka delivery | `src/features/treasury-inbox/treasury-inbox.service.spec.ts` · `acks without inserting again when messageId is already stored` |
| Pending release blocks another release | `test/releases.e2e-spec.ts` · `returns RELEASE_PENDING for a second release while one is pending` |
| Partial then final repayment | Uncovered. Closest separate: `converts a partial same-currency release without reading FX_RATES` and `frees outstanding program via Final release even when the env rate changed` in `src/features/invoice-decisions/apply-outcome.spec.ts` |
| Foreign-currency conversion from `FX_RATES` | `src/features/invoice-decisions/apply-outcome.spec.ts` · `converts FR-28 EUR to USD at 1.08 and opens the hold`; `src/features/money/convert.spec.ts` · `holds FR-28 EUR to USD at 1.08` |
| Two concurrent approvals | `test/invoice-decisions.e2e-spec.ts` · `leaves reserved unchanged when both approvals would exceed available under concurrency` |

Refusal-before-success structure is the project test convention (`describe('negative cases')` before `describe('positive cases')`) and is present in the capacity specs cited above.

## Uncovered (no inventing tests)

| Gap | Ids |
| --- | --- |
| Partial then final repayment in one sequence | FR-29, NFR-29 row |
| Letter-id duplicate-key publish safety | FR-50, NFR-9 |
| Per-program Kafka consume order | FR-43, NFR-10, NFR-26 (order portion) |
| Concurrent release *approvals* that together exceed the hold | FR-59 (approval half) |
| One automated local operator walk | FR-65 (full walk), NFR-20 (`test/capacity-flow.e2e-spec.ts` absent) |
| Local Kafka without auth as an automated assertion | NFR-19 (docs only) |
| Operator outbox query as an HTTP API | NFR-23 (SQL/docs; no admin HTTP by design) |

## Decisions coverage

| Requirements decision | Applied in |
| --- | --- |
| Balance in PostgreSQL | 02, 10 |
| Clients HTTP, treasury Kafka | 03, 04, 05, 06 |
| Letter on submit with token user id | 05, 03, 04 |
| One invoice decision per inbound message | 06, 08, 09 |
| Idempotency / message id / letter id | 03, 04, 05, 06 |
| `FX_RATES` at approval time | 01, 09 |
| Capacity moves only on approved decision | 03, 04, 09 |
| Fixed limit | 02, 07 |
| Any valid token; applications list scoped | 03, 11 |

## Removed from catalogue

The following former owners are gone and must not be reintroduced:

- Limit-update apply (`type: limit_update`)
- Bulk parts, part counts, agreement fields
- Watermark replay
- Client-supplied FX quote on reserve
- Availability `appliedRevision`
- Capacity move on HTTP submit

Poison and classify tests that reject `limit_update` and `bulk_part` are negative proof of FR-32, FR-51, and NFR-27. They are not live limit or bulk behavior.

## Agent’s calls index

| Spec | Calls |
| --- | --- |
| 01 | AC-1 closed currencies; AC-7 convert formula; AC-8 unsupported rate; AC-12 rate immutability; AC-13 FX codes are not HTTP |
| 02 | AC-6 no cache; AC-12 currency/limit immutability; AC-13 stored reserved column |
| 03 | AC-2 Idempotency-Key header scoped by `sub`; AC-3 routes and `reservationId`; AC-4 id character rules |
| 04 | AC-1 intent enum and HTTP 200; AC-4 global repayment id; AC-5 which refusals are stored |
| 05 | AC-12 no admin HTTP for outbox |
| 06 | AC-1 consumer group id; AC-2 poison id and raw payload |
| 07 | AC-1 fixture is the only create path in assessment |
| 08 | AC-1 subject/decision enums |
| 09 | AC-1 insufficient available rejects application; AC-2 completing release uses Final release; AC-3 partial overflow or zero |
| 10 | AC-1 FOR NO KEY UPDATE; AC-2 Read Committed; AC-4 lock order; AC-5 unique-key loser re-reads |
| 11 | AC-1 Kafka not in readiness; AC-2 public metrics and version; AC-9 local broker; AC-11 trace id; AC-12 Redis not a balance source |
| design | [00-design.md](../00-design.md) AC-1..AC-8, confirmed with plan approval on 2026-11-26. Call numbers are local to each file |

## Open questions

None. Idempotency scope, release HTTP status, poison encoding, apply-after-ack recovery, and partial-release overflow are decided in [00-design.md](../00-design.md) and the specifications that own them. Agent’s call numbers are local to each file.

## Acceptance criteria

- **AC-1.** Every FR and NFR in `docs/requirements.md` appears in Requirement ownership.
- **AC-2.** No catalogue row points at limit updates, bulks, or watermarks as live behavior.
- **AC-3.** NFR-29 coverage names insufficient capacity on approval, pending-release block, `FX_RATES`, and concurrent approvals.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Catalogue rebuild | Replace bulk/limit ownership with pending-approval ownership. | 2026-11-25 |
| Proof map | Index existing `it` titles only; record gaps without inventing tests. | 2026-11-26 |

## Conclusions

Indexed every FR-1..FR-65 and NFR-1..NFR-30 against an existing test title or marked uncovered. Expanded the former NFR ranges in ownership. Agent’s calls from specifications 01–11 and design AC-1..AC-8 match the source files; the index is unchanged.

NFR-29 cases with tests: insufficient capacity on approval, duplicate keys, duplicate Kafka delivery, pending-release block, `FX_RATES` conversion, and concurrent approvals. Uncovered: partial-then-final repayment (FR-29), letter-id duplicate publish (FR-50 / NFR-9), per-program Kafka consume order (FR-43 / NFR-10), concurrent release approvals (FR-59 half), the unwritten `test/capacity-flow.e2e-spec.ts` local walk (FR-65 / NFR-20), NFR-19 docs-only local broker auth, and NFR-23 without an admin HTTP API.

This catalogue adds no capacity behavior and does not invent test names. The local-sequence e2e plan remains the place to write the operator walk.
