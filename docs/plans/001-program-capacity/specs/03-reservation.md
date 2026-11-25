<!-- cspell:ignore VARCHAR SMALLINT -->
**Status:** ⏸ hold · **Version:** unscheduled · **Date:** 2026-11-25 · **Modules:** `src/api/reservations`, `src/api/applications`, `src/features/reservations`, `src/error-handler`, `database-manager`

# Specification: Application submit and list

## Intent

Define the application submit command, the pending application row, the caller’s applications list, and application idempotency. Capacity does not move here. Conversion and the open hold are specification 09 on approval. This document says when an outbox letter is written; the letter row and publisher are specification 05. Locking of approval applies is specification 10. It is not permission to build.

## Requirements covered

- **FR-6.** A client can submit an application for the full amount of an invoice against one program. The request carries the program, the invoice, the invoice amount, and the invoice currency. It does not carry an FX quote or a user id.
- **FR-7.** Treasury can approve or reject only the full amount. There is no smaller reserved portion.
- **FR-8.** An invoice has at most one open reservation, and at most one application that is still `pending_for_approval`.
- **FR-10 (submit half).** Submitting an application does not change reserved or available.
- **FR-12 (submit half).** The service refuses a submission for an unknown program or a zero or negative amount.
- **FR-15.** A successful submission returns `pending_for_approval`. `GET /api/v1/applications` returns only the caller’s applications.
- **FR-52.** An application request carries an idempotency key. Repeating the same key and the same body returns the original pending result.
- **FR-53.** Reusing a key with a different program, invoice, amount, or currency is refused.
- **FR-54.** A second application for an invoice that already has a pending or approved open hold is refused, even with a new key.
- **FR-57.** Replaying a key whose original attempt was refused returns that refusal and still changes nothing.
- **FR-61 (outcome).** Two requests with the same idempotency key are applied once. The other receives the stored result.
- **NFR-30.** The user id stored on the application is taken from the Bearer token’s `sub` claim.

## Out of scope

- Applying an approved or rejected decision (specification 09).
- Release of a hold (specification 04).
- The outbox table shape, sender, Kafka topic, consumer group, and client library (specification 05). This document inserts the letter row 05 defines.
- Fixed-limit rules beyond refusing an unknown program (specification 07).
- The lock primitive for approval applies (specification 10).
- Local stack startup and fixture loading (specification 11).
- OIDC authentication (plan 003 remains on hold).
- Invoice approval, advance rates, interest, a live FX provider, per-program permissions, and paying the supplier.
- The removed Todo API and client-log intake.
- Landing a migration file. An agent does not land migration files.

## Depends on

- The closed Decisions table in [docs/requirements.md](../../../requirements.md).
- [01-money-and-fx.md](./01-money-and-fx.md) for amount constructors, FR-14 same-currency identity later on approval, and the closed currency set.
- [02-program-position.md](./02-program-position.md) for the `Program` row, `PROGRAM_NOT_FOUND`, external-id length 1..128, and the `local-fixture` figures.
- [05-outbound-letters.md](./05-outbound-letters.md) for the `outbox_letter` row this command inserts on success.

## Model

### Application command input

| Field | Meaning |
| --- | --- |
| `programId` | Opaque external program id (path). Length 1..128 per specification 02. |
| `invoiceId` | Opaque external invoice id. Length 1..128. |
| `amount` | Full invoice amount as a movement amount in the invoice currency (specification 01). |
| `idempotencyKey` | Client duplicate key. Carried in the `Idempotency-Key` header. Length 1..128. |

No quote and no user id on the body. `userId` is taken from the verified token `sub`.

### Stored application

| Field | Meaning |
| --- | --- |
| `id` | UUID this service creates (`applicationId`). |
| `programId` | The program named in the request. |
| `invoiceId` | The invoice. |
| `userId` | Token `sub` at submit time. |
| `amount` | Invoice amount in invoice-currency minor units. |
| `invoiceCurrency` | Invoice currency. |
| `status` | `pending_for_approval`, `approved`, or `rejected`. |
| `reservationId` | Null until approved. Then the open reservation UUID. |
| `occurredAt` | Submit commit time. |

At most one row per invoice with status `pending_for_approval` or with an open reservation after approval.

### Stored reservation (created on approval in specification 09)

An open reservation is created only when an application is approved. This document does not write it. Columns used later:

| Field | Meaning |
| --- | --- |
| `id` | UUID. |
| `applicationId` | The approved application. |
| `programId` | Program. |
| `invoiceId` | Invoice. |
| `invoiceAmount` | Full invoice amount. |
| `invoiceCurrency` | Invoice currency. |
| `programAmount` | Program-currency minor units reserved. |
| `programCurrency` | Equals the program’s currency. |
| `rate` | Rate string used at approval, or null when currencies matched. |
| `outstandingInvoice` | Outstanding invoice-currency minor units. |
| `outstandingProgram` | Outstanding program-currency minor units. |
| `status` | `open` or `closed`. |

## Operations

### Submit application

Input: path `programId`, body `invoiceId` and `amount`, header `Idempotency-Key`, authenticated `userId`.

1. Require a valid Bearer token. Missing or bad token is `USER_IS_NOT_AUTHORIZED` and is not stored under the key.
2. Validate structural input. Failures are not stored under the key.
3. If the idempotency key already has a snapshot for this caller scope: return it when the body matches; refuse with `IDEMPOTENCY_KEY_REUSED` when it differs (FR-53).
4. Load the program. Unknown program is `PROGRAM_NOT_FOUND`, stored as a refusal when the key was new.
5. Refuse zero or negative amount (`AMOUNT_NOT_POSITIVE`).
6. Refuse when the invoice already has a `pending_for_approval` application or an open reservation (`INVOICE_ALREADY_RESERVED`).
7. On success, in one transaction: insert application with status `pending_for_approval` and `userId` from the token; insert outbox letter of kind `application` (specification 05); store the idempotency success snapshot. Do not change `Program.reserved` or `Program.available`.

### List applications

Input: authenticated `userId`.

- Require a valid Bearer token.
- Return applications where `userId` equals the token `sub`, newest first.
- Do not return other callers’ applications.

## Rules

- **R-1 (FR-6, FR-7).** The request is the full invoice amount. There is no portion field and no client quote.
- **R-2 (FR-10, invariant 7).** Submit does not change limit, reserved, or available.
- **R-3 (FR-15).** Success response status is `pending_for_approval`. The applications list is scoped to the token user id.
- **R-4 (FR-8, FR-54).** At most one pending application or open reservation per invoice.
- **R-5 (NFR-30).** `userId` comes from the token `sub`. A body property `userId` is `DTO_VALIDATION_ERROR`.
- **R-6 (FR-52, FR-53, FR-57, FR-61).** Idempotency stores success and remembered business refusals. Auth and DTO failures are not stored.
- **R-7 (FR-46, FR-47).** The letter is written in the same transaction as the pending application.

## Contracts

### HTTP submit

`POST /api/v1/programs/:programId/reservations`

Request:

```json
{
  "invoiceId": "inv-1001",
  "amount": { "minor": 20000000, "currency": "EUR" }
}
```

Response `201`:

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

### HTTP list

`GET /api/v1/applications`

Response `200`:

```json
{
  "data": {
    "items": [
      {
        "applicationId": "550e8400-e29b-41d4-a716-446655440000",
        "programId": "local-fixture",
        "invoiceId": "inv-1001",
        "amount": { "minor": 20000000, "currency": "EUR" },
        "status": "pending_for_approval"
      }
    ]
  }
}
```

### Error codes

| Code | HTTP | When | Position |
| --- | --- | --- | --- |
| `USER_IS_NOT_AUTHORIZED` | 401 | Missing or bad token. | Unchanged |
| `DTO_VALIDATION_ERROR` | 400 | Structural validation, including forbidden `userId` or `quote`. | Unchanged |
| `PROGRAM_NOT_FOUND` | 404 | Unknown program. | Unchanged |
| `AMOUNT_NOT_POSITIVE` | 422 | Zero or negative amount. | Unchanged |
| `INVOICE_ALREADY_RESERVED` | 409 | Pending or open hold already exists for the invoice. | Unchanged |
| `IDEMPOTENCY_KEY_REUSED` | 409 | Same key, different body. | Unchanged |

## Acceptance criteria

- **AC-1.** Success commit leaves program reserved and available unchanged.
- **AC-2.** Response status is `pending_for_approval` and has no `available` field.
- **AC-3.** List returns only the caller’s applications.
- **AC-4.** Idempotent replay returns the original pending body.
- **AC-5.** A body with `quote` or `userId` is refused by validation.
- **AC-6.** Letter insert happens in the same transaction as the application row.

## Open questions

None.

## Decisions

| Decision | Choice | Date |
| --- | --- | --- |
| Submit vs approve | Submit creates pending only. Capacity moves in specification 09. | 2026-11-25 |
| Full amount only | No portion field. | 2026-11-25 |

## Agent's calls (to check)

- **AC-2.** Idempotency key is the `Idempotency-Key` header.
- **AC-3.** Route path stays `/reservations` for submit; list is `/applications`.
