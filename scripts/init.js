// Repeatable setup: run it any number of times. Touches only trial_* objects.
import { config } from '../src/config.js';
import { createPgPool } from '../src/data/postgres.js';
import { connectMongo, LOANS, STOCK } from '../src/data/mongo.js';

const users = [
  [1, 'Alice'],
  [2, 'Bob'],
];
const items = [
  [1, 'Projector', 1], // only one unit: used for the "last unit" demo
  [2, 'Laptop', 3],
  [3, 'Camera', 2],
];

const pool = createPgPool(config.databaseUrl);
const { client, db } = await connectMongo(config.mongoUri, config.mongoDb);

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS trial_users (
      id integer PRIMARY KEY,
      display_name text NOT NULL CHECK (length(btrim(display_name)) > 0)
    );
    CREATE TABLE IF NOT EXISTS trial_items (
      id integer PRIMARY KEY,
      name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120 AND length(btrim(name)) > 0),
      total integer NOT NULL CHECK (total > 0)
    );
  `);
  for (const [id, displayName] of users) {
    await pool.query(
      `INSERT INTO trial_users (id, display_name) VALUES ($1, $2)
       ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name`,
      [id, displayName],
    );
  }
  for (const [id, name, total] of items) {
    await pool.query(
      `INSERT INTO trial_items (id, name, total) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, total = EXCLUDED.total`,
      [id, name, total],
    );
  }

  // Start every demo with no loans: clear only our own collections.
  await db.collection(LOANS).deleteMany({});
  await db.collection(STOCK).deleteMany({});
  await db.collection(LOANS).createIndex({ userId: 1, createdAt: -1 }, { name: 'userId_createdAt' });

  console.log(`PostgreSQL: ${users.length} users, ${items.length} items (trial_users, trial_items)`);
  console.log(`MongoDB: ${LOANS} and ${STOCK} cleared, index userId_createdAt ready`);
} finally {
  await pool.end();
  await client.close();
}
