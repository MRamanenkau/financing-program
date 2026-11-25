# Goal

## What the project is

A NestJS financing capacity shell: PostgreSQL through Prisma, Redis for cache and rate limiting, the production platform taken from Prod Forge, and the guide that explains every infrastructure decision (`README.md`). The product domain is program capacity and invoice reservation. That domain is specified in [requirements.md](requirements.md) and is not implemented yet.

The Todo sample that once lived here has been removed. Do not reintroduce it.

- `src/api/` — controllers and DTOs, the transport layer.
- `src/features/` — business logic: services, repositories, entities, cache keys.
- `src/modules/`, `src/common/`, `src/error-handler/`, `src/logger/` — infrastructure and cross-cutting code.
- `database-manager/` — Prisma schema, migrations, seeds.
- `observability/` — the local Prometheus, Grafana, Loki, Promtail and Tempo stack.
- `.github/workflows/` — CI on every pull request and on `main`; CD to the prod AWS ECS environment on `v*` tags (no dev CD yet, see [open-issues/dev-cd-workflows.md](open-issues/dev-cd-workflows.md)).
- `guide/` — the human guide: why each platform decision was made.

The layers and the request lifecycle are in [architecture/overview.md](architecture/overview.md).

## What it must achieve

It keeps a production-ready API shell ready for the financing capacity module, and it documents how that module must behave before any of it is built.

- Capacity, reservations, releases, treasury Kafka (inbound bulk reconciliation and outbound letters), currency conversion, inbox and outbox are accepted context in [requirements.md](requirements.md). Implement them only under a later approved plan in `docs/plans/`.
- Production-ready code that follows the existing architecture and conventions (`AGENTS.md`).
- Low-quality code is caught before it reaches `main`: lint, type check, commit message, unused-code, architecture and unit test checks run in git hooks (the `pre-push` hook included), and CI adds the OpenAPI contract check, a dependency audit, e2e tests on real PostgreSQL and Redis containers, and an image scan (`guide/ai-development.md`, `guide/release-management.md`). Branch protection is not set up on `main`, so a red CI run does not block a merge by itself ([open-issues/main-branch-protection.md](open-issues/main-branch-protection.md)).
- Unit tests keep at least 80% coverage; tests list negative cases first (`AGENTS.md`, [commands.md](commands.md#coverage)).
- The HTTP contract is committed as `docs/openapi.json` and checked against the code (`guide/documentation.md`).
- A release is a tag: the image is built, migrations run as a one-time ECS task, the service is updated, and a previous task revision can be restored (`guide/release-management.md`).
- Every decision is explained in `guide/`, and the docs are updated in the same change as the code (`AGENTS.md`).

Open work is listed in the public roadmap, [roadmap.md](../roadmap.md).
