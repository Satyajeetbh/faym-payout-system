export class NotFoundError extends Error {
  constructor(message = 'Not Found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends Error {
  public details?: unknown;
  constructor(message = 'Validation Error', details?: unknown) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}
