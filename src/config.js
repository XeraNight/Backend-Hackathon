// Defaults match compose.yaml, so the app runs without a .env file.
export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://student:workshop-only@127.0.0.1:55432/workshop',
  mongoUri:
    process.env.MONGODB_URI ??
    'mongodb://student:workshop-only@127.0.0.1:27028/workshop?authSource=admin',
  mongoDb: process.env.MONGODB_DB ?? 'workshop',
};
