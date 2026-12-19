import { NotFoundError, UnavailableError } from './errors.js';

// Business rules. Repositories are passed in, so the rules can be
// unit-tested with fakes and no database.
export function createLoanService({ users, items, loans, now = () => new Date() }) {
  async function requireUser(userId) {
    const user = await users.findById(userId);
    if (!user) throw new NotFoundError('USER_NOT_FOUND', `User ${userId} does not exist`);
    return user;
  }

  async function requireItem(itemId) {
    const item = await items.findById(itemId);
    if (!item) throw new NotFoundError('ITEM_NOT_FOUND', `Item ${itemId} does not exist`);
    return item;
  }

  return {
    async listItems() {
      const all = await items.findAll();
      const active = await loans.activeCounts(all.map((item) => item.id));
      return all.map((item) => ({
        ...item,
        available: Math.max(0, item.total - (active.get(item.id) ?? 0)),
      }));
    },

    async createLoan({ userId, itemId }) {
      // Cross-database references: users and items live in PostgreSQL,
      // loans in MongoDB, so the application checks them here.
      await requireUser(userId);
      const item = await requireItem(itemId);

      // Atomic in MongoDB: succeeds only while active < total.
      const reserved = await loans.reserveUnit(item.id, item.total);
      if (!reserved) throw new UnavailableError(item.id);

      try {
        return await loans.insertLoan({ userId, itemId: item.id, createdAt: now() });
      } catch (error) {
        await loans.releaseUnit(item.id); // compensate the reservation
        throw error;
      }
    },

    async listUserLoans(userId) {
      await requireUser(userId);
      return loans.findByUser(userId);
    },
  };
}
