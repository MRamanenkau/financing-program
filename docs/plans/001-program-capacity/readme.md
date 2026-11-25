**Status:** 🔨 in progress · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** test (capacity flow e2e), docs

# Program capacity

## Goal

Keep the financing capacity rules specified, and prove the local operator sequence with one end-to-end suite against the real Nest application, PostgreSQL, and Kafka. The capacity module stays unbuilt. Domain rules stay in [specs/](./specs/01-money-and-fx.md). The data flow is [architecture.md](./architecture.md).

On 2026-11-25 the accepted requirements changed to a fixed program limit, pending applications and releases until per-invoice treasury decisions, conversion from `FX_RATES`, and the token `sub` as the treasury user id. The specs and architecture in this folder reflect those changes. The Prisma capacity models are in `database-manager/schema.prisma` with baseline migration `20261125150000_init`. The capacity module stays unbuilt. The local-sequence suite is still unwritten.

## Plans

1. [01-local-sequence-e2e](./01-local-sequence-e2e/readme.md) — ✅ approved — harness and coverage for the local sequence. The suite is not written yet.

## Conclusions

The local-sequence suite has not been written and `npm run test:e2e:flow` has not been run. Specs 01–12 and architecture were amended on 2026-11-25 for pending approval and the fixed limit.
