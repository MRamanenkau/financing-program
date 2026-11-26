# Goal

## What the project is

A NestJS financing capacity shell: PostgreSQL through Prisma, Redis for cache and rate limiting, and the guide that explains every infrastructure decision (`README.md`). The product domain is program capacity and invoice reservation. The authenticated program availability read is implemented; applications, releases, and treasury stay specified in [requirements.md](requirements.md) and are not built yet.

- `src/api/` — controllers and DTOs, the transport layer.
- `src/features/` — business logic: services, repositories, entities, cache keys.
- `src/modules/`, `src/common/`, `src/error-handler/`, `src/logger/` — infrastructure and cross-cutting code.
- `database-manager/` — Prisma schema, migrations, seeds.
- `observability/` — the local Prometheus, Grafana, Loki, Promtail and Tempo stack.
- `guide/` — the human guide: why each platform decision was made.

The layers and the request lifecycle are in [architecture/overview.md](architecture/overview.md).

## What it must achieve

It keeps a production-ready API shell ready for the financing capacity module, and it documents how that module must behave before any of it is built.

- Capacity, reservations, releases, treasury Kafka (one inbound invoice decision per message, outbound letters via an outbox), currency conversion, inbox and outbox are accepted context in [requirements.md](requirements.md). Implement them only under a later approved plan in `docs/plans/`.
- Production-ready code that follows the existing architecture and conventions (`AGENTS.md`).
- Low-quality code is caught before it reaches `main`: lint, type check, commit message, unused-code, architecture and unit test checks run in git hooks (the `pre-push` hook included). Before a release, also run the OpenAPI contract check, e2e tests on real PostgreSQL and Redis containers, and a production image build locally (`guide/ai-development.md`, `guide/code-quality.md`).
- Unit tests keep at least 80% coverage; tests list negative cases first (`AGENTS.md`, [commands.md](commands.md#coverage)).
- The HTTP contract is committed as `docs/openapi.json` and checked against the code (`guide/documentation.md`).
- Version bumps and tags are intentional; a tag does not deploy. Shipping the image and applying migrations are separate steps (`guide/release-management.md`).
- Every decision is explained in `guide/`, and the docs are updated in the same change as the code (`AGENTS.md`).

Deferred problems are listed in [open-issues/](open-issues/README.md). Version-scheduled ideas go in [roadmap/](roadmap/README.md).
