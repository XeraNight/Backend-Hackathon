import { AppError, NotFoundError, UnavailableError, ValidationError } from '../app/errors.js';

function statusFor(error) {
  if (error instanceof ValidationError) return 400;
  if (error instanceof NotFoundError) return 404;
  if (error instanceof UnavailableError) return 409;
  return 500;
}

// Every error has the same shape: { error: { code, message, details? } }.
export function errorHandler(error, req, res, next) {
  if (error instanceof AppError) {
    const { code, message, details } = error;
    return res.status(statusFor(error)).json({ error: { code, message, details } });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Body is not valid JSON' } });
  }
  console.error(error);
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' } });
}
