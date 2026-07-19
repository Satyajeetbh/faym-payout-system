# Faym.co SDE Intern Assignment - Review Checklist

This checklist is the final verification before submission.

The project should satisfy every item below.

---

# 1. Project Structure

- [ ] Express + TypeScript project
- [ ] Prisma configured
- [ ] PostgreSQL configured
- [ ] Environment variables configured
- [ ] Clean folder structure
- [ ] No unnecessary files

Expected structure

```
src/
    controllers/
    services/
    repositories/
    routes/
    middleware/
    config/
    prisma/
    utils/
    types/
    tests/

app.ts
server.ts
```

---

# 2. Database

## Models

- [ ] User
- [ ] Sale
- [ ] Withdrawal
- [ ] PayoutTransaction

---

## Relationships

- [ ] User → Sales
- [ ] User → Withdrawals
- [ ] User → Transactions
- [ ] Sale → Transactions

---

## Schema

- [ ] UUID primary keys
- [ ] Decimal used for money
- [ ] Proper foreign keys
- [ ] Prisma migrations generated
- [ ] Indexes added

---

# 3. Architecture

Controllers

- [ ] Thin controllers
- [ ] No business logic
- [ ] No Prisma calls

Services

- [ ] Business logic only
- [ ] Small methods
- [ ] Reusable methods

Repositories

- [ ] Database access only
- [ ] No calculations

---

# 4. APIs

## Sales

- [ ] POST /sales
- [ ] GET /sales

---

## Advance Payout

- [ ] POST /advance-payouts/process

---

## Reconciliation

- [ ] PATCH /sales/:id/reconcile

---

## Withdrawals

- [ ] POST /withdrawals
- [ ] PATCH /withdrawals/:id/status

---

# 5. Business Rules

## Sale

- [ ] Every sale starts as PENDING

---

## Advance Payout

- [ ] Exactly 10%

- [ ] Only Pending sales

- [ ] Never paid twice

- [ ] Idempotent

---

## Reconciliation

Approved

- [ ] Remaining payout = earning - advance

Rejected

- [ ] Negative adjustment created

---

## Withdrawals

- [ ] Sufficient balance required

- [ ] Only one withdrawal every 24 hours

---

## Failed Withdrawal

FAILED

REJECTED

CANCELLED

- [ ] Restore withdrawable balance

---

# 6. Transactions

The following must use Prisma transactions.

- [ ] Advance payout

- [ ] Reconciliation

- [ ] Withdrawal

- [ ] Failed withdrawal recovery

Verify rollback works correctly.

---

# 7. Validation

- [ ] Zod used

Validate

- [ ] Sale creation
- [ ] Reconciliation
- [ ] Withdrawal
- [ ] Withdrawal status update

---

# 8. Error Handling

- [ ] Global error middleware

Consistent responses

```
{
  "success": false,
  "message": ""
}
```

Proper HTTP status codes

- [ ] 200
- [ ] 201
- [ ] 400
- [ ] 404
- [ ] 409
- [ ] 429
- [ ] 500

---

# 9. Edge Cases

- [ ] Duplicate advance processing

- [ ] Scheduler runs multiple times

- [ ] Concurrent advance requests

- [ ] Concurrent withdrawals

- [ ] Already reconciled sale

- [ ] Invalid status

- [ ] Unknown user

- [ ] Negative earning

- [ ] Insufficient balance

- [ ] Database failure rollback

---

# 10. Money Handling

- [ ] Decimal used

- [ ] No floating point arithmetic

- [ ] Every balance update creates a ledger entry

- [ ] Ledger remains source of truth

---

# 11. Tests

## Sale

- [ ] Sale creation

---

## Advance

- [ ] Advance calculation

- [ ] Duplicate prevention

---

## Reconciliation

- [ ] Approved payout

- [ ] Rejected adjustment

---

## Withdrawal

- [ ] Successful withdrawal

- [ ] Insufficient balance

- [ ] 24-hour restriction

---

## Recovery

- [ ] Failed withdrawal restores balance

---

# 12. Documentation

README contains

- [ ] Project overview

- [ ] Setup instructions

- [ ] Environment variables

- [ ] Running migrations

- [ ] Running tests

- [ ] API documentation

- [ ] Database schema

- [ ] Architecture

- [ ] Design decisions

- [ ] Trade-offs

---

# 13. Code Quality

- [ ] Strict TypeScript

- [ ] Async/await

- [ ] Meaningful names

- [ ] No duplicated logic

- [ ] No magic numbers

- [ ] Consistent formatting

- [ ] Small functions

- [ ] SOLID principles followed where appropriate

---

# 14. Final Verification

Run these commands successfully.

```
npm install
```

```
npx prisma migrate dev
```

```
npm run build
```

```
npm test
```

```
npm start
```

Verify APIs manually using Postman or Bruno.

---

# 15. GitHub Repository

- [ ] Public repository

- [ ] Clean commit history

- [ ] README displayed correctly

- [ ] No node_modules committed

- [ ] .env not committed

- [ ] .gitignore configured

---

# 16. Assignment Deliverables

The repository contains

- [ ] Source code

- [ ] LLD

- [ ] Database schema

- [ ] API design

- [ ] Business logic implementation

- [ ] Edge case handling

- [ ] Tests

- [ ] README

---

# Final Acceptance

Before submitting, every statement below should be true.

- [ ] The project builds successfully.
- [ ] All business rules from the assignment are implemented.
- [ ] Money operations are transactional.
- [ ] No duplicate advance payouts are possible.
- [ ] Failed withdrawals restore balances correctly.
- [ ] The code is clean, modular, and maintainable.
- [ ] The repository is ready for a hiring manager to review.