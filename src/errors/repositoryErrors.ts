export class DuplicateIdempotencyKeyError extends Error {
  constructor(message = 'Duplicate idempotency key') {
    super(message);
    this.name = 'DuplicateIdempotencyKeyError';
  }
}
