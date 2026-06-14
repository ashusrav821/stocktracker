# Stock Tracker (PWA)

Installable web app with 4 screens: Watchlist, Stock Detail, Alerts, Trend Analysis.
Now wired to a live Cloudflare Worker backend (`stock-tracker-worker/`) backed by
Finnhub for real-time quotes and computed technical indicators.

## Setup

### 1. Deploy the backend first

See `../stock-tracker-worker/README.md`. You need:
- A Finnhub API key (free, sign up at finnhub.io)
- A deployed Cloudflare Worker URL

### 2. Point the frontend at your Worker

Edit `app.js`, update the first line:

```js
const API_BASE = 'https://stock-tracker-api.YOUR_SUBDOMAIN.workers.dev';
```

For local dev against `wrangler dev`, use `http://localhost:8787`.

### 3. Run locally

```bash
npx serve .
```

## What's wired up now

- **Watchlist**: loads real quotes from `/quote` on startup, auto-refreshes every 60s,
  persisted to `localStorage` so your list survives reloads
- **Add stock**: type a symbol or company name, live search via `/search`, tap a
  result (or press Add) to fetch its quote and add it
- **Delete stock**: removes from watchlist and persists
- **Stock detail**: shows live price/change, fetches `/candles` for the selected
  range to compute 52w-style range and total volume (chart itself still a placeholder)
- **Trend screen**: fetches `/trend` per symbol - RSI, 50/200-day MA, support/resistance,
  buy/hold/sell signal, and AI commentary (Claude Haiku, or templated fallback)
- **Alerts**: still local-only (added/toggled/deleted, persisted to localStorage) -
  actual alert evaluation + push/email delivery is a backend feature not yet built
- Installable as a PWA with offline shell caching

## Not yet wired up

- Real charts (candlestick/line) - currently shows computed stats only
- Alert evaluation cron + push/email delivery (would live in the Worker)
- Multi-device sync (currently per-browser via localStorage)
