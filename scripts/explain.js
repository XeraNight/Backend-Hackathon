// Task 6: query plan for "loans of one user" before and after the index.
// Uses its own collection, so the 10 000 test loans never touch the app's
// availability. Same document shape and same query as the app.
import { mkdir, writeFile } from 'node:fs/promises';
import { config } from '../src/config.js';
import { connectMongo } from '../src/data/mongo.js';
import { createPgPool } from '../src/data/postgres.js';

const COLLECTION = 'trial_loans_plan';
const TOTAL = 10_000;
const pool = createPgPool(config.databaseUrl);
const { client, db } = await connectMongo(config.mongoUri, config.mongoDb);

try {
  // A real user id from PostgreSQL (run `npm run init` first).
  const { rows } = await pool.query("SELECT id FROM trial_users WHERE display_name = 'Alice'");
  if (!rows[0]) throw new Error('User Alice not found: run `npm run init` first');
  const userId = rows[0].id;

  // Deterministic data: every 1000th loan belongs to Alice (10 of 10 000),
  // the rest to ids 1000+ that stand for other users.
  const start = Date.UTC(2026, 0, 1);
  const docs = Array.from({ length: TOTAL }, (_, i) => ({
    userId: i % 1000 === 0 ? userId : 1000 + (i % 997),
    itemId: (i % 3) + 1,
    createdAt: new Date(start + i * 60_000),
  }));

  const collection = db.collection(COLLECTION);
  await collection.drop().catch(() => {});
  await collection.insertMany(docs);

  const query = () => collection.find({ userId }).sort({ createdAt: -1 });

  const summarize = (label, plan) => {
    const stats = plan.executionStats;
    const stages = [];
    for (let stage = plan.queryPlanner.winningPlan.queryPlan ?? plan.queryPlanner.winningPlan; stage; stage = stage.inputStage) {
      stages.push(stage.stage + (stage.indexName ? `(${stage.indexName})` : ''));
    }
    const summary = {
      label,
      winningPlan: stages.join(' <- '),
      nReturned: stats.nReturned,
      totalKeysExamined: stats.totalKeysExamined,
      totalDocsExamined: stats.totalDocsExamined,
      executionTimeMillis: stats.executionTimeMillis,
    };
    console.log(summary);
    return summary;
  };

  console.log('Indexes before:', (await collection.indexes()).map((index) => index.name));
  const before = await query().explain('executionStats');

  await collection.createIndex({ userId: 1, createdAt: -1 }, { name: 'userId_createdAt' });
  console.log('Indexes after:', (await collection.indexes()).map((index) => index.name));
  const after = await query().explain('executionStats');

  const stats = await db.command({ collStats: COLLECTION });
  const result = {
    query: `db.${COLLECTION}.find({ userId: ${userId} }).sort({ createdAt: -1 })`,
    documents: TOTAL,
    before: summarize('before index', before),
    after: summarize('after index', after),
    indexSizes: stats.indexSizes,
  };
  console.log('Index sizes (bytes):', stats.indexSizes);

  await mkdir('docs/plans', { recursive: true });
  await writeFile('docs/plans/before.json', JSON.stringify(before, null, 2));
  await writeFile('docs/plans/after.json', JSON.stringify(after, null, 2));
  await writeFile('docs/plans/summary.json', JSON.stringify(result, null, 2));
  console.log('Saved docs/plans/before.json, after.json, summary.json');
} finally {
  await pool.end();
  await client.close();
}
