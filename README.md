# IronVault

Self-hosted and offline-first strength ledger, routine planner, body-tracking analytics, and social training hub built for **Desktop Web**, **iOS Safari PWA**, and **Android (Capacitor 8 APK)**.

## Download Android APK (No Android Studio Needed)
GitHub Actions ([android-apk.yml](.github/workflows/android-apk.yml)) automatically builds the Android app cleanly from `apps/web/android` on every push to `main`:
1. Open **[Releases (`latest-apk`)](https://github.com/VedantPanchal23/IronVault/releases/tag/latest-apk)** (or download `ironvault-android-apk` from the **Actions** tab).
2. Download and install **`IronVault-latest.apk`** on Android.
3. Choose **Use locally** for 100% offline phone tracking with zero server required — and optionally paste your personal free Google Gemini / Groq API keys in **Settings -> AI Coach Provider**.

## Stack & Workspaces
- `packages/core/` (`@ironvault/core`) — Shared pure domain engine: 5,632 compiled exercises (6,554 JSON entries), 11 progression policies (Linear, Double, Greyskull, Steady, Triple, Undulating, Density, Skill Ladder, Time, Off, **5/3/1 Wave**), e1RM ensemble & 7 formulas, Structural Balance (Poliquin, Thibaudeau, ATG), Strength Standards, DOTS/Wilks/IPF GL/Navy BF calculators, Year-in-Review Wrapped, Warm-up ramps, Equipment & Plate math, and field-level conflict-free sync merge (`mergeStates`).
- `packages/i18n/` (`@ironvault/i18n`) — 27 selectable UI languages (25 synchronized locale packs × 5,829 keys + `de-CH` transform + RTL support for `ar`/`fa`) and dynamic localized exercise instructions.
- `apps/api/` (`@ironvault/api`) — Node 22 HTTP server + **SQLite (WAL)** (`ironvault.db`) + real-time **SSE** sync (`/api/events`) + WebAuthn Passkeys + Password auth + Invite codes + QR device pairing + Web Push VAPID notifications + Friends Pulse & Shared Routines + Hashed Media storage + Server/BYO AI Coach + iCalendar `.ics` export.
- `apps/web/` (`@ironvault/web`) — React 19 + Vite 8 + Zustand 5 + `localStorage`/IndexedDB offline store + Adaptive Desktop Split / Mobile PWA shell + synced Capacitor Android workspace (`apps/web/android`).
- `apps/mcp/` (`@ironvault/mcp`) — Model Context Protocol server (`@ironvault/mcp`) exposing 9 tools (`get_profile`, `search_exercises`, `get_routines`, `preview_session`, `get_recent_workouts`, `get_muscle_recovery`, `log_workout`, `save_routine`, `log_bodyweight`).

## Quick Start (Local Development)
```bash
npm install
npm run catalogue:check
npm run dev:api   # http://127.0.0.1:3000
npm run dev:web   # http://localhost:5173
```

## Quick Start (Docker Compose)
```bash
cp .env.example .env
docker compose up -d --build
# Open http://localhost:8080
```

Key environment variables (`.env` / `docker-compose.yml`):
- `ORIGIN`, `RP_ID` — Server URL & WebAuthn Relying Party ID (HTTPS required for passkeys & push outside `localhost`).
- `PASSWORD_LOGIN=1`, `INVITE_ONLY=0`, `FIRST_USER_ADMIN=1` — Onboarding & server admin settings.
- `COACH_PROVIDER`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `COACH_API_KEY`, `COACH_MODEL`, `OLLAMA_BASE_URL` — Optional shared AI Coach config (`gemini`, `openrouter`, `compatible`, `openai`, `anthropic`). Friends can also plug their own free key privately on their device via **Settings -> AI Coach Provider** (works even in Guest/mobile mode for browser-supported providers).
- `VAPID_SUBJECT` — Optional Web Push VAPID contact (`mailto:...` or HTTPS origin).

## Verification Commands
```bash
npm run check:locales
node scripts/validate-catalogue.mjs
npm run catalogue:check
npm run typecheck
npm run test
npm run build
npm --workspace=apps/web run build:mobile
```

## Connecting Claude / MCP Client
1. Sign in -> **Settings -> MCP & API Tokens** -> create a token (`ivt_...`).
2. Configure your MCP host with `command: "node"`, `args: ["apps/mcp/src/index.js"]`, `env: { "IRONVAULT_URL": "http://localhost:8080", "IRONVAULT_TOKEN": "ivt_..." }`.
