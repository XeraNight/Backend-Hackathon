import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLoanService } from '../src/app/loanService.js';
import { NotFoundError, UnavailableError } from '../src/app/errors.js';

// In-memory fakes: no network, no database.
function fakes({ active = {} } = {}) {
  const users = new Map([[1, { id: 1, displayName: 'Alice' }]]);
  const items = new Map([
    [1, { id: 1, name: 'Projector', total: 1 }],
    [2, { id: 2, name: 'Laptop', total: 3 }],
  ]);
  const stock = new Map(Object.entries(active).map(([id, n]) => [Number(id), n]));
  const inserted = [];
  const calls = { reserve: 0, release: 0 };

  return {
    inserted,
    calls,
    users: { findById: async (id) => users.get(id) ?? null },
    items: { findAll: async () => [...items.values()], findById: async (id) => items.get(id) ?? null },
    loans: {
      async reserveUnit(itemId, total) {
        calls.reserve += 1;
        const current = stock.get(itemId) ?? 0;
        if (current >= total) return false;
        stock.set(itemId, current + 1);
        return true;
      },
      async releaseUnit(itemId) {
        calls.release += 1;
        stock.set(itemId, (stock.get(itemId) ?? 0) - 1);
      },
      async insertLoan(loan) {
        const saved = { id: `loan-${inserted.length + 1}`, ...loan };
        inserted.push(saved);
        return saved;
      },
      async findByUser(userId) {
        return inserted.filter((loan) => loan.userId === userId);
      },
      async activeCounts() {
        return stock;
      },
    },
  };
}

const fixedNow = new Date('2026-12-19T10:00:00Z');

describe('createLoan', () => {
  it('does not create a loan when the item has zero availability', async () => {
    const repos = fakes({ active: { 1: 1 } }); // Projector: 1 of 1 lent
    const service = createLoanService(repos);

    await assert.rejects(service.createLoan({ userId: 1, itemId: 1 }), UnavailableError);
    assert.equal(repos.inserted.length, 0);
  });

  it('lends the last unit, then refuses the next request', async () => {
    const repos = fakes();
    const service = createLoanService({ ...repos, now: () => fixedNow });

    const loan = await service.createLoan({ userId: 1, itemId: 1 });
    assert.deepEqual(loan, { id: 'loan-1', userId: 1, itemId: 1, createdAt: fixedNow });

    await assert.rejects(service.createLoan({ userId: 1, itemId: 1 }), { code: 'ITEM_UNAVAILABLE' });
    assert.equal(repos.inserted.length, 1);
  });

  it('rejects an unknown user before reserving anything', async () => {
    const repos = fakes();
    const service = createLoanService(repos);

    await assert.rejects(service.createLoan({ userId: 99, itemId: 1 }), (error) => {
      assert.ok(error instanceof NotFoundError);
      assert.equal(error.code, 'USER_NOT_FOUND');
      return true;
    });
    assert.equal(repos.calls.reserve, 0);
  });

  it('rejects an unknown item before reserving anything', async () => {
    const repos = fakes();
    const service = createLoanService(repos);

    await assert.rejects(service.createLoan({ userId: 1, itemId: 99 }), { code: 'ITEM_NOT_FOUND' });
    assert.equal(repos.calls.reserve, 0);
  });

  it('releases the reserved unit when saving the loan fails', async () => {
    const repos = fakes();
    repos.loans.insertLoan = async () => {
      throw new Error('mongo down');
    };
    const service = createLoanService(repos);

    await assert.rejects(service.createLoan({ userId: 1, itemId: 2 }), /mongo down/);
    assert.equal(repos.calls.release, 1);
    const [, laptop] = await service.listItems();
    assert.equal(laptop.available, 3);
  });
});

describe('listItems', () => {
  it('reports availability as total minus active loans, never below zero', async () => {
    const service = createLoanService(fakes({ active: { 1: 5, 2: 1 } }));

    const items = await service.listItems();
    assert.deepEqual(
      items.map(({ id, available }) => ({ id, available })),
      [
        { id: 1, available: 0 },
        { id: 2, available: 2 },
      ],
    );
  });
});

describe('listUserLoans', () => {
  it('rejects an unknown user', async () => {
    const service = createLoanService(fakes());
    await assert.rejects(service.listUserLoans(42), { code: 'USER_NOT_FOUND' });
  });
});
