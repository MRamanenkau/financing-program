**Status:** ✅ approved · **Version:** unscheduled · **Date:** 2026-11-26 · **Modules:** test (capacity flow e2e), docs

# Program capacity

## Goal

Keep the financing capacity rules specified, and prove the local operator sequence with one end-to-end suite against the real Nest application, PostgreSQL, and Kafka. The capacity module stays unbuilt. The design index is [00-design.md](./00-design.md). Domain rules stay in [specs/](./specs/01-money-and-fx.md). The data flow is [architecture.md](./architecture.md).

On 2026-11-25 the accepted requirements changed to a fixed program limit, pending applications and releases until per-invoice treasury decisions, conversion from `FX_RATES`, and the token `sub` as the treasury user id. The specs and architecture in this folder reflect those changes. The Prisma capacity models are in `database-manager/schema.prisma` with baseline migration `20261125150000_init`. The capacity module stays unbuilt. The local-sequence suite is still unwritten.

On 2026-11-26 specs 01–10, the design index, architecture, and data-schema closed undecided edges: `FX_RATES` parse, submit storage order, poison restart sweep, unknown-program skip, release match, and outbox stop-on-first-failure. No schema change and no new test plan.

## Plans

1. [01-local-sequence-e2e](./01-local-sequence-e2e/readme.md) — ✅ approved — harness and coverage for the local sequence. The suite is not written yet.

## Conclusions

The user approved this plan on 2026-11-26, including design AC-1 through AC-8. Specs 01–12 stay on hold: they are the accepted rules and are not permission to build. The capacity module stays unbuilt.

The local-sequence suite has not been written and `npm run test:e2e:flow` has not been run. Specs 01–12 and architecture were amended on 2026-11-25 for the fixed limit and the landed Prisma column names. Edge closures for specs 01–10 landed on 2026-11-26.
