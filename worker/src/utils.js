// ===== CORS helpers =====
export function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim());
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0] || '*';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

export function jsonResponse(data, request, env, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(request, env),
      ...extraHeaders,
    },
  });
}

export function errorResponse(message, request, env, status = 400) {
  return jsonResponse({ error: message }, request, env, status);
}

// ===== KV cache helper =====
// Wraps a fetcher function with a short-lived KV cache to stay within
// Finnhub's free tier (60 calls/min) even with multiple users.
export async function cached(env, key, ttlSeconds, fetcher) {
  const hit = await env.STOCK_CACHE.get(key);
  if (hit) {
    return JSON.parse(hit);
  }

  const fresh = await fetcher();
  // Don't cache error-shaped results
  if (fresh && !fresh.error) {
    await env.STOCK_CACHE.put(key, JSON.stringify(fresh), { expirationTtl: ttlSeconds });
  }
  return fresh;
}

// ===== Finnhub fetch helper =====
export async function finnhubFetch(env, path, params = {}) {
  const url = new URL(`https://finnhub.io/api/v1${path}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  url.searchParams.set('token', env.FINNHUB_API_KEY);

  const res = await fetch(url.toString());
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Finnhub error ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json();
}
