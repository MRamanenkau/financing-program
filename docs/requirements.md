# Program Capacity and Invoice Reservation — Requirements

**Status:** accepted context · **Not an implementation plan**

This document records the assessment domain and the decisions agreed for it. Implement capacity, reservations, Kafka, currency conversion, inbox and outbox only under a later approved plan in `docs/plans/`. Do not treat this file as permission to start that work.

## Context

A buyer has a financing program with a credit line, for example 10,000,000 USD. A supplier holds an invoice the buyer will pay later. When that invoice is approved for early payment, the program pays the supplier early and the invoice amount occupies part of the line. When the buyer repays, that room becomes free again.

This service is the live record of that occupancy. The program limit is fixed when the program is created. Clients call this service to submit applications and releases. Those submissions stay pending until treasury decides. The service sends treasury a message for every submitted application and release, and consumes one treasury decision message per invoice.

## Actors

| Actor | Responsibility |
| --- | --- |
| Client | Calls the authenticated API to submit applications, submit releases, read applications, and read availability. |
| Treasury | Approves or rejects each submitted invoice application or release. Receives outbound letters. Publishes one decision message per invoice. |
| This service | Stores the program position and pending work, enforces the capacity rules, and exchanges the Kafka messages above. |
| Operator | Runs the service locally. |

The service does not approve invoices on its own, calculate fees, or move the payment to the supplier.

## Terms

| Term | Meaning |
| --- | --- |
| Program | One credit line, in one currency. |
| Limit | The maximum outstanding amount allowed for that program. Fixed after the program exists. |
| Reserved | The sum of open holds, in the program currency. |
| Available | Limit minus reserved. |
| Invoice | The bill being paid early. It has its own currency and amount. |
| Application | A client request to reserve the full invoice amount against one program. Status is `pending_for_approval`, `approved`, or `rejected`. |
| Reservation | The open hold created when an application is approved. |
| Release | A repayment or a full cancellation that frees part or all of a hold. A release submit is also pending until treasury decides. |
| Configured FX rate | The exchange rate for a currency pair, taken from environment configuration at conversion time. |
| Inbox | The record that a treasury decision message was already stored. |
| Outbox | The letter saved with a submitted application or release, waiting to be sent to treasury. |

## Scope

In scope: programs with a fixed limit, applications, reservations, partial and full releases, availability, currency conversion from configured rates, treasury decision consumption, outbound notification, idempotency, and concurrent updates.

Out of scope: invoice approval policy, advance rates, interest, a live FX provider, program-level user permissions, limit updates from treasury, bulk reconciliation, and paying the supplier.

## Functional requirements

### Program position

- **FR-1.** The service stores, for each program, its identifier, one currency, the credit limit, the reserved total, and the available amount.
- **FR-2.** All three amounts are in the program currency and in integer minor units. USD uses 2 decimal places, JPY uses 0, KWD uses 3.
- **FR-3.** The program limit is fixed and does not change after the program exists. Available equals limit minus reserved.
- **FR-4.** A local fixture may create a program so the service can run without a live treasury. Treasury messages do not create a program and do not change its limit or currency.
- **FR-5.** The program currency never changes after the program has capacity recorded.

### Application and reservation

- **FR-6.** A client can submit an application for the full amount of an invoice against one program. The request carries the program, the invoice, the invoice amount, and the invoice currency. It does not carry an FX quote or a user id.
- **FR-7.** For simplicity, treasury can approve or reject only the full amount. There is no smaller reserved portion.
- **FR-8.** An invoice has at most one open reservation, and that reservation belongs to one program. An invoice also has at most one application that is still `pending_for_approval`.
- **FR-9.** The service converts the invoice amount into the program currency when treasury approves, using the configured exchange rate in force at that moment. It stores the invoice amount, the program-currency amount, and the rate used on that approval.
- **FR-10.** Submitting an application does not change reserved or available. An approved decision increases the program reserved total by the program-currency amount and decreases available by the same amount.
- **FR-11.** If an approved decision’s program-currency amount is greater than available, the application becomes `rejected`, nothing is reserved, and the position stays unchanged.
- **FR-12.** The service refuses a submission for an unknown program, a zero or negative amount, or a result that would round to zero program-currency minor units when currencies differ and a rate is later applied.
- **FR-13.** A missing, zero, negative, or unsupported configured FX rate fails the approval and rejects the application. The position stays unchanged.
- **FR-14.** When the invoice currency equals the program currency, no rate is required and the reserved amount is the invoice amount.
- **FR-15.** A successful submission response returns status `pending_for_approval` and does not report a new available balance. Treasury later sends a reconciliation message with `approved` or `rejected`. An authenticated client can list their own applications on `GET /api/v1/applications`.

### Release

- **FR-16.** A client can submit a release of part of an open reservation, or all of it. The request identifies the reservation and the repayment, and it carries the repaid amount in the invoice currency. The submit does not free capacity.
- **FR-17.** On approval, the service converts the repaid amount with the configured exchange rate in force at that moment. A rate stored on the reservation is not reused for a later release.
- **FR-18.** Partial releases may repeat until the outstanding balance is zero, but only after each previous release has left `pending_for_approval`.
- **FR-19.** The release that brings the outstanding invoice amount to zero frees the exact remaining program-currency balance, including any rounding leftover from earlier partial releases or a rate change.
- **FR-20.** A release larger than the outstanding invoice balance is refused. The service does not reduce it to the outstanding amount. Additionally, if there is a pending release on a reservation, other releases of that reservation are blocked.
- **FR-21.** Cancellation of an approved invoice is a full release. A partial cancellation is refused.
- **FR-22.** A release for an unknown reservation is refused.
- **FR-23.** An approved release decreases reserved and increases available by the program-currency amount freed. A rejected release leaves the position unchanged.

### Availability

- **FR-24.** A client can read the current position of a program: currency, limit, reserved, and available.
- **FR-25.** The figures are always in the program currency.
- **FR-26.** An availability read does not include pending applications or pending releases. A read after an approved decision includes that change.
- **FR-27.** Treasury decisions appear after the service has applied them. Delay while messages wait is acceptable.

### Currency

- **FR-28.** Reserving 200,000 EUR against a USD program at a configured rate of 1.08 holds 216,000 USD when that application is approved.
- **FR-29.** Repaying 100,000 EUR of that reservation, once approved, releases the program-currency amount converted at the rate then in force. Repaying the remaining 100,000 EUR frees the remaining USD hold.
- **FR-30.** A JPY invoice reserves whole yen. Conversion rounding uses half-even to the program currency’s minor unit.

### Treasury inbound

- **FR-31.** The service consumes treasury messages from Kafka.
- **FR-32.** The program limit cannot be updated. There is no limit-update message.
- **FR-33.** Each inbound message is one invoice decision for one program. It names the message id, the program, the invoice, and whether the decision is `approved` or `rejected`.
- **FR-34.** The service sends the invoice to Kafka immediately on submit. It receives from Kafka one invoice decision per message.
- **FR-35.** An inbound message for an unknown program, an unknown invoice application or release, or an application or release that is not `pending_for_approval`, is recorded and leaves the position unchanged.
- **FR-36.** Applying a decision commits in one transaction or leaves the previous position unchanged.
- **FR-37.** A redelivery of the same message id changes nothing. A decision for work that is no longer pending changes nothing.
- **FR-38.** An `approved` application decision converts the full invoice amount at the current configured rate and, when available is sufficient, creates the open reservation and updates reserved and available. When available is insufficient, the application becomes `rejected` and the position stays unchanged.
- **FR-39.** A `rejected` application decision sets the application to `rejected` and does not change the position.
- **FR-40.** An `approved` release decision frees capacity as in FR-17 through FR-23. A `rejected` release decision leaves the position unchanged and clears the pending release so another release may be submitted.
- **FR-41.** A malformed decision is set aside. Consumption of later valid messages continues.
- **FR-42.** Reserved for numbering continuity. There is no currency change of the program from inbound messages.
- **FR-43.** All messages for one program are consumed in order.
- **FR-44.** Every stored treasury message is recorded by its message id. A redelivery of that id changes nothing. The record that a decision was applied is written in the same transaction as any position change.
- **FR-45.** A malformed message is set aside and consumption of later valid messages continues.

### Treasury outbound

- **FR-46.** Every successful application submit and every successful release submit creates a letter to treasury.
- **FR-47.** The letter is saved in the same database transaction as the pending application or pending release. The later balance change on approval does not create a second letter.
- **FR-48.** A letter contains its own id, the program, the invoice, whether it is an application or a release, the invoice amount and currency, the user id from the caller’s token, and the time of the submit. It does not carry a program-currency amount or a rate, because conversion has not happened yet.
- **FR-49.** A sender publishes unsent letters to Kafka. A failure to publish leaves the letter stored. The pending row remains committed.
- **FR-50.** Publishing the same letter twice is safe. The letter id is the duplicate key for treasury.
- **FR-51.** The service does not publish limit changes or bulk reconciliations. Those messages do not exist in this domain.

### Duplicate client requests

- **FR-52.** An application request carries an idempotency key. Repeating the same key and the same body returns the original pending result and does not create another application.
- **FR-53.** Reusing a key with a different program, invoice, amount, or currency is refused, and no new pending row is stored.
- **FR-54.** A second application for an invoice that already has a pending or approved open hold is refused, even with a new key.
- **FR-55.** A release identifies the repayment. Repeating the same repayment returns the original release submit and does not create another pending release.
- **FR-56.** A new repayment id after the hold is already zero is refused.
- **FR-57.** Replaying a key whose original attempt was refused returns that refusal and still changes nothing.

### Concurrency

- **FR-58.** Two approval transactions that together would exceed available capacity cannot both succeed. One creates the hold. The other rejects the application. Concurrent submits only create pending rows and do not race on capacity.
- **FR-59.** Two release approvals that together exceed the outstanding hold cannot both succeed. Two pending releases on the same reservation cannot both exist.
- **FR-60.** Applying a treasury decision and another capacity-changing approval for the same program are done one at a time.
- **FR-61.** Two requests with the same idempotency key are applied once. The other receives the stored result.

### Authentication and local use

- **FR-62.** Every business endpoint requires a valid Bearer token. A missing or expired token is refused and changes nothing.
- **FR-63.** Any valid token may operate on any program. Permissions per program are out of scope. An applications list returns only the caller’s own applications.
- **FR-64.** The health endpoint stays callable without a token so the process can be probed. This exception is documented.
- **FR-65.** The service starts locally with its database, Kafka, a way to obtain a token, a fixture program, and configured FX rates.

## Rules that must always hold

1. Reserved equals the sum of outstanding reservation balances, in the program currency. Pending applications and pending releases are not part of reserved.
2. A committed approved decision changes the hold, the reserved total, and available by the same program-currency amount.
3. Amounts on applications and releases are greater than zero. A limit may be zero.
4. The rate recorded on an approved conversion is retained with that approval and is not rewritten. A later release reads the configured rate again and does not reuse the reservation’s stored rate.
5. The balance is read and written in PostgreSQL. A cache is not the source of those figures.
6. A Kafka offset for an inbound message is acknowledged after the database transaction that stores it commits. The program position changes only in the transaction that applies an approved decision that moves capacity.
7. Pending work does not change limit, reserved, or available.

## Non-functional requirements

### Money and correctness

- **NFR-1.** Money is stored as an integer number of minor units plus an ISO 4217 currency. Floating-point amounts are rejected.
- **NFR-2.** Rounding is half-even to the destination currency’s minor unit. The final approved release removes any residue so a completed invoice has an outstanding balance of zero.
- **NFR-3.** An application submit, release submit, or invoice decision either completes entirely or leaves the previous stored state unchanged. Conversion uses the configured rate read at approval time.
- **NFR-4.** After every commit, the invariants above are true.

### Consistency under load

- **NFR-5.** Concurrent approval updates to one program are serialized so FR-58 and FR-59 hold.
- **NFR-6.** The client that received a successful submit sees that pending application or release on its next applications read. The client sees the position change on availability only after the approved decision is applied.
- **NFR-7.** Availability is read from the committed database position.

### Messaging

- **NFR-8.** Inbound delivery is at least once. The inbox makes application exactly once per message id.
- **NFR-9.** Outbound delivery is at least once. The letter id makes treasury’s handling safe for duplicates.
- **NFR-10.** Inbound messages for one program share one ordering key, the program id.
- **NFR-11.** The outbound sender retries until the letter is published. A crash leaves the letter available for the next attempt.
- **NFR-12.** Consumer lag delays treasury decisions only. Client submits and availability reads continue on the last committed position. Pending rows remain visible on the applications list.

### Failure behavior

- **NFR-13.** If the database is unavailable, client commands fail and inbound offsets are not acknowledged.
- **NFR-14.** If Kafka is unavailable, client commands and availability reads continue. Outbox letters wait. Inbound decisions resume when Kafka returns.
- **NFR-15.** A rejected business command returns a stable error reason and does not change the position.
- **NFR-16.** A poison inbound message is retained for inspection and does not block later valid messages forever.

### Security

- **NFR-17.** Business endpoints accept only authenticated Bearer tokens.
- **NFR-18.** Tokens, credentials, and authorization headers are omitted from logs.
- **NFR-19.** Local Kafka may run without broker authentication. This is documented. Production broker authentication is outside this assessment.
- **NFR-30.** The user id stored on the application and sent to treasury on the outbound letter is taken from the Bearer token’s `sub` claim. The request body must not supply a user id.

### Operations

- **NFR-20.** A developer can start the service, PostgreSQL, and Kafka locally and complete an application submit, an applications read, an availability read, an inbound invoice decision, a release submit, and an outbound letter.
- **NFR-21.** The health endpoint reports whether the process is ready to serve.
- **NFR-22.** Logs include a request trace id and the program id for capacity changes and message handling.
- **NFR-23.** Outbox send state is queryable so an operator can see unsent letters.

### Audit and retention

- **NFR-24.** Every position change keeps the message or request id, the program-currency amount, the invoice amount and currency, the rate used at approval, and the time.
- **NFR-25.** Stored approval rates, applied message ids, and sent letter ids are retained long enough to recognize duplicates. A specific retention period is not required for the assessment.

### Performance

- **NFR-26.** No numeric latency or throughput target is set. The required behavior is a correct position for concurrent approvals of one program, with treasury decisions applied in consume order.
- **NFR-27.** Each inbound message decides one invoice. Parts, bulks, and watermarks are not used.

### Maintainability

- **NFR-28.** Assumptions that go beyond the assessment text are listed in the Decisions section below.
- **NFR-29.** Automated tests cover refusal cases before success cases, including insufficient capacity on approval, duplicate keys, duplicate Kafka delivery, a pending release that blocks another release, a partial then final repayment, a foreign-currency conversion from `FX_RATES`, and two concurrent approvals.

## Decisions

| Decision | Choice |
| --- | --- |
| Where the balance lives | PostgreSQL in this service. Kafka transports messages. Redis does not hold the balance. |
| Who calls the service | Clients use the HTTP API. Treasury uses Kafka in both directions. |
| What is sent to treasury | One letter per successful application or release submit, through an outbox, including the token user id. |
| What arrives from treasury | One invoice decision per Kafka message: `approved` or `rejected`. |
| How duplicates are stopped | Idempotency key for client commands, message id for inbound Kafka, letter id for outbound Kafka. |
| How FX works | Rates come from `FX_RATES` (`EUR/USD:1.08` pairs, comma-separated). The rate is read at approval time. Same-currency conversions do not consult it. Repayments read the rate again. |
| When capacity moves | Only when an approved decision is applied. Pending submits do not change limit, reserved, or available. |
| What a fixed limit means | The limit is set when the program is created (fixture or seed). It is never updated. |
| Who may call | Any caller with a valid Bearer token. Health is the unauthenticated exception. Applications list is scoped to the token’s user id. |
