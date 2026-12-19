import { LOANS, STOCK } from './mongo.js';

const DUPLICATE_KEY = 11000;

function toLoan(doc) {
  return { id: doc._id.toHexString(), userId: doc.userId, itemId: doc.itemId, createdAt: doc.createdAt };
}

export function createLoanRepository(db) {
  const loans = db.collection(LOANS);
  const stock = db.collection(STOCK);

  return {
    // One atomic update on one document: the filter matches only while
    // active < total. When the item is full, the upsert tries to insert a
    // second document with the same _id and fails with a duplicate key,
    // so two parallel requests can never both take the last unit.
    async reserveUnit(itemId, total) {
      try {
        await stock.updateOne(
          { _id: itemId, active: { $lt: total } },
          { $inc: { active: 1 } },
          { upsert: true },
        );
        return true;
      } catch (error) {
        if (error.code === DUPLICATE_KEY) return false;
        throw error;
      }
    },

    async releaseUnit(itemId) {
      await stock.updateOne({ _id: itemId, active: { $gt: 0 } }, { $inc: { active: -1 } });
    },

    async insertLoan({ userId, itemId, createdAt }) {
      const doc = { userId, itemId, createdAt };
      const { insertedId } = await loans.insertOne(doc);
      return toLoan({ _id: insertedId, ...doc });
    },

    async findByUser(userId) {
      const docs = await loans.find({ userId }).sort({ createdAt: -1 }).toArray();
      return docs.map(toLoan);
    },

    async activeCounts(itemIds) {
      const docs = await stock.find({ _id: { $in: itemIds } }).toArray();
      return new Map(docs.map((doc) => [doc._id, doc.active]));
    },
  };
}
