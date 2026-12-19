# Task 6: query plan for one user's loans

Run with `npm run explain` (after `npm run init`). The script is repeatable: it drops and refills its own collection `trial_loans_plan` with 10 000 deterministic loans, 10 of them for Alice (the real `trial_users.id` 1 from PostgreSQL). It uses the same document shape and the same query as `GET /users/:userId/loans`:

```js
db.trial_loans_plan.find({ userId: 1 }).sort({ createdAt: -1 })
```

A separate collection is used so that 10 000 test loans never change item availability in the app (`trial_loans` + `trial_item_stock`).

## Result (MongoDB 8.0, from `docs/plans/summary.json`)

| | Before index | After index `{ userId: 1, createdAt: -1 }` |
|---|---|---|
| Winning plan | `SORT <- COLLSCAN` | `FETCH <- IXSCAN(userId_createdAt)` |
| nReturned | 10 | 10 |
| totalKeysExamined | 0 | 10 |
| totalDocsExamined | 10 000 | 10 |
| Sort | in memory (`SORT` stage) | none, the index is already in `createdAt` descending order |

Full plans: [`plans/before.json`](plans/before.json), [`plans/after.json`](plans/after.json).

## What it means

- **Before:** with no usable index MongoDB reads every document in the collection (COLLSCAN, 10 000 docs examined) to find 10, then sorts them in memory. The cost grows with the whole collection, not with one user's loans.
- **After:** the compound index puts `userId` first (equality filter) and `createdAt` second (sort). MongoDB jumps to Alice's 10 keys, reads exactly those 10 documents and needs no sort stage. Examined = returned, which is the ideal ratio.
- **Why this order:** equality field first, then the sort field (the ESR rule: Equality, Sort, Range). An index on `{ createdAt: -1, userId: 1 }` would walk all keys in time order instead.

## The cost of the index

- **Writes:** every `insertOne` into the collection (every new loan) must also insert a key into this B-tree, and every delete removes one. More indexes mean slower writes and more work for the server.
- **Storage and memory:** here the index takes about 135 KB for 10 000 loans (`indexSizes` in `summary.json`), and it should fit in RAM to be fast.
- **Worth it here:** the app reads "loans of a user" often and writes one loan at a time, so one compound index is a good trade. The app creates the same index on `trial_loans` in `npm run init`.

## PostgreSQL (supplementary)

The item lookup uses the primary key. To see the plan:

```sh
docker compose exec postgres psql -U student -d workshop \
  -c "EXPLAIN (ANALYZE, BUFFERS) SELECT id, name, total FROM trial_items WHERE id = 1;"
```

Measured result: `Index Scan using trial_items_pkey on trial_items`, `Index Cond: (id = 1)`, `Buffers: shared hit=2` (one index page and one table page, both from cache). With so few rows the planner could also pick a sequential scan; both are cheap at this size.
