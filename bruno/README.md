# Financing Capacity API — Bruno collection

Local HTTP collection for the financing capacity shell. Defaults match the seeded fixture: `user1@example.com`, program `local-fixture`.

Uses the Bruno CLI via `npx` (no desktop app). Node.js is already required by this repo.

## Start the service

From the repository root:

```bash
docker compose up -d database kafka
npm run db:init
npm run db:seed
npm run start:dev
```

App listens on `http://localhost:3000` by default (`APP_PORT`). Redis is optional: rate limiting falls back to an in-process map when it is down; `GET /health` stays up and `GET /health/deps` returns 503. Kafka is the Compose `kafka` service at `localhost:9092` (no SASL/TLS); `.env.local` sets `KAFKA_BROKERS=localhost:9092` (host:port, no `PLAINTEXT://` prefix). See [docs/commands.md](../docs/commands.md) for the operator sequence.

Confirm this API is the process on that port (Nest readiness, not another app’s `/health`):

```bash
curl -s http://localhost:3000/health
# expect: {"status":"ok", ... "info":{"database":...}}

curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' -d '{"email":"user1@example.com"}'
# expect: 200
```

If those fail with 404 while something else answers `/health`, port 3000 is taken. Free it or set `APP_PORT` and match `baseUrl` in `environments/local.bru`.

## Run the flow

From this `bruno/` folder. One `bru run` process shares runtime vars (`accessToken`, `reservationId`); split invocations do not.

```bash
cd bruno

# Login → availability → submit application → list (no Kafka needed)
npx --yes @usebruno/cli run auth programs applications --env local

# Optional probes
npx --yes @usebruno/cli run health --env local
npx --yes @usebruno/cli run version --env local
npx --yes @usebruno/cli run auth me --env local
```

### Print response JSON

The CLI only prints pass/fail. Pipe the JSON report straight to the terminal with `npx node-jq` (no global `jq` install, no report file). Bash and zsh process substitution keeps the pass/fail log separate from the report:

```bash
npx --yes @usebruno/cli run auth programs applications --env local --reporter-json results.json

npx --yes node-jq '.[].results[] | {path, status: .response.status, body: .response.data}' results.json
```

The printed report can contain the access token.

| Path           | What it does                                                           |
| -------------- | ---------------------------------------------------------------------- |
| `auth`         | Login as `user1@example.com`, stores `accessToken`                     |
| `programs`     | Availability, then submit application for `local-invoice`              |
| `applications` | List applications; after approval, stores `reservationId` when present |
| `reservations` | Submit release (`local-repay-1`); needs `reservationId`                |

### After submit application (Kafka)

The CLI does not publish Kafka messages. To finish the same-currency sequence:

1. Confirm or wait for the application outbox letter, then publish an `invoice_decision` to `treasury.inbound` (key `local-fixture`):

```json
{
  "messageId": "local-decision-1",
  "programId": "local-fixture",
  "type": "invoice_decision",
  "invoiceId": "local-invoice",
  "decision": "approved",
  "subject": "application"
}
```

2. List again, then submit release (same process so Login refreshes `accessToken` and List can set `reservationId`):

```bash
npx --yes @usebruno/cli run auth applications reservations --env local
```

If List does not set `reservationId`, set it in `environments/local.bru` before this run.

3. Publish the release decision to `treasury.inbound`:

```json
{
  "messageId": "local-decision-2",
  "programId": "local-fixture",
  "type": "invoice_decision",
  "invoiceId": "local-invoice",
  "decision": "approved",
  "subject": "release",
  "repaymentId": "local-repay-1"
}
```

4. Poll availability:

```bash
npx --yes @usebruno/cli run auth programs/availability.bru --env local
```

## Environment variables

Defined in `environments/local.bru` (non-secret defaults only):

| Variable         | Default                       |
| ---------------- | ----------------------------- |
| `baseUrl`        | `http://localhost:3000`       |
| `email`          | `user1@example.com`           |
| `programId`      | `local-fixture`               |
| `invoiceId`      | `local-invoice`               |
| `idempotencyKey` | `local-reserve-1`             |
| `repaymentId`    | `local-repay-1`               |
| `reservationId`  | empty (filled after approval) |

`accessToken` and a runtime `reservationId` are set by scripts and are not written back into the environment file.
