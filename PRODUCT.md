# PRODUCT.md — IronVault

## Identity
- **App Name:** IronVault (`app.ironvault.gym`)
- **Tagline:** Your lifts, your gym, your server.
- **Audience:** Self-hosted personal and friend-group training tracker running seamlessly as an Android native Capacitor app, an iOS Safari Home Screen PWA, and a responsive Desktop Split workspace.

## Core Capabilities
1. **Plan & Programmes:** Fixed-weekday or sequential Rotation loop scheduling, Routine Folders & Color Tags, Starter Plans (PPL, Upper/Lower, Full Body, 5x5), Multi-week %1RM/RPE Programmes, JSON/QR routine sharing.
2. **Active Workout Engine:** Cards, List, Compact, and Focus views; 11 progression policies (Linear, Greyskull LP, Double, Steady, Triple, Undulating, Density, Skill Ladder, Time, Off, plus **Wave 5/3/1**); automatic warm-up ramps; barbell/dumbbell/machine-stack plate math + visual plate stack; supersets; AMRAP/EMOM/Tabata circuits; RIR/RPE effort logging; per-side & timed holds; live rest timer with alerts; keyboard rapid logging (`Tab`/`Enter`).
3. **Analytics & Body:** Estimated 1RM (7 formulas), Structural Balance (Poliquin, Thibaudeau, ATG), interactive MuscleMap body diagram (Volume / Fatigue / Untrained), annual heatmap, body weight with weekly rate corridor, 14-point measurements, progress photo comparison slider, strength levels, streaks & challenges.
4. **Catalogue (6,554 Exercises, 26 Languages):** Typo-tolerant & gym-shorthand search (`rdl`, `ohp`, `db`), equipment gym profiles, custom exercises with local user photos/videos, and license-clean dynamic anatomical SVG muscle-activation form diagrams.
5. **Friends & Self-Hosting:** Single-origin Docker Compose (`api` + `web` nginx proxy), SQLite WAL persistence with full JSON backup/export parity, WebAuthn Passkeys + Password login + Invite codes, real-time SSE multi-device sync + IndexedDB offline-first queue, Community Routine Library, AI Coach (Claude, OpenAI, Gemini, Ollama/OpenAI-compatible), and optional MCP server.
