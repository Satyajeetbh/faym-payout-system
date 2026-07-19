# Faym Payout System

## Project Overview

This repository is a backend service that manages affiliate sales and payouts for the Faym technical assignment. It implements a small, production-oriented architecture focused on correctness for money operations: advance payouts, sale reconciliation, withdrawals, and failed payout recovery.

Key goals

- Correct financial calculations and ledger invariants
- Data consistency and atomic money operations
- Clear separation of concerns (Controllers → Services → Repositories → Prisma → PostgreSQL)
- Idempotent and concurrent-safe workflows
- Strict TypeScript and test coverage for service logic

---

## Recent additions

- Users API: `POST /api/users` and `GET /api/users/:id` were added. Use these to create and fetch users (thin controller, Zod validation, calls UserRepository).
- Seed script: `prisma/seed.ts` seeds the assignment example (user `john_doe` and three pending sales). It is idempotent and can be run with `npx prisma db seed`.

How to run these new pieces

1. Seed the example data (idempotent):

```bash
npx prisma db seed
```

The script prints the created user's id (or the existing user's id) to the console.

2. Users API

- Create user:
  POST http://localhost:3000/api/users
  Body: { "username": "john_doe" }

- Get user:
  GET http://localhost:3000/api/users/:id

(These follow the same controller pattern as other endpoints and return `{ success: true, data: ... }`.)

---

## Architecture

High-level layers:

- Controllers: HTTP layer that validates requests and calls services. No business logic.
- Services: Contain all business logic and orchestration. They run transactional flows and call repositories only.
- Repositories: Database access layer using Prisma Client. Contain only CRUD and small database primitives (atomic increments, nested create helpers). No business logic.
- Prisma: Type-safe ORM used to generate SQL and the client. Prisma schema and migrations live under `prisma/`.
- PostgreSQL: The persistent datastore. The PayoutTransaction table acts as the financial ledger.

Why this separation?

- Testability: Business rules live in services that are easily unit-testable by mocking repositories.
- Safety: Repositories give small atomic primitives and the service composes them inside transactions.
- Auditability: Every balance change is recorded in `PayoutTransaction` ledger.

---

## Folder Structure

```
src/
  controllers/        # Express controllers (thin)
  services/           # Business logic and transactional flows
  repositories/       # Prisma data access layer
  prisma/              # Prisma schema and migrations
  config/
  middleware/
  routes/
  errors/             # Domain error classes
  app.ts
  server.ts

prisma/
tests/                # Unit tests (Vitest)
README.md
package.json
docker-compose.yml
.env.example
```

---

## Database Schema

Models (high level)

- User
  - id: UUID
  - username: string (unique)
  - withdrawableBalance: Decimal(18,2) — cached balance
  - lastWithdrawalAt: DateTime?

- Sale
  - id: UUID
  - userId: UUID (FK → User)
  - brand: string
  - earning: Decimal(18,2)
  - status: enum { PENDING, APPROVED, REJECTED }
  - advancePaid: boolean
  - advanceAmount: Decimal(18,2)
  - reconciledAt: DateTime?

- Withdrawal
  - id: UUID
  - userId: UUID (FK → User)
  - amount: Decimal(18,2)
  - status: enum { PENDING, SUCCESS, FAILED, REJECTED, CANCELLED }
  - requestedAt, processedAt, failureReason

- PayoutTransaction (Ledger)
  - id: UUID
  - userId: UUID (FK)
  - saleId: UUID? (FK)
  - withdrawalId: UUID? (FK)
  - type: enum { ADVANCE, FINAL, ADJUSTMENT, WITHDRAWAL, WITHDRAWAL_REVERSAL }
  - amount: Decimal(18,2) (SIGNED: positive = credit, negative = debit)
  - status: enum { PENDING, SUCCESS, FAILED, CANCELLED }
  - idempotencyKey: string? (unique)
  - metadata: JSONB?

Indexes & constraints

- UUID primary keys for stability and index performance
- Unique index on `User.username`
- Indexes: `Sale(userId, status)`, `Withdrawal(requestedAt)`, `PayoutTransaction(userId, createdAt)`, etc.
- Unique `PayoutTransaction.idempotencyKey` for idempotent writes

---

## Business Rules

### Advance payout

- Every `PENDING` sale is eligible for an advance payout equal to 10% of its `earning`.
- The advance payout process is idempotent: repeated runs or concurrent runs must not create duplicate advances.
- When an advance is paid:
  - A ledger entry of type `ADVANCE` is created with a deterministic idempotency key `advance:sale:{saleId}`.
  - The user's `withdrawableBalance` is atomically incremented by the advance amount.
  - The sale is marked `advancePaid = true` and `advanceAmount` is stored.
- Rounding: per-sale advance is calculated using Decimal and rounded to 2 decimals (half-up).

### Reconciliation

- Admin reconciles a `PENDING` sale to `APPROVED` or `REJECTED`.

If `APPROVED`:
- remaining payout = `earning - advanceAmount`.
- If remaining > 0: create `FINAL` transaction (idempotency `final:sale:{saleId}`) and credit user.
- Set `sale.status = APPROVED` and `sale.reconciledAt = now`.

If `REJECTED`:
- Create an `ADJUSTMENT` ledger entry with amount equal to `-advanceAmount` (negative) using idempotency `adjustment:sale:{saleId}`.
- Atomically decrement user's balance by the advance amount (allow negative balances; do NOT block reconciliation).
- Set `sale.status = REJECTED` and `sale.reconciledAt = now`.

### Withdrawals

- User can request a withdrawal if they have sufficient `withdrawableBalance` and have not requested a withdrawal in the last 24 hours (`lastWithdrawalAt`).
- On request (in a Serializable transaction):
  - Create `Withdrawal` (status=PENDING)
  - Create ledger `WITHDRAWAL` transaction with negative amount and idempotency `withdrawal:{withdrawalId}` (status=PENDING)
  - Atomically decrement user's `withdrawableBalance` using atomic increment with negative value
  - Update `lastWithdrawalAt`

### Recovery (Failed/Cancelled/Rejected withdrawals)

- If a withdrawal ends with status FAILED/CANCELLED/REJECTED, create `WITHDRAWAL_REVERSAL` ledger entry (idempotency `withdrawal-reversal:{withdrawalId}`), atomically restore balance, and update withdrawal status.
- Reversals are idempotent via idempotency key and serializable transactions.

---

## API Endpoints

All endpoints are under `/api`.

### Sales

- POST /api/sales
  - Create a sale
  - Request:
    ```json
    { "userId": "<uuid>", "brand": "brand_1", "earning": "40.00" }
    ```
  - Response 201:
    ```json
    { "success": true, "data": { "id": "<saleId>", "userId": "...", "brand": "brand_1", "earning": "40.00", "status": "PENDING" } }
    ```

- GET /api/sales?userId=<uuid>&skip=0&take=20
  - List sales
  - Response 200:
    ```json
    { "success": true, "data": [{...}, ...] }
    ```

- GET /api/sales/:id
  - Get a single sale

### Advance payout

- POST /api/advance-payout/process
  - Body: { "batchSize": 100 } optional
  - Triggers the advance payout process (intended for scheduled jobs)
  - Response 200:
    ```json
    { "success": true, "data": { "processed": 10, "skipped": 2, "errors": [] } }
    ```

### Reconciliation (admin)

- PATCH /api/reconciliation/:saleId
  - Body:
    ```json
    { "status": "APPROVED" }
    ```
  - Response 200:
    ```json
    { "success": true, "data": { "result": "reconciled" } }
    ```

### Withdrawals

- POST /api/withdrawals
  - Request:
    ```json
    { "userId": "<uuid>", "amount": "50.00" }
    ```
  - Response 201 (PENDING):
    ```json
    { "success": true, "data": { "id": "<withdrawalId>", "status": "PENDING" } }
    ```

- POST /api/withdrawals/:id/recover
  - Body:
    ```json
    { "status": "FAILED", "failureReason": "bank rejected" }
    ```
  - Response 200:
    ```json
    { "success": true, "data": { "id": "<withdrawalId>", "status": "FAILED" } }
    ```

---

## Running Locally

Prerequisites

- Docker & Docker Compose
- Node.js (>= 18)
- npm

1. Copy `.env.example` to `.env` and edit if necessary.

2. Start Postgres via Docker Compose (project root):

```bash
docker compose up -d
# Check logs
docker logs faym-postgres --since 1m
```

3. Install dependencies and generate Prisma client

```bash
npm install
npx prisma generate
```

4. Apply database migrations

```bash
npx prisma migrate dev --name init
```

5. Build and run the server

```bash
npm run build
npm start
# or for development
npm run dev
```

---

## Environment variables

- `DATABASE_URL` — example:
  `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/payout_db?schema=public"`
- `PORT` — server port (defaults to 3000)

---

## Testing

Unit tests use Vitest and mock repositories. Run:

```bash
npm run test:run
npm run test:coverage
```

Tests cover service-layer rules for advances, reconciliation, withdrawals, and idempotency.

---

## Design Decisions

### Repository pattern

- Repositories encapsulate Prisma access only. They offer small primitives (create, find, list, update, atomic increment) and can accept a transaction-scoped Prisma client. This keeps DB code isolated and services focused on business logic.

### Transaction management

- Services orchestrate multi-step operations inside `runInTransaction(...)` which provides transaction-bound repository instances and allows choosing transaction isolation.

### Idempotency

- All monetary operations that must be idempotent use deterministic `idempotencyKey` strings and a unique DB index on `PayoutTransaction.idempotencyKey`. The repository translates unique constraint errors into `DuplicateIdempotencyKeyError` for services to handle gracefully.

### Atomic balance updates

- We store a cached `User.withdrawableBalance` (Decimal(18,2)) for performance and use Prisma atomic `{ increment: value }` updates to avoid read-modify-write races.

### Serializable isolation

- Critical financial operations (advance payout, reconciliation, withdrawal request, recovery) run with `Serializable` isolation to minimize concurrency anomalies.

### Decimal money

- All monetary math uses `Decimal`/`decimal.js` and DB columns use `DECIMAL(18,2)` to ensure exact two-decimal currency representation.

---

## Trade-offs

- Cached balance (`withdrawableBalance`) improves performance but requires strict transactional discipline to keep ledger and cache consistent. We enforce this by always writing ledger entries and balance updates inside the same transaction.
- Using Serializable isolation ensures correctness at the cost of potential transaction retries and reduced throughput under heavy concurrency. For this assignment correctness is prioritized.
- We opted for a unique `idempotencyKey` rather than a `@@unique([saleId, type])` composite constraint to allow greater flexibility in ledger entries while retaining idempotency defense-in-depth.

---

## Future Improvements

- Add authentication/authorization for admin endpoints.
- Integrate a real payout processor and handle asynchronous webhook callbacks to confirm withdrawals.
- Add Prometheus metrics and structured logging for production observability.
- Add integration tests that run migrations against a throwaway Postgres instance.
- Add pagination and filtering helpers for listing endpoints.
- Harden error handling and add retry/backoff patterns for transient DB errors.

---

## Mermaid diagrams

Advance payout flow:

```mermaid
sequenceDiagram
  participant Scheduler
  participant Service as AdvanceService
  participant RepoSale as SaleRepo
  participant RepoPayout as PayoutRepo
  participant RepoUser as UserRepo

  Scheduler->>Service: trigger processPendingSales()
  Service->>RepoSale: findPendingSales()
  loop per sale
    Service->>RepoSale: findById(saleId) (FOR UPDATE via tx)
    alt eligible
      Service->>RepoPayout: createTransaction(idempotencyKey=advance:sale:{saleId})
      RepoPayout-->>Service: created
      Service->>RepoUser: incrementWithdrawableBalance(userId, amount)
      Service->>RepoSale: markAdvancePaid(saleId, amount)
    else skip
      note right of Service: already processed or invalid
    end
  end
```

Reconciliation flow:

```mermaid
sequenceDiagram
  participant Admin
  participant Service as ReconciliationService
  participant RepoSale as SaleRepo
  participant RepoPayout as PayoutRepo
  participant RepoUser as UserRepo

  Admin->>Service: reconcileSale(saleId, APPROVED/REJECTED)
  Service->>RepoSale: findById(saleId) (FOR UPDATE via tx)
  alt APPROVED
    Service->>RepoPayout: createTransaction(type=FINAL, idempotencyKey=final:sale:{saleId})
    Service->>RepoUser: incrementWithdrawableBalance(userId, remaining)
    Service->>RepoSale: updateStatus(APPROVED, reconciledAt=now)
  else REJECTED
    Service->>RepoPayout: createTransaction(type=ADJUSTMENT, idempotencyKey=adjustment:sale:{saleId})
    Service->>RepoUser: incrementWithdrawableBalance(userId, -advanceAmount)
    Service->>RepoSale: updateStatus(REJECTED, reconciledAt=now)
  end
```

Withdrawal flow:

```mermaid
sequenceDiagram
  participant User
  participant Service as WithdrawalService
  participant RepoUser as UserRepo
  participant RepoWithdrawal as WithdrawalRepo
  participant RepoPayout as PayoutRepo

  User->>Service: requestWithdrawal(userId, amount)
  Service->>RepoUser: findById(userId) (FOR UPDATE via tx)
  Service->>RepoUser: check lastWithdrawalAt & balance
  Service->>RepoWithdrawal: create( status=PENDING )
  Service->>RepoPayout: createTransaction(type=WITHDRAWAL, idempotencyKey=withdrawal:{withdrawalId})
  Service->>RepoUser: incrementWithdrawableBalance(userId, -amount)
  Service->>RepoUser: updateLastWithdrawalAt(userId, now)
  Service-->>User: return Withdrawal (PENDING)

  alt payout failed
    Service->>RepoPayout: createTransaction(type=WITHDRAWAL_REVERSAL, idempotencyKey=withdrawal-reversal:{withdrawalId})
    Service->>RepoUser: incrementWithdrawableBalance(userId, amount)
    Service->>RepoWithdrawal: updateStatus(FAILED)
  end
```

---

If anything in this README should be expanded (example requests, more diagrams, runbook steps for DB recovery), tell me which section and I will extend it. 


---

© Faym Payout System — Implementation by the coding agent
