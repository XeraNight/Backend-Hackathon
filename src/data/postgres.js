import pg from 'pg';

export function createPgPool(connectionString) {
  return new pg.Pool({ connectionString, max: 10 });
}
