# Stock Tracker API (Cloudflare Worker)

Backend for the Stock Tracker PWA. Proxies and caches Finnhub data, computes trend
indicators (RSI, moving averages, support/resistance), and generates AI commentary
via Claude Haiku.

## Endpoints

- `GET /quote?symbol=AAPL` - current price, change %, name
- `GET /candles?symbol=AAPL&range=1D|1W|1M|1Y` - OHLCV history for charts
- `GET /trend?symbol=AAPL&ai=true|false` - RSI, MA50/MA200, support/resistance, signal, AI summary
- `GET /search?q=apple` - symbol search for the "add stock" flow
- `GET /health` - health check

## Setup

### 1. Get a Finnhub API key

Sign up at https://finnhub.io/register, verify your email, and copy your API
key from the dashboard. Free tier: 60 calls/minute.

### 2. Install dependencies

```bash
npm install
```

### 3. Create the KV namespace

```bash
npx wrangler kv namespace create STOCK_CACHE
```

Copy the returned `id` into `wrangler.toml` under `[[kv_namespaces]]`.

### 4. Set secrets

```bash
npx wrangler secret put FINNHUB_API_KEY
# paste your Finnhub key when prompted

# Optional - enables AI commentary on the trend screen.
# If omitted, a templated summary is used instead.
npx wrangler secret put ANTHROPIC_API_KEY
```

### 5. Update allowed origins

Edit `ALLOWED_ORIGINS` in `wrangler.toml` to include your deployed frontend URL
(GitHub Pages domain) and any local dev URLs.

### 6. Deploy

```bash
npm run deploy
```

This prints your Worker URL, e.g. `https://stock-tracker-api.<account>.workers.dev`.
Use this as `API_BASE` in the frontend's `app.js`.

## Local development

```bash
npm run dev
```

Runs the Worker locally (default `http://localhost:8787`). Add this URL to
`ALLOWED_ORIGINS` and point the frontend's `API_BASE` at it while developing.

## Caching strategy

To stay well within Finnhub's free 60 calls/minute limit even with multiple
users hitting the Worker:

- `/quote` results cached 30s
- `/candles` results cached 60s
- `/trend` indicator results cached 5 minutes
- AI commentary cached 30 minutes per symbol+signal combination
- `/search` results cached 1 hour

## Notes

- Trend signals (Buy zone / Hold / Sell zone) are derived from simple RSI +
  moving average + support/resistance heuristics. This is a starting point for
  exploration, not financial advice.
- AI commentary explicitly avoids direct recommendations ("may suggest" /
  "could indicate" framing).
