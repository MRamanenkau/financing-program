# Open Issues

Deferred known problems, so they are not rediscovered (or silently "fixed") in every session. When a problem is fixed, remove its line in the same change.

## Deferred

- Remove the dead `SWAGGER_USERNAME` and `SWAGGER_PASSWORD` entries from `.env.common`.
- Pin the RDS CA bundle in the `Dockerfile` with a checksum.
- Route Prometheus alerts to SNS through Alertmanager.
- Add SLO burn-rate alerts for the API.
- Match `LOG_EXCLUDE_ENDPOINTS` against the path, not the URL with the query string.
- Count `delByPattern` in `cache_operations_total`.
- Document the 429 throttling response in OpenAPI.
- Reject invalid boolean env values instead of reading them as `true` or `false`.
- Require positive integers for numeric env values.
- Make `DATABASE_LOG_LEVELS` write Prisma log events to the logger.
- Count guard-rejected requests (401, 429) in `http_requests_total`.
- Accept the `Bearer` auth scheme case-insensitively.

## Without an issue

- [moderate-audit-advisories.md](moderate-audit-advisories.md) — 5 moderate `glob`/`minimatch` advisories through `gcp-metadata` → `gaxios` → `rimraf`; below the `high` audit gate.

## Format

One line per problem: its title and, when the docs already describe it, a link to that note. A problem that needs more detail gets a short file in this folder: what is wrong, where, why it is deferred, and what a fix needs.
