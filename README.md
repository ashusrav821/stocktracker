# Stock Tracker

A stock watchlist, alerts, and trend-analysis app.

- **`web/`** - Installable PWA frontend (HTML/CSS/JS)
- **`worker/`** - Cloudflare Worker API (Finnhub integration, technical indicators, AI commentary)

## Quick start

1. Deploy the backend: see `worker/README.md`
2. Point `web/app.js`'s `API_BASE` at your deployed Worker URL
3. Serve `web/` as a static site (e.g. GitHub Pages) - it's installable as a PWA

## Status

Mock UI -> wired to real Finnhub data for quotes, candles, and trend indicators
(RSI, moving averages, support/resistance, buy/hold/sell signal, AI commentary).

Not yet built: real charts, alert evaluation + push/email delivery backend,
multi-device sync.
