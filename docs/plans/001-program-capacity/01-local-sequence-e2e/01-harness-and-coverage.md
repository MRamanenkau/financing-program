**Status:** ✅ approved · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** `test/capacity-flow.e2e-spec.ts`, `test/setup/jest-flow-e2e.json`, `test/setup/setup.flow.global.ts`, `test/setup/teardown.flow.global.ts`, `package.json` (`test:e2e:flow`), `test/setup/jest-e2e.json` (ignore pattern only)

# Harness and local-sequence coverage

## Intent

One Jest suite proves the local operator sequence from [specification 11](../specs/11-local-operations.md): login, availability, same-currency application submit, applications list, outbound letter with `userId`, approved application decision, availability moved, pending release, blocked second release, approved release decision, availability restored, and both letters on `capacity.letters`. Three auth refusals on the availability route sit in the same file and do not depend on that sequence. This step is the coverage contract for a later session. It does not add the files.

## Requirements covered

- **FR-62, NFR-17, specification 11 R-1 and R-11.** A missing, expired, or badly signed Bearer token on availability is `USER_IS_NOT_AUTHORIZED` / 401 and leaves the position unchanged.
- **FR-65, NFR-20, specification 11 R-8.** The positive test is the local sequence: token, fixture read, submit, applications list, letter with userId, approved decision, availability, pending release, blocked second release, approved release, availability, outbound letters.
- **FR-15, FR-20, FR-26, NFR-30.** Pending status on submit; applications list scoped to the caller; availability unchanged while pending; pending release blocks another release; user id from token `sub`.
- **Specification 05.** Two outbox rows (kinds `application` and `release`), then both published to `capacity.letters`. The sender poll is 1000 ms. Payload includes `userId` and omits program-currency amount and rate.
- **Specification 06 / 09.** Inbound records are topic `treasury.inbound`, type `invoice_decision`, key equals `programId`. Approved decisions move capacity.

## Out of scope

- Controllers, services, Prisma schema, migrations, seeds, `docker-compose`, `docs/openapi.json`, and flipping status on this plan or on [docs/plans/README.md](../../README.md).
- A Kafka module, consumer, or sender under `src/`.
- Inserting `local-fixture`, the application, or the letters from the test.
- Stubbing the HTTP server, or changing an expected status so a 404 passes.
- Cross-currency `FX_RATES`, idempotent replay, concurrency, and poison messages. Those stay in specifications 01, 03, 04, 06, 08, 09, and 10.
- `localhost:9092`. That address is the operator default in specification 11.
- A fixed sleep as the only wait.
- Editing `package-lock.json` by hand, and adding `kafkajs` to `dependencies`.
- Changing the `test:e2e` script string.

## Depends on

- [11-local-operations.md](../specs/11-local-operations.md) for the sequence and AC-5 / AC-10.
- [02-program-position.md](../specs/02-program-position.md) for the availability body and the fixture at rest (no `appliedRevision`).
- [03-reservation.md](../specs/03-reservation.md) for submit, applications list, and pending response.
- [04-release.md](../specs/04-release.md) for release submit and `RELEASE_PENDING`.
- [05-outbound-letters.md](../specs/05-outbound-letters.md) for `"OutboxLetter"`, topic `capacity.letters`, key = program id, poll 1000 ms, and `userId` on the payload.
- [06-inbound-inbox.md](../specs/06-inbound-inbox.md) for topic `treasury.inbound` and a record key equal to `programId`.
- [09-bulk-application.md](../specs/09-bulk-application.md) for approved decision outcomes.
- `test/setup/setup.global.ts`, `test/setup/teardown.global.ts`, `test/setup/bootstrap.app.ts`, `test/setup/jest-e2e.json`, `test/auth.e2e-spec.ts`, `test/utils/response.types.ts`.
- [docs/restrictions/dependencies.md](../../../restrictions/dependencies.md): exact versions, lockfile changed only by npm.

## Harness

A second Jest run, separate from `npm run test:e2e`. `docs/commands.md` already describes `npm run test:e2e:flow`. Keep that paragraph true when the script is added.

### npm script

Add `test:e2e:flow` beside `test:e2e`. Same `NODE_ENV=test` and same `NODE_OPTIONS` expansion. Config path `test/setup/jest-flow-e2e.json`. Pass `--runInBand` on the script (AC-2). Leave the `test:e2e` script string as it is.

### Jest config

`test/setup/jest-flow-e2e.json` is `test/setup/jest-e2e.json` with:

- `testRegex` matching only `capacity-flow.e2e-spec.ts`
- `globalSetup` `test/setup/setup.flow.global.ts`
- `globalTeardown` `test/setup/teardown.flow.global.ts`
- `setupFilesAfterEnv` still `test/setup/bootstrap.app.ts`

Jest runs global setup before that `beforeAll`, so the broker address is set before `AppModule` boots. One app for the file, the exported `server` from `bootstrap.app.ts`, called with supertest the way `test/auth.e2e-spec.ts` does.

`test/setup/jest-e2e.json` gets `testPathIgnorePatterns` containing `capacity-flow.e2e-spec.ts` (AC-1). No other change to that file.

### Containers and topics

`test/setup/setup.flow.global.ts` follows `test/setup/setup.global.ts`: shutdown env defaults, dotenv (`.env.test` then `.env.local`, `override: false`), `JWT_SECRET` default, PostgreSQL `postgres:latest` database `test` / user `test` / password `test`, Redis `redis:latest`, the same `DATABASE_*` and `REDIS_*` env, the same `global` handles, then `npx prisma migrate reset --force` and `prisma db seed`.

After those two containers, start Kafka from `@testcontainers/kafka` `12.2.1`:

- Image `confluentinc/cp-kafka:7.6.1` (AC-3).
- No `withSaslSslListener`. No TLS.
- Store the started container on `global` as `__KAFKA_CONTAINER__`.

Create topics `treasury.inbound` and `capacity.letters` with kafkajs (test code only) before global setup returns, one partition each (AC-5). The Nest app boots only after that return.

Set the broker address before boot. Set `KAFKA_BROKERS` to `${container.getHost()}:${container.getMappedPort(9093)}` and name `KAFKA_BROKERS` in a comment (AC-3, AC-4). Do not point the suite at `localhost:9092`. Same-currency sequence does not set `FX_RATES`.

`test/setup/teardown.flow.global.ts` stops the Kafka container when the handle is set, then stops PostgreSQL and Redis the way `teardown.global.ts` does.

### Dependencies

Install `@testcontainers/kafka` `12.2.1` and `kafkajs` `2.2.4` as exact `devDependencies` when this harness is added. Keep `kafkajs` out of `dependencies`. They are not installed yet: nothing imports them, and Knip rejects unused dependencies.

### Reads from the app

Import the exported `app` from `test/setup/bootstrap.app.ts` and call `app.get(PrismaService)`. Use `PrismaService.$queryRaw` for letters when needed. Do not add a repository for the test.

| Table | Columns this suite reads |
| --- | --- |
| `"Program"` | `"limitMinor"`, `"reservedMinor"`, `"availableMinor"` |
| `"OutboxLetter"` | `"id"`, `"kind"`, `"programId"`, `"causeId"`, `"userId"`, `"invoiceAmountMinor"`, `"invoiceCurrency"`, `"publishedAt"` |

Quote the table and column names. Prisma did not map them to snake_case. The positive sequence's position assertions are the availability HTTP body. Compare minor amounts by numeric value. Treat `CHAR(3)` currency as USD after trimming.

`npm run db:seed` inserts `user1@example.com` and `local-fixture`. The suite does not insert that program row. Specification 02 owns the fixture values.

Decode the login JWT `sub` (or call `GET /api/v1/me` if present) and keep it as `expectedUserId` for letter and application ownership checks.

## File under test

`test/capacity-flow.e2e-spec.ts`.

```ts
describe('Capacity flow (e2e)', () => {
  describe('negative cases', () => {
    // three its
  });

  describe('positive cases', () => {
    // one it for the whole sequence
  });
});
```

A blank line between the two inner describes. Negative cases first. Follow `test/auth.e2e-spec.ts` and `test/utils/response.types.ts` for supertest and the `{ data }` envelope.

Login for a valid token:

`POST /api/v1/auth/login` with `{ "email": "user1@example.com" }`. Use `data.accessToken` as `Authorization: Bearer`.

### Poll

A helper retries a read until the condition holds or 15 seconds have passed. The gap between tries is shorter than the 1000 ms sender poll (250 ms is enough). On timeout it fails with the last availability body, the last outbox rows, or the last consumed records for that wait. A single `sleep` is not the assertion.

## Negative cases

Three tests. Each uses `GET /api/v1/programs/local-fixture/availability`. None of them assumes the positive sequence has or has not run.

For each test:

1. Log in as `user1@example.com` and read availability with that Bearer token. Keep `limit.minor`, `reserved.minor`, and `available.minor`.
2. Call availability with the unauthorized credential below.
3. Expect HTTP 401. Body shape `{ code, message, status, details }` with `code` `USER_IS_NOT_AUTHORIZED` and `status` 401. `message` is a string. `details` is present (AC-8). Response header `X-Trace-Id` is a non-empty string.
4. Read availability again with the valid token. Minor amounts equal the values stored in step 1.

The unauthorized credentials:

| Case | Authorization |
| --- | --- |
| Missing token | Header omitted |
| Expired token | `Bearer` token signed with `process.env.JWT_SECRET` after global setup, HS256, non-empty `sub`, `exp` at least 60 seconds in the past (AC-7) |
| Bad signature | `Bearer` token signed the same way with a future `exp`, then the signature segment altered (AC-7) |

## Positive case

One `it`. Amounts below are minor units. Currency is USD. No quote on the submit.

### 1. Login

`POST /api/v1/auth/login` with `{ "email": "user1@example.com" }`. Keep `data.accessToken` and the token `sub` as `expectedUserId`.

### 2. Fixture at rest

`GET /api/v1/programs/local-fixture/availability`.

Expect 200 and `data`:

| Field | Value |
| --- | --- |
| `programId` | `local-fixture` |
| `currency` | `USD` |
| `limit` | `{ "minor": 1000000000, "currency": "USD" }` |
| `reserved` | `{ "minor": 0, "currency": "USD" }` |
| `available` | `{ "minor": 1000000000, "currency": "USD" }` |

No `appliedRevision` field.

### 3. Submit application

`POST /api/v1/programs/local-fixture/reservations`

Header `Idempotency-Key: local-reserve-1`.

```json
{
  "invoiceId": "local-invoice",
  "amount": { "minor": 10000000, "currency": "USD" }
}
```

Expect 201.

| `data` field | Value |
| --- | --- |
| `status` | `pending_for_approval` |
| `applicationId` | a UUID |
| `amount.minor` | `10000000` |

Keep `applicationId`. Do not expect `available`, `programAmount`, or `rate` on this body.

### 4. Applications list

`GET /api/v1/applications`. Expect 200. The items include the pending application for `local-invoice` with status `pending_for_approval`, `applicationId` from step 3, and `reservationId` null.

### 5. Availability still unchanged

`GET` availability. `reserved.minor` is 0, `available.minor` is 1000000000.

### 6. Outbound application letter

`SELECT` the `"OutboxLetter"` columns listed above for `"programId" = 'local-fixture'`. Poll until at least one row of kind `application` exists (or until `capacity.letters` carries it). Bound at 15 seconds.

| Check | Value |
| --- | --- |
| `kind` | `application` |
| `causeId` | `local-reserve-1` |
| `userId` | `expectedUserId` |
| Invoice amount | 10000000 USD minor |

### 7. Approved application decision

Produce one kafkajs record to `treasury.inbound`. Key UTF-8 `local-fixture`. Value JSON:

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

This is specification 11 AC-10. The test producer is not code under `src/`.

### 8. Availability after approval

Poll `GET` availability until `reserved.minor` is 10000000 and `available.minor` is 990000000. Bound at 15 seconds. Fail with the last body.

Then `GET /api/v1/applications`. The approved item for `local-invoice` includes `reservationId`. Keep that id. Do not read it from the database.

### 9. Pending release

`POST /api/v1/reservations/:reservationId/releases` with the id from step 8.

```json
{
  "repaymentId": "local-repay-1",
  "intent": "repayment",
  "amount": { "minor": 10000000, "currency": "USD" }
}
```

Expect 200.

| `data` field | Value |
| --- | --- |
| `status` | `pending_for_approval` |
| `repaymentId` | `local-repay-1` |

Availability still shows `reserved.minor` 10000000 and `available.minor` 990000000.

### 10. Blocked second release

`POST` another release with:

```json
{
  "repaymentId": "local-repay-2",
  "intent": "repayment",
  "amount": { "minor": 10000000, "currency": "USD" }
}
```

Expect HTTP 409, `code` `RELEASE_PENDING`. Availability minors unchanged from step 9.

### 11. Approved release decision

Produce one kafkajs record to `treasury.inbound`. Key UTF-8 `local-fixture`. Value JSON:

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

### 12. Availability after release approval

Poll `GET` availability until `reserved.minor` is 0 and `available.minor` is 1000000000. Bound at 15 seconds. Fail with the last body.

### 13. Outbox rows and published letters

`SELECT` outbox rows for `"programId" = 'local-fixture'`. Exactly two rows:

| `kind` | `causeId` | Invoice amount | `userId` |
| --- | --- | --- | --- |
| `application` | `local-reserve-1` | 10000000 USD minor | `expectedUserId` |
| `release` | `local-repay-1` | 10000000 USD minor | `expectedUserId` |

No `programAmountMinor` or `rate` column is required on these submit letters.

With the broker up, poll until both rows have `publishedAt` set and a test consumer has received both letters. Bound this poll at 15 seconds. Fail with the last rows and the last set of records.

The consumer uses group id `capacity-flow-e2e`, subscribes to `capacity.letters` from the earliest offset, and is created in the test (kafkajs only). For each of the two letter ids from the outbox it has seen:

| Check | Value |
| --- | --- |
| Record key | `local-fixture` |
| `kind` | the row's kind (`application` or `release`) |
| `programId` | `local-fixture` |
| `userId` | `expectedUserId` |
| `invoiceAmount.minor` | `10000000` |

The application letter includes `applicationId` and omits `releaseId` and `reservationId`. The release letter includes `releaseId` and `reservationId` and omits `applicationId`. `programCurrencyAmount` and `rate` are absent from the Kafka value. `publishedAt` and any other send-state field are absent from the Kafka value.

## Done when

This file is the coverage contract. Writing it does not add the suite. A later session is done when the four new test files, the npm script, and the ignore pattern from AC-1 exist. `npm run test:e2e` stays the same script. That session runs `npm run test:e2e:flow` once.

If a route, table, seed row, consumer, or sender is missing, stop. Record the first missing piece and the assertion or error that showed it in this plan's conclusions. Do not stub the HTTP server, do not insert the application or the letters from the test, and do not change an expected status so a 404 passes.

## Conclusions

2026-11-26: the four test files, `test:e2e:flow`, and the AC-1 ignore pattern are in the tree. `npm run test:e2e:flow` passed (4 tests). Nothing was missing. `kafkajs` was already a production dependency, so it was not moved to `devDependencies`. Setup retries topic creation and joins throwaway group `capacity-flow-e2e-ready` before the app boots; the inbound consumer's `retries: 0` otherwise dies on the broker's first group-coordinator refusal. The outbox `SELECT` uses `"userId"`, the landed column name.

## Failure recorded by the suite

- An unauthorized availability call returns 401 `USER_IS_NOT_AUTHORIZED` and the three position minors are unchanged inside that test.
- The poll timeouts fail with the last body, rows, or records, so a hang is distinguishable from a wrong position.
- A 404 where this file expects 200, 201, 409, or 401 is a failure of the suite against a missing route. The expected status stays.
- After submit and before the approved decision, availability still shows reserved 0.
- A second release while one is pending is `RELEASE_PENDING` / 409.

## Agent's calls (to check)

- **AC-1.** `test/setup/jest-e2e.json` gains `testPathIgnorePatterns` for `capacity-flow.e2e-spec.ts`.
- **AC-2.** `runInBand` is the CLI flag on `test:e2e:flow`.
- **AC-3.** Kafka image `confluentinc/cp-kafka:7.6.1`; broker via mapped port 9093.
- **AC-4.** `KAFKA_BROKERS` is `host:port` with no `PLAINTEXT://` prefix.
- **AC-5.** Each topic one partition; test consumer group id `capacity-flow-e2e`.
- **AC-6.** Outbox query selects `user_id`. Submit letters have no program-currency amount or rate column required by this suite.
- **AC-7.** Expired and bad-signature tokens signed with `process.env.JWT_SECRET`, HS256, non-empty `sub`.
- **AC-8.** Auth error body includes `details`.
