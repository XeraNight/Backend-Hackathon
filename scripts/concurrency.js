// Sends parallel requests for the last unit of the Projector (total 1)
// through the real API. Exactly one must get 201. Needs `npm start`.
import { config } from '../src/config.js';
import { connectMongo, LOANS, STOCK } from '../src/data/mongo.js';

const ITEM_ID = 1;
const PARALLEL = Number(process.argv[2] ?? 2);
const baseUrl = process.env.API_URL ?? `http://localhost:${config.port}`;

// Free the Projector first, so the script can be repeated.
const { client, db } = await connectMongo(config.mongoUri, config.mongoDb);
await db.collection(LOANS).deleteMany({ itemId: ITEM_ID });
await db.collection(STOCK).deleteOne({ _id: ITEM_ID });
await client.close();

const responses = await Promise.all(
  Array.from({ length: PARALLEL }, (_, i) =>
    fetch(`${baseUrl}/loans`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: (i % 2) + 1, itemId: ITEM_ID }),
    }),
  ),
);

const counts = {};
for (const response of responses) counts[response.status] = (counts[response.status] ?? 0) + 1;
console.log(`${PARALLEL} parallel POST /loans for item ${ITEM_ID}:`, counts);

const items = await (await fetch(`${baseUrl}/items`)).json();
console.log('Projector after the race:', items.find((item) => item.id === ITEM_ID));

const ok = counts[201] === 1 && counts[409] === PARALLEL - 1;
console.log(ok ? 'PASS: exactly one loan was created' : 'FAIL');
process.exitCode = ok ? 0 : 1;
