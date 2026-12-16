# Web Zone — Standalone Admin Panel Package

Standalone Admin Operations Console for Web Zone (React + Vite + Tailwind CSS) structured into focused UI modules with zero Player App UI bundled.

## Module Structure

- `src/App.tsx` — Real-time WebSocket listener (`ROUND_TICK`, `ROUND_SETTLED`, `ADMIN_EXPOSURE_UPDATED`, `ADMIN_LIVE_STATS`, `ADMIN_WITHDRAWALS_UPDATED`, `ADMIN_LOGIN_BANNER_UPDATED`)
- `src/lib/api.ts` — Configurable `apiUrl()`, `getWsUrl()`, and `getPlayerAppUrl()`
- `src/types/admin.ts` — Admin overview types, section keys, and time/status formatters
- `src/components/AdminPanel.tsx` — Operations shell, sidebar navigation, KPI strip, and API action handlers
- `src/components/AdminAuthGate.tsx` — Admin passcode sign-in and first-time claim screen
- `src/components/LiveUsersSection.tsx` — Live active player counter, per-mode rooms, and active session table
- `src/components/RoundsOptimizerSection.tsx` — 30s / 1Min / 3Min / 5Min tabs, Direct Outcome Selection Grid (Big, Small, Colors, 0–9), and per-duration settled results
- `src/components/UsersSection.tsx` — Player search, turnover progress, status toggles, and Balance Adjustment modal
- `src/components/DepositsSection.tsx` — 2-minute UPI rotation monitor and UTR verification queue
- `src/components/WithdrawalsSection.tsx` — Turnover multiplier settings and approval/rejection queue
- `src/components/ReferralsSection.tsx` — Referral rewards and cap tracking
- `src/components/RedeemCodesSection.tsx` — Redeem code generator and active/claimed/expired tracker
- `src/components/LoginBannerSection.tsx` — Mobile pixel guidance uploader (`1080 × 360 px`), active/inactive toggle, and scheduling timer
- `src/components/LedgerSection.tsx` — Cross-mode settled rounds ledger and wallet transactions feed

## Independent Hosting

1. Copy `.env.example` to `.env`:
   - Development: `VITE_BACKEND_TARGET=http://localhost:3000`
   - Production (separate domain): `VITE_API_BASE_URL=https://api.yourdomain.com`, `VITE_WS_BASE_URL=wss://api.yourdomain.com/ws`, `VITE_PLAYER_APP_URL=https://play.yourdomain.com`
2. Ensure your Player App backend sets `ADMIN_ORIGIN=https://admin.yourdomain.com` (no trailing slash).
3. Build and deploy `dist/` anywhere:
   - **Vercel**: `vercel.json` is preconfigured (`npm run build`, output `dist`).
   - **Netlify / Cloudflare Pages**: `public/_redirects` is preconfigured (`npm run build`, output `dist`).
   - **Local dev**: `npm install && npm run dev` (runs on port `5174`).
