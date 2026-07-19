# Low-Level Design — User Payout Management System

This document is the primary LLD deliverable for the assignment. It complements
`README.md` (setup, API contracts) and `DESIGN_DECISIONS.md` (rationale, trade-offs)
with the structural and behavioral design: entity relationships, class design, and
sequence flows for every business operation.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ SALE : "earns"
    USER ||--o{ WITHDRAWAL : "requests"
    USER ||--o{ PAYOUT_TRANSACTION : "owns"
    SALE ||--o{ PAYOUT_TRANSACTION : "generates"
    WITHDRAWAL ||--o{ PAYOUT_TRANSACTION : "generates"

    USER {
        uuid id PK
        string username UK
        decimal withdrawableBalance "cached, signed"
        datetime lastWithdrawalAt
        datetime createdAt
        datetime updatedAt
    }

    SALE {
        uuid id PK
        uuid userId FK
        string brand
        decimal earning
        enum status "PENDING | APPROVED | REJECTED"
        boolean advancePaid
        decimal advanceAmount
        datetime reconciledAt
        datetime createdAt
        datetime updatedAt
    }

    WITHDRAWAL {
        uuid id PK
        uuid userId FK
        decimal amount
        enum status "PENDING|SUCCESS|FAILED|REJECTED|CANCELLED"
        datetime requestedAt
        datetime processedAt
        string failureReason
    }

    PAYOUT_TRANSACTION {
        uuid id PK
        uuid userId FK
        uuid saleId FK "nullable"
        uuid withdrawalId FK "nullable"
        enum type "ADVANCE|FINAL|ADJUSTMENT|WITHDRAWAL|WITHDRAWAL_REVERSAL"
        decimal amount "signed: +credit / -debit"
        enum status "PENDING|SUCCESS|FAILED|CANCELLED"
        string idempotencyKey UK
        json metadata
        datetime createdAt
    }
```

**Why this shape:** `PayoutTransaction` is the append-only financial ledger and the
single source of truth for money movement. `User.withdrawableBalance` is a cached
derived value, kept in sync with the ledger inside the same DB transaction on every
write — never updated independently. This is the standard wallet/ledger pattern used
by payment systems, chosen over "balance-only" storage because it gives auditability
(every rupee is traceable to a ledger row) and safe idempotent retries (via the unique
`idempotencyKey`).

---

## 2. Class Diagram

```mermaid
classDiagram
    class SaleService {
        -SaleRepository saleRepo
        +createSale(data) Sale
        +getSales(filters) Sale[]
    }

    class AdvancePayoutService {
        -SaleRepository saleRepo
        +processPendingSales(batchSize) BatchResult
        +processSale(saleId) 'processed'|'skipped'
    }

    class ReconciliationService {
        -SaleRepository saleRepo
        +reconcileSale(saleId, status) 'reconciled'|'noop'
    }

    class WithdrawalService {
        -WithdrawalRepository withdrawalRepo
        +requestWithdrawal(userId, amount) Withdrawal
        +recoverWithdrawal(withdrawalId, newStatus, reason) Withdrawal
    }

    class SaleRepository {
        +create(data) Sale
        +findById(id) Sale
        +list(filters) Sale[]
        +findPendingSales(limit) Sale[]
        +markAdvancePaid(id, amount) Sale
        +updateStatus(id, status, reconciledAt) Sale
    }

    class UserRepository {
        +create(data) User
        +findById(id) User
        +findByUsername(username) User
        +incrementWithdrawableBalance(id, amount) User
        +updateLastWithdrawalAt(id, ts) User
    }

    class WithdrawalRepository {
        +create(data) Withdrawal
        +findById(id) Withdrawal
        +listByUser(userId) Withdrawal[]
        +updateStatus(id, status, processedAt, reason) Withdrawal
    }

    class PayoutTransactionRepository {
        +createTransaction(data) PayoutTransaction
        +findById(id) PayoutTransaction
        +findByIdempotencyKey(key) PayoutTransaction
        +listByUser(userId) PayoutTransaction[]
        +listBySale(saleId) PayoutTransaction[]
        +listByWithdrawal(withdrawalId) PayoutTransaction[]
    }

    class DuplicateIdempotencyKeyError
    class NotFoundError
    class ValidationError

    AdvancePayoutService --> SaleRepository
    AdvancePayoutService --> UserRepository
    AdvancePayoutService --> PayoutTransactionRepository
    ReconciliationService --> SaleRepository
    ReconciliationService --> UserRepository
    ReconciliationService --> PayoutTransactionRepository
    WithdrawalService --> WithdrawalRepository
    WithdrawalService --> UserRepository
    WithdrawalService --> PayoutTransactionRepository
    SaleService --> SaleRepository

    AdvancePayoutService ..> DuplicateIdempotencyKeyError : catches
    ReconciliationService ..> DuplicateIdempotencyKeyError : catches
    WithdrawalService ..> DuplicateIdempotencyKeyError : catches
    AdvancePayoutService ..> NotFoundError : throws
    WithdrawalService ..> ValidationError : throws
```

**Design note:** Controllers (thin, validate-then-delegate) are omitted here for
clarity — see `README.md` for the full layer list. Every service takes its
repositories as constructor-injected dependencies (with sane defaults), which is
what makes them unit-testable with mocks, as seen in `tests/services/*.spec.ts`.

---

## 3. Sequence Diagrams

### 3.1 Advance Payout (scheduled job)

```mermaid
sequenceDiagram
    participant Job as Scheduler/API
    participant Svc as AdvancePayoutService
    participant DB as Postgres (Serializable Tx)
    participant Sale as SaleRepository
    participant User as UserRepository
    participant Ledger as PayoutTransactionRepository

    Job->>Svc: processPendingSales(batchSize)
    Svc->>Sale: findPendingSales(batchSize)
    Sale-->>Svc: [sales]
    loop each sale
        Svc->>DB: BEGIN
        Svc->>Sale: findById(saleId)  %% re-check inside tx
        alt not PENDING or advancePaid or reconciled
            Svc->>DB: ROLLBACK (skip)
        else eligible
            Svc->>Svc: advance = round(earning * 0.10)
            Svc->>Ledger: createTransaction(type=ADVANCE, key="advance:sale:{id}")
            alt idempotency key already exists
                Ledger-->>Svc: DuplicateIdempotencyKeyError
                Svc->>DB: ROLLBACK (skip — already processed)
            else new
                Svc->>User: incrementWithdrawableBalance(+advance)
                Svc->>Sale: markAdvancePaid(saleId, advance)
                Svc->>DB: COMMIT
            end
        end
    end
```

### 3.2 Reconciliation — Approved vs Rejected

```mermaid
sequenceDiagram
    participant Admin
    participant Svc as ReconciliationService
    participant DB as Postgres (Serializable Tx)
    participant Sale as SaleRepository
    participant User as UserRepository
    participant Ledger as PayoutTransactionRepository

    Admin->>Svc: reconcileSale(saleId, status)
    Svc->>DB: BEGIN
    Svc->>Sale: findById(saleId)
    alt not PENDING or already reconciled
        Svc-->>Admin: ValidationError
    else
        alt status = APPROVED
            Svc->>Svc: remaining = earning - advanceAmount
            opt remaining > 0
                Svc->>Ledger: createTransaction(type=FINAL, key="final:sale:{id}")
                Svc->>User: incrementWithdrawableBalance(+remaining)
            end
            Svc->>Sale: updateStatus(APPROVED, now)
        else status = REJECTED
            opt advanceAmount > 0
                Svc->>Ledger: createTransaction(type=ADJUSTMENT, amount=-advanceAmount, key="adjustment:sale:{id}")
                Svc->>User: incrementWithdrawableBalance(-advanceAmount)
            end
            Svc->>Sale: updateStatus(REJECTED, now)
        end
        Svc->>DB: COMMIT
        Svc-->>Admin: 'reconciled'
    end
```

### 3.3 Withdrawal Request

```mermaid
sequenceDiagram
    participant U as User
    participant Svc as WithdrawalService
    participant DB as Postgres (Serializable Tx)
    participant UserRepo as UserRepository
    participant WRepo as WithdrawalRepository
    participant Ledger as PayoutTransactionRepository

    U->>Svc: requestWithdrawal(userId, amount)
    Svc->>DB: BEGIN
    Svc->>UserRepo: findById(userId)
    alt lastWithdrawalAt within 24h
        Svc-->>U: ValidationError "one withdrawal every 24h"
    else balance < amount
        Svc-->>U: ValidationError "insufficient balance"
    else
        Svc->>WRepo: create(status=PENDING)
        Svc->>Ledger: createTransaction(type=WITHDRAWAL, amount=-amount, status=PENDING, key="withdrawal:{id}")
        Svc->>UserRepo: incrementWithdrawableBalance(-amount)
        Svc->>UserRepo: updateLastWithdrawalAt(now)
        Svc->>DB: COMMIT
        Svc-->>U: Withdrawal (PENDING)
    end
```

### 3.4 Failed Payout Recovery

```mermaid
sequenceDiagram
    participant Ops as Ops/Webhook
    participant Svc as WithdrawalService
    participant DB as Postgres (Serializable Tx)
    participant WRepo as WithdrawalRepository
    participant UserRepo as UserRepository
    participant Ledger as PayoutTransactionRepository

    Ops->>Svc: recoverWithdrawal(id, FAILED|CANCELLED|REJECTED, reason)
    Svc->>DB: BEGIN
    Svc->>WRepo: findById(id)
    alt already SUCCESS
        Svc-->>Ops: ValidationError "cannot recover successful withdrawal"
    else
        Svc->>Ledger: findByIdempotencyKey("withdrawal-reversal:{id}")
        alt reversal already applied
            Svc->>WRepo: updateStatus(newStatus)  %% status sync only
        else no reversal yet
            Svc->>Ledger: createTransaction(type=WITHDRAWAL_REVERSAL, amount=+withdrawal.amount, key="withdrawal-reversal:{id}")
            Svc->>UserRepo: incrementWithdrawableBalance(+amount)
            Svc->>WRepo: updateStatus(newStatus, now, reason)
        end
        Svc->>DB: COMMIT
        Svc-->>Ops: Withdrawal (updated)
    end
```

---

## 4. Edge Cases & Failure Scenarios

| # | Scenario | Handling |
|---|---|---|
| 1 | Advance payout job runs twice (or concurrently) for the same sale | Deterministic idempotency key `advance:sale:{id}` + DB unique constraint rejects the second insert; caught and treated as a no-op skip |
| 2 | Reconciliation attempted on a non-`PENDING` or already-reconciled sale | `ValidationError` thrown before any ledger write |
| 3 | Approved sale where advance already covers full earning (`remaining <= 0`) | No `FINAL` ledger entry created — avoids a zero/negative "final payout" row |
| 4 | Withdrawal requested with insufficient `withdrawableBalance` | Blocked before any write, inside the same transaction that read the balance (Serializable isolation prevents a concurrent request from sneaking past) |
| 5 | Withdrawal requested < 24h after `lastWithdrawalAt` | Blocked with `ValidationError` |
| 6 | Withdrawal fails/is cancelled/is rejected downstream | `recoverWithdrawal` creates a `WITHDRAWAL_REVERSAL` ledger entry and restores the balance, guarded by its own idempotency key so a retried webhook can't double-credit |
| 7 | Recovery webhook fires twice for the same failed withdrawal | Reversal idempotency key makes the second call a status-sync no-op instead of a double credit |
| 8 | Concurrent requests racing on the same user's balance | All money-moving operations run inside `Serializable` transactions with atomic `increment`/`decrement` — no read-modify-write on the balance column |
| 9 | Sale or user referenced by an operation doesn't exist | `NotFoundError` thrown, transaction rolled back |
| 10 | Rejected sale drives a user's balance negative | Allowed by design (see `DESIGN_DECISIONS.md`) — reconciliation is not blocked by balance state; a negative balance simply blocks further withdrawals until offset by future payouts |

---

## 5. Cross-References

- Database schema (Prisma) → `prisma/schema.prisma`
- Design rationale & trade-offs → `docs/DESIGN_DECISIONS.md`
- API contracts & request/response examples → `README.md`
- Test coverage → `tests/services/*.spec.ts`
