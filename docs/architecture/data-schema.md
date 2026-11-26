# Database Schema

**Engine:** PostgreSQL 18  
**ORM:** Prisma 7 (client generated to `database-manager/generated/`)  
**Schema file:** `database-manager/schema.prisma`

Capacity tables match [../requirements.md](../requirements.md) and [../plans/001-program-capacity/](../plans/001-program-capacity/architecture.md). The baseline migration is `database-manager/migrations/20261125150000_init/`. Application submit and list use these tables; approval apply, releases, and the Kafka publisher are not built yet.

Money is integer minor units (`BigInt`). Currencies are ISO 4217 codes from the closed set EUR, JPY, KWD, USD (`Char(3)`). Rates are the exact `FX_RATES` decimal token (for example `1.08`) or null when no rate was used. There are no floating-point amount columns and no `appliedRevision`.

`userId` on applications, releases, and letters is the Bearer token `sub` (opaque text). It is not a foreign key to `User`.

---

## Models

### `User`

Represents an application user. Currently populated by seeds (no registration endpoint).
`POST /api/v1/auth/login` looks a user up by email here and issues a signed JWT whose `sub` is the user id; `AuthGuard` verifies that token on protected routes.

```prisma
model User {
  id        String   @id @default(uuid()) @db.Uuid()
  email     String   @unique
  name      String
  createdAt DateTime @default(now())
  updatedAt DateTime @default(now()) @updatedAt

  @@index([createdAt])
}
```

| Column      | Type           | Constraints            | Description                                                           |
| ----------- | -------------- | ---------------------- | --------------------------------------------------------------------- |
| `id`        | `UUID`         | PK, auto (`uuid()`)    | Stable surrogate key. Used as the authenticated identity in requests. |
| `email`     | `TEXT`         | UNIQUE, NOT NULL       | User's email address. Unique constraint prevents duplicate accounts.  |
| `name`      | `TEXT`         | NOT NULL               | Display name of the user. Not included in any API response.           |
| `createdAt` | `TIMESTAMP(3)` | NOT NULL, default now  | Record creation time. Indexed for time-range queries and sorting.     |
| `updatedAt` | `TIMESTAMP(3)` | NOT NULL, auto-updated | Automatically bumped on every `UPDATE` via Prisma `@updatedAt`.       |

**Indexes**

| Index                | Columns     | Rationale                                      |
| -------------------- | ----------- | ---------------------------------------------- |
| `User_email_key`     | `email`     | Unique constraint on `email`                   |
| `User_createdAt_idx` | `createdAt` | Supports listing users sorted by creation date |

---

### `Program`

One credit line. Limit and currency are fixed after insert (no update path in the application; no database trigger). Available is stored as limit minus reserved; writers set it when they change reserved. An availability read returns these columns and does not recompute reserved from reservation rows. Pending applications and pending releases are not part of reserved.

| Column           | Type           | Constraints           | Description                                      |
| ---------------- | -------------- | --------------------- | ------------------------------------------------ |
| `id`             | `VARCHAR(128)` | PK                    | External program id.                             |
| `currency`       | `CHAR(3)`      | NOT NULL              | Program currency. Immutable after insert.        |
| `limitMinor`     | `BIGINT`       | NOT NULL              | Credit limit in program-currency minor units.    |
| `reservedMinor`  | `BIGINT`       | NOT NULL              | Sum of outstanding open holds.                   |
| `availableMinor` | `BIGINT`       | NOT NULL              | Derived and stored: limit minus reserved.        |
| `createdAt`      | `TIMESTAMP(3)` | NOT NULL, default now | Insert time.                                     |
| `updatedAt`      | `TIMESTAMP(3)` | NOT NULL, auto-updated | Last position write.                            |

Local fixture seed (development and test): `id` `local-fixture`, `currency` `USD`, `limitMinor` / `availableMinor` `1000000000`, `reservedMinor` `0`.

---

### `Application`

Client submit for the full invoice amount. Status is `pending_for_approval`, `approved`, or `rejected`. Submit does not change the program position. `reservationId` is null until an approved decision opens the hold.

| Column            | Type           | Constraints              | Description                                |
| ----------------- | -------------- | ------------------------ | ------------------------------------------ |
| `id`              | `UUID`         | PK                       | `applicationId`.                           |
| `programId`       | `VARCHAR(128)` | FK → `Program`           | Program named in the request.              |
| `invoiceId`       | `VARCHAR(128)` | NOT NULL                 | Invoice.                                   |
| `userId`          | `TEXT`         | NOT NULL                 | Token `sub` at submit.                     |
| `amountMinor`     | `BIGINT`       | NOT NULL                 | Full invoice amount (invoice currency).    |
| `invoiceCurrency` | `CHAR(3)`      | NOT NULL                 | Invoice currency.                          |
| `status`          | enum           | NOT NULL                 | `ApplicationStatus`.                       |
| `reservationId`   | `UUID`         | UNIQUE, nullable, FK     | Open reservation after approval.           |
| `occurredAt`      | `TIMESTAMP(3)` | NOT NULL, default now    | Submit commit time.                        |

**Indexes**

| Index | Columns | Rationale |
| --- | --- | --- |
| `Application_userId_occurredAt_idx` | `(userId, occurredAt)` | List caller’s applications newest first |
| `Application_programId_invoiceId_status_idx` | `(programId, invoiceId, status)` | Match a pending application for an inbound decision |

---

### `Reservation`

Open hold created only when an approved application decision is applied. Rate and program amount are recorded at approval and never rewritten. A later release reads `FX_RATES` again.

| Column                    | Type           | Constraints        | Description                                          |
| ------------------------- | -------------- | ------------------ | ---------------------------------------------------- |
| `id`                      | `UUID`         | PK                 | `reservationId`.                                     |
| `applicationId`           | `UUID`         | UNIQUE, FK         | Approved application.                                |
| `programId`               | `VARCHAR(128)` | FK → `Program`     | Program.                                             |
| `invoiceId`               | `VARCHAR(128)` | NOT NULL           | Invoice.                                             |
| `invoiceAmountMinor`      | `BIGINT`       | NOT NULL           | Full invoice amount at approval.                     |
| `invoiceCurrency`         | `CHAR(3)`      | NOT NULL           | Invoice currency.                                    |
| `programAmountMinor`      | `BIGINT`       | NOT NULL           | Program-currency amount reserved.                    |
| `programCurrency`         | `CHAR(3)`      | NOT NULL           | Equals the program currency.                         |
| `rate`                    | `TEXT`         | nullable           | `FX_RATES` token used, or null when same currency.   |
| `outstandingInvoiceMinor` | `BIGINT`       | NOT NULL           | Remaining invoice-currency balance.                  |
| `outstandingProgramMinor` | `BIGINT`       | NOT NULL           | Remaining program-currency balance.                  |
| `status`                  | enum           | NOT NULL           | `open` or `closed`.                                  |
| `causeId`                 | `VARCHAR(128)` | NOT NULL           | Inbound decision `messageId` (NFR-24).               |
| `occurredAt`              | `TIMESTAMP(3)` | NOT NULL           | Approval commit time.                                |

---

### `Release`

Pending or decided release of part or all of an open reservation. Submit does not free capacity. `pendingReservationId` equals `reservationId` while status is `pending_for_approval`, otherwise null, and is unique so at most one pending release exists per reservation.

| Column                 | Type           | Constraints           | Description                                           |
| ---------------------- | -------------- | --------------------- | ----------------------------------------------------- |
| `id`                   | `UUID`         | PK                    | `releaseId`.                                          |
| `reservationId`        | `UUID`         | FK → `Reservation`    | Open reservation.                                     |
| `repaymentId`          | `VARCHAR(128)` | UNIQUE                | External repayment id.                                |
| `intent`               | enum           | NOT NULL              | `repayment` or `cancellation`.                        |
| `amountMinor`          | `BIGINT`       | NOT NULL              | Requested invoice-currency amount.                    |
| `invoiceCurrency`      | `CHAR(3)`      | NOT NULL              | Must match the reservation invoice currency.          |
| `userId`               | `TEXT`         | NOT NULL              | Token `sub` at submit.                                |
| `status`               | enum           | NOT NULL              | Same values as `ApplicationStatus`.                   |
| `occurredAt`           | `TIMESTAMP(3)` | NOT NULL, default now | Submit commit time.                                   |
| `freedProgramMinor`    | `BIGINT`       | nullable              | Program-currency amount freed on approval.            |
| `rate`                 | `TEXT`         | nullable              | Rate used on partial approval, or null.               |
| `causeId`              | `VARCHAR(128)` | nullable              | Inbound decision `messageId` when decided.            |
| `decidedAt`            | `TIMESTAMP(3)` | nullable              | Approval or rejection commit time.                    |
| `pendingReservationId` | `UUID`         | UNIQUE, nullable, FK  | Set only while `pending_for_approval`.                |

---

### `InvoiceOccupancy`

One row per invoice that has a pending application or an open reservation (FR-8, FR-54). Submit inserts it with the application. Reject deletes it. Approve sets `reservationId`. Closing the reservation deletes it. A second claim on the same invoice fails the primary key.

| Column          | Type           | Constraints        | Description                    |
| --------------- | -------------- | ------------------ | ------------------------------ |
| `invoiceId`     | `VARCHAR(128)` | PK                 | Occupied invoice.              |
| `programId`     | `VARCHAR(128)` | NOT NULL           | Program of the claim.          |
| `applicationId` | `UUID`         | UNIQUE, FK         | Claiming application.          |
| `reservationId` | `UUID`         | UNIQUE, nullable FK | Open reservation after approve. |

---

### `OutboxLetter`

Letter written in the same transaction as a successful application or release submit. No program-currency amount and no rate. `publishedAt` stays null until the broker accepts the record.

| Column               | Type           | Constraints           | Description                              |
| -------------------- | -------------- | --------------------- | ---------------------------------------- |
| `id`                 | `UUID`         | PK                    | Treasury duplicate key.                  |
| `kind`               | enum           | NOT NULL              | `application` or `release`.              |
| `programId`          | `VARCHAR(128)` | FK → `Program`        | Program.                                 |
| `invoiceId`          | `VARCHAR(128)` | NOT NULL              | Invoice.                                 |
| `applicationId`      | `UUID`         | UNIQUE, nullable, FK  | Set for application letters.             |
| `releaseId`          | `UUID`         | UNIQUE, nullable, FK  | Set for release letters.                 |
| `reservationId`      | `UUID`         | nullable, FK          | Set for release letters.                 |
| `causeId`            | `VARCHAR(128)` | NOT NULL              | Idempotency key or repayment id.         |
| `userId`             | `TEXT`         | NOT NULL              | Token `sub`.                             |
| `invoiceAmountMinor` | `BIGINT`       | NOT NULL              | Invoice-currency amount on the letter.   |
| `invoiceCurrency`    | `CHAR(3)`      | NOT NULL              | Invoice currency.                        |
| `occurredAt`         | `TIMESTAMP(3)` | NOT NULL              | Submit commit time.                      |
| `publishedAt`        | `TIMESTAMP(3)` | nullable              | Set after broker accept.                 |

**Indexes**

| Index | Columns | Rationale |
| --- | --- | --- |
| `OutboxLetter_publishedAt_programId_occurredAt_id_idx` | `(publishedAt, programId, occurredAt, id)` | Unsent poll ordered by program, then time, then id |

---

### `InboxMessage`

One stored treasury message per `messageId`. No foreign key to `Program`: an unknown program is still recorded (FR-35). Duplicate `messageId` inserts nothing. Poison rows set `poison` true so later valid messages continue; they keep `disposition` and `appliedAt` null. A non-JSON body is stored as `{ "raw": "<utf8>" }` because `payload` is JSONB. When the body has no usable message id, the id is `poison:<topic>:<partition>:<offset>` (last 128 characters if longer). `programId` falls back to the Kafka key, then to `unknown`. Poison `type` is the body `type` when that value passes the id rules, otherwise `unknown`. Specification 06 applies rows with `appliedAt` null and `poison` false on startup, in store order per program, before newer records.

| Column        | Type           | Constraints           | Description                                                         |
| ------------- | -------------- | --------------------- | ------------------------------------------------------------------- |
| `messageId`   | `VARCHAR(128)` | PK                    | Duplicate key.                                                      |
| `programId`   | `VARCHAR(128)` | NOT NULL              | Ordering key and program id from the envelope.                      |
| `type`        | `TEXT`         | NOT NULL              | Expected `invoice_decision`; poison may keep another value.         |
| `payload`     | `JSONB`        | NOT NULL              | Stored message body.                                                |
| `storedAt`    | `TIMESTAMP(3)` | NOT NULL, default now | Insert time.                                                        |
| `appliedAt`   | `TIMESTAMP(3)` | nullable              | Set when apply finishes (including skip and reject dispositions).   |
| `disposition` | enum           | nullable              | `applied`, `rejected`, `rejected_insufficient`, or `skipped`.       |
| `poison`      | `BOOLEAN`      | NOT NULL, default false | True when the payload could not be decoded.                       |

---

### `ApplicationIdempotency`

Caller-scoped replay of an application submit. Primary key is `(userId, idempotencyKey)`. Fingerprint fields detect a reused key with a different body. Auth and DTO failures are not stored.

| Column           | Type           | Constraints           | Description                              |
| ---------------- | -------------- | --------------------- | ---------------------------------------- |
| `userId`         | `TEXT`         | PK part               | Token `sub`.                             |
| `idempotencyKey` | `VARCHAR(128)` | PK part               | `Idempotency-Key` header.                |
| `programId`      | `VARCHAR(128)` | NOT NULL              | Fingerprint.                             |
| `invoiceId`      | `VARCHAR(128)` | NOT NULL              | Fingerprint.                             |
| `amountMinor`    | `BIGINT`       | NOT NULL              | Fingerprint.                             |
| `currency`       | `CHAR(3)`      | NOT NULL              | Fingerprint.                             |
| `outcome`        | enum           | NOT NULL              | `success` or `refusal`.                  |
| `applicationId`  | `UUID`         | UNIQUE, nullable, FK  | Set on success.                          |
| `errorCode`      | `TEXT`         | nullable              | Stable refusal code when remembered.     |
| `snapshot`       | `JSONB`        | NOT NULL              | Exact replay body.                       |
| `createdAt`      | `TIMESTAMP(3)` | NOT NULL, default now | First attempt time.                      |

---

### `RepaymentAttempt`

Replay of a release submit keyed by `repaymentId`. Unknown reservation stores nothing. Business refusals that FR-57 must replay are stored here.

| Column          | Type           | Constraints           | Description                              |
| --------------- | -------------- | --------------------- | ---------------------------------------- |
| `repaymentId`   | `VARCHAR(128)` | PK                    | External repayment id.                   |
| `reservationId` | `UUID`         | FK → `Reservation`    | Reservation named in the attempt.        |
| `intent`        | enum           | NOT NULL              | Fingerprint.                             |
| `amountMinor`   | `BIGINT`       | NOT NULL              | Fingerprint.                             |
| `currency`      | `CHAR(3)`      | NOT NULL              | Fingerprint.                             |
| `outcome`       | enum           | NOT NULL              | `success` or `refusal`.                  |
| `releaseId`     | `UUID`         | UNIQUE, nullable, FK  | Set on success.                          |
| `errorCode`     | `TEXT`         | nullable              | Stable refusal code when remembered.     |
| `snapshot`      | `JSONB`        | NOT NULL              | Exact replay body.                       |
| `createdAt`     | `TIMESTAMP(3)` | NOT NULL, default now | First attempt time.                      |

---

## Enums

| Enum | Values |
| --- | --- |
| `ApplicationStatus` | `pending_for_approval`, `approved`, `rejected` (also used on `Release.status`) |
| `ReservationStatus` | `open`, `closed` |
| `ReleaseIntent` | `repayment`, `cancellation` |
| `LetterKind` | `application`, `release` |
| `InboxDisposition` | `applied`, `rejected`, `rejected_insufficient`, `skipped` |
| `AttemptOutcome` | `success`, `refusal` |

---

## Relationships

```
Program 1—* Application, Reservation, OutboxLetter
Application 1—0..1 Reservation (opened on approval)
Application 1—0..1 InvoiceOccupancy, OutboxLetter, ApplicationIdempotency
Reservation 1—* Release, RepaymentAttempt, OutboxLetter
Reservation 1—0..1 InvoiceOccupancy
Release 1—0..1 OutboxLetter, RepaymentAttempt
InboxMessage — no FK to Program
```

Foreign keys use `ON DELETE RESTRICT`. Nothing cascades through capacity history.

---

## Invariants enforced in the schema

1. **Reserved is the stored column.** Availability reads `Program.reservedMinor` / `availableMinor`. Pending applications and releases do not appear there.
2. **One open claim per invoice.** `InvoiceOccupancy.invoiceId` primary key blocks a second pending application or open hold for the same invoice.
3. **One pending release per reservation.** `Release.pendingReservationId` unique (null after the release leaves `pending_for_approval`).
4. **Inbound exactly once.** `InboxMessage.messageId` primary key.
5. **Outbound duplicate key.** `OutboxLetter.id` is treasury’s letter id.
6. **Application idempotency.** `(userId, idempotencyKey)` primary key.
7. **Repayment idempotency.** `RepaymentAttempt.repaymentId` primary key.

Application rules (not database triggers): amount constructors, the safe-integer cap, the closed currency set, and immutability of program limit and currency. Capacity-changing apply takes `FOR NO KEY UPDATE` on `Program`. Release submit takes `FOR UPDATE` on `Reservation`. Both, and application submit, run at Read Committed.

---

## Migrations

Managed with Prisma Migrate. An agent does not create or edit files in `database-manager/migrations/` (`docs/restrictions/database.md`). The current baseline is `20261125150000_init` (User plus capacity tables).

| Command                        | Description                                            |
| ------------------------------ | ------------------------------------------------------ |
| `npm run db:migrate -- <name>` | Create and apply a new migration in dev                |
| `npm run db:migration:apply`   | Wait for DB then deploy existing migrations (prod)     |
| `npm run db:generate`          | Regenerate the Prisma client after schema changes      |
| `npm run db:seed`              | Run `database-manager/seeds/run-seeds.ts` (idempotent) |

Migration files live in `database-manager/migrations/`.

---

## Connection

Connection string is assembled at runtime from individual environment variables by `database-manager/generate-url.ts`:

```
postgresql://<DATABASE_USER>:<DATABASE_PASSWORD>@<DATABASE_HOST>:<DATABASE_PORT>/<DATABASE_NAME>
```

The user, password and database name are percent-encoded. `pg-connection-string` decodes the database path with `decodeURI`, which leaves `; / ? : @ & = + $ , #` encoded, so `getDatabaseUrl` throws when `DATABASE_NAME` contains one of them.

SSL is controlled by `DATABASE_SSL` (`sslmode=verify-full` for `pg`, `sslmode=require` for the Prisma schema engine in `prisma.config.ts`; the production image trusts the RDS CA bundle through `NODE_EXTRA_CA_CERTS`). Log levels for Prisma query logging are set via `DATABASE_LOG_LEVELS`.

`DATABASE_FAIL_FAST` (default `true`) makes the app exit on startup if the database is unreachable.

Pool and timeouts are passed to the `@prisma/adapter-pg` pool in `PrismaService`: `DATABASE_POOL_MAX` (default `10`), `DATABASE_CONNECT_TIMEOUT_MS` (default `5000`), `DATABASE_STATEMENT_TIMEOUT_MS` (default `5000`, sent as the pg `statement_timeout`). Idle connections are closed after 30 s.
