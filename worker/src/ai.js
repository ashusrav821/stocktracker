// Generates a short, plain-English trend commentary using Claude Haiku.
// Falls back to a templated summary if no API key is configured or the call fails.

export async function generateAiCommentary(env, { symbol, price, rsi, ma50, ma200, support, resistance, signal }) {
  const fallback = templatedSummary({ symbol, price, rsi, ma50, ma200, support, resistance, signal });

  if (!env.ANTHROPIC_API_KEY) {
    return fallback;
  }

  const prompt = `You are a concise stock trend assistant. Given this data for ${symbol}:
- Current price: $${price}
- RSI (14): ${rsi}
- 50-day MA: $${ma50}
- 200-day MA: $${ma200}
- Support level: $${support}
- Resistance level: $${resistance}
- Computed signal: ${signal}

Write a 2-3 sentence plain-English trend summary for a casual investor. Mention whether conditions look like a potential entry or exit point, referencing the indicators. Do not give direct financial advice or guarantees - frame it as "may suggest" / "could indicate". Keep it under 60 words.`;

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 200,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!res.ok) return fallback;

    const data = await res.json();
    const text = data.content?.find((b) => b.type === 'text')?.text;
    return text?.trim() || fallback;
  } catch {
    return fallback;
  }
}

function templatedSummary({ symbol, price, rsi, ma50, ma200, support, resistance, signal }) {
  if (signal === 'Buy zone') {
    return `${symbol} is trading near $${price}, close to its support level of $${support}, with RSI at ${rsi}. This may suggest the stock is oversold and could be approaching a potential entry point, though confirmation above the 50-day MA ($${ma50}) would strengthen the case.`;
  }
  if (signal === 'Sell zone') {
    return `${symbol} is trading near $${price}, close to its resistance level of $${resistance}, with RSI at ${rsi}. This may indicate overbought conditions, which could be a point to consider taking profits or tightening stops.`;
  }
  return `${symbol} is trading near $${price}, between its support ($${support}) and resistance ($${resistance}) levels, with RSI at ${rsi}. No strong signal currently - it may be worth waiting for a clearer move toward either level.`;
}
