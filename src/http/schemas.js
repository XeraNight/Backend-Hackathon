import { z } from 'zod';

const MAX_INT = 2_147_483_647; // PostgreSQL integer
const id = z.number().int().positive().max(MAX_INT);

// strictObject: unknown fields (id, createdAt, ...) are rejected, because
// the server sets them.
export const createLoanBody = z.strictObject({
  userId: id,
  itemId: id,
});

// Path parameters arrive as strings: only plain positive integers.
export const userIdParams = z.strictObject({
  userId: z
    .string()
    .regex(/^[1-9]\d{0,9}$/, 'must be a positive integer')
    .transform(Number)
    .pipe(id),
});
