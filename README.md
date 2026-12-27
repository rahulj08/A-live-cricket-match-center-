# Krikbuzz-Live

Real-time cricket match tracking PWA and API built as a monorepo with **Next.js (App Router)**, **Express + WebSockets (`ws`)**, **Prisma + PostgreSQL (Neon)**, **Upstash Redis Pub/Sub**, and **Gemini AI** with deterministic DB-backed fallbacks.

## Overview

Krikbuzz-Live delivers live ball-by-ball updates, sequence-ordered reconnect replay, multi-instance WebSocket fan-out, fan predictions, match chat, AI commentary/Q&A grounded in persisted match facts, and an installable offline-aware Progressive Web App (PWA).

## Architecture

```text
+-------------------------------------------------------------------+
|                        Clients (Browser / PWA)                    |
|   Next.js 16 (/, /match/[id], /admin, /leaderboard, /profile)     |
|   Service Worker (sw.js), Manifest, Local Scorecard Cache         |
+-----------------+----------------------------------+--------------+
                  | HTTPS / REST                     | WSS (/ws)
                  v                                  v
+-------------------------------------------------------------------+
|              Express API + RealtimeWsServer (apps/api)            |
|  - Auth (JWT + bcrypt), RBAC, Zod validation, CORS, rate limits   |
|  - Ball simulator & scoring engine (wides, no-balls, wickets)     |
|  - Sequence replay (?since=<seq>) & 50+ client fan-out            |
|  - AI Commentary & Ask-the-Match (Gemini + deterministic fallback)|
+---------+-------------------------------+-------------------------+
          | Prisma ORM                    | ioredis Pub/Sub
          v                               v
+-------------------+           +-----------------------------------+
| PostgreSQL (Neon) |           | Upstash Redis (TLS)               |
| Matches, Balls,   |           | Per-match channels + instanceId   |
| Users, Chat, Preds|           | deduplication across instances    |
+-------------------+           +-----------------------------------+
```

### Multi-Instance Redis Pub/Sub (Horizontal Scaling)

- Each API instance creates a `RedisPubSubBus` tagged with a unique `instanceId` (for example `api-819d8983`).
- Match events are published to match-scoped channels so a ball persisted by Instance A reaches clients connected to Instance B.
- Subscribers ignore self-originated echoes via `instanceId` and clients reconcile gaps using monotonic `seq` numbers plus HTTP/WS `?since=` replay.
- Ephemeral Pub/Sub messages never replace Postgres as the source of truth: persisted balls remain queryable on reconnect.

## Tech Stack

- **Frontend:** Next.js 16.5.3 (Turbopack, App Router), React, TypeScript, Web App Manifest + Service Worker.
- **Backend:** Node.js 20, Express 4, `ws`, Zod, `jsonwebtoken`, `bcrypt`, `tsx`.
- **Database:** PostgreSQL (Neon) with Prisma 6.
- **Pub/Sub:** Upstash Redis (`rediss://`, `ioredis`).
- **AI:** Google Gemini API with deterministic DB-grounded fallbacks.
- **Testing:** Vitest, Supertest.

## Project Structure

```text
Krikbuzz-Live/
├── apps/
│   ├── api/
│   │   ├── prisma/          # schema.prisma, migrations, seed.ts
│   │   ├── src/             # app.ts, env.ts, index.ts, routes/, services/, ws/, lib/
│   │   └── tests/           # unit & integration tests (incl. ws.test.ts)
│   └── web/
│       ├── public/          # sw.js, icons/
│       └── src/             # app/, components/, hooks/, lib/
├── packages/
│   └── contracts/           # Zod schemas & shared types (src/index.ts)
└── docker/
```

## Setup & Local Development

1. **Install dependencies**
   ```bash
   cd /d D:\Krikbuzz-Live
   npx --yes pnpm@9 install
   ```

2. **Configure environment files** (never commit `.env` or `.env.local`)
   - Copy `.env.example` to `apps/api/.env` and fill secrets.
   - Copy `apps/web/.env.example` to `apps/web/.env.local` and set local API/WS URLs.

3. **Run Prisma migrations / seed (when targeting DB)**
   ```bash
   cd /d D:\Krikbuzz-Live
   npx --yes pnpm@9 --filter @krikbuzz/api exec prisma generate
   npx --yes pnpm@9 --filter @krikbuzz/api exec prisma migrate deploy
   ```

4. **Start API (Terminal 1)**
   ```bash
   cd /d D:\Krikbuzz-Live && npx --yes pnpm@9 --filter @krikbuzz/api exec tsx src/index.ts
   ```

5. **Start Web (Terminal 2)**
   ```bash
   cd /d D:\Krikbuzz-Live\apps\web && ..\..\node_modules\.bin\next.cmd start
   ```

## Environment Variables

### Backend (`apps/api/.env` / Render)

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string |
| `REDIS_URL` | Yes | Clean Upstash TLS URL (`rediss://default:<token>@<host>:6379`) |
| `JWT_SECRET` | Yes | Strong signing secret (64-char hex recommended) |
| `GEMINI_API_KEY` | Yes | Gemini API key for commentary and Ask-the-Match |
| `CORS_ORIGIN` / `FRONTEND_URL` | Yes | Allowed frontend origin (for example `https://<app>.vercel.app`) |
| `PORT` | No | Server port (defaults to `4000` locally) |

### Frontend (`apps/web/.env.local` / Vercel)

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Yes | Backend base URL (for example `https://<api>.onrender.com`) |
| `NEXT_PUBLIC_WS_URL` | Yes | Backend WebSocket URL (for example `wss://<api>.onrender.com/ws`) |

## API Contract

- `GET /api/health` — Liveness/health check (`200 OK`, `{"status":"ok"}`).
- `POST /api/auth/signup`, `POST /api/auth/login` — Account creation and JWT issuance.
- `GET /api/matches`, `GET /api/matches/:id` — Match metadata, scorecard summary, and ball history.
- `POST /api/matches/:id/balls` (Admin/authorized) — Persist next ball, update score/extras, publish to Redis.
- `POST /api/matches/:id/predictions` — Submit lock-aware ball/outcome predictions.
- `GET /api/matches/:id/chat`, `POST /api/matches/:id/chat` — Rate-limited match chat.
- `POST /api/matches/:id/ask` — Grounded Q&A over persisted match facts.

## WebSocket Protocol

- **Endpoint:** `ws(s)://<host>/ws?matchId=<id>&since=<lastSeq>&token=<jwt>`
- **Replay on connect:** Server replays persisted balls with `seq > since` before streaming live events.
- **Event payloads:** JSON messages typed by event (`ball`, `score`, `heartbeat`, etc.) carrying monotonic `seq` values.
- **Reconnect flow:** Client tracks `lastSeq`, reconnects with exponential backoff on drop, and requests `?since=<lastSeq>` so missed deliveries are recovered in order.

## AI Grounding & Fallbacks

- **Ask-the-Match:** Queries persisted match state, balls, wickets, and player records first; prompts Gemini strictly with those facts and refuses/discloses missing stats rather than inventing figures.
- **Ball Commentary:** Uses Gemini when available and falls back deterministically from ball metadata if Gemini times out or returns `5xx` (as verified in `phase7-ai.test.ts`).

## PWA & Offline Behavior

- **Manifest & Icons:** Served at `/manifest.webmanifest` with icons under `apps/web/public/icons/`.
- **Service Worker (`apps/web/public/sw.js`):** Caches static app-shell assets while avoiding unsafe caching of authenticated private API responses.
- **Scorecard Persistence:** Saves the latest match scorecard locally so users can inspect it offline with a clear offline indicator—never labeled as live—and automatically resumes WebSocket sync from `lastSeq` once connectivity returns.

## Testing

```bash
cd /d D:\Krikbuzz-Live && npx --yes pnpm@9 --filter @krikbuzz/api typecheck && npx --yes pnpm@9 --filter @krikbuzz/api test
cd /d D:\Krikbuzz-Live && npx --yes pnpm@9 --filter @krikbuzz/web exec tsc --noEmit && npx --yes pnpm@9 --filter @krikbuzz/web build
```

DB-backed 50-client WebSocket & replay test (requires reachable `DATABASE_URL` and `RUN_DB_TESTS=1`):

```bash
cd /d D:\Krikbuzz-Live && set RUN_DB_TESTS=1 && npx --yes pnpm@9 --filter @krikbuzz/api exec vitest run tests/integration/ws.test.ts
```

## Deployment

### Backend (Render)

1. Push repository to GitHub (confirming `.env` is untracked).
2. Create a Web Service pointing to the repo with build/install steps for `@krikbuzz/api` and Prisma client generation.
3. Set start command to `npx --yes pnpm@9 --filter @krikbuzz/api exec tsx src/index.ts` (since `@krikbuzz/contracts` exports raw `.ts` sources).
4. Configure `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, and `CORS_ORIGIN`.
5. Verify `GET https://<render-host>/api/health` returns `200 OK`.

### Frontend (Vercel)

1. Import the repo with root/app configured for `apps/web`.
2. Set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` to the Render HTTPS/WSS endpoints.
3. Deploy, verify `/match/demo`, test PWA install/offline banner, and update this README with the verified live URLs.

## Known Limitations

- **`@krikbuzz/contracts` raw TS export:** `packages/contracts` exports `./src/index.ts` without a compiled `dist/` build, so `node dist/index.js` fails unless contracts are compiled or the API runs via `tsx`.
- **DB integration tests gated:** `seed.test.ts` and `ws.test.ts` are skipped under default `vitest run` unless `RUN_DB_TESTS=1` and a reachable Postgres instance are provided.
- **Live cloud URLs pending verification:** Replace placeholder Render/Vercel URLs only after live HTTP and WSS checks pass.