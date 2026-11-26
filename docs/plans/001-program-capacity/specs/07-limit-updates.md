<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/features/programs`, `src/features/treasury-inbox`, `database-manager` (fixture seed; no new migration)

# Specification: Fixed program limit

## Intent

Define that the program limit is fixed after the program exists, that treasury does not send limit-update messages, and that treasury does not create programs. The local fixture in specification 02 remains the create path for local use. This document adds no HTTP route and no Kafka message type. It is not permission to build.

## Requirements covered

- **FR-3.** The program limit is fixed and does not change after the program exists.
- **FR-4.** A local fixture may create a program. Treasury messages do not create a program and do not change its limit or currency.
- **FR-5.** The program currency never changes after the program has capacity recorded.
- **FR-32.** The program limit cannot be updated. There is no limit-update message.
- **FR-42.** Reserved for numbering continuity. There is no currency change of the program from inbound messages.
- **FR-51.** The service does not publish limit changes. Those messages do not exist in this domain.

## Out of scope

- Invoice decision intake and apply (specifications 08 and 09).
- The shared consume path (specification 06).
- Application, release, and outbound letters (specifications 03, 04, 05).
- Any HTTP route under `/api/v1`.
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- OIDC authentication (plan 003 remains on hold).
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [02-program-position.md](./02-program-position.md) for the `Program` row, fixed `limitMinor`, immutable currency, and the `local-fixture` seed values.
- [06-inbound-inbox.md](./06-inbound-inbox.md) for the inbound envelope that contains only `invoice_decision`.

## Model

### No limit-update message

There is no Kafka type `limit_update`. A payload with that type is malformed for specification 06 and becomes a poison row. The program’s `limitMinor` has no update path after insert.

### Program creation

| Path | Allowed |
| --- | --- |
| Local fixture / seed (specification 02) | Yes. Sets id, currency, limit, reserved 0, available = limit. |
| Client HTTP | No. |
| Treasury inbound | No. |

### Currency

Set once at insert. A later writer must not update the currency column. Immutability is “no update path”, not a database trigger.

## Operations

None. This specification forbids operations rather than defining them.

## Rules

- **R-1 (FR-3, FR-32).** After the program row exists, `limitMinor` is never updated.
- **R-2 (FR-4).** Treasury does not create a program. An invoice decision for an unknown program is skipped by specification 09 before the program lock: inbox `skipped`, `appliedAt` set, no program insert, no lock.
- **R-3 (FR-5, FR-42).** Currency is immutable after insert. Inbound messages do not change it.
- **R-4 (FR-51).** No outbound letter kind for limit changes.
- **R-5.** Availability always reports the seeded or fixture limit.

## Contracts

No HTTP contract. No Kafka contract beyond the absence of `limit_update`.

## Acceptance criteria

- **AC-1.** No consumer branch applies a limit from an inbound message.
- **AC-2.** `local-fixture` limit stays 1,000,000,000 USD minor for the local sequence.
- **AC-3.** A payload with `type: limit_update` is treated as poison by specification 06.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Limit updates removed | Fixed limit only. | 2026-11-25 |
| Program create path | Fixture/seed only in this assessment. | 2026-11-25 |
| Unknown program on apply | Spec 09 skips without lock or insert. | 2026-11-26 |

## Agent's calls (to check)

- **AC-1.** Fixture/seed is the only program create path in the assessment domain.

## Conclusions

No new HTTP or Kafka contract. Fixed limit and immutable currency remain “no update path”: `ProgramsRepository` only reads, and there is no `limit_update` consumer branch. A `type: limit_update` payload is classified as poison, stored, and acked without apply (`treasury-inbox.service.spec.ts`). `local-fixture` stays at 1,000,000,000 USD minor via the existing seed. Outbound `LetterKind` stays `application` and `release` only. Unknown-program skip (R-2) remains owned by specification 09; the apply port still throws until that spec. Specs 08–12 remain on hold.
