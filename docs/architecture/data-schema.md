# Database Schema

**Engine:** PostgreSQL 18  
**ORM:** Prisma 7 (client generated to `database-manager/generated/`)  
**Schema file:** `database-manager/schema.prisma`

Program, invoice, reservation, inbox and outbox tables are specified in [../requirements.md](../requirements.md) and are not in the schema yet.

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

## Relationships

None beyond the single `User` model. The former `Todo` model was dropped by a forward migration.

---

## Migrations

Managed with Prisma Migrate.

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
