# Equipment lending – trial backend

Node.js backend for lending equipment. Users and items live in **PostgreSQL**, loans in **MongoDB**. One loan = one unit of an item. Availability never goes below zero, also under parallel requests.

## Requirements

- Node.js 24 (22.9+ works), npm
- PostgreSQL and MongoDB: the included `compose.yaml` (the workshop environment, PostgreSQL 17 and MongoDB 8.0) or your own servers

## Start

```sh
docker compose up -d --wait     # both services must be "healthy"
cp .env.example .env            # optional: the defaults already match compose.yaml
npm ci
npm run init                    # tables, demo data, empty loans, index (repeatable)
npm start                       # http://localhost:3000
```

Other commands:

```sh
npm test                        # unit tests, no network and no database
npm run explain                 # task 6: MongoDB plan before/after the index
npm run concurrency [N]         # N parallel requests for the last unit (default 2), needs npm start
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | `postgresql://student:workshop-only@127.0.0.1:55432/workshop` | PostgreSQL |
| `MONGODB_URI` | `mongodb://student:workshop-only@127.0.0.1:27028/workshop?authSource=admin` | MongoDB (account in `admin`) |
| `MONGODB_DB` | `workshop` | MongoDB database |
| `PORT` | `3000` | HTTP port |

These are the public, local-only workshop credentials. `.env` is git-ignored; no real secrets are in the repository. If a port is taken, change only the host port in `compose.yaml` and the URL.

Shells into the databases:

```sh
docker compose exec postgres psql -U student -d workshop
docker compose exec mongodb mongosh --username student --password workshop-only --authenticationDatabase admin workshop
```

## Data

`npm run init` touches only its own objects (prefix `trial_`), so it is safe next to other projects, and it can run any number of times.

| Where | Object | Content |
|---|---|---|
| PostgreSQL | `trial_users(id, display_name)` | 1 Alice, 2 Bob |
| PostgreSQL | `trial_items(id, name, total)` | 1 Projector (1 unit), 2 Laptop (3), 3 Camera (2) |
| MongoDB | `trial_loans` `{ _id, userId, itemId, createdAt }` | emptied on init; index `{ userId: 1, createdAt: -1 }` |
| MongoDB | `trial_item_stock` `{ _id: itemId, active }` | number of active loans per item; emptied on init |
| MongoDB | `trial_loans_plan` | 10 000 test loans for `npm run explain` only |

Database rules: `name` 1–120 characters and not only spaces, `total > 0` (CHECK constraints in PostgreSQL).

## API

Interactive documentation (Swagger UI): **http://localhost:3000/docs** after `npm start`. "Try it out" sends real requests to the running API. The OpenAPI 3.0 file is [`docs/openapi.json`](docs/openapi.json), also served at `/openapi.json` (import it into Postman or Insomnia).

Every error has the same shape: `{ "error": { "code", "message", "details"? } }`.

| Method and path | Success | Errors |
|---|---|---|
| `GET /health` | 200 `{ status, postgres, mongo }` | 503 when a database is down |
| `GET /items` | 200 `[{ id, name, total, available }]` | |
| `POST /loans` body `{ userId, itemId }` | 201 loan | 400 `VALIDATION_ERROR`, 404 `USER_NOT_FOUND` / `ITEM_NOT_FOUND`, 409 `ITEM_UNAVAILABLE` |
| `GET /users/:userId/loans` | 200 loans, newest first | 400 `VALIDATION_ERROR`, 404 `USER_NOT_FOUND` |

The client sends only `userId` and `itemId` (positive integers). The server sets the loan `id` and `createdAt`; any other field in the body is rejected with 400.

### Demo (catalog → last unit → refused → user's loans)

```sh
curl -s localhost:3000/items
# [{"id":1,"name":"Projector","total":1,"available":1}, ...]

curl -s -i -H 'content-type: application/json' -d '{"userId":1,"itemId":1}' localhost:3000/loans
# 201 {"id":"...","userId":1,"itemId":1,"createdAt":"2026-..."}

curl -s -i -H 'content-type: application/json' -d '{"userId":2,"itemId":1}' localhost:3000/loans
# 409 {"error":{"code":"ITEM_UNAVAILABLE","message":"Item 1 has no available units"}}

curl -s localhost:3000/users/1/loans
# [{"id":"...","userId":1,"itemId":1,"createdAt":"..."}]

curl -s -i -H 'content-type: application/json' -d '{"userId":"1","itemId":1,"createdAt":"x"}' localhost:3000/loans
# 400 VALIDATION_ERROR with details for userId and the unknown key createdAt

curl -s -i -H 'content-type: application/json' -d '{"userId":99,"itemId":2}' localhost:3000/loans
# 404 USER_NOT_FOUND
```

## Structure and data flow

```
HTTP request
  → src/http/        Express routes, Zod schemas (shape of input), error → status mapping, Swagger UI
  → src/app/         loanService: business rules (user and item exist, availability)
  → src/data/        repositories: parameterized SQL (pg) and MongoDB driver
```

- **Validation of the shape** (types, positive integers, no extra fields) happens in the HTTP layer with Zod (`src/http/schemas.js`).
- **Cross-database references** (does the user exist, does the item exist) are checked in `loanService`, because MongoDB cannot have a foreign key to PostgreSQL.
- **Availability** is enforced atomically in MongoDB (`src/data/loanRepository.js`):

  ```js
  stock.updateOne({ _id: itemId, active: { $lt: total } }, { $inc: { active: 1 } }, { upsert: true })
  ```

  A single-document update is atomic. If the item is full, the filter matches nothing and the upsert would create a second document with the same `_id`, which fails with a duplicate-key error → 409. So two parallel requests for the last unit can never both succeed. If saving the loan then fails, the reservation is released again (compensation).
- `loanService` gets its repositories as parameters, so the unit tests use in-memory fakes.

## Tests and verification

- `npm test` (Node's built-in `node:test`, 25 tests, no network or database):
  - zero availability → `UnavailableError` and **no loan inserted** (required test),
  - last unit lent, the next request refused,
  - unknown user or item → 404 error before any reservation,
  - failed loan insert → the reservation is released,
  - availability never below zero,
  - schemas: empty body, string ids, zero/negative/decimal ids, client-set `id`/`createdAt`, invalid path ids.
- `npm run concurrency 10` against the running API: `{ '201': 1, '409': 9 }`, Projector `available: 0`.
- `npm run explain`: before `SORT <- COLLSCAN`, 10 000 docs examined; after `FETCH <- IXSCAN`, 10 keys and 10 docs examined. Details and the cost of the index: [docs/EXPLAIN.md](docs/EXPLAIN.md).

## Limitations

- No authentication: the client says which `userId` borrows. Anyone can lend for any user.
- `total` is read from PostgreSQL at the time of the loan; changing `total` while loans are active is not handled (no endpoint changes it).
- Reserving the unit (MongoDB) and saving the loan are two writes, not one distributed transaction. A crash between them could leave `active` one higher than the number of loans; the compensation covers errors, not a killed process.
- Loans cannot be returned yet, so `active` only grows until `npm run init`.
- `npm run init` deletes all trial loans on purpose, to start each demo clean.
