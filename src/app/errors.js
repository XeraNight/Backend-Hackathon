// Domain errors. The HTTP layer maps them to status codes.
export class AppError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(details) {
    super('VALIDATION_ERROR', 'Request is invalid', details);
  }
}

export class NotFoundError extends AppError {}

export class UnavailableError extends AppError {
  constructor(itemId) {
    super('ITEM_UNAVAILABLE', `Item ${itemId} has no available units`);
  }
}
