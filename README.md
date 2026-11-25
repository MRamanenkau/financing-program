# Program Capacity and Invoice Reservation

A NestJS API for financing program capacity and invoice reservation. A buyer has a credit line; when an invoice is approved for early payment, its amount occupies part of that line; when the buyer repays, that room becomes free again. This service is the live record of that occupancy: clients submit applications and releases; treasury decides; the service updates reserved and available capacity.

The domain rules live in [docs/requirements.md](docs/requirements.md). Capacity, reservations, releases, treasury Kafka, currency conversion, inbox and outbox are accepted context and are built only under a later approved plan in [docs/plans/](docs/plans/). The repository today is a production-ready API shell (NestJS, Prisma, PostgreSQL, Redis, local observability) plus a 16-chapter guide that explains the platform decisions.

## What's inside

- **Forward-only migrations:** schema changes must not break the version that is still running.
  [Release Management](guide/release-management.md#database-migrations)
- **No dropped requests on deploy:** in-flight requests are tracked and drained on `SIGTERM` while `/health` returns
  `503`. [In-Flight Requests Handling](guide/fault-tolerance.md#in-flight-requests-handling)
- **Redis is optional:** cache and rate limiting fall back instead of failing when Redis is down.
  [Fault Tolerance](guide/fault-tolerance.md#non-critical-dependency)
- **One trace ID everywhere:** the same ID in logs, Sentry events and Tempo traces.
  [Logging & Observability](guide/logging-observability.md#trace-id)
- **The observability stack locally:** Prometheus, Grafana, Loki and Tempo with the app, checked end to end by one
  script. [Running the Stack Locally](guide/logging-observability.md#running-the-stack-locally)
- **Tests on real infrastructure:** unit tests with coverage thresholds, and e2e tests against PostgreSQL and Redis
  in Testcontainers. [Testing](guide/testing.md)
- **A committed API contract:** [docs/openapi.json](docs/openapi.json), generated from the code.

<p align="center">
  <img alt="Grafana dashboard of the API" src="guide/assets/grafana-dashboard.jpeg" width="640px" height="397px">
</p>

## Stack

<!-- prettier-ignore -->
| Layer          | Tools                                            |
| -------------- | ------------------------------------------------ |
| Backend        | NestJS · Prisma · PostgreSQL · Redis · Docker    |
| Observability  | Prometheus · Grafana · Loki · Promtail · Tempo   |
| Quality        | ESLint · Prettier · Husky · Commitlint           |

## Getting started

Requires Node 24.15 or newer (the image runs Node 26), Docker with Compose >= 2.24 (`env_file` with `required: false`) and `jq`.

```shell
npm install
npm run db:generate                   # Prisma client (gitignored); lint, tests and start need it
docker compose up -d database cache   # works without .env, using local defaults user/user/app
printf 'DATABASE_PORT=5332\nJWT_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env   # 5332 is the compose DB host port (.env.common says 5432); JWT_SECRET needs >= 32 chars; append, never overwrite
npm run db:migration:deploy && npm run db:seed
npm run start:dev                     # API on http://localhost:3000, Swagger on /docs
./scripts/verify-observability.sh     # app in Docker plus Prometheus, Grafana, Loki, Tempo, checked end to end
```

Grafana runs on `http://localhost:3001` (`admin` / `admin`). Details:
[Running the Stack Locally](guide/logging-observability.md#running-the-stack-locally).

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
- [16. Release Management](guide/release-management.md)

## Open work

Deferred problems are listed in [docs/open-issues/](docs/open-issues/README.md). Active plans live in [docs/plans/](docs/plans/). Version-scheduled ideas go in [docs/roadmap/](docs/roadmap/README.md).

## Intentionally out of scope

- Identity provider and password management: the API verifies signed tokens and ships a login stub, see [Authentication and Authorization](guide/security.md#authentication-and-authorization)
- Cursor pagination: prefer offset pagination with `count(*)` while lists stay small, see [Performance](guide/performance.md#offset-vs-cursor-pagination)

## License

[MIT](LICENSE)
