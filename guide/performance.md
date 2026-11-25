# Performance

<p align="center">
  <img alt="Performance" src="assets/performance.jpg" width="611px" height="329px">
</p>

Performance optimization is a complex topic and heavily depends on the specific project and workload.

However, there are several general principles that apply to most backend systems.

## Avoid Returning Unnecessary Data

Do not return large payloads if they are not required.

This improves:

- API performance
- bandwidth usage
- security (less data exposure)

## Use Pagination for Collections

Endpoints that return collections should always support pagination.

This prevents:

- large database queries
- excessive memory usage
- slow responses

Pagination also makes APIs easier to consume.

### Pagination semantics

List endpoints that need paging should accept `limit` (typical default 10, min 1, max 100) and `offset` (default 0).
`offset` is the number of rows to skip, so `offset=0` is the first row and the next page of `limit=10` starts at
`offset=10`. The response `meta` should echo `limit`, `offset` and `total`. Prefer a stable order that ends with a
unique tiebreaker such as `id ASC`: without it PostgreSQL may return ties in a different order on each query, so offset
pages could repeat or skip rows. Bound free-text search and string fields so a single query cannot grow without limit.

The shell has no list endpoint today. Capacity APIs in [docs/requirements.md](../docs/requirements.md) expose
program availability and reservation commands, not a paginated todo-style list.

### Offset vs cursor pagination

Offset pagination with `count(*)` is fine while lists stay small and clients need a total and page jumps. The cost
grows with the offset (the database still walks the skipped rows) and `count(*)` scans every matching row.

Switch to cursor (keyset) pagination when a list can grow to hundreds of thousands of rows, when deep pages are
requested, or when the list is an infinite feed that does not need a total. A cursor query filters on the last seen
sort key instead of skipping rows. Cursor pagination is listed as out of scope in the README.

## Use Database Indexes (When Needed)

Indexes can significantly improve database performance for frequently queried fields.

However, they should be used carefully.

Too many indexes can negatively affect:

- write performance
- storage usage

Indexes should be introduced only when necessary. The shell currently indexes `User.email` (unique) and `User.createdAt`.
Capacity tables from [docs/requirements.md](../docs/requirements.md) will need indexes that match reservation lookups
and program concurrency; add them with the approved schema plan, not ahead of it.

## Connection Pool and Timeouts

`PrismaService` passes the pool settings to the `pg` pool behind `@prisma/adapter-pg`:

| Variable                        | Default | Meaning                                                             |
| ------------------------------- | ------- | ------------------------------------------------------------------- |
| `DATABASE_POOL_MAX`             | `10`    | Maximum connections per application instance                        |
| `DATABASE_CONNECT_TIMEOUT_MS`   | `5000`  | How long a request waits to obtain a connection                     |
| `DATABASE_STATEMENT_TIMEOUT_MS` | `5000`  | Postgres `statement_timeout`: a slow query is cancelled server-side |

Idle connections are closed after 30 seconds. Size the pool so that `instances x DATABASE_POOL_MAX` stays below the
database `max_connections`. When the number of instances grows (autoscaling, many short-lived tasks), put a connection
pooler in front of Postgres: PgBouncer in transaction mode, or RDS Proxy on AWS, and keep the application pool small.

## Response Compression

In some cases it may be beneficial to compress responses using gzip.

Example configuration:

```typescript
app.use(compression({ threshold: 1024 }));
```

In this example compression is applied only to responses larger than 1 KB.

Compression can reduce network traffic, but it should be used only when it provides real benefits.

## Cache Invalidation Without KEYS

Never use the Redis `KEYS` command in production code: it scans the whole keyspace in a single blocking call and stalls all other clients. Pattern deletion uses `SCAN` with `COUNT 100` and `UNLINK` (non-blocking delete) in batches. Track cache effectiveness with the `cache_operations_total` metric and the "Cache hit ratio" dashboard panel.
