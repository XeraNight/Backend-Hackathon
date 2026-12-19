import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLoanBody, userIdParams } from '../src/http/schemas.js';

describe('createLoanBody', () => {
  it('accepts positive integer ids', () => {
    assert.deepEqual(createLoanBody.parse({ userId: 1, itemId: 2 }), { userId: 1, itemId: 2 });
  });

  const invalid = {
    'empty body': {},
    'missing itemId': { userId: 1 },
    'id as string': { userId: '1', itemId: 1 },
    'negative id': { userId: -1, itemId: 1 },
    'zero id': { userId: 1, itemId: 0 },
    'decimal id': { userId: 1.5, itemId: 1 },
    'client sets createdAt': { userId: 1, itemId: 1, createdAt: '2026-01-01' },
    'client sets id': { id: 'x', userId: 1, itemId: 1 },
    'id above PostgreSQL integer': { userId: 2_147_483_648, itemId: 1 },
  };
  for (const [name, body] of Object.entries(invalid)) {
    it(`rejects ${name}`, () => {
      assert.equal(createLoanBody.safeParse(body).success, false);
    });
  }
});

describe('userIdParams', () => {
  it('turns a numeric path segment into a number', () => {
    assert.deepEqual(userIdParams.parse({ userId: '12' }), { userId: 12 });
  });

  for (const value of ['0', '-1', 'abc', '1.5', '01', ' 1', '99999999999']) {
    it(`rejects "${value}"`, () => {
      assert.equal(userIdParams.safeParse({ userId: value }).success, false);
    });
  }
});
