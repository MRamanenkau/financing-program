**Status:** ⏸ hold · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** none (catalogue only; a later implementation would touch the modules named in specifications 01–11)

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
| NFR-1..4 | 01, 09, 10 | Money and atomicity |
| NFR-5..7 | 02, 10 | Consistency under load |
| NFR-8..12 | 05, 06 | Messaging |
| NFR-13 | 06 | Database down: no inbound ack |
| NFR-14 | 05, 11 | Kafka down: submits and reads continue, letters wait |
| NFR-15 | 03, 04 | Stable refusal codes, position unchanged |
| NFR-16 | 06 | Poison retained, later messages continue |
| NFR-17..19 | 11 | Security |
| NFR-20..23 | 05, 11 | Operations |
| NFR-24..25 | 02, 05, 09 | Audit and retention |
| NFR-26..27 | 06, 10 | Performance; one invoice per message |
| NFR-28..29 | 12, 11 | Catalogue and automated coverage |
| NFR-30 | 03, 05, 11 | User id from token `sub` |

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
