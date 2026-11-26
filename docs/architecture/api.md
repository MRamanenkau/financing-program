# API Reference

## Base URL

```
http://localhost:3000/api/v1
```

All routes are prefixed with `/api` (configurable via `API_PREFIX`) and versioned with `/v1` in the URI.

**Exceptions** — these routes bypass the global prefix entirely:

- `GET /health`
- `GET /health/live`
- `GET /health/deps`
- `GET /metrics`
- `GET /metrics/database`

`GET /api/version` is the only unversioned route under the prefix (no `/v1`).

---

## Authentication

Protected routes require a signed JWT access token (HS256, `sub` = user id):

```
Authorization: Bearer <access-token>
```

Obtain a token with `POST /api/v1/auth/login` (public, throttled to 5 requests per minute):

```
POST /api/v1/auth/login
{ "email": "user1@example.com" }
-> 200 { "data": { "accessToken": "<jwt>", "expiresIn": 3600 } }
```

`email` must be a valid address of at most 254 chars (otherwise `DTO_VALIDATION_ERROR` 422). An unknown email returns 401 `USER_IS_NOT_AUTHORIZED`. The endpoint is a development stub and checks no password. `AuthGuard` verifies the signature and expiry through `AuthService.verifyToken` and sets `req.userId` from `sub`; a missing header, a non-Bearer prefix, a bad signature or an expired token all return 401 `USER_IS_NOT_AUTHORIZED`. Tokens are signed with `JWT_SECRET` and live for `JWT_TTL` seconds. For a token without calling the API run `npm run token:issue -- <userId>`.

Routes marked `@Public()` (login, health, metrics, version) do not require this header. Unprotected routes never inspect it.

---

## Response Envelope

All non-excluded responses are wrapped:

```json
{ "data": <payload> }
```

Paginated responses include metadata:

```json
{
  "data": [...],
  "meta": {
    "limit": 10,
    "offset": 0,
    "total": 42
  }
}
```

Empty results return `204 No Content` with no body.

Excluded from the envelope: `/metrics`, `/metrics/database`, `/health`, `/health/live`, `/health/deps`.

### Trace id

Every response carries an `X-Trace-Id` header (the active OpenTelemetry trace id, else an incoming `X-Trace-Id` of at most 64 letters, digits, `_` or `-`, else a new UUID). CORS exposes it to browser scripts (`exposedHeaders: ['X-Trace-Id']`), so clients can read it from error responses to correlate with server logs.

---

## Error Response Shape

```json
{
  "code": "USER_IS_NOT_AUTHORIZED",
  "message": "User is not authorized",
  "status": 401,
  "details": {}
}
```

| Field     | Description                                    |
| --------- | ---------------------------------------------- |
| `code`    | Machine-readable `ErrorCodes` enum value       |
| `message` | Human-readable description                     |
| `status`  | HTTP status code (mirrors response status)     |
| `details` | Optional structured context (varies per error) |

The trace id is not part of the body; read it from the `X-Trace-Id` header. For `DTO_VALIDATION_ERROR`, `details` maps a field name to its messages (validation stops at the first failure per field). Health routes are the exception: a failing check returns the Terminus body with status 503 instead of this shape.

### Error Codes

| Code                       | HTTP          | Description                                                                |
| -------------------------- | ------------- | -------------------------------------------------------------------------- |
| `USER_IS_NOT_AUTHORIZED`      | 401           | Missing or invalid Bearer token; unknown email on login                    |
| `PROGRAM_NOT_FOUND`           | 404           | No `Program` row for the path id                                           |
| `RESERVATION_NOT_FOUND`       | 404           | No reservation for the path id                                             |
| `INVOICE_ALREADY_RESERVED`    | 409           | Invoice already has a pending application or open reservation              |
| `IDEMPOTENCY_KEY_REUSED`      | 409           | Same idempotency key with a different program, invoice, amount, or currency |
| `HOLD_ALREADY_CLOSED`         | 409           | Reservation is already closed                                              |
| `RELEASE_PENDING`             | 409           | Another release is still pending for this reservation                      |
| `REPAYMENT_CONFLICT`          | 409           | Same repayment id with a different reservation, intent, amount, or currency |
| `DTO_VALIDATION_ERROR`        | 422           | Body, query, path or `Idempotency-Key` validation failed                   |
| `AMOUNT_NOT_POSITIVE`         | 422           | Submit amount is zero or negative                                          |
| `CURRENCY_UNSUPPORTED`        | 422           | Currency outside the closed set EUR, JPY, KWD, USD                         |
| `CURRENCY_MISMATCH`           | 422           | Release currency differs from the reservation invoice currency             |
| `RELEASE_EXCEEDS_OUTSTANDING` | 422           | Release amount above outstanding invoice (not clamped)                     |
| `PARTIAL_CANCELLATION`        | 422           | Cancellation below outstanding invoice                                     |
| `DATABASE_ERROR`              | 400, 404, 409 | Mapped Prisma error: 400 invalid value, 404 record not found, 409 conflict |
| `INTERNAL_ERROR`              | 500           | Unclassified server error, including unmapped Prisma errors                |
| `BAD_REQUEST`                 | 400           | Malformed request (e.g. bad JSON)                                          |
| `NOT_FOUND`                   | 404           | Unknown route                                                              |
| `PAYLOAD_TOO_LARGE`           | 413           | Request body too large                                                     |
| `TOO_MANY_REQUESTS`           | 429           | Throttled (keeps `Retry-After`)                                            |
| `HTTP_EXCEPTION`              | other 4xx     | Any other framework 4xx `HttpException`                                    |

Defined in `ErrorCodes` but not returned by any route today: `USER_NOT_FOUND`, `FORBIDDEN`, `REDIS_ERROR` (only logged when Redis fails to close on shutdown), and `INFRA_FAILURE` (internal `safeExec` errors). `FX_RATE_MISSING`, `FX_RATE_NOT_POSITIVE`, and `FX_RATE_UNSUPPORTED` are apply-time rejection reasons on invoice decisions, not HTTP statuses. A framework 5xx `HttpException` is hidden behind `INTERNAL_ERROR`.

---

## Rate Limiting

Global `UserThrottlerGuard` applied to all routes except the health, metrics and version routes (`@SkipThrottle()`). The bucket key is the user id from a valid Bearer token, else the client IP (`req.ip`, see `TRUST_PROXY`). State lives in Redis, with a per-instance in-memory fallback while Redis is unreachable (`ThrottlerStorage`, same rules as the Redis script). Rate limiting is off when `THROTTLE_ENABLED=false`.

Code defaults: `THROTTLE_LIMIT=60` requests per `THROTTLE_TTL=60000` ms. `.env.local` overrides them locally with `10` per `20000` ms. Per-route overrides: login 5 per minute. A throttled request returns 429 `TOO_MANY_REQUESTS`.

---

## Endpoints

---

### Auth

> Base path: `/api/v1/auth` · Login is public

---

#### `POST /api/v1/auth/login` — Issue access token

See [Authentication](#authentication).

---

### Me

> Base path: `/api/v1/me` · Auth required · Platform probe only (not a capacity endpoint)

---

#### `GET /api/v1/me` — Caller identity

Returns the user id from the verified Bearer token. Used by auth and throttling e2e tests as the protected-route proof.

**Response `200`**

```json
{
  "data": {
    "userId": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

**Errors:** `USER_IS_NOT_AUTHORIZED` 401 · `INTERNAL_ERROR` 500

---

### Programs

> Base path: `/api/v1/programs` · Auth required · Availability read and application submit

---

#### `GET /api/v1/programs/:programId/availability` — Program availability

Returns the committed PostgreSQL position for a program: currency, limit, reserved, and available. Figures are always in the program currency. Pending applications and pending releases are not included. The response has no `appliedRevision` field. There is no HTTP route that updates `limitMinor`.

`programId` is an opaque string of length 1..128 with no ASCII control character and no `/`.

**Response `200`**

```json
{
  "data": {
    "programId": "local-fixture",
    "currency": "USD",
    "limit": { "minor": 1000000000, "currency": "USD" },
    "reserved": { "minor": 0, "currency": "USD" },
    "available": { "minor": 1000000000, "currency": "USD" }
  }
}
```

**Errors:** `USER_IS_NOT_AUTHORIZED` 401 · `PROGRAM_NOT_FOUND` 404 · `DTO_VALIDATION_ERROR` 422 · `INTERNAL_ERROR` 500

---

#### `POST /api/v1/programs/:programId/reservations` — Submit application

Creates a pending application for the full invoice amount. Does not change `reserved` or `available`. Requires header `Idempotency-Key` (same length and character rules as `programId`). `userId` is taken from the Bearer token `sub`; a body property `userId` or `quote` is refused. Auth and structural failures are not stored under the key; business refusals are. A matching replay returns the original body and HTTP status.

**Request**

```json
{
  "invoiceId": "inv-1001",
  "amount": { "minor": 20000000, "currency": "EUR" }
}
```

**Response `201`**

```json
{
  "data": {
    "applicationId": "550e8400-e29b-41d4-a716-446655440000",
    "programId": "local-fixture",
    "invoiceId": "inv-1001",
    "amount": { "minor": 20000000, "currency": "EUR" },
    "status": "pending_for_approval"
  }
}
```

**Errors:** `USER_IS_NOT_AUTHORIZED` 401 · `DTO_VALIDATION_ERROR` 422 · `CURRENCY_UNSUPPORTED` 422 · `PROGRAM_NOT_FOUND` 404 · `AMOUNT_NOT_POSITIVE` 422 · `INVOICE_ALREADY_RESERVED` 409 · `IDEMPOTENCY_KEY_REUSED` 409 · `INTERNAL_ERROR` 500

---

### Applications

> Base path: `/api/v1/applications` · Auth required · Caller-scoped list only

---

#### `GET /api/v1/applications` — List applications

Returns applications where `userId` equals the token `sub`, ordered by `occurredAt` descending then application id descending. Each item includes `reservationId` (null while pending or rejected; kept after a reservation closes).

**Response `200`**

```json
{
  "data": {
    "items": [
      {
        "applicationId": "550e8400-e29b-41d4-a716-446655440000",
        "programId": "local-fixture",
        "invoiceId": "inv-1001",
        "amount": { "minor": 20000000, "currency": "EUR" },
        "status": "pending_for_approval",
        "reservationId": null
      }
    ]
  }
}
```

**Errors:** `USER_IS_NOT_AUTHORIZED` 401 · `INTERNAL_ERROR` 500

---

### Reservations (releases)

> Base path: `/api/v1/reservations` · Auth required · Release submit against an open reservation

---

#### `POST /api/v1/reservations/:reservationId/releases` — Submit release

Creates a pending release for part or all of an open reservation. Does not change `reserved`, `available`, or outstanding balances. Identified by body `repaymentId` (global, same length and character rules as `programId`). `intent` is `repayment` or `cancellation`. `userId` is taken from the Bearer token `sub`; a body property `userId` or `rate` is refused. Auth and structural failures are not stored under the repayment id; business refusals are, except `RESERVATION_NOT_FOUND`. A matching replay returns the original body and HTTP status. Any caller with a valid token may submit for any reservation id.

**Request**

```json
{
  "repaymentId": "repay-1",
  "intent": "repayment",
  "amount": { "minor": 10000000, "currency": "EUR" }
}
```

**Response `200`**

```json
{
  "data": {
    "releaseId": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "reservationId": "550e8400-e29b-41d4-a716-446655440000",
    "repaymentId": "repay-1",
    "intent": "repayment",
    "programId": "local-fixture",
    "invoiceId": "inv-1",
    "amount": { "minor": 10000000, "currency": "EUR" },
    "status": "pending_for_approval"
  }
}
```

**Errors:** `USER_IS_NOT_AUTHORIZED` 401 · `DTO_VALIDATION_ERROR` 422 · `CURRENCY_UNSUPPORTED` 422 · `RESERVATION_NOT_FOUND` 404 · `HOLD_ALREADY_CLOSED` 409 · `RELEASE_PENDING` 409 · `RELEASE_EXCEEDS_OUTSTANDING` 422 · `PARTIAL_CANCELLATION` 422 · `CURRENCY_MISMATCH` 422 · `AMOUNT_NOT_POSITIVE` 422 · `REPAYMENT_CONFLICT` 409 · `INTERNAL_ERROR` 500

---

### Health

> No global prefix · No auth · No response envelope · Not throttled

---

#### `GET /health` — Readiness Check

Checks: PostgreSQL ping + shutdown drain state.

**Response `200`**

```json
{
  "status": "ok",
  "info": { "database": { "status": "up" }, "shutdown": { "status": "up" } },
  "error": {},
  "details": { "database": { "status": "up" }, "shutdown": { "status": "up" } }
}
```

Returns `503` when any check fails (used by the ALB target group health check). During shutdown the `shutdown` check reports down from the moment shutdown starts, and the server stays up for `SHUTDOWN_DRAIN_MS` so the ALB stops routing before it closes.

---

#### `GET /health/live` — Liveness

No dependency checks. **Response `200`** — `{ "status": "ok" }`. Used by the Docker `HEALTHCHECK` and the ECS container `healthCheck` so a database outage never restarts healthy tasks; the ALB target group uses `/health`.

---

#### `GET /health/deps` — Dependency Health

Checks: PostgreSQL ping + Redis ping.

**Response `200`** — same shape as `/health`; `503` with the same body when a check is down (monitoring only, not used for routing)

---

### Metrics

> No global prefix · No auth · No response envelope · Internal only: `metricsGateMiddleware` (first middleware in `appSetup`) returns `404` for `/metrics*` and `/api/metrics*` (case-insensitive) when `X-Forwarded-For` is present, i.e. the request came through the ALB

---

#### `GET /metrics` — Prometheus Metrics

Returns default `@prometheus-io/client` metrics plus:

- `http_requests_total{method, route, status}`
- `http_errors_total{method, route, status}` (`route` is the route template, or `unmatched` when no route matched)
- `http_request_duration_seconds{method, route, status}` (histogram)
- `http_requests_in_flight` (gauge)
- `prisma_query_duration_seconds` (histogram), `prisma_queries_total`, `prisma_queries_per_request` (histogram)
- `service_health_status{service}` (gauge, 1 up / 0 down, refreshed at most every `HEALTH_CHECK_TRIGGER_MS`)
- `cache_operations_total{operation, result}`
- `db_slow_query_mean_ms{queryid}` (gauge, top 10, refreshed on scrape)

`route` is the route template, never the raw URL.

Content-Type: `text/plain; version=0.0.4` (the `@prometheus-io/client` default; not wrapped in the envelope).

---

#### `GET /metrics/database` — Database Metrics

Returns the 10 slowest statements from `pg_stat_statements` as JSON for humans (empty array when the extension is not installed).

Response: `[{ queryId, query, calls, meanMs, maxMs, totalMs }]`. Prometheus reads the same data from `db_slow_query_mean_ms{queryid}` on `/metrics`.

---

### Version

#### `GET /api/version` — App Version

> Under the global prefix, unversioned, no auth, not throttled. Wrapped in the response envelope.

**Response `200`**

```json
{ "data": { "version": "1.0.0" } }
```

The value is `APP_VERSION`, which defaults to the `version` in `package.json`.

---

## Swagger UI

Available when `NODE_ENV` is not `production` and `SWAGGER_ENABLED=true`, at the path configured by `SWAGGER_ENDPOINT` (code default `docs`; `.env.local` sets `/docs`).
Powered by Scalar (`@scalar/nestjs-api-reference`). Includes Bearer auth input for testing protected routes.

The contract is committed as `docs/openapi.json`. After any change to routes, DTOs or Swagger decorators run
`npm run openapi:export` and commit the result; `npm run openapi:check` and `test/openapi.e2e-spec.ts` fail on drift.

Capacity, reservation and release endpoints are specified in [../requirements.md](../requirements.md) and are not exposed yet.
