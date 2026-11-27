# Program Capacity and Invoice Reservation

This repository was forked from [prod-forge](https://github.com/prod-forge/backend) to reuse its infrastructure and speed up development. Before using it as a real production financing app, the [upstream repository](https://github.com/prod-forge/backend) must be properly reviewed.

A NestJS API for financing program capacity and invoice reservation. A buyer has a credit line. When an invoice is approved for early payment, its amount occupies part of that line. When the buyer repays, that room becomes free again. Clients submit applications and releases. Those stay pending until treasury decides. The service stores reserved and available capacity, converts amounts with configured FX rates, deduplicates inbound treasury messages, and publishes outbound letters from an outbox.

Assumptions: [docs/requirements.md](docs/requirements.md). The capacity module is implemented under [docs/plans/001-program-capacity/](docs/plans/001-program-capacity/readme.md). Request flow: [docs/architecture/overview.md](docs/architecture/overview.md). Operator detail: [docs/commands.md](docs/commands.md).

## What's inside

- **Forward-only migrations:** schema changes must not break the version that is still running. [Release Management](guide/release-management.md)
- **No dropped requests on deploy:** in-flight requests are tracked and drained on `SIGTERM` while `/health` returns `503`. [Fault Tolerance](guide/fault-tolerance.md)
- **Redis is optional:** cache and rate limiting fall back instead of failing when Redis is down. [Fault Tolerance](guide/fault-tolerance.md)
- **One trace ID everywhere:** the same ID in logs, Sentry events and Tempo traces. [Logging and Observability](guide/logging-observability.md)
- **The observability stack locally:** Prometheus, Grafana, Loki and Tempo with the app, checked end to end by one script. [Logging and Observability](guide/logging-observability.md)
- **Tests on real infrastructure:** unit tests with coverage thresholds, and e2e tests against PostgreSQL, Redis and Kafka in Testcontainers. [Testing](guide/testing.md)
- **A committed API contract:** [docs/openapi.json](docs/openapi.json), generated from the code.
- **A Bruno collection** for the local capacity sequence: [bruno/README.md](bruno/README.md).

## Stack

| Layer         | Tools                                                 |
| ------------- | ----------------------------------------------------- |
| Backend       | NestJS · Prisma · PostgreSQL · Redis · Kafka · Docker |
| Observability | Prometheus · Grafana · Loki · Promtail · Tempo        |
| Quality       | ESLint · Prettier · Husky · Commitlint                |

## Getting started

Requires Node 24.15 or newer (the image runs Node 26), npm 11 or newer, and Docker with Compose >= 2.24 (`env_file` with `required: false`). `curl` and `jq` are only needed for `./scripts/verify-observability.sh`.

```shell
npm install
npm run db:generate                   # Prisma client (gitignored); lint, tests and start need it
docker compose up -d database kafka   # PostgreSQL on localhost:5332; kafka-init creates treasury.inbound and capacity.letters
printf 'JWT_SECRET=%s\nKAFKA_BROKERS=localhost:9092\n' "$(openssl rand -hex 32)" >> .env   # JWT_SECRET needs >= 32 chars; append, never overwrite
npm run db:init && npm run db:seed    # migrate, generate, fixture program local-fixture and user1@example.com
npm run start:dev                     # API on http://localhost:3000, API reference on /docs
```

`.env.local` already sets non-secret defaults, including `DATABASE_PORT=5332` and `KAFKA_BROKERS=localhost:9092`. A value in `.env` wins. Redis is optional (`docker compose up -d cache`, host port `6380`). Rate limiting falls back to an in-process map when it is down. `GET /health` does not depend on Redis or Kafka.

Login is a stub with no password. `POST /api/v1/auth/login` with `{ "email": "user1@example.com" }` returns `accessToken`. `npm run token:issue -- <userId>` signs a token for a known user id.

The same-currency walk (availability, submit application, treasury `invoice_decision`, submit release) is in [docs/commands.md](docs/commands.md).

## Tests

Docker must be running. Testcontainers starts its own PostgreSQL and Redis. The Compose stack is not required.

```shell
npm test                 # unit tests, co-located *.spec.ts
npm run test:cov         # unit tests; fails under the 80% coverage threshold
npm run test:e2e         # e2e in test/ against PostgreSQL and Redis
npm run test:e2e:flow    # test/capacity-flow.e2e-spec.ts only; also starts Kafka
```

`npm run test:e2e:flow` is a separate Jest run and is not part of `npm run test:e2e`. One file: `npm test -- src/features/users/users.service.spec.ts`.

## Bruno

The HTTP collection in [bruno/](bruno/README.md) drives the seeded fixture (`user1@example.com`, program `local-fixture`). Start the API with the steps above, then from `bruno/`:

```shell
npx --yes @usebruno/cli run auth programs applications --env local
```

That run logs in, reads availability, submits an application and lists it. It does not publish Kafka decisions. Finishing the approval and the release is in [bruno/README.md](bruno/README.md).

## Observability

```shell
npm run db:migration:deploy && npm run db:seed   # once, if the compose database is not seeded yet
./scripts/verify-observability.sh                # needs curl and jq; leaves the stack running
```

The script builds the app image and checks Prometheus, Grafana, Loki, Tempo and Kafka with it. Grafana is `http://localhost:3001` (`admin` / `admin`). Dashboards are provisioned from `observability/dashboards`. Details are in [Logging and Observability](guide/logging-observability.md).

## Guide

- [1. Repository Strategy](guide/repository-strategy.md)
- [2. Architecture Decisions](guide/architecture-decisions.md)
- [3. Development Workflow](guide/development-workflow.md)
- [4. AI-Assisted Development](guide/ai-development.md)
- [5. Code Quality](guide/code-quality.md)
- [6. Documentation](guide/documentation.md)
- [7. Configuration Management](guide/configuration-management.md)
- [8. Database Management](guide/database-management.md)
- [9. Project Structure](guide/project-structure.md)
- [10. Fault Tolerance](guide/fault-tolerance.md)
- [11. Error Handling](guide/error-handling.md)
- [12. Logging & Observability](guide/logging-observability.md)
- [13. Testing](guide/testing.md)
- [14. Performance](guide/performance.md)
- [15. Security](guide/security.md)

## Intentionally out of scope

- Identity provider and password management: the API verifies signed tokens and ships a login stub, see [Security](guide/security.md)
- Cursor pagination: prefer offset pagination with `count(*)` while lists stay small, see [Performance](guide/performance.md)
- Updating dependencies: out of scope for `npm audit`; the release check is `npm audit --omit=dev --audit-level=high`, see [Code Quality](guide/code-quality.md)
