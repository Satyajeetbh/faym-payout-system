# Faym.co SDE Intern Assignment - Implementation Guide

## Objective

Build a production-quality backend system that manages affiliate user payouts.

The implementation should prioritize:

- Clean Architecture
- Correct business logic
- Data consistency
- Idempotent financial operations
- Readable production-quality TypeScript
- Proper error handling
- Database transactions

---

# Tech Stack

- Node.js
- Express
- TypeScript
- PostgreSQL
- Prisma ORM
- Zod
- Jest or Vitest
- Docker (optional but preferred)

---

# Architecture

Use Layered Architecture.

```
Client
    │
    ▼
Routes
    │
    ▼
Controllers
    │
    ▼
Services
    │
    ▼
Repositories
    │
    ▼
Prisma
    │
    ▼
PostgreSQL
```

## Responsibilities

### Controllers

- Receive HTTP requests
- Validate request
- Call service
- Return response

Controllers must NOT contain business logic.

---

### Services

Contain ALL business logic.

Examples:

- Advance payout calculation
- Final payout calculation
- Withdrawal restriction
- Failed payout recovery

---

### Repositories

Repositories ONLY communicate with the database.

No calculations.
No business rules.

---

# Project Structure

```
src/

controllers/

services/

repositories/

routes/

middleware/

config/

utils/

types/

jobs/

prisma/

tests/

server.ts

app.ts
```

---

# Database Design

## User

```
id
username
withdrawableBalance
lastWithdrawalAt
createdAt
updatedAt
```

---

## Sale

```
id
userId
brand
earning
status
advancePaid
advanceAmount
reconciledAt
createdAt
updatedAt
```

Sale Status

```
PENDING

APPROVED

REJECTED
```

---

## PayoutTransaction

Acts as the financial ledger.

Every movement of money must be stored here.

```
id
userId
saleId
type
amount
status
createdAt
updatedAt
```

Transaction Types

```
ADVANCE

FINAL

ADJUSTMENT
```

Transaction Status

```
PENDING

SUCCESS

FAILED

CANCELLED
```

---

## Withdrawal

```
id
userId
amount
status
requestedAt
processedAt
failureReason
createdAt
updatedAt
```

Withdrawal Status

```
PENDING

SUCCESS

FAILED

REJECTED

CANCELLED
```

---

# Relationships

```
User

1

↓

Many Sales

1

↓

Many Withdrawals

1

↓

Many PayoutTransactions

Sale

1

↓

Many PayoutTransactions
```

---

# Important Design Decision

PayoutTransaction is the financial ledger.

User.withdrawableBalance is a cached balance.

Every balance update MUST also create a transaction record.

Balance updates and transaction creation must happen inside the same database transaction.

---

# APIs

## Create Sale

POST /sales

Creates a new sale.

Status should always default to PENDING.

---

## List Sales

GET /sales

Optional filtering by userId.

---

## Process Advance Payout

POST /advance-payouts/process

Intended for scheduled jobs.

Should:

- Find Pending sales
- Ignore already processed sales
- Pay 10%
- Create ADVANCE transaction
- Update balance
- Mark advancePaid=true

Must be idempotent.

---

## Reconcile Sale

PATCH /sales/:saleId/reconcile

Admin endpoint.

Body

```
{
    "status":"APPROVED"
}
```

or

```
{
    "status":"REJECTED"
}
```

Rules

APPROVED

Final payout

```
earning - advancePaid
```

REJECTED

Create negative adjustment

```
-advancePaid
```

---

## Withdraw

POST /withdrawals

Checks

- sufficient balance
- one withdrawal every 24 hours

If valid

- create withdrawal
- deduct balance

---

## Update Withdrawal Status

PATCH /withdrawals/:id/status

Status

SUCCESS

FAILED

REJECTED

CANCELLED

If FAILED / CANCELLED / REJECTED

Restore balance.

---

# Business Rules

## Rule 1

Every new sale starts as

```
PENDING
```

---

## Rule 2

Every pending sale is eligible for

10%

advance payout.

---

## Rule 3

Advance payout can NEVER happen twice.

Scheduler may run multiple times.

System must remain idempotent.

---

## Rule 4

Approved sale

```
remaining

=

earning

-

advance
```

Create FINAL transaction.

---

## Rule 5

Rejected sale

User already received advance.

Create

negative adjustment.

---

## Rule 6

One withdrawal

every

24 hours.

---

## Rule 7

Failed withdrawal

Restore

withdrawable balance.

---

# Database Transactions

The following operations MUST use

Prisma.$transaction()

## Advance Payout

- create transaction
- update balance
- update sale

---

## Reconciliation

- update sale
- create transaction
- update balance

---

## Withdrawal

- create withdrawal
- deduct balance

---

## Failed Withdrawal Recovery

- update withdrawal
- restore balance

---

# Validation

Use Zod.

Validate

- sale creation
- withdrawal
- reconciliation
- payout status update

Never trust request body.

---

# Error Handling

Create global error middleware.

Use consistent response format.

Example

```
{
    "success": false,
    "message": "Insufficient balance"
}
```

---

# HTTP Status Codes

201 Created

200 OK

400 Bad Request

404 Not Found

409 Conflict

429 Too Many Requests

500 Internal Server Error

---

# Repository Methods

## SaleRepository

- create
- findById
- findPendingSales
- update

---

## UserRepository

- findById
- updateBalance
- updateLastWithdrawal

---

## TransactionRepository

- create
- findBySale
- findByUser

---

## WithdrawalRepository

- create
- updateStatus
- findById
- findLatestWithdrawal

---

# Service Methods

## SaleService

- createSale
- getSales

---

## AdvancePayoutService

- processAdvancePayouts

---

## ReconciliationService

- reconcileSale

---

## WithdrawalService

- withdraw
- updateWithdrawalStatus

---

# Edge Cases

Handle all of these.

- Duplicate advance payout
- Scheduler runs twice
- Concurrent payout processing
- Sale already reconciled
- Withdrawal with insufficient balance
- Withdrawal within 24 hours
- Failed payout recovery
- Invalid sale status
- Missing user
- Negative earning
- Database transaction failure

---

# Money Handling

Never use float.

Always use Decimal.

---

# Testing

Write tests for

- Sale creation
- Advance payout
- Duplicate advance prevention
- Approved reconciliation
- Rejected reconciliation
- Withdrawal restriction
- Failed withdrawal recovery

---

# Coding Standards

- Small functions
- Single Responsibility Principle
- Dependency Injection where appropriate
- Async/Await
- Strict TypeScript
- Meaningful variable names
- No duplicated business logic
- No Prisma usage inside controllers

---

# Deliverables

- Working backend
- PostgreSQL database
- Prisma migrations
- Unit tests
- README
- API documentation
- Public GitHub repository

---

# Implementation Strategy

Build incrementally.

1. Project setup
2. Prisma schema
3. Repository layer
4. Service layer
5. Controllers
6. Routes
7. Validation
8. Tests
9. Documentation

After each phase, ensure the project compiles and tests pass before moving to the next phase.