# Copyworthy — Solana wallet scorecards

Single-page wallet intelligence app for the Solana ecosystem. Paste a wallet,
get a 30-day report card graded on profitability, consistency, risk, activity,
and whether the edge actually survives being copied.

The project is split into two independent packages:

```
copyworthy/
├─ backend/              Node HTTP API + static host (no runtime deps)
│  └─ src/
│     ├─ index.ts        routes, CORS, static frontend hosting
│     ├─ data/fixtures.ts
│     └─ lib/            scoring + Solana address validation
├─ frontend/             Vite + React + TypeScript app
│  └─ src/
│     ├─ api/client.ts   fetch client for /api
│     ├─ store/          single top-level store/context
│     └─ components/     all page sections
├─ scripts/dev.mjs       runs backend + frontend together
└─ package.json          root scripts
```

## Requirements

- Node.js **22.18+** (the backend runs TypeScript directly via Node's native
  type stripping; no build step or runtime dependencies).

## Install

```bash
npm run install:all
```

`frontend` owns the React/Vite toolchain. The backend has no npm dependencies.

## Develop

```bash
npm run dev
```

- API: <http://localhost:8787>
- App: <http://localhost:5173> (Vite proxies `/api` to the backend)

## Build and run

```bash
npm run build   # builds frontend/dist
npm start       # backend serves the API and the built app at :8787
```

Then open <http://localhost:8787>.

## API

| Method | Path                            | Description                         |
| ------ | ------------------------------- | ----------------------------------- |
| GET    | `/api/health`                   | Service status and wallet count     |
| GET    | `/api/leaderboard`              | Ranked wallet summaries             |
| GET    | `/api/examples`                 | Example wallets for the hero        |
| GET    | `/api/wallets/:address/report`  | 30-day report for a Solana address  |

Solana addresses are validated as base58 strings that decode to exactly 32
bytes. Validation is case-sensitive, so addresses are never lowercased.
`11111111111111111111111111111111` (the system program) returns the
insufficient-data state.

## Configuration

- `PORT` (backend, default `8787`)
- `HOST` (backend, optional bind address)
- `VITE_API_BASE_URL` (frontend, optional; defaults to same-origin `/api`)
- `VITE_API_PROXY` (frontend dev proxy target, optional)

Copy `frontend/.env.example` to `frontend/.env.local` if you need to override
the API origin.

## Notes

Scores, labels, and trades are illustrative demo data. Not financial advice.
