import { MongoClient } from 'mongodb';

export const LOANS = 'trial_loans';
export const STOCK = 'trial_item_stock';

export async function connectMongo(uri, dbName) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
  await client.connect();
  return { client, db: client.db(dbName) };
}
