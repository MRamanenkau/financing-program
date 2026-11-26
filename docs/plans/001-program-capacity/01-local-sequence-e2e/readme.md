**Status:** ✅ approved · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** `test/capacity-flow.e2e-spec.ts`, `test/setup/jest-flow-e2e.json`, `test/setup/setup.flow.global.ts`, `test/setup/teardown.flow.global.ts`, `package.json` (`test:e2e:flow`)

# Local-sequence end-to-end coverage

## Goal

Describe the one Jest file that walks the local capacity sequence, and the harness that starts PostgreSQL, Redis, and Kafka for that file alone. This plan does not add controllers, services, schema, or the test. Coverage is [01-harness-and-coverage.md](./01-harness-and-coverage.md).

The sequence follows the 2026-11-25 requirement changes: pending application submit, applications list, letter with token user id, one approved invoice decision, pending release, blocked second release, approved release decision.

## Steps

1. [01-harness-and-coverage.md](./01-harness-and-coverage.md) — separate Jest harness, three auth refusals, one positive sequence, then a single `npm run test:e2e:flow` run that stops at the first missing route, table, seed row, consumer, or sender.

## Conclusions

Written 2026-11-24; sequence amended 2026-11-25. Implemented 2026-11-26. `npm run test:e2e:flow` passed once: 4 tests (3 auth refusals, 1 local sequence). No missing route, table, seed row, consumer, or sender. `kafkajs` stayed in `dependencies` because `src/` already imports it. The harness waits until a throwaway consumer group can join, because the inbound consumer uses `retries: 0` and the Testcontainers broker resets connections for a few seconds after start. The outbox query selects quoted `"userId"`. Run on Node 26.13.1; Node 24.2.0 cannot load the ESM `@nestjs/testing` package.

## Open questions

None. Inbound topic is `treasury.inbound`. Inbound type is `invoice_decision`.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| What this plan delivers | A coverage plan. The capacity module and the test stay unwritten in the session that adds this plan. | 2026-11-24 |
| Suite shape | One file, `test/capacity-flow.e2e-spec.ts`. Describe name `Capacity flow (e2e)`. Negative describe first, positive describe second, one blank line between them. One `it` for the whole positive sequence. | 2026-11-24 |
| Process under test | The real Nest app from `test/setup/bootstrap.app.ts`, real PostgreSQL, real Kafka. The HTTP server is not stubbed. | 2026-11-24 |
| Fixture row | The seed in specification 02 owns `local-fixture`. The test does not insert it. | 2026-11-24 |
| Broker address | The Testcontainers host address. `localhost:9092` stays the human operator default in specification 11 and is not the address this suite uses. | 2026-11-24 |
| Existing e2e script | `npm run test:e2e` is unchanged. | 2026-11-24 |
| First red run | After the harness and the spec file exist, run `npm run test:e2e:flow` once. Report the first missing route, table, seed row, consumer, or sender, and the assertion or error that showed it. Do not insert the application or the letters from the test, and do not change an expected status so a 404 passes. | 2026-11-24 |
| Sequence after pending-approval change | Submit returns pending; capacity moves only after approved `invoice_decision`; pending release blocks a second release. | 2026-11-25 |

## Agent's calls (to check)

- **AC-1.** `test/setup/jest-e2e.json` gains `testPathIgnorePatterns` for `capacity-flow.e2e-spec.ts`. The existing `testRegex` of `.e2e-spec.ts$` would otherwise run this file inside `npm run test:e2e`, whose global setup starts no Kafka. The `test:e2e` script string stays as it is.
- **AC-2.** `runInBand` is the CLI flag on `test:e2e:flow`, the same place `test:e2e` puts it. Jest 30 does not read a `runInBand` key from the config file.
- **AC-3.** The Kafka image is `confluentinc/cp-kafka:7.6.1`. `KafkaContainer` requires an image. That tag keeps the library default: embedded ZooKeeper and a PLAINTEXT listener. The setup does not call `withSaslSslListener`. Port 9093 is the client listener the library maps; `getMappedPort(9093)` together with `getHost()` is the broker address. `StartedKafkaContainer` has no bootstrap-servers method.
- **AC-4.** `KAFKA_BROKERS` is `host:port` with no `PLAINTEXT://` prefix. A comment in `test/setup/setup.flow.global.ts` states that the application currently reads no Kafka broker variable and that this name is the one reserved for it. No Kafka module, consumer, or sender is added under `src/`.
- **AC-5.** Each topic is created with one partition. The test consumer group id is `capacity-flow-e2e`, which is not `financing-program.treasury-inbound`. It subscribes with `fromBeginning: true`.
- **AC-6.** The outbox query selects `user_id`. Submit letters have no program-currency amount or rate column required by this suite.
- **AC-7.** Expired and bad-signature tokens are signed with `@nestjs/jwt` using `process.env.JWT_SECRET` after global setup, algorithm HS256, and a non-empty `sub`. The bad-signature case is that token with the signature segment altered. The expired case uses an `exp` at least 60 seconds before the test clock.
