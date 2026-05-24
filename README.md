# Allo Inventory — Take-Home Exercise

A Next.js inventory reservation system for multi-warehouse retail. Customers can reserve stock for 10 minutes during checkout, preventing overselling under concurrent load.

**Live URL:** _add your Vercel URL here_

---

## Running locally

### 1. Prerequisites

- Node.js 18+
- A hosted Postgres instance — [Neon](https://neon.tech) (free, instant setup) recommended
- Optional: [Upstash Redis](https://upstash.com) for idempotency (free tier)

### 2. Clone and install

```bash
git clone <repo>
cd allo-inventory
npm install
```

### 3. Environment variables

```bash
cp .env.example .env.local
```

Fill in your values:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DB?sslmode=require"

# Optional — for idempotency
UPSTASH_REDIS_REST_URL="https://..."
UPSTASH_REDIS_REST_TOKEN="..."

CRON_SECRET="any-random-string"
```

### 4. Run migrations and seed

```bash
npx prisma migrate dev --name init
npm run seed
```

### 5. Start the dev server

```bash
npm run dev
```

Open http://localhost:3000

---

## Architecture

### Data model

```
Product        — name, sku, price, description
Warehouse      — name, location
WarehouseStock — productId, warehouseId, totalUnits, reservedUnits
                 (available = totalUnits - reservedUnits)
Reservation    — productId, warehouseId, quantity, status, expiresAt
                 status: PENDING | CONFIRMED | RELEASED
```

When a reservation is confirmed: both `totalUnits` and `reservedUnits` are decremented (units permanently gone). When released: only `reservedUnits` decrements (units return to available).

### Concurrency — how we prevent overselling

`POST /api/reservations` uses a Postgres row-level lock (`SELECT ... FOR UPDATE`) inside a transaction:

```sql
BEGIN;
SELECT id, "totalUnits", "reservedUnits"
FROM "WarehouseStock"
WHERE "productId" = $1 AND "warehouseId" = $2
FOR UPDATE;  -- blocks concurrent requests on this row

-- If available < requested: ROLLBACK → 409
-- Else: decrement and create reservation

COMMIT;
```

Two simultaneous requests for the last unit serialize at the DB level — one succeeds, one gets 409. No Redis needed for the core race condition.

### Reservation expiry

**Layer 1 — Vercel Cron (active cleanup)**
`vercel.json` runs `GET /api/cron/release-expired` every minute. Finds all PENDING reservations past `expiresAt`, releases units, marks RELEASED. Each release uses SELECT FOR UPDATE to prevent double-release across cron instances.

**Layer 2 — Lazy cleanup on read**
`GET /api/products` accounts for expired-but-unprocessed reservations when computing available stock. Users always see accurate numbers even during the ~60s gap before cron runs.

### Idempotency (bonus)

Clients send `Idempotency-Key: <uuid>` on POST requests. Server checks Redis for a cached response — if found, returns it with `X-Idempotent-Replayed: true`. Redis is optional; if absent, the feature degrades gracefully.

---

## API reference

| Method | Path | Behaviour |
|--------|------|-----------|
| GET | `/api/products` | List products with available stock per warehouse |
| GET | `/api/warehouses` | List warehouses |
| POST | `/api/reservations` | Reserve units. 409 if insufficient stock |
| GET | `/api/reservations/:id` | Fetch a single reservation |
| POST | `/api/reservations/:id/confirm` | Confirm reservation. 410 if expired |
| POST | `/api/reservations/:id/release` | Release reservation early |
| GET | `/api/cron/release-expired` | Internal cron — expires stale reservations |

---

## Deployment (Vercel + Neon + Upstash)

1. Push to GitHub, import to Vercel
2. Add env vars in Vercel dashboard
3. Vercel auto-detects `vercel.json` and schedules the cron
4. After first deploy: `npx prisma migrate deploy && npm run seed`

---

## Trade-offs

**SELECT FOR UPDATE over Redis Redlock** — For a single Postgres instance, row-level locking is simpler, eliminates a network hop, and has stronger atomicity guarantees. Redlock makes sense for multi-shard or cross-resource locking.

**Cron + lazy cleanup over a background worker** — Vercel serverless doesn't support persistent processes. Cron handles the common case; lazy read ensures accurate UI in the ~60s gap.

**With more time I'd add:**
- Auth — tie reservations to user sessions
- Admin dashboard for manual releases
- Rate limiting on the reservation endpoint
- E2E tests covering the concurrent reservation race (two browser tabs, same SKU)
- PgBouncer / Prisma Accelerate for connection pooling under load
- Proper error monitoring (Sentry)

**Known limitations:**
- No auth — reservation IDs are cuid (hard to guess, but not secret)
- Cron granularity is 1 minute (mitigated by lazy cleanup)
- No connection pooling configured
