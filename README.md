# OpsFlow

**Autonomous procurement and vendor operations — with a human in the loop for every sensitive write.**

OpsFlow is a production-grade, commercial-ready SaaS that integrates with
Meta Muse (via REST/OpenAPI and MCP-compatible tool endpoints) as an
autonomous procurement and vendor-operations platform. An AI agent can read
inventory, compare vendor quotes, and draft purchase orders — but no money
moves, no order is dispatched, and no external email is sent without explicit
human approval backed by a cryptographically signed, single-use token.

> **Status: Phase 1 complete.** Database schema, authentication, RBAC,
> scoped API keys, approval tokens, audit logging, rate limiting, background
> jobs, and the connector health endpoint are implemented. Phases 2–4
> (connector API routes + OpenAPI spec, dashboard UI, production hardening)
> build on this foundation.

## Architecture

```
                          ┌─────────────────────┐
                          │   Meta Muse agent   │
                          │  (REST / MCP tools) │
                          └─────────┬───────────┘
                                    │ Bearer opsf_ API key
                                    │ (least-privilege scopes)
                                    ▼
┌──────────┐   ┌──────────────────────────────────────────────┐
│  Browser │──▶│  Next.js 15 App Router (TypeScript strict)   │
│  (human) │   │  ├─ /api/v1/connector/*  (agent endpoints)   │
│          │   │  ├─ /dashboard             (approval UI)     │
│          │   │  ├─ Auth.js v5 + Prisma adapter              │
│          │   │  ├─ RBAC: ADMIN / APPROVER / VIEWER           │
│          │   │  ├─ Zod validation on every payload          │
│          │   │  └─ Redis fixed-window rate limiting         │
└──────────┘   └──────┬───────────────────────┬───────────────┘
                      │                       │
            ┌─────────▼────────┐    ┌─────────▼────────┐
            │  PostgreSQL 16   │    │  Redis 7 + BullMQ │
            │  (Prisma 6)      │    │  (jobs: approval  │
            │  Workspaces, POs,│    │   notifications,  │
            │  audit log, keys │    │   vendor dispatch)│
            └──────────────────┘    └───────────────────┘
```

## Security model: READ vs SENSITIVE_WRITE

Every agent action is classified and written to `AgentAuditLog`:

| Classification | Examples | Approval needed |
|---|---|---|
| `READ` | Low-stock inventory, quote comparison, PO listing | No — scoped API key only |
| `SENSITIVE_WRITE` | Executing a PO, dispatching to a vendor, sending external email | **Yes — single-use HMAC-signed approval token (15 min TTL), consumed atomically** |

Rules enforced in code, not just in docs:

- **Least-privilege API keys.** Keys are `opsf_` + 32 random bytes; only the
  SHA-256 hash is stored, the plaintext is shown once. Scopes:
  `inventory:read`, `quotes:read`, `purchase_orders:read`,
  `purchase_orders:draft`, `purchase_orders:execute`.
- **Human-in-the-loop approval.** `POST /purchase-orders/{id}/execute`
  verifies a single-use approval token (HMAC-SHA256, timing-safe compare,
  consumed inside a transaction so it can never be spent twice).
- **Workspace isolation.** Every query is scoped by `workspaceId`; RBAC
  roles are `ADMIN` > `APPROVER` > `VIEWER`.
- **Idempotency.** Every purchase order carries a unique
  `idempotencyKey`; duplicate submissions return the original order.
- **Rate limiting.** Redis fixed-window limits per API key; the limiter
  fails **closed** if Redis is unreachable.
- **Audit trail.** Every agent read/write is logged with agent session id,
  classification, payload, approval status, IP and user agent. A logging
  failure never breaks the business operation — it is logged separately.
- **No secrets in code.** All secrets come from the environment and are
  validated at boot by Zod (`src/lib/env.ts`); missing secrets fail fast.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router), React 19, strict TypeScript |
| Styling | Tailwind CSS 3.4 + shadcn/ui conventions |
| Database | PostgreSQL 16 + Prisma 6 |
| Auth | Auth.js v5 (NextAuth) + Prisma adapter, GitHub/Google OAuth (env-gated) |
| Jobs & limits | Redis 7 + BullMQ, ioredis |
| Payments | Stripe (subscriptions + webhook verification — Phase 4) |
| Validation | Zod on every incoming payload |
| Logging | pino structured JSON logging |
| Tests | Vitest |

## Quick start

### Prerequisites

- Node.js 20+
- Docker + Docker Compose (easiest path — provides Postgres + Redis), **or**
  local PostgreSQL 16 and Redis 7

### 1. Install dependencies

```bash
npm install
```

### 2. Configure the environment

```bash
cp .env.example .env.local
```

Generate the required secrets (never reuse the placeholders):

```bash
openssl rand -hex 32   # AUTH_SECRET
openssl rand -hex 32   # POSTGRES_PASSWORD (if using Docker)
```

Required variables: `DATABASE_URL`, `AUTH_SECRET`, `REDIS_URL`.
Optional until the feature is enabled: `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `AUTH_GITHUB_ID/SECRET`,
`AUTH_GOOGLE_ID/SECRET`. See `.env.example` for the full list.

### 3. Start Postgres + Redis

```bash
docker compose up -d postgres redis
```

### 4. Run migrations and start the dev server

```bash
npx prisma migrate dev --name init
npm run dev
```

Open http://localhost:3000 and check
http://localhost:3000/api/v1/connector/health — it pings the database and
Redis and reports real status (`ok` / `degraded`, HTTP 503 when a
dependency is down).

### Full Docker deployment

```bash
cp .env.example .env        # fill in AUTH_SECRET and POSTGRES_PASSWORD
docker compose up -d --build
npx prisma migrate deploy   # run once against the containerised database
```

The compose stack runs three services: `app` (Next.js), `worker` (BullMQ
job processor), `postgres`, and `redis`, all with healthchecks. The app
runs as a non-root user from a multi-stage image.

## Project layout

```
prisma/schema.prisma            # Workspace, User, Membership, Vendor,
                                # InventoryItem, PurchaseOrder (+lines),
                                # VendorQuote, ApiKey, ApprovalToken,
                                # AgentAuditLog, Auth.js tables
src/lib/
  env.ts            # Zod-validated server env (fail fast, no secret defaults)
  logger.ts         # pino structured JSON logging
  errors.ts         # AppError + stable error codes + safe JSON responses
  crypto.ts         # SHA-256 hashing, timing-safe compare, HMAC, tokens
  prisma.ts         # PrismaClient singleton
  auth.ts           # Auth.js v5 + Prisma adapter, session helpers
  auth.config.ts    # Edge-safe OAuth config (providers env-gated)
  rbac.ts           # requireRole / canApprove / canExecute
  api-keys.ts       # create (hash-only storage), validate, revoke
  approval-tokens.ts# single-use HMAC-signed tokens, atomic consumption
  audit.ts          # AgentAuditLog writer (never throws the main flow)
  rate-limit.ts     # Redis fixed-window limiter (fail-closed)
  validation.ts     # Zod schemas for every payload
  queue.ts          # BullMQ queues + typed job payloads
  worker.ts         # Real job handlers (Resend email; fails loudly if unset)
  connector-auth.ts # Bearer API key / OAuth auth for Muse, least privilege
src/middleware.ts               # Request id, CORS, /dashboard protection
src/app/
  layout.tsx / page.tsx / globals.css
  api/auth/[...nextauth]/route.ts
  api/v1/connector/health/route.ts   # real DB + Redis ping
src/types/index.ts
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Next.js dev server |
| `npm run build` | `prisma generate` + production build |
| `npm run start` | Production server |
| `npm run typecheck` | `tsc --noEmit` (strict, `noUncheckedIndexedAccess`) |
| `npm run lint` | ESLint (Next core-web-vitals + TypeScript) |
| `npm test` | Vitest unit tests (crypto / API-key hashing — no DB needed) |
| `npx prisma migrate dev` | Create/apply a migration |
| `npx prisma studio` | Inspect the database |

## API (Phase 1)

| Route | Method | Description |
|---|---|---|
| `/api/v1/connector/health` | `GET` | Real DB (`SELECT 1`) + Redis (`PING`) health probe |
| `/api/auth/[...nextauth]` | `GET`/`POST` | Auth.js session + OAuth callbacks |

Phase 2 adds the full connector surface under `/api/v1/connector/` with
its OpenAPI spec: `GET /inventory/low-stock`, `POST /quotes/compare`,
`POST /purchase-orders/draft`, `POST /purchase-orders/{id}/execute`.

## Contributing

1. Never commit `.env.local` or any real secret. Placeholders only in
   `.env.example`.
2. No mock data, no `// TODO` placeholders, no dummy in-memory arrays —
   every query, route, and handler must be fully implemented.
3. Every write that moves money, sends external email, or submits an
   order must go through the approval-token flow and be audit-logged as
   `SENSITIVE_WRITE`.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Shiboshree Roy.
