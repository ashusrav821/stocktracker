// All functions take an array of closing prices ordered oldest -> newest.

export function simpleMovingAverage(closes, period) {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  const sum = slice.reduce((a, b) => a + b, 0);
  return sum / period;
}

// Standard Wilder RSI (14-period default)
export function relativeStrengthIndex(closes, period = 14) {
  if (closes.length < period + 1) return null;

  let gains = 0;
  let losses = 0;

  // initial average gain/loss over the first `period` changes
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change >= 0) gains += change;
    else losses -= change;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  // smooth over the rest using Wilder's method
  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

// Simple support/resistance: lowest low and highest high over the lookback window
export function supportResistance(lows, highs, lookback = 60) {
  const lowSlice = lows.slice(-lookback);
  const highSlice = highs.slice(-lookback);
  if (lowSlice.length === 0 || highSlice.length === 0) return { support: null, resistance: null };

  return {
    support: Math.min(...lowSlice),
    resistance: Math.max(...highSlice),
  };
}

// Combine indicators into a simple buy/hold/sell signal.
// This is intentionally simple - a starting point, not financial advice.
export function deriveSignal({ price, rsi, ma50, ma200, support, resistance }) {
  if (rsi == null || ma50 == null) {
    return { signal: 'Hold', kind: 'hold' };
  }

  const nearSupport = support != null && price <= support * 1.02;
  const nearResistance = resistance != null && price >= resistance * 0.98;
  const aboveLongTrend = ma200 != null ? price > ma200 : true;

  if (rsi < 30 && nearSupport) {
    return { signal: 'Buy zone', kind: 'buy' };
  }

  if (rsi > 70 && nearResistance) {
    return { signal: 'Sell zone', kind: 'sell' };
  }

  if (rsi < 35 && aboveLongTrend) {
    return { signal: 'Buy zone', kind: 'buy' };
  }

  if (rsi > 65 && !aboveLongTrend) {
    return { signal: 'Sell zone', kind: 'sell' };
  }

  return { signal: 'Hold', kind: 'hold' };
}
