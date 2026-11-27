# Restrictions

Constraints of this project. Each entry gives the rule, the reason and where it is enforced. Read these before writing a plan.

- [ci-cd.md](ci-cd.md) — tags do not deploy; e2e needs Docker.
- [database.md](database.md) — migrations written by the owner and forward-only, generated Prisma client.
- [dependencies.md](dependencies.md) — exact versions, temporary overrides, OpenTelemetry pinned to Sentry.
- [repository.md](repository.md) — English, commit messages, generated and protected files, the OpenAPI contract.

## Run locally

Requires Node.js ≥ 24.15, npm ≥ 11, and Docker. The API runs on the host. Postgres runs in Compose. Redis is optional.

`.env.local` holds the shared defaults, including `DATABASE_PORT=5332`. `.env` overrides it and is not committed. Create it by copying the defaults. `JWT_SECRET` is not in that file; add one of at least 32 characters to `.env` or the process exits on startup.

```bash
npm install
npm run db:generate
cp .env.local .env
docker compose up -d database
npm run db:migration:deploy && npm run db:seed
npm run start:dev
```

`docker compose up -d database` starts `financing-program-postgres` on `127.0.0.1:5332`. Inside the container Postgres listens on `5432`. Prisma on the host must print `localhost:5332`. If it prints `5432`, `.env` is overriding `DATABASE_PORT`.

Compose maps Redis to `127.0.0.1:6380` (container still listens on `6379`). If Redis is down, the API keeps serving: cache calls miss and rate limiting uses an in-process map. `GET /health` stays up. `GET /health/deps` returns 503 because the Redis ping fails.

The API is at http://localhost:3000. Swagger is at http://localhost:3000/docs. Log in as a seeded user (`user1@example.com`) via `POST /api/v1/auth/login`, or sign a token with `npm run token:issue -- <userId>`.
