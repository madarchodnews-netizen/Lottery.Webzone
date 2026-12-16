# Web Zone — Player App Package

Standalone Player App (React + Vite PWA frontend + modular Express/WebSocket backend) with zero Admin Panel UI bundled.

## Module Structure

- `server.ts` — Express API + WebSocket server entrypoint (with cross-origin CORS, `/api/wallet`, and real-time withdrawal/game sync)
- `server/db.ts` — SQLite (`node:sqlite`) wallet database (`data/webzone.db`) with atomic transactions, balance/spent tracking, and audit logs
- `server/security.ts` — HMAC session signing/verification, cookie & CSRF origin validation, mode/input constants
- `server/store.ts` — SQLite-backed store, password hashing, turnover calculation, referral & redeem code helpers
- `server/gameEngine.ts` — 30s / 1Min / 3Min / 5Min round ticker, pool exposure tracker, and payout settlement
- `src/lib/api.ts` — Configurable `apiUrl()` & `getWsUrl()` supporting both unified and decoupled frontend hosting
- `src/components/AuthScreen.tsx` — Minimal centered Sign In / Register / Guest screen
- `src/components/GameArena.tsx` — Live countdown, Big/Small/Color/Number matrix, floating bet slip, and round history
- `src/components/FinancialsView.tsx` — UPI deposit rotation + QR + UTR submission, turnover-gated withdrawals with real-time status updates, payouts, referrals, and redeem code claims
- `src/components/PWAInstallButton.tsx` & `src/components/OfflineIndicator.tsx` — Installable PWA support

## Option A: Full-Stack Single-Host Deploy (Frontend + API + WebSocket)

1. Copy `.env.example` to `.env` and set `SESSION_SECRET` and `ADMIN_ORIGIN` (the URL where your standalone Admin Panel is hosted).
2. Install & run:
   ```bash
   npm install
   npm run build
   npm start
   ```

## Option B: Split Static Frontend + API Server Deploy

1. Host the API/WebSocket server on Render, Railway, Fly.io, or a VPS with `SERVE_STATIC=false` and `PLAYER_ORIGIN=https://play.yourdomain.com` + `ADMIN_ORIGIN=https://admin.yourdomain.com`.
2. Deploy the Player frontend statically on Vercel (`vercel.json` included) or Netlify/Cloudflare Pages (`public/_redirects` included) using build command `npm run build:frontend` (output `dist`), setting `VITE_API_BASE_URL=https://api.yourdomain.com` and `VITE_WS_BASE_URL=wss://api.yourdomain.com/ws`.
