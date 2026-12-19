import { config } from './config.js';
import { createLoanService } from './app/loanService.js';
import { createApp } from './http/app.js';
import { connectMongo } from './data/mongo.js';
import { createPgPool } from './data/postgres.js';
import { createItemRepository } from './data/itemRepository.js';
import { createLoanRepository } from './data/loanRepository.js';
import { createUserRepository } from './data/userRepository.js';

const pool = createPgPool(config.databaseUrl);
const { client, db } = await connectMongo(config.mongoUri, config.mongoDb);

const loanService = createLoanService({
  users: createUserRepository(pool),
  items: createItemRepository(pool),
  loans: createLoanRepository(db),
});

async function checkHealth() {
  const [postgres, mongo] = await Promise.all([
    pool.query('SELECT 1').then(() => 'up', () => 'down'),
    db.command({ ping: 1 }).then(() => 'up', () => 'down'),
  ]);
  return { postgres, mongo };
}

const server = createApp({ loanService, checkHealth }).listen(config.port, () => {
  console.log(`Listening on http://localhost:${config.port}`);
});

async function shutdown() {
  server.close();
  await Promise.allSettled([pool.end(), client.close()]);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
