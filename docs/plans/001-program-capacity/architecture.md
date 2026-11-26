# Program capacity architecture

Specified data flow for [specs 01–11](./specs/01-money-and-fx.md). This is the contract those files describe. The NestJS shell does not implement it yet.

A client submit becomes a pending application or pending release and an outbox letter, then an HTTP response. Capacity does not move on submit. A treasury decision message is stored first. The position changes only when an approved decision is applied.

Amounts are integer minor units. EUR and USD use exponent 2, JPY uses 0, KWD uses 3. Conversion is half-even: source minor units times the rate coefficient from `FX_RATES`, scaled by source exponent plus rate scale minus destination exponent. The completing approved release returns the remaining program balance and does not convert that last slice again. Redis is never the source of limit, reserved, or available.

The program limit is fixed after the program exists. Available is limit minus reserved. Reserved equals the sum of outstanding reservation balances. Pending applications and pending releases are not part of reserved. An availability read returns the stored columns and does not include pending work.

```mermaid
flowchart TB
  subgraph commands [Client commands]
    client["Client<br/>Bearer JWT, userId from sub"]
    shell["HTTP shell<br/>AuthGuard, ValidationPipe"]
    read["Availability or applications<br/>no capacity write"]
    command["Submit application or release<br/>pending row"]
    pending["Pending row and letter<br/>one transaction"]
    readResponse["Read response { data }"]
    submitResponse["Submit response { data }<br/>pending_for_approval"]
    sender["Outbox sender<br/>poll 1s, outside HTTP"]
    letters["capacity.letters<br/>key = program id"]

    client --> shell
    shell --> read
    shell --> command
    read --> readResponse
    command --> pending
    pending --> submitResponse
    pending --> sender
    sender --> letters
  end

  subgraph inbound [Treasury inbound]
    treasury["Treasury<br/>treasury.inbound"]
    consumer["Consumer<br/>one program in order"]
    poison["Poison<br/>ack, position unchanged"]
    store["Store<br/>inbox by message id"]
    apply["Apply decision<br/>own transaction, program lock"]
    position["Program position<br/>reserved and available"]

    treasury --> consumer
    consumer --> poison
    consumer --> store
    store --> apply
    apply --> position
  end
```

A submit response is sent after the database commit of the pending row. A read returns the committed rows and does not wait on that commit. Inbound offsets are acknowledged after the store commits. The consumer applies that stored message before it reads the next record on the partition. A restart applies inbox rows whose `appliedAt` is still null and `poison` is false, in store order per program, before it treats newer records. Apply moves capacity only for `approved` decisions that pass the available check. Apply and another capacity-changing approval on the same program do not interleave.

| Direction | Contract | What moves |
| --- | --- | --- |
| HTTP | `GET /api/v1/programs/:programId/availability` | Read of the committed program row |
| HTTP | `GET /api/v1/applications` | Read of the caller’s applications |
| HTTP | `POST /api/v1/programs/:programId/reservations` | Pending application and one letter. Position unchanged |
| HTTP | `POST /api/v1/reservations/:reservationId/releases` | Pending release and one letter. Position unchanged |
| Kafka in | `treasury.inbound`, type `invoice_decision` | Approved moves capacity or rejects for insufficient available. Rejected leaves the position unchanged |
| Kafka out | `capacity.letters`, key = program id | Application and release submits only |

Every capacity route requires a Bearer token. A missing or bad token is `USER_IS_NOT_AUTHORIZED` and writes nothing. The user id on the application and on the outbound letter is the token `sub`. Success bodies are `{ data }`. Errors are `{ code, message, status, details }` plus `X-Trace-Id`.

Shared JSON, from [01-money-and-fx.md](./specs/01-money-and-fx.md). `minor` is a JSON integer. Rates come from `FX_RATES`, not from the request.

```json
{ "minor": 20000000, "currency": "EUR" }
```

## Availability

`GET /api/v1/programs/:programId/availability`. The program id is 1..128 characters, with no ASCII control character and no `/`.

```mermaid
sequenceDiagram
  participant Client
  participant Shell
  participant Service
  participant Program

  Client->>Shell: GET availability, Bearer
  Shell->>Service: validated program id
  Service->>Program: load by primary key
  Program-->>Service: stored columns
  Service-->>Client: 200 { data } after the read
```

The service takes no row lock and writes nothing. An unknown program is `PROGRAM_NOT_FOUND`. Kafka being down does not fail the read. Pending applications and releases do not appear in this body.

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

There is no excess field, no `appliedRevision`, and no client route that creates a program.

## Applications list

`GET /api/v1/applications`. Returns only applications whose `userId` equals the token `sub`, ordered by `occurredAt` descending then application id descending. Each item includes `reservationId`, which is null while pending or rejected and kept after the reservation closes.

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

## Submit application

`POST /api/v1/programs/:programId/reservations` with header `Idempotency-Key`.

```mermaid
sequenceDiagram
  participant Client
  participant Service
  participant Outbox

  Client->>Service: full invoice amount, key
  alt same key, same body
    Service-->>Client: stored pending or stored refusal
  else success
    Service->>Outbox: letter with userId, publishedAt null
    Service-->>Client: 201 pending_for_approval after commit
  else business refusal
    Service-->>Client: stored error, no pending row
  end
```

Request:

```json
{
  "invoiceId": "inv-1001",
  "amount": { "minor": 20000000, "currency": "EUR" }
}
```

No quote and no user id on the body. The amount is the full invoice amount. A second pending or open hold for the invoice is `INVOICE_ALREADY_RESERVED`. Capacity is not checked on submit.

One success commit writes the application with status `pending_for_approval`, the `userId` from the token, one unsent `"OutboxLetter"` of kind `application`, and the idempotency success snapshot. A business refusal writes only the idempotency refusal. Auth and structural failures are not stored under the key. A replay returns the original snapshot.

Response `201`. No program amount and no available balance.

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

## Submit release

`POST /api/v1/reservations/:reservationId/releases`. The body has no quote and no user id. A rate property is `DTO_VALIDATION_ERROR`.

```mermaid
sequenceDiagram
  participant Client
  participant Service
  participant Hold

  Client->>Service: repaymentId, intent, amount
  Service->>Hold: load approved reservation
  alt pending release already exists
    Service-->>Client: RELEASE_PENDING refusal
  else success
    Service->>Hold: store pending release and letter
    Service-->>Client: 200 pending_for_approval after commit
  end
```

Request:

```json
{
  "repaymentId": "repay-1",
  "intent": "repayment",
  "amount": { "minor": 10000000, "currency": "EUR" }
}
```

`intent` is `repayment` or `cancellation`. An unknown reservation is `RESERVATION_NOT_FOUND` and stores no attempt. The same repayment id and the same body return the stored result. A different body is `REPAYMENT_CONFLICT`. An amount above outstanding is `RELEASE_EXCEEDS_OUTSTANDING` and is not clamped. A cancellation below outstanding is `PARTIAL_CANCELLATION`. A new repayment after the hold is zero is `HOLD_ALREADY_CLOSED`. A second release while one is still `pending_for_approval` is `RELEASE_PENDING`.

The success commit writes the pending release, a `RepaymentAttempt` snapshot, and one unsent letter of kind `release`. It does not change outstanding balances or the program position. A refusal writes no letter.

Response `200`:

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

## Invoice decision

Specs [06](./specs/06-inbound-inbox.md), [08](./specs/08-bulk-intake.md), and [09](./specs/09-bulk-application.md) consume `treasury.inbound` with `type: invoice_decision`. Spec [07](./specs/07-limit-updates.md) states that the limit is fixed and that no limit-update message exists.

```mermaid
sequenceDiagram
  participant Treasury
  participant Consumer
  participant Inbox
  participant Program

  Treasury->>Consumer: key = programId, type invoice_decision
  alt malformed
    Consumer->>Inbox: poison row
    Consumer->>Treasury: ack
  else new message
    Consumer->>Inbox: store by messageId
    Consumer->>Treasury: ack
    Consumer->>Program: lock, then apply
  end
```

Record on `treasury.inbound`, group `financing-program.treasury-inbound`:

```json
{
  "messageId": "msg-001",
  "programId": "prog-usd-1",
  "type": "invoice_decision",
  "invoiceId": "inv-1001",
  "decision": "approved",
  "subject": "application"
}
```

`subject` is `application` or `release`. `decision` is `approved` or `rejected`. For a release, the message also names `repaymentId`.

There is no HTTP response. A known `messageId` inserts nothing. A payload that is not JSON is stored as `{ "raw": "<utf8>" }` under a synthetic message id when the body has none. A Kafka key and a body `programId` that both exist and differ are poison and are not applied. A missing Kafka key stays applicable when the body `programId` is usable. Poison rows keep `disposition` and `appliedAt` null and are excluded from the restart sweep.

| Disposition | When | Position |
| --- | --- | --- |
| `applied` | `approved` application with sufficient available, or `approved` release that frees capacity | Reserved and available updated |
| `rejected_insufficient` | `approved` application, available insufficient | Application `rejected`, position unchanged |
| `rejected` | `decision` is `rejected`, FX failure, or zero conversion | Status `rejected` (or pending release cleared), position unchanged |
| `skipped` | Unknown program, unknown pending work, not pending, or closed reservation on release approve | Unchanged |

Conversion uses the current `FX_RATES` value for the pair. Same currency uses the invoice amount and stores no rate. A missing or invalid rate rejects the application and leaves the position unchanged. The completing approved release frees the outstanding program balance without converting that last slice again.

## Outbound letter

The letter is inserted inside the application or release submit transaction and is not published there. A refusal inserts none. Invoice decisions are never published.

```mermaid
sequenceDiagram
  participant Command
  participant Outbox
  participant Sender
  participant Treasury

  Command->>Outbox: insert, publishedAt null, same commit as the pending row
  Command-->>Command: HTTP success, broker not required
  Sender->>Outbox: poll unsent, per program in occurredAt then id order
  Sender->>Treasury: capacity.letters, key = programId
  Treasury-->>Sender: broker accepts
  Sender->>Outbox: set publishedAt
```

Kafka value. The letter id is treasury’s duplicate key. Send-state columns stay off the wire. `userId` is the token `sub`.

```json
{
  "id": "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
  "kind": "application",
  "programId": "local-fixture",
  "invoiceId": "inv-100",
  "applicationId": "550e8400-e29b-41d4-a716-446655440000",
  "causeId": "idem-reserve-1",
  "userId": "user-1",
  "invoiceAmount": { "minor": 20000000, "currency": "EUR" },
  "occurredAt": "2026-11-25T12:00:00.000Z"
}
```

The sender is an in-process poll every 1000 ms. `publishedAt` is set only after the broker accepts the record. A crash or a broker failure leaves the letter unsent and the pending row committed. The same letter id may be produced again. Operators read unsent rows from `"OutboxLetter"`. There is no admin HTTP route. A release letter carries `releaseId` and `reservationId` and omits `applicationId`.
