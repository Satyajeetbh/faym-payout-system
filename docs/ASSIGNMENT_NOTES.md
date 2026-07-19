# Assignment Notes for Codex

This repository is being built for the Faym.co SDE Intern assignment.

The objective is to produce a clean, production-quality backend that correctly implements the required business rules.

This is NOT intended to be a complete fintech platform.

Focus on correctness, architecture, readability, and maintainability.

---

# Primary Goal

Implement exactly what is required by the assignment.

Do not add unnecessary features.

Correct implementation is preferred over feature richness.

---

# Scope

Implement only:

- Sale Management
- Advance Payout Processing
- Sale Reconciliation
- Withdrawal Processing
- Failed Withdrawal Recovery
- REST APIs
- Database
- Unit Tests
- Documentation

---

# DO NOT IMPLEMENT

Do NOT implement authentication.

Do NOT implement authorization.

Do NOT build a frontend.

Do NOT create an admin dashboard.

Do NOT integrate payment gateways.

Do NOT integrate email services.

Do NOT integrate SMS services.

Do NOT implement notifications.

Do NOT implement background queues such as BullMQ.

Do NOT use Kafka.

Do NOT use RabbitMQ.

Do NOT use Redis unless absolutely required (it is not).

Do NOT build microservices.

Do NOT use GraphQL.

Do NOT add WebSockets.

Do NOT implement caching.

Do NOT implement file uploads.

Do NOT implement analytics.

Do NOT implement logging frameworks unless necessary.

Do NOT over-engineer.

---

# Preferred Tech Stack

Node.js

Express

TypeScript

PostgreSQL

Prisma

Zod

Jest (or Vitest)

Docker Compose (optional)

---

# Architecture Rules

Use Layered Architecture.

Controllers

↓

Services

↓

Repositories

↓

Prisma

↓

PostgreSQL

Business logic belongs ONLY inside Services.

Repositories should only communicate with the database.

Controllers should remain thin.

---

# Financial Rules

Money operations must always be atomic.

Use Prisma transactions.

Never update balances outside a transaction.

Every money movement must create a PayoutTransaction record.

withdrawableBalance is a cached balance.

PayoutTransaction is the financial ledger.

---

# Money Handling

Never use JavaScript floating-point numbers.

Use Decimal.

Always preserve financial precision.

---

# Code Style

Use strict TypeScript.

Use async/await.

Use meaningful names.

Keep methods small.

Prefer composition over duplication.

Avoid deeply nested code.

Keep controllers under ~30 lines where practical.

---

# Validation

Validate every incoming request.

Use Zod.

Never trust request bodies.

---

# Error Handling

Implement a global error middleware.

Return consistent JSON responses.

Example

Success

```json
{
  "success": true,
  "data": {}
}
```

Failure

```json
{
  "success": false,
  "message": "Insufficient balance"
}
```

---

# API Design

Use REST.

Use proper HTTP status codes.

Return meaningful error messages.

Avoid exposing internal implementation details.

---

# Database

Use PostgreSQL.

Use UUID primary keys.

Use indexes where appropriate.

Use Prisma migrations.

---

# Business Logic Requirements

Every sale starts as PENDING.

Every pending sale receives exactly one advance payout equal to 10%.

Advance payout must be idempotent.

Approved sale

remaining payout

=

earning

-

advance already paid.

Rejected sale

creates a negative adjustment

equal to

the advance amount.

One withdrawal allowed every 24 hours.

Failed or cancelled withdrawals must restore the user's withdrawable balance.

---

# Edge Cases

Handle all of the following.

Duplicate advance processing.

Scheduler runs multiple times.

Concurrent payout execution.

Concurrent withdrawals.

Already reconciled sales.

Invalid sale status.

Insufficient balance.

Negative earnings.

Unknown users.

Database failures.

---

# Performance Expectations

This assignment is small.

Prioritize:

Correctness

Readability

Maintainability

Do not optimize prematurely.

---

# Testing

Write unit tests for business logic.

Focus on:

Advance payout.

Duplicate prevention.

Approved reconciliation.

Rejected reconciliation.

Withdrawal restriction.

Failed payout recovery.

---

# Documentation

Include:

README.md

Architecture

Database schema

API documentation

Design decisions

Trade-offs

Setup instructions

Example API requests

---

# Git

Make small logical commits.

Examples:

Initial project setup

Prisma schema

Repository layer

Service layer

Controllers

Tests

Documentation

---

# Definition of Done

The submission is complete when:

✓ Project compiles

✓ Database migrations run successfully

✓ APIs work

✓ Business rules are implemented

✓ Tests pass

✓ README is complete

✓ Repository is clean and easy to understand

---

# Guiding Principle

When in doubt:

Choose the simpler solution that correctly satisfies the assignment requirements.

Avoid adding features that were not requested.