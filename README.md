# CluelyClo — Full-Stack Windows AI Overlay & Anti-Cheat Benchmark

A modular, Windows-first **Cluely-style real-time interview & meeting assistant** built specifically for **internal anti-cheat evaluation**, live transcription (**Deepgram Nova-3**), streaming reasoning/vision (**Google Gemini**), **rate-limit & quota protection**, and a **full-stack telemetry correlation dashboard**.

> **Intended Use:** Authorized internal QA and anti-cheat benchmarking using standard documented Windows user-mode APIs (`SetWindowDisplayAffinity` / `WDA_EXCLUDEFROMCAPTURE`, WASAPI loopback audio, `desktopCapturer`, and global hotkeys).

---

## Architecture Overview

```text
d:\cluelyclo/
├── packages/
│   └── shared/                 # Shared TypeScript types, WS protocol, Zod validation
└── apps/
    ├── server/                 # Fastify + WebSocket + SQLite (node:sqlite) + Gemini + Deepgram
    │   └── src/
    │       ├── ai/             # RateLimiter, ResponseCache, ContextBuilder, Gemini, Deepgram
    │       ├── auth/           # Scrypt password hashing, HMAC JWT, auth middleware
    │       ├── db/             # SQLite WAL client, schema migrations, split repositories
    │       ├── routes/         # Modular REST routes (auth, sessions, telemetry, usage, health)
    │       └── ws/             # Authenticated WebSocket handlers & stream cancellation
    ├── desktop/                # Windows Electron transparent HUD overlay (React + Vite)
    │   └── src/
    │       ├── main/           # OverlayWindow, Hotkeys, ScreenCapture, WASAPI AudioHandler, IPC
    │       └── renderer/       # AudioCapture (16kHz PCM16), WS/API clients, modular HUD UI
    └── web/                    # Next.js 15 Admin, Quota & Anti-Cheat Correlation Dashboard
```

---

## Key Features

### 1. Windows Overlay & Audio Capture (`apps/desktop`)
* **Screen-Share Exclusion:** Uses Electron `setContentProtection(true)` (`WDA_EXCLUDEFROMCAPTURE` on Windows) so the overlay is excluded from Zoom/Meet/Teams/browser screen captures—and lets testers toggle it (`Ctrl+Shift+P`) for A/B anti-cheat checks.
* **Click-Through & Always-On-Top:** `screen-saver` z-order level + toggleable click-through (`Ctrl+Shift+I`).
* **Dual-Channel Windows Audio:**
  * **System Audio (`Sys`)**: Windows WASAPI loopback via Electron `setDisplayMediaRequestHandler` (interviewer voice, no virtual audio cable needed).
  * **Microphone (`Mic`)**: Candidate microphone capture downsampled to 16 kHz mono PCM16.
* **Compressed On-Demand Screen Capture:** Captures JPEG (1280×720, quality 72) *only* when triggered, avoiding continuous video streaming.

### 2. AI Rate-Limit & Quota Protection (`apps/server/src/ai/`)
Built to prevent hitting Gemini or Deepgram limits quickly:
* **Cooldown Guard:** Configurable `AI_COOLDOWN_MS` (default `1500ms`) prevents accidental double-tap hotkey bursts.
* **Sliding-Window RPM & TPM Limiter:** Tracks per-user requests/minute (`AI_RPM_LIMIT`) and estimated tokens/minute (`AI_TPM_LIMIT`) over a 60s window.
* **Persistent Daily Caps:** Tracks daily AI requests, daily tokens, cache hits, and Deepgram audio seconds in SQLite (`daily_usage`).
* **Short-TTL LRU Response Cache:** Identical prompt + transcript tail + screenshot hash served from memory (`AI_CACHE_TTL_MS`, default 3 minutes) with zero Gemini tokens consumed.
* **Sliding Transcript Compaction:** `contextBuilder.ts` sends only the most recent bounded transcript window (~4,500 chars) + compact context (~3,000 chars).
* **Tiered Model Routing + Fallback:** Defaults to `gemini-2.5-flash`; uses `gemini-2.5-pro` when explicitly requested for screen/code analysis; falls back automatically on `429`/`503`.
* **Deepgram Idle Auto-Pause:** Automatically closes idle Deepgram WebSockets after `DEEPGRAM_IDLE_TIMEOUT_MS` (default 45s) so forgotten open toggles do not burn minutes.

### 3. Anti-Cheat Correlation Dashboard (`apps/web`)
* Live **Rate-Limit & Quota Meters** (RPM, TPM, daily AI requests, Deepgram seconds, cache hits).
* **Session Management & Outcomes:** Track `Detected by Anti-Cheat` vs `Evaded / Undetected` and store findings per test run.
* **Millisecond Telemetry Timeline:** Correlate exact timestamps of `overlay_shown`, `content_protection_toggled`, `audio_capture_started`, `screenshot_captured`, `ai_query_started`, and `anticheat_flag_observed` against your anti-cheat logs.

---

## Global Hotkeys (Windows Desktop Overlay)

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + Shift + Space` | Show / Hide Overlay |
| `Ctrl + Shift + A` | Quick AI Answer (live transcript context) |
| `Ctrl + Shift + S` | Capture Screen + Explain Code / Screen (Deep model) |
| `Ctrl + Shift + P` | Toggle `WDA_EXCLUDEFROMCAPTURE` (Protected vs Visible) |
| `Ctrl + Shift + I` | Toggle Click-Through Mode |

---

## Prerequisites & Setup

* **Node.js 24+** (uses built-in `node:sqlite`, so no C++ Build Tools / `node-gyp` required on Windows)
* **npm 10+**
* API Keys:
  * `GEMINI_API_KEY` from Google AI Studio
  * `DEEPGRAM_API_KEY` from Deepgram Console
  *(Note: If keys are omitted, the server still boots and runs in safe diagnostic/demo mode for UI & telemetry testing.)*

### 1. Install Dependencies
```powershell
npm install
```

### 2. Configure Environment Variables
```powershell
copy apps\server\.env.example apps\server\.env
copy apps\web\.env.example apps\web\.env.local
copy apps\desktop\.env.example apps\desktop\.env
```
Edit `apps/server/.env` and add your `GEMINI_API_KEY` and `DEEPGRAM_API_KEY`.

### 3. Build Shared Package
```powershell
npm run build:shared
```

### 4. Run All Services (Dev Mode)
```powershell
npm run dev:all
```
Or run individually in separate terminals:
```powershell
npm run dev:server   # Backend API + WS on http://127.0.0.1:4000
npm run dev:web      # Next.js Dashboard on http://localhost:3000
npm run dev:desktop  # Windows Electron Overlay
```

### Default Seeded Test Account
On first boot (`AUTO_SEED_DEMO_USER=true`), the server seeds:
* **Email:** `admin@cluelyclo.local`
* **Password:** `admin1234`

---

## Testing & Verification

```powershell
# Run backend unit & integration tests (rate limiter, cache, context compaction, REST API)
npm test

# Typecheck all workspaces (shared, server, desktop, web)
npm run typecheck

# Full production build across all workspaces
npm run build
```

---

## Debugging Guide (File-by-File)

| Issue Area | Where to Look |
| :--- | :--- |
| **Overlay not hiding in screen share** | `apps/desktop/src/main/overlayWindow.ts` (`setContentProtection`) |
| **System audio not capturing** | `apps/desktop/src/main/audioHandler.ts` & `apps/desktop/src/renderer/services/audioCapture.ts` |
| **Hotkeys conflicting with another app** | `apps/desktop/src/main/hotkeys.ts` |
| **Gemini model / 429 fallback** | `apps/server/src/ai/geminiClient.ts` & `apps/server/src/config.ts` |
| **Rate limit / cooldown tuning** | `apps/server/src/ai/rateLimiter.ts` & `apps/server/.env` |
| **Deepgram audio connection / idle pause** | `apps/server/src/ai/deepgramProxy.ts` |
| **SQLite schema / queries** | `apps/server/src/db/schema.ts` & `apps/server/src/db/repositories/*` |
| **Dashboard API calls** | `apps/web/src/lib/api.ts` |

---

## Cloud Deployment, Dual-Database & Paystack Billing

`apps/server` supports **local SQLite**, **local PostgreSQL**, and **remote server PostgreSQL** using a unified async database client (`apps/server/src/db/client.ts`) that auto-switches based on `DATABASE_URL`:

1. **Local Zero-Setup Mode (SQLite):**
   - Leave `DATABASE_URL=` blank in `apps/server/.env`. Uses Node's built-in `node:sqlite` at `DATABASE_PATH=./data/cluelyclo.db`.
2. **Local or Remote PostgreSQL Mode (`pg`):**
   - Set `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/cluelyclo` for a local PostgreSQL instance, or `DATABASE_URL=postgresql://user:pass@db.example.com:5432/cluelyclo` (with `DB_SSL=true` if required) for a remote server.
   - Schema tables and indexes (`apps/server/src/db/schema.ts`) are created automatically on startup.
3. **Paystack Subscription Billing (`apps/server/src/routes/billing.ts` & `apps/web/src/app/billing/page.tsx`):**
   - `GET /api/billing/plans` — Returns Free, Pro, and Enterprise tiers plus the user's active subscription.
   - `POST /api/billing/initialize` — Starts a Paystack transaction (or runs in Sandbox Mode if `PAYSTACK_SECRET_KEY` is blank).
   - `POST /api/billing/verify` — Verifies the Paystack reference and upgrades the user's quota tier immediately in `AiRateLimiter`.
   - `POST /api/billing/paystack-webhook` — Verifies `x-paystack-signature` (HMAC-SHA512) and handles `charge.success`, `subscription.create`, `subscription.disable`, and `invoice.payment_failed`.
4. **Resend Email OTP Authentication (`apps/server/src/email/resendClient.ts` & `apps/server/src/routes/auth.ts`):**
   - Set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in `apps/server/.env`. (Runs in console sandbox mode if blank.)
   - `POST /api/auth/request-otp` & `POST /api/auth/verify-otp` — Sends single-use 6-digit login codes via Resend and auto-provisions `tester` accounts on verification across both the Next.js dashboard and Electron overlay.
5. **Admin Privileges & System Management (`apps/server/src/routes/admin.ts` & `apps/web/src/app/admin/page.tsx`):**
   - Protected by `requireAdmin` middleware (`apps/server/src/auth/middleware.ts`), returning `403` for non-admin accounts and blocking disabled accounts on login/API calls.
   - Manage users (`GET/POST /api/admin/users`, `PATCH/DELETE /api/admin/users/:id`), switch roles (`admin` / `tester`), suspend/re-enable accounts, override subscription plans (`free` / `pro` / `enterprise`), and inspect team-wide benchmark sessions (`GET /api/admin/sessions` and `GET /api/admin/overview`).
6. **Supabase Hybrid Integration (`supabase/`):**
   - **SQL Schema (`supabase/migrations/001_init.sql`):** Apply to your Supabase project via `supabase db push` or the SQL Editor, and point `DATABASE_URL` in `apps/server/.env` to your Supabase Pooler connection string (SSL is auto-enabled for `supabase.co` / `supabase.com`).
   - **Edge Functions (`supabase/functions/`):**
     - `paystack-webhook`: Verifies Paystack HMAC-SHA512 signatures and upserts `public.subscriptions` via Supabase REST.
     - `send-otp`: Offloads Resend OTP email delivery to Supabase Edge (enable with `SUPABASE_USE_EDGE_EMAIL=true` and `SUPABASE_EDGE_SECRET`).
   - **Supabase Auth JWT Bridge (`apps/server/src/auth/supabaseAuth.ts`):** Set `SUPABASE_JWT_SECRET` (or `SUPABASE_URL` + `SUPABASE_ANON_KEY`) so `requireAuth` and `/ws` also accept Supabase Auth access tokens.

---

## AWS EC2 Production Deployment (`deploy/aws/`)

Ready-to-use deployment files are included in `deploy/aws/`:
- [ecosystem.config.cjs](file:///d:/cluelyclo/deploy/aws/ecosystem.config.cjs): PM2 process config running `apps/server/dist/index.js` on `0.0.0.0:4000`.
- [nginx-cluelyclo.conf](file:///d:/cluelyclo/deploy/aws/nginx-cluelyclo.conf): Nginx reverse proxy with WebSocket `Upgrade` headers and 3600s timeouts for Deepgram/Gemini streams.
- [deploy-ec2.sh](file:///d:/cluelyclo/deploy/aws/deploy-ec2.sh): Builds `@cluelyclo/shared` and `apps/server`, reloads PM2, and verifies `/health`.

### Quick EC2 Steps
1. SSH into your Ubuntu EC2 instance, install Node 24+, Nginx, and PM2 (`npm i -g pm2`).
2. Clone the repo and create `apps/server/.env` with your production Supabase, Gemini, Deepgram, Paystack, and Resend keys.
3. Run `bash deploy/aws/deploy-ec2.sh`.
4. Install [nginx-cluelyclo.conf](file:///d:/cluelyclo/deploy/aws/nginx-cluelyclo.conf) and enable HTTPS/WSS via Certbot (`sudo certbot --nginx -d api.your-domain.com`).
