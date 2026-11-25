# CI and CD

## Tags do not deploy

- **Rule:** do not push `v*` tags without an explicit request.
- **Reason:** this repository has no GitHub Actions workflows; a tag does not build an image, run migrations or update ECS. Version bumps and tags are intentional (`guide/release-management.md`).
- **Where:** git tags; there is no `npm run release` script.

## E2E tests need Docker

- **Rule:** `npm run test:e2e` starts PostgreSQL and Redis with Testcontainers; it needs a running Docker daemon.
- **Where:** `test/setup/setup.global.ts`.
