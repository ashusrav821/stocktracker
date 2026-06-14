import { corsHeaders, jsonResponse, errorResponse, cached, finnhubFetch } from './utils.js';
import { simpleMovingAverage, relativeStrengthIndex, supportResistance, deriveSignal } from './indicators.js';
import { generateAiCommentary } from './ai.js';

const RANGE_TO_DAYS = {
  '1D': 2,
  '1W': 7,
  '1M': 30,
  '1Y': 365,
};

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);

    try {
      switch (url.pathname) {
        case '/quote':
          return handleQuote(request, env, url);
        case '/candles':
          return handleCandles(request, env, url);
        case '/trend':
          return handleTrend(request, env, url);
        case '/search':
          return handleSearch(request, env, url);
        case '/health':
          return jsonResponse({ status: 'ok' }, request, env);
        default:
          return errorResponse('Not found', request, env, 404);
      }
    } catch (err) {
      return errorResponse(err.message || 'Internal error', request, env, 500);
    }
  },
};

// GET /quote?symbol=AAPL
async function handleQuote(request, env, url) {
  const symbol = (url.searchParams.get('symbol') || '').toUpperCase().trim();
  if (!symbol) return errorResponse('Missing symbol', request, env);

  const data = await cached(env, `quote:${symbol}`, 30, async () => {
    const [quote, profile] = await Promise.all([
      finnhubFetch(env, '/quote', { symbol }),
      finnhubFetch(env, '/stock/profile2', { symbol }),
    ]);

    if (quote.c == null || quote.c === 0) {
      return { error: `No quote data for ${symbol}` };
    }

    const changePercent = quote.pc ? ((quote.c - quote.pc) / quote.pc) * 100 : 0;

    return {
      symbol,
      name: profile.name || symbol,
      price: quote.c,
      changePercent: Number(changePercent.toFixed(2)),
      open: quote.o,
      high: quote.h,
      low: quote.l,
      previousClose: quote.pc,
      currency: profile.currency || 'USD',
    };
  });

  if (data.error) return errorResponse(data.error, request, env, 404);
  return jsonResponse(data, request, env);
}

// GET /candles?symbol=AAPL&range=1M
async function handleCandles(request, env, url) {
  const symbol = (url.searchParams.get('symbol') || '').toUpperCase().trim();
  const range = (url.searchParams.get('range') || '1M').toUpperCase();
  if (!symbol) return errorResponse('Missing symbol', request, env);

  const days = RANGE_TO_DAYS[range] || 30;
  const resolution = range === '1D' ? '5' : range === '1W' ? '30' : 'D';

  const data = await cached(env, `candles:${symbol}:${range}`, 60, async () => {
    const to = Math.floor(Date.now() / 1000);
    const from = to - days * 24 * 60 * 60;

    const candles = await finnhubFetch(env, '/stock/candle', {
      symbol,
      resolution,
      from,
      to,
    });

    if (candles.s !== 'ok') {
      return { error: `No candle data for ${symbol}` };
    }

    return {
      symbol,
      range,
      resolution,
      timestamps: candles.t,
      open: candles.o,
      high: candles.h,
      low: candles.l,
      close: candles.c,
      volume: candles.v,
    };
  });

  if (data.error) return errorResponse(data.error, request, env, 404);
  return jsonResponse(data, request, env);
}

// GET /trend?symbol=AAPL&ai=true
async function handleTrend(request, env, url) {
  const symbol = (url.searchParams.get('symbol') || '').toUpperCase().trim();
  const includeAi = url.searchParams.get('ai') !== 'false';
  if (!symbol) return errorResponse('Missing symbol', request, env);

  const data = await cached(env, `trend:${symbol}`, 300, async () => {
    const to = Math.floor(Date.now() / 1000);
    const from = to - 260 * 24 * 60 * 60; // ~260 trading days for 200-day MA

    const [candles, quote] = await Promise.all([
      finnhubFetch(env, '/stock/candle', { symbol, resolution: 'D', from, to }),
      finnhubFetch(env, '/quote', { symbol }),
    ]);

    if (candles.s !== 'ok' || candles.c.length < 15) {
      return { error: `Not enough data to compute trend for ${symbol}` };
    }

    const closes = candles.c;
    const lows = candles.l;
    const highs = candles.h;
    const price = quote.c ?? closes[closes.length - 1];

    const rsi = relativeStrengthIndex(closes, 14);
    const ma50 = simpleMovingAverage(closes, 50);
    const ma200 = simpleMovingAverage(closes, 200);
    const { support, resistance } = supportResistance(lows, highs, 60);

    const round2 = (n) => (n == null ? null : Number(n.toFixed(2)));

    const rounded = {
      price: round2(price),
      rsi: round2(rsi),
      ma50: round2(ma50),
      ma200: round2(ma200),
      support: round2(support),
      resistance: round2(resistance),
    };

    const { signal, kind } = deriveSignal(rounded);

    return {
      symbol,
      ...rounded,
      signal,
      kind,
    };
  });

  if (data.error) return errorResponse(data.error, request, env, 404);

  if (!includeAi) {
    return jsonResponse({ ...data, aiSummary: null }, request, env);
  }

  // AI commentary cached separately with a longer TTL to limit API usage
  const aiSummary = await cached(env, `ai:${symbol}:${data.signal}`, 1800, () =>
    generateAiCommentary(env, data)
  );

  return jsonResponse({ ...data, aiSummary }, request, env);
}

// GET /search?q=apple
async function handleSearch(request, env, url) {
  const q = (url.searchParams.get('q') || '').trim();
  if (!q) return errorResponse('Missing query', request, env);

  const data = await cached(env, `search:${q.toLowerCase()}`, 3600, async () => {
    const result = await finnhubFetch(env, '/search', { q });
    const matches = (result.result || [])
      .filter((r) => r.type === 'Common Stock')
      .slice(0, 8)
      .map((r) => ({ symbol: r.symbol, name: r.description }));

    return { matches };
  });

  return jsonResponse(data, request, env);
}
