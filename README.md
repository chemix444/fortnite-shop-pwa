# Fortnite Shop Watch

A mobile-first **Progressive Web App (PWA)** for tracking the daily Fortnite Item Shop with **iOS Home Screen Web Push notifications**, watchlist matching (items, sets, and bundles), price caps, quiet hours, and alert history.

---

## Overview & Architecture

- **Framework:** Next.js 16 (App Router, `cacheComponents: true`) with React 19, TypeScript, and Tailwind CSS v4.
- **UI:** Dark obsidian glassmorphism mobile-first PWA (`Shop`, `Watchlist`, `History`, `Settings`) with iOS safe-area insets, live `00:00 UTC` shop-reset countdown, rarity badges, bundle inspection, and in-app toast feedback.
- **Web Push:** Standards-based VAPID Web Push (`web-push` v4) with a zero-dependency service worker (`public/sw.js`) that displays notifications and deep-links straight back to `/?tab=shop&offer=<offerId>`. Expired endpoints (`404`/`410`) are automatically pruned.
- **Fortnite Data:**
  - `GET https://fortnite-api.com/v2/shop` — normalized into sections and entries (handles `brItems`, `tracks`, `instruments`, `cars`, `legoKits`, bundles, banners, and discounts). Cached for 5 minutes in memory and storage with `stale-cache` fallback on errors/429s.
  - `GET https://fortnite-api.com/v2/cosmetics/br` — cached for 12 hours in memory and `os.tmpdir()` with in-flight deduplication and ranked search across cosmetics and sets.
- **Storage Priority** (selected automatically at runtime in `src/lib/db/index.ts`):
  1. **PostgreSQL** (`DATABASE_URL_POOLED` or `DATABASE_URL`) — lazy `pg` pool with automatic `CREATE TABLE IF NOT EXISTS` migrations for `watchlist`, `settings`, `push_subscriptions`, `alert_history`, `rotation_state`, and `shop_cache`.
  2. **Private Vercel Blob** (`BLOB_READ_WRITE_TOKEN`) — stores `state/db.json` and `cache/shop.json` using private access (`access: 'private'`, `useCache: false`, `allowOverwrite: true`).
  3. **Local JSON File** (default fallback) — atomic temp-file writes to `.data/db.json` with an in-process write mutex.
- **Scheduled Checks (`vercel.json`):** Uses Vercel Schedules (static `schedules` targeting `GET /api/cron/check-shop`, authenticated via `Authorization: Bearer <CRON_SECRET>`):
  - `shop-reset-check`: `5 0 * * *` (00:05 UTC primary daily rotation check)
  - `shop-reset-retry`: `20 0 * * *` (00:20 UTC retry in case Fortnite-API flips slightly late)
  - `quiet-hours-flush`: `0 * * * *` (hourly flush for timezone-aware quiet hours and preferred delivery time)

---

## Quick Start & Local Development

### Prerequisites
- Node.js 20+ (tested on Node.js `v26.15.1` / npm `11.21.3`)

### Setup

```bash
npm install
npm run generate:vapid -- --write
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without `DATABASE_URL` or `BLOB_READ_WRITE_TOKEN`, all state is saved locally under `.data/db.json`.

> **Windows PowerShell note:** If execution policy blocks `npm.ps1`/`npx.ps1`, run `npm.cmd` and `npx.cmd` instead.

### Verify Build & Tests

```bash
npm test
npx tsc --noEmit
npm run build
npm run start
```

---

## Environment Variables

Copy `.env.example` to `.env.local` (or run `npm run generate:vapid -- --write`). **Never commit `.env.local` or real secrets.**

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | For Web Push | Base64URL VAPID public key exposed to the browser for `pushManager.subscribe`. |
| `VAPID_PRIVATE_KEY` | For Web Push | Secret VAPID private key used by the server to sign push payloads. |
| `VAPID_SUBJECT` | For Web Push | Contact URI (e.g., `mailto:you@example.com` or `https://your-domain.com`). |
| `DATABASE_URL` | Optional | PostgreSQL connection string (Neon, Supabase, Vercel Postgres). Highest storage priority (also honors `DATABASE_URL_POOLED`). |
| `BLOB_READ_WRITE_TOKEN` | Optional | Vercel Blob read/write token for private Blob storage when Postgres is not configured. |
| `CRON_SECRET` | For Cron | Shared bearer token required by `GET`/`POST /api/cron/check-shop`. Returns `401` if unset or mismatched. |
| `NEXT_PUBLIC_APP_URL` | Optional | Public origin of the deployed app (default `http://localhost:3000`), used for push deep links. |

---

## CLI Scripts

| Command | Description |
| --- | --- |
| `npm run generate:vapid` | Generates a fresh VAPID keypair and `CRON_SECRET` and prints an `.env.local` block without modifying files. |
| `npm run generate:vapid -- --write` | Creates/updates `.env.local` with newly generated VAPID keys and adds `VAPID_SUBJECT` / `CRON_SECRET` if missing. |
| `npm run test:match -- --url <url>` | Calls `POST <url>/api/shop/simulate` (default `http://localhost:3000`) to trigger a simulated match and push notification. Supports optional `--name <itemName>` and `--price <number>`. |
| `npm run test:match -- --direct` | Runs `runShopCheck` offline against a temporary `.data` directory and live Fortnite shop snapshot to verify matching logic without starting the server. |
| `npm test` | Runs the Vitest unit test suite (`src/lib/alerts/__tests__/engine.test.ts`). |

---

## Deployment

### Vercel (Recommended)

1. Push the repository to GitHub and import it into Vercel.
2. Add environment variables in **Project Settings → Environment Variables**:
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT`
   - `CRON_SECRET`
   - `NEXT_PUBLIC_APP_URL` (your `https://<project>.vercel.app` URL)
3. Attach persistent storage:
   - **Option A (recommended for scale):** Connect a Postgres database (Neon / Vercel Postgres / Supabase) and set `DATABASE_URL` (or `DATABASE_URL_POOLED`). Tables are auto-created on first request.
   - **Option B (zero-SQL):** Create a **private** Vercel Blob store and link it so `BLOB_READ_WRITE_TOKEN` is injected.
4. Deploy. Static schedules in `vercel.json` will invoke `GET /api/cron/check-shop` with `Authorization: Bearer <CRON_SECRET>` automatically.
   - *Note:* Vercel Schedules is currently in beta and must be enabled for your Vercel team; if your team does not yet have Schedules enabled, remove `schedules` or call `/api/cron/check-shop` from an external scheduler (e.g., GitHub Actions cron or cron-job.org) with the `Authorization: Bearer <CRON_SECRET>` header.

### Railway / Self-Hosted Node

1. Build and start with Node.js:
   ```bash
   npm ci
   npm run build
   npm run start
   ```
   (Set `PORT` as provided by the host; Next.js honors it automatically.)
2. Configure the same environment variables (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`).
3. Set `DATABASE_URL` to a managed Postgres instance (or mount a persistent volume at `.data/` for single-instance local JSON storage).
4. Trigger scheduled checks externally at `00:05 UTC`, `00:20 UTC`, and hourly `0 * * * *`:
   ```bash
   curl -fsS -H "Authorization: Bearer $CRON_SECRET" \
     "https://your-domain.com/api/cron/check-shop"
   ```

---

## API Overview

| Endpoint | Method(s) | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Health status, active storage backend, VAPID config flag, latest rotation date. |
| `/api/shop` | `GET` | Current normalized shop snapshot (`?refresh=1&search=&type=`). |
| `/api/cosmetics` | `GET` | Search full BR catalog (`?q=&type=&mode=items\|sets&limit=50`). |
| `/api/watchlist` | `GET`, `POST` | List or add/upsert watchlist entries (item, set, or bundle). |
| `/api/watchlist/[id]` | `PATCH`, `DELETE` | Update (`matchScope`, `maxPrice`, `enabled`) or delete a watchlist entry. |
| `/api/settings` | `GET`, `PUT` | Read or update notification rules, quiet hours, timezone, and delivery mode. |
| `/api/push/subscribe` | `GET`, `POST`, `DELETE` | List, register, or remove Web Push device subscriptions. |
| `/api/push/test` | `POST` | Send an immediate test push notification to all registered devices. |
| `/api/history` | `GET`, `DELETE` | Read (optional `?kind=match\|daily_summary\|test\|simulated`) or clear alert history. |
| `/api/shop/check` | `POST` | Run an on-demand shop check and evaluate watchlist matches. |
| `/api/shop/simulate` | `POST` | Send a simulated match notification and record it in history. |
| `/api/cron/check-shop` | `GET`, `POST` | Protected scheduled check endpoint (`Authorization: Bearer <CRON_SECRET>`). |

---

## iOS Home Screen Testing

iOS Safari requires a site to be installed as a standalone Home Screen web app (iOS 16.4+) before Web Push notifications can be requested:

1. Deploy over **HTTPS** (iOS Web Push does not work over plain `http://` LAN IPs).
2. Open your deployed URL in **Safari** on iPhone.
3. Tap the **Share** icon → **Add to Home Screen** → **Add**.
4. Close Safari and open **FN Shop** from your iPhone Home Screen (standalone mode).
5. Go to the **Settings** tab, optionally enter a device label, and tap **Enable Push Notifications**. Approve the iOS permission prompt.
6. Tap **Send Test Notification** to verify immediate push delivery.
7. Tap **Simulate Shop Match** (or run `npm run test:match -- --url https://your-app-url`) to send a realistic match alert.
8. Tap the received notification on your iPhone lock screen / banner — confirm it opens **FN Shop** directly to **Today's Shop** with the matched item detail sheet open.

---

## Project Structure

```text
public/
  manifest.json            # PWA manifest (standalone, portrait, theme #090d16)
  sw.js                    # Service worker (push + notificationclick deep link)
  icons/                   # App icons (180, 192, 512, maskable 512, badge 72)
scripts/
  generate-icons.mjs       # Pure-Node RGBA PNG icon generator
  generate-vapid.ts        # VAPID keypair + CRON_SECRET generator
  seed-test-match.ts       # CLI simulator (--url / --direct)
src/
  app/api/                 # App Router REST & cron endpoints
  components/              # Shop, Watchlist, History, Settings, Modal, Shell UI
  hooks/                   # usePushNotifications hook
  lib/alerts/              # Matching engine, quiet hours, Vitest unit tests
  lib/db/                  # Postgres, private Vercel Blob, and local JSON adapters
  lib/fortnite/            # Fortnite-API v2 shop & cosmetics clients
  lib/push.ts              # Lazy web-push sender & expired subscription pruning
  lib/types.ts             # Shared TypeScript interfaces & defaults
vercel.json                # Static Vercel Schedules configuration
```
