# Design Decisions

## Faym.co SDE Intern Assignment

---

# Overview

This document explains the architectural decisions, database design, trade-offs, and implementation choices made while building the User Payout Management System.

The objective was not only to produce a working implementation but also to design a backend that is maintainable, scalable, and follows common backend engineering practices.

---

# Design Goals

The primary goals of this implementation are:

- Correct financial calculations
- Data consistency
- Clean architecture
- Separation of concerns
- Easy testing
- Extensibility
- Readability

Because this assignment involves handling money, correctness and consistency are prioritized over premature optimization.

---

# Why PostgreSQL?

The assignment involves financial data.

A relational database provides:

- ACID transactions
- Referential integrity
- Strong consistency
- Foreign keys
- Transaction rollback
- Mature tooling

These features make PostgreSQL a better choice than a NoSQL database for financial workflows.

---

# Why Prisma?

Prisma was chosen because it provides:

- Type-safe database access
- Automatic migrations
- Strong TypeScript integration
- Excellent developer experience
- Built-in transaction support

This reduces boilerplate while maintaining type safety.

---

# Why Layered Architecture?

The project follows:

```
Routes
↓

Controllers
↓

Services
↓

Repositories
↓

Database
```

This separates responsibilities.

### Controllers

Responsible only for:

- receiving requests
- validation
- returning responses

Controllers intentionally contain no business logic.

---

### Services

The Service Layer contains all business rules.

Examples:

- advance payout calculation
- reconciliation
- withdrawal validation
- failed payout recovery

Keeping business logic here makes it easier to test and maintain.

---

### Repositories

Repositories only communicate with PostgreSQL through Prisma.

They do not perform calculations or enforce business rules.

This keeps database access isolated from application logic.

---

# Why Four Main Entities?

The system revolves around four core concepts.

## User

Represents an affiliate.

Stores:

- profile information
- withdrawable balance
- last withdrawal timestamp

---

## Sale

Represents an affiliate sale.

A Sale moves through:

```
Pending

↓

Approved

or

Rejected
```

Each Sale tracks whether its advance payout has already been processed.

---

## Withdrawal

Represents money leaving the platform.

Withdrawals are separate from earnings because:

earning money

≠

transferring money.

This separation simplifies auditing.

---

## PayoutTransaction

This table acts as the financial ledger.

Every movement of money creates a transaction.

Examples:

```
Advance

Final payout

Adjustment

Withdrawal recovery
```

Using a ledger makes every financial operation traceable.

---

# Why Store withdrawableBalance?

There are two possible approaches.

## Option A

Calculate balance every request.

```
SUM(all transactions)
```

Advantages

- always accurate

Disadvantages

- expensive
- slower queries

---

## Option B (Chosen)

Store

```
withdrawableBalance
```

inside User.

Update it transactionally whenever money changes.

Advantages

- fast balance lookup
- simple withdrawal validation
- common production pattern

Trade-off

Balance becomes cached state.

Therefore every balance update must happen inside a database transaction together with the ledger entry.

---

# Why Keep PayoutTransaction?

Even though balance is stored,

PayoutTransaction remains the source of truth.

Benefits

- auditing
- debugging
- financial history
- future reporting
- reconciliation

This mirrors how many payment and wallet systems are implemented.

---

# Why Database Transactions?

Money operations involve multiple writes.

Example

Advance payout

```
Create transaction

↓

Update balance

↓

Mark sale as processed
```

If one step fails, partial updates would corrupt the system.

Using Prisma transactions guarantees all operations either:

complete together

or

rollback together.

---

# Why Decimal Instead of Float?

JavaScript floating point arithmetic is unsuitable for money.

Example

```
0.1 + 0.2

=

0.30000000000000004
```

Financial systems require exact precision.

Therefore Decimal is used for all monetary values.

---

# Idempotency

One of the most important requirements is:

Advance payout must happen only once.

The scheduler may run multiple times.

The implementation prevents duplicate payouts by:

- checking advancePaid
- verifying existing advance transaction
- executing inside a database transaction

This guarantees the same Sale cannot receive two advances.

---

# Why Services Instead of Fat Controllers?

Controllers become difficult to test when they contain calculations.

Instead

Controller

```
↓

Validate Request

↓

Call Service

↓

Return Response
```

Business rules remain reusable.

The same service can later be called by:

- HTTP API
- Cron Job
- Queue Worker

without duplication.

---

# Validation

Every request is validated using Zod.

Benefits

- safer APIs
- cleaner controllers
- better error messages

Validation is performed before entering the service layer.

---

# Error Handling

A global error middleware is used.

Advantages

- consistent responses
- reduced duplication
- centralized logging (future enhancement)

---

# Edge Cases Considered

The implementation handles:

- duplicate scheduler execution
- duplicate reconciliation
- insufficient balance
- withdrawal within 24 hours
- failed withdrawals
- cancelled withdrawals
- invalid status transitions
- missing users
- transaction rollback
- concurrent money updates

---

# Future Improvements

With additional time the following improvements could be implemented.

## Optimistic Locking

Prevent race conditions during concurrent updates.

---

## Idempotency Keys

Instead of relying only on advancePaid,

introduce unique idempotency keys for payout processing.

---

## Background Jobs

Move advance payout processing into scheduled workers.

Examples:

- BullMQ
- Temporal
- Cloud Scheduler

---

## Payment Gateway Integration

Integrate real banking APIs for:

- transfers
- payout callbacks
- reconciliation

---

## Audit Logs

Track every administrative action.

---

## Authentication

Introduce:

- JWT
- RBAC
- Admin permissions

Authentication was intentionally omitted because it is outside the assignment scope.

---

# Trade-offs

Several simplifications were intentionally made.

## Brand Table

The assignment only references a fixed list of brands.

Instead of introducing an unnecessary Brand table,

brand is stored as a string.

This keeps the schema simple.

---

## Cached Balance

The balance is stored for performance.

This introduces duplicated state,

but is acceptable because updates occur inside database transactions.

---

## Single Service Application

The assignment is implemented as a monolithic backend.

Microservices were intentionally avoided because they add complexity without providing meaningful benefits for the assignment.

---

# Conclusion

The implementation prioritizes:

- correctness
- maintainability
- simplicity
- financial consistency

The architecture is designed so that additional features such as authentication, scheduled workers, payment gateways, and reporting can be added without major structural changes.