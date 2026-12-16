# Web Zone — Independently Hostable Source Packages

This directory contains two completely separated, modular source code packages so the **Player App** and the **Admin Panel** can be copied, built, and hosted on independent domains or servers:

- `packages/player-app/` — Installable PWA Player frontend + modular Express/WebSocket game backend (`server.ts`, `server/security.ts`, `server/store.ts`, `server/gameEngine.ts`). Contains zero Admin Panel UI.
- `packages/admin-panel/` — Standalone Admin Operations Console decomposed into feature modules (`AdminAuthGate`, `LiveUsersSection`, `RoundsOptimizerSection`, `UsersSection`, `DepositsSection`, `WithdrawalsSection`, `ReferralsSection`, `RedeemCodesSection`, `LoginBannerSection`, `LedgerSection`). Contains zero Player App UI.

## Quick Independent Hosting Matrix

| Service | Package | Domain Example | Required Env Vars |
| --- | --- | --- | --- |
| Player App + API/WS | `packages/player-app` | `https://play.yourdomain.com` | `SESSION_SECRET`, `ADMIN_ORIGIN=https://admin.yourdomain.com` |
| Admin Panel (Static) | `packages/admin-panel` | `https://admin.yourdomain.com` | `VITE_API_BASE_URL=https://play.yourdomain.com`, `VITE_WS_BASE_URL=wss://play.yourdomain.com/ws`, `VITE_PLAYER_APP_URL=https://play.yourdomain.com` |

Both packages also support optional `PLAYER_ORIGIN` + `CORS_ORIGINS` + `SERVE_STATIC=false` in `packages/player-app` if you prefer hosting the Player frontend on a separate CDN from the API/WebSocket server.
