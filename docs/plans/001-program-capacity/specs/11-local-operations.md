**Status:** ✔️ done · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** `src/common/guards`, `src/logger`, `src/modules/health`, `src/features/treasury-inbox`, `src/features/outbox`, `src/features/invoice-decisions`, `docs/commands.md`

# Specification: Auth, local run, and operations

## Intent

Specify how a developer runs the capacity flows on the existing shell, and the operator-facing rules for authentication, readiness, logging, and querying unsent letters. Authentication stays the current `AuthGuard`, Bearer JWT (HS256), `@Public()` for health, metrics, and version, and `POST /api/v1/auth/login` as the development stub. Plan 003 (OIDC) remains on hold. This document adds no new auth design, no public admin API, and no compose file.

## Requirements covered

- **FR-62.** Every business endpoint requires a valid Bearer token. A missing or expired token is refused and changes nothing.
- **FR-63.** Any valid token may operate on any program. Permissions per program are out of scope. An applications list returns only the caller’s own applications.
- **FR-64.** The health endpoint stays callable without a token so the process can be probed. This exception is documented.
- **FR-65.** The service starts locally with its database, Kafka, a way to obtain a token, a fixture program, and configured FX rates.
- **NFR-17.** Business endpoints accept only authenticated Bearer tokens.
- **NFR-18.** Tokens, credentials, and authorization headers are omitted from logs.
- **NFR-19.** Local Kafka may run without broker authentication. This is documented. Production broker authentication is outside this assessment.
- **NFR-20.** A developer can start the service, PostgreSQL, and Kafka locally and complete an application submit, an applications read, an availability read, an inbound invoice decision, a release submit, and an outbound letter.
- **NFR-21.** The health endpoint reports whether the process is ready to serve.
- **NFR-22.** Logs include a request trace id and the program id for capacity changes and message handling.
- **NFR-23.** Outbox send state is queryable so an operator can see unsent letters.
- **NFR-30.** The user id stored on the application and sent to treasury is the token `sub`.

## Out of scope

- Redesigning authentication or implementing OIDC (plan 003 remains on hold).
- Per-program permissions.
- A public HTTP admin API for outbox, inbox, or decisions.
- Writing or editing `docker-compose.yml`, application code, tests, Prisma schema, migrations, or `docs/openapi.json`.
- Application, release, letter publication, inbox store, and decision-apply business rules (specifications 03, 04, 05, 06, 08, 09). This document only names the routes and tables those specifications define so the operator sequence can cite them.
- Invoice approval, advance rates, interest, a live FX provider, and paying the supplier.
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [01-money-and-fx.md](./01-money-and-fx.md) for same-currency amounts and `FX_RATES`.
- [02-program-position.md](./02-program-position.md) for fixture program id `local-fixture` and availability route `GET /api/v1/programs/:programId/availability`.
- [03-reservation.md](./03-reservation.md) for submit and `GET /api/v1/applications`.
- [04-release.md](./04-release.md) for release submit and `RELEASE_PENDING`.
- [05-outbound-letters.md](./05-outbound-letters.md) for table `"OutboxLetter"`, unsent rows where `"publishedAt" IS NULL`, outbound topic `capacity.letters`, and `userId` on the payload.
- [06-inbound-inbox.md](./06-inbound-inbox.md) for inbound topic `treasury.inbound`, consumer group `financing-program.treasury-inbound`, and `invoice_decision`.
- [09-bulk-application.md](./09-bulk-application.md) for when an injected decision moves capacity.

## Model

### Authentication (unchanged shell)

- Mechanism: per-route `@UseGuards(AuthGuard)`.
- Credential: `Authorization: Bearer <access-token>`, HS256 JWT signed with `JWT_SECRET`, lifetime `JWT_TTL` seconds, `sub` claim = user id.
- Public routes (`@Public()`): `POST /api/v1/auth/login`, `GET /health`, `GET /health/live`, `GET /health/deps`, `GET /metrics`, `GET /metrics/database`, `GET /api/version`.
- Login stub: `POST /api/v1/auth/login` with body `{ "email": "<seeded email>" }` returns `{ "data": { "accessToken": "<jwt>", "expiresIn": <seconds> } }`. No password is checked. Seeded example: `user1@example.com`.
- Token issue without HTTP: `npm run token:issue -- <userId>`.

### Fixture program (from specification 02)

| Field | Value |
| --- | --- |
| `id` | `local-fixture` |
| `currency` | `USD` |
| `limit` | 1,000,000,000 USD minor (10,000,000.00 USD) |
| `reserved` | 0 |
| `available` | 1,000,000,000 USD minor |

### Operator-visible state

- Unsent letters: rows in `"OutboxLetter"` where `"publishedAt" IS NULL` (specification 05).
- Limit, reserved, and available: PostgreSQL columns on `"Program"`. Redis is never their source.
- Applications: `GET /api/v1/applications` for the caller’s pending and decided rows.

### Capacity business routes

| Operation | Route |
| --- | --- |
| Availability | `GET /api/v1/programs/:programId/availability` |
| Applications list | `GET /api/v1/applications` |
| Submit application | `POST /api/v1/programs/:programId/reservations` |
| Submit release | `POST /api/v1/reservations/:reservationId/releases` |

Every row in this table requires a valid Bearer token.

## Operations

### Obtain a token

- Call `POST /api/v1/auth/login` with a seeded email, or run `npm run token:issue -- <userId>`.
- Use the returned access token as `Authorization: Bearer <token>` on every capacity business route.
- The token `sub` is the `userId` stored on applications and outbound letters.

### Call a capacity business route

- Require a valid Bearer token (AuthGuard).
- A missing header, a non-Bearer prefix, a bad signature, an expired token, or a token with no `sub` is refused with `USER_IS_NOT_AUTHORIZED` and changes nothing.
- Any valid token may operate on any program. The applications list is scoped to the token `sub`.
- Layers remain controller → service → repository → Prisma. Controllers stay transport only.

### Probe readiness

- Call `GET /health` with no token.
- Critical checks stay PostgreSQL ping and shutdown drain state.
- Kafka is not a readiness dependency (Agent’s call AC-1).
- `GET /health/live` and `GET /health/deps` stay as they are today.

### Operator query of unsent letters

- Query PostgreSQL: `SELECT "id", "kind", "programId", "userId", "publishedAt" FROM "OutboxLetter" WHERE "programId" = 'local-fixture' AND "publishedAt" IS NULL ORDER BY "occurredAt", "id";`
- No admin HTTP route is added (specification 05 AC-12).

### Local operator sequence (NFR-20)

Described as an operator sequence. This document does not write a compose file.

1. Start PostgreSQL and Kafka with the local stack (`docker compose up -d database kafka`). Redis is optional platform throttling storage only; it is not a source of limit, reserved, or available. `kafka-init` creates `treasury.inbound` and `capacity.letters`.
2. Use the Compose Kafka broker at `localhost:9092` with no SASL and no TLS (`KAFKA_BROKERS=localhost:9092`). This is a local exception (NFR-19).
3. Apply migrations and seed (`npm run db:init`, `npm run db:seed`) so the fixture program and seeded users exist. Same-currency local sequence does not require `FX_RATES`. A missing `FX_RATES` does not stop the process.
4. Start the service (`npm run start:dev`).
5. Obtain a token (`POST /api/v1/auth/login` with `user1@example.com`). Keep the token `sub` as the expected `userId`.
6. Read the fixture: `GET /api/v1/programs/local-fixture/availability` with the Bearer token. Reserved 0, available 1,000,000,000.
7. Submit an application against `local-fixture` for invoice `local-invoice`, amount 100,000.00 USD, idempotency key `local-reserve-1`. Expect `pending_for_approval`. Availability still reserved 0.
8. List applications: `GET /api/v1/applications`. The pending application for `local-invoice` is present and owned by the token user.
9. Query `"OutboxLetter"` (or wait for publish) and confirm one letter of kind `application` with that `userId`.
10. Publish one inbound `invoice_decision` to `treasury.inbound` for program `local-fixture`, invoice `local-invoice`, `subject` `application`, `decision` `approved` (payload in AC-10).
11. Read availability until reserved is 10,000,000 and available is 990,000,000. `GET /api/v1/applications` returns `reservationId` on the approved item. Keep that id. Do not read it from the database.
12. Submit a full release with repayment id `local-repay-1`. Expect `pending_for_approval`. Availability still shows the hold.
13. Submit a second release with repayment id `local-repay-2`. Expect `RELEASE_PENDING`.
14. Publish one inbound `invoice_decision` for the release: `subject` `release`, `decision` `approved`, `repaymentId` `local-repay-1`.
15. Read availability until reserved is 0 and available is 1,000,000,000.
16. Confirm two outbound letters (application and release) on `capacity.letters` or in `"OutboxLetter"`.

## Rules

- **R-1 (FR-62, NFR-17).** Every capacity business endpoint requires a valid Bearer token. A missing, expired, or badly signed token is refused with `USER_IS_NOT_AUTHORIZED` and changes nothing.
- **R-2 (FR-63, NFR-30).** Any valid token may operate on any program. Applications list and outbound `userId` use the token `sub`.
- **R-3 (FR-64).** Health routes stay callable without a token. Metrics and version also stay `@Public()`.
- **R-4 (NFR-21, NFR-14).** Readiness is the current `GET /health` contract: PostgreSQL ping and shutdown. Kafka is not a readiness dependency.
- **R-5 (NFR-19).** Local Kafka may run without broker authentication.
- **R-6 (NFR-18).** Tokens, credentials, and authorization headers are omitted from logs.
- **R-7 (NFR-22).** Logs for capacity changes and message handling include the request trace id and the program id.
- **R-8 (FR-65, NFR-20).** A developer can complete the operator sequence in Operations.
- **R-9 (NFR-23).** Unsent letters are visible in `"OutboxLetter"`. No public admin API is added.
- **R-10 (invariant 5).** Limit, reserved, and available live in PostgreSQL. Redis is never their source.
- **R-11.** HTTP responses stay `{ data }` or `{ data, meta }`. Errors stay `{ code, message, status, details }` plus the `X-Trace-Id` header. A missing or bad token stays `USER_IS_NOT_AUTHORIZED` / 401.

### Worked examples

#### Same-currency pending then approved hold

Start: reserved 0, available 1,000,000,000.

After submit: application `pending_for_approval`, reserved still 0, one application letter with `userId` from the token.

After approved decision: reserved 10,000,000, available 990,000,000, open reservation.

#### Pending release blocks a second release

After release submit: release `pending_for_approval`, reserved still 10,000,000.

Second release: `RELEASE_PENDING`.

After approved release decision: reserved 0, available 1,000,000,000.

#### Unauthorized call leaves the position unchanged

Figures stay exactly as they were. No letter row is inserted.

## Errors

| Code | HTTP | When | Position |
| --- | --- | --- | --- |
| `USER_IS_NOT_AUTHORIZED` | 401 | Missing Authorization header; non-Bearer prefix; bad signature; expired token; token with no `sub`. | Unchanged |

## Persistence

This specification creates no table and lands no migration file.

## Acceptance criteria

- **AC-1.** Kafka is not a readiness dependency.
- **AC-2.** Health, metrics, and version stay `@Public()`.
- **AC-5.** Local sequence uses invoice `local-invoice`, idempotency key `local-reserve-1`, repayment ids `local-repay-1` and `local-repay-2`, amount 10,000,000 USD minor.
- **AC-8.** Auth error body includes `details`.
- **AC-9.** Local Kafka at `localhost:9092` without SASL/TLS for human operators.
- **AC-10.** Scripted application decision:

```json
{
  "messageId": "local-decision-1",
  "programId": "local-fixture",
  "type": "invoice_decision",
  "invoiceId": "local-invoice",
  "decision": "approved",
  "subject": "application"
}
```

Scripted release decision:

```json
{
  "messageId": "local-decision-2",
  "programId": "local-fixture",
  "type": "invoice_decision",
  "invoiceId": "local-invoice",
  "decision": "approved",
  "subject": "release",
  "repaymentId": "local-repay-1"
}
```

- **AC-11.** For Kafka handling, `traceId` holds the active span id or a new id for that handling.
- **AC-12.** Redis is not a source of limit, reserved, or available.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Local sequence | Pending submit, applications list, approved decision, blocked second release, approved release. | 2026-11-25 |
| No appliedRevision in sequence | Fixed limit; decisions do not advance a revision column. | 2026-11-25 |

## Agent's calls (to check)

- **AC-1.** Kafka is not part of `GET /health` readiness.
- **AC-2.** Metrics and version stay public.
- **AC-9.** Operator default broker `localhost:9092` without auth.
- **AC-11.** Kafka handling trace id rule above.
- **AC-12.** Redis not a balance source.

## Conclusions

Auth stays the existing Bearer `AuthGuard` and public probes. `USER_IS_NOT_AUTHORIZED` always includes `details: {}`. Readiness remains PostgreSQL plus shutdown; Kafka is not a check; Redis is not a balance source. Kafka handling (inbound record, startup sweep, outbox publish) sets log `traceId` to the active span id or a new id, and capacity-change and message-handling lines include `programId`. Tokens and authorization headers stay redacted, including `accessToken`. The local operator sequence is documented in `docs/commands.md`. Spec 12 and the capacity-flow e2e harness remain separate.
