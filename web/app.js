// ===== Config =====
// Point this at your deployed Worker (or http://localhost:8787 during dev)
const API_BASE = 'https://stock-tracker-api.YOUR_SUBDOMAIN.workers.dev';

// ===== State =====
const DEFAULT_SYMBOLS = ['AAPL', 'TSLA', 'NVDA'];
const WATCHLIST_KEY = 'stockTrackerWatchlist';
const ALERTS_KEY = 'stockTrackerAlerts';

let stocks = []; // [{ symbol, name, price, changePercent, ... }]
let alerts = loadAlerts();
let selectedTrendSymbol = null;
let currentRange = '1D';
let activeDetailSymbol = null;
let refreshTimer = null;

// ===== Persistence (watchlist + alerts) =====
function loadWatchlistSymbols() {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULT_SYMBOLS;
}

function saveWatchlistSymbols() {
  localStorage.setItem(WATCHLIST_KEY, JSON.stringify(stocks.map((s) => s.symbol)));
}

function loadAlerts() {
  try {
    const raw = localStorage.getItem(ALERTS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [
    { id: '1', symbol: 'AAPL', description: 'Price above $210', delivery: 'Push notification', enabled: true },
    { id: '2', symbol: 'TSLA', description: 'RSI below 30', delivery: 'Email + push', enabled: true },
  ];
}

function saveAlerts() {
  localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts));
}

// ===== API helpers =====
async function apiGet(path) {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  return res.json();
}

async function fetchQuote(symbol) {
  return apiGet(`/quote?symbol=${encodeURIComponent(symbol)}`);
}

async function fetchCandles(symbol, range) {
  return apiGet(`/candles?symbol=${encodeURIComponent(symbol)}&range=${range}`);
}

async function fetchTrend(symbol) {
  return apiGet(`/trend?symbol=${encodeURIComponent(symbol)}&ai=true`);
}

async function searchSymbols(query) {
  return apiGet(`/search?q=${encodeURIComponent(query)}`);
}

// ===== Navigation =====
const screens = document.querySelectorAll('.screen');
const tabButtons = document.querySelectorAll('.tab-btn');

function showScreen(name) {
  screens.forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
  tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.screen === name));
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => showScreen(btn.dataset.screen));
});

document.getElementById('detail-back-btn').addEventListener('click', () => {
  showScreen('watchlist');
});

// ===== Watchlist =====
const watchlistList = document.getElementById('watchlist-list');
const watchlistEmpty = document.getElementById('watchlist-empty');

function renderWatchlist() {
  watchlistList.innerHTML = '';
  watchlistEmpty.hidden = stocks.length > 0;

  stocks.forEach((stock) => {
    const li = document.createElement('li');
    li.className = 'stock-row';

    const isUp = stock.changePercent >= 0;
    const priceDisplay = stock.loading ? '...' : `$${stock.price.toFixed(2)}`;
    const changeDisplay = stock.loading
      ? ''
      : `${isUp ? '+' : ''}${stock.changePercent.toFixed(1)}%`;

    li.innerHTML = `
      <div class="stock-row__main">
        <p class="stock-row__symbol">${stock.symbol}</p>
        <p class="stock-row__name">${stock.loading ? 'Loading...' : stock.name}</p>
      </div>
      <div class="stock-row__price-block">
        <p class="stock-row__price">${priceDisplay}</p>
        <p class="stock-row__change ${isUp ? 'up' : 'down'}">${changeDisplay}</p>
      </div>
      <button class="delete-btn" aria-label="Remove ${stock.symbol}">
        <svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6h12z"/></svg>
      </button>
    `;

    li.querySelector('.stock-row__main').addEventListener('click', () => openDetail(stock));
    li.querySelector('.stock-row__price-block').addEventListener('click', () => openDetail(stock));
    li.querySelector('.delete-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm(`Remove ${stock.symbol} from your watchlist?`)) {
        stocks = stocks.filter((s) => s.symbol !== stock.symbol);
        saveWatchlistSymbols();
        renderWatchlist();
        renderTrendChips();
      }
    });

    watchlistList.appendChild(li);
  });
}

async function refreshQuotes() {
  await Promise.all(
    stocks.map(async (stock) => {
      try {
        const quote = await fetchQuote(stock.symbol);
        Object.assign(stock, {
          name: quote.name,
          price: quote.price,
          changePercent: quote.changePercent,
          open: quote.open,
          high: quote.high,
          low: quote.low,
          previousClose: quote.previousClose,
          loading: false,
          error: null,
        });
      } catch (err) {
        stock.loading = false;
        stock.error = err.message;
      }
    })
  );
  renderWatchlist();

  if (activeDetailSymbol) {
    const updated = stocks.find((s) => s.symbol === activeDetailSymbol);
    if (updated && !updated.loading) renderDetailHeader(updated);
  }
}

function startAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  // 60s interval keeps us well within Finnhub's 60 calls/min, even with the Worker cache
  refreshTimer = setInterval(refreshQuotes, 60000);
}

// ===== Stock detail =====
function renderDetailHeader(stock) {
  document.getElementById('detail-symbol').textContent = stock.symbol;
  document.getElementById('detail-name').textContent = stock.name;
  document.getElementById('detail-price').textContent = `$${stock.price.toFixed(2)}`;

  const isUp = stock.changePercent >= 0;
  const changeEl = document.getElementById('detail-change');
  changeEl.textContent = `${isUp ? '+' : ''}${stock.changePercent.toFixed(1)}% today`;
  changeEl.className = `detail-change ${isUp ? 'up' : 'down'}`;
}

async function openDetail(stock) {
  activeDetailSymbol = stock.symbol;
  renderDetailHeader(stock);

  document.getElementById('detail-range').textContent = '$- - $-';
  document.getElementById('detail-volume').textContent = '-';

  currentRange = '1D';
  updateRangeButtons();
  document.getElementById('detail-range-label').textContent = currentRange;

  showScreen('detail');
  await loadCandleStats(stock.symbol, currentRange);
}

async function loadCandleStats(symbol, range) {
  const placeholderText = document.querySelector('#screen-detail .chart-placeholder span:last-child');
  placeholderText.textContent = `Loading ${range} data...`;

  try {
    const data = await fetchCandles(symbol, range);
    const highs = data.high || [];
    const lows = data.low || [];
    const volumes = data.volume || [];

    if (highs.length && lows.length) {
      const rangeHigh = Math.max(...highs);
      const rangeLow = Math.min(...lows);
      document.getElementById('detail-range').textContent = `$${rangeLow.toFixed(2)} - $${rangeHigh.toFixed(2)}`;
    }

    if (volumes.length) {
      const totalVolume = volumes.reduce((a, b) => a + b, 0);
      document.getElementById('detail-volume').textContent = formatVolume(totalVolume);
    }

    placeholderText.textContent = `Price chart placeholder (${range})`;
  } catch (err) {
    placeholderText.textContent = `Couldn't load ${range} data: ${err.message}`;
  }
}

function formatVolume(v) {
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return `${v}`;
}

const rangeRow = document.getElementById('range-row');
rangeRow.addEventListener('click', async (e) => {
  const btn = e.target.closest('.range-btn');
  if (!btn || !activeDetailSymbol) return;
  currentRange = btn.dataset.range;
  document.getElementById('detail-range-label').textContent = currentRange;
  updateRangeButtons();
  await loadCandleStats(activeDetailSymbol, currentRange);
});

function updateRangeButtons() {
  rangeRow.querySelectorAll('.range-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.range === currentRange);
  });
}

document.getElementById('detail-alert-btn').addEventListener('click', () => {
  document.getElementById('add-alert-symbol').value = activeDetailSymbol || '';
  document.getElementById('add-alert-condition').value = '';
  addAlertModal.hidden = false;
});

// ===== Alerts =====
const alertsList = document.getElementById('alerts-list');
const alertsEmpty = document.getElementById('alerts-empty');

function renderAlerts() {
  alertsList.innerHTML = '';
  alertsEmpty.hidden = alerts.length > 0;

  alerts.forEach((a) => {
    const li = document.createElement('li');
    li.className = 'alert-row';
    li.innerHTML = `
      <div class="alert-row__main">
        <p class="alert-row__title">${a.symbol} - ${a.description}</p>
        <p class="alert-row__sub">${a.delivery}</p>
      </div>
      <label class="switch">
        <input type="checkbox" ${a.enabled ? 'checked' : ''} aria-label="Toggle alert for ${a.symbol}" />
        <span class="switch-track"></span>
        <span class="switch-thumb"></span>
      </label>
    `;

    li.querySelector('input').addEventListener('change', (e) => {
      a.enabled = e.target.checked;
      saveAlerts();
    });

    let pressTimer;
    li.querySelector('.alert-row__main').addEventListener('pointerdown', () => {
      pressTimer = setTimeout(() => {
        if (confirm('Delete this alert?')) {
          alerts = alerts.filter((x) => x.id !== a.id);
          saveAlerts();
          renderAlerts();
        }
      }, 600);
    });
    ['pointerup', 'pointerleave'].forEach((evt) =>
      li.querySelector('.alert-row__main').addEventListener(evt, () => clearTimeout(pressTimer))
    );

    alertsList.appendChild(li);
  });
}

// ===== Trend screen =====
const trendSymbolRow = document.getElementById('trend-symbol-row');

function renderTrendChips() {
  trendSymbolRow.innerHTML = '';

  if (!selectedTrendSymbol || !stocks.find((s) => s.symbol === selectedTrendSymbol)) {
    selectedTrendSymbol = stocks[0]?.symbol || null;
  }

  stocks.forEach((s) => {
    const chip = document.createElement('button');
    chip.className = `chip ${s.symbol === selectedTrendSymbol ? 'active' : ''}`;
    chip.textContent = s.symbol;
    chip.addEventListener('click', () => {
      selectedTrendSymbol = s.symbol;
      renderTrendChips();
      loadTrend(s.symbol);
    });
    trendSymbolRow.appendChild(chip);
  });

  if (selectedTrendSymbol) {
    loadTrend(selectedTrendSymbol);
  } else {
    setTrendEmpty();
  }
}

function setTrendEmpty() {
  document.getElementById('trend-title').textContent = 'Trend signal';
  document.getElementById('trend-signal-value').textContent = '-';
  document.getElementById('trend-rsi').textContent = '-';
  document.getElementById('trend-ma50').textContent = '-';
  document.getElementById('trend-ma200').textContent = '-';
  document.getElementById('trend-support').textContent = '-';
  document.getElementById('trend-resistance').textContent = '-';
  document.getElementById('trend-ai-text').textContent = 'Add a stock to your watchlist to see trend analysis.';
  document.getElementById('trend-signal-card').className = 'stat-card signal-card';
}

async function loadTrend(symbol) {
  document.getElementById('trend-title').textContent = `${symbol} trend signal`;
  document.getElementById('trend-ai-text').textContent = 'Loading AI commentary...';

  try {
    const data = await fetchTrend(symbol);

    document.getElementById('trend-signal-value').textContent = data.signal;
    document.getElementById('trend-rsi').textContent = data.rsi ?? '-';
    document.getElementById('trend-ma50').textContent = data.ma50 != null ? `$${data.ma50.toFixed(2)}` : '-';
    document.getElementById('trend-ma200').textContent = data.ma200 != null ? `$${data.ma200.toFixed(2)}` : '-';
    document.getElementById('trend-support').textContent = data.support != null ? `$${data.support.toFixed(2)}` : '-';
    document.getElementById('trend-resistance').textContent = data.resistance != null ? `$${data.resistance.toFixed(2)}` : '-';
    document.getElementById('trend-ai-text').textContent = data.aiSummary || 'No commentary available.';
    document.getElementById('trend-signal-card').className = `stat-card signal-card ${data.kind}`;
  } catch (err) {
    document.getElementById('trend-signal-value').textContent = '-';
    document.getElementById('trend-ai-text').textContent = `Couldn't load trend data: ${err.message}`;
    document.getElementById('trend-signal-card').className = 'stat-card signal-card';
  }
}

// ===== Add stock modal =====
const addStockModal = document.getElementById('add-stock-modal');
const addStockInput = document.getElementById('add-stock-input');
const addStockResults = document.createElement('div');
addStockResults.className = 'search-results';
addStockInput.insertAdjacentElement('afterend', addStockResults);

let searchDebounce;

document.getElementById('add-stock-btn').addEventListener('click', () => {
  addStockInput.value = '';
  addStockResults.innerHTML = '';
  addStockModal.hidden = false;
  addStockInput.focus();
});

document.getElementById('add-stock-cancel').addEventListener('click', () => {
  addStockModal.hidden = true;
});

addStockInput.addEventListener('input', () => {
  clearTimeout(searchDebounce);
  const query = addStockInput.value.trim();
  if (query.length < 1) {
    addStockResults.innerHTML = '';
    return;
  }
  searchDebounce = setTimeout(async () => {
    try {
      const { matches } = await searchSymbols(query);
      renderSearchResults(matches || []);
    } catch {
      addStockResults.innerHTML = '';
    }
  }, 350);
});

function renderSearchResults(matches) {
  addStockResults.innerHTML = '';
  matches.forEach((m) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'search-result';
    item.innerHTML = `<span class="search-result__symbol">${m.symbol}</span><span class="search-result__name">${m.name}</span>`;
    item.addEventListener('click', () => addStockToWatchlist(m.symbol));
    addStockResults.appendChild(item);
  });
}

document.getElementById('add-stock-confirm').addEventListener('click', () => {
  const symbol = addStockInput.value.trim().toUpperCase();
  if (!symbol) return;
  addStockToWatchlist(symbol);
});

addStockInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('add-stock-confirm').click();
});

async function addStockToWatchlist(symbol) {
  symbol = symbol.toUpperCase().trim();
  if (!symbol) return;

  if (stocks.some((s) => s.symbol === symbol)) {
    alert(`${symbol} is already in your watchlist.`);
    return;
  }

  const placeholder = {
    symbol,
    name: symbol,
    price: 0,
    changePercent: 0,
    loading: true,
  };
  stocks.push(placeholder);
  saveWatchlistSymbols();
  renderWatchlist();
  renderTrendChips();
  addStockModal.hidden = true;

  try {
    const quote = await fetchQuote(symbol);
    Object.assign(placeholder, {
      name: quote.name,
      price: quote.price,
      changePercent: quote.changePercent,
      loading: false,
    });
  } catch (err) {
    stocks = stocks.filter((s) => s.symbol !== symbol);
    saveWatchlistSymbols();
    alert(`Couldn't find data for ${symbol}: ${err.message}`);
  }

  renderWatchlist();
  renderTrendChips();
}

// ===== Add alert modal =====
const addAlertModal = document.getElementById('add-alert-modal');
const addAlertSymbol = document.getElementById('add-alert-symbol');
const addAlertCondition = document.getElementById('add-alert-condition');

document.getElementById('add-alert-btn').addEventListener('click', () => {
  addAlertSymbol.value = '';
  addAlertCondition.value = '';
  addAlertModal.hidden = false;
  addAlertSymbol.focus();
});

document.getElementById('add-alert-cancel').addEventListener('click', () => {
  addAlertModal.hidden = true;
});

document.getElementById('add-alert-confirm').addEventListener('click', () => {
  const symbol = addAlertSymbol.value.trim().toUpperCase();
  const condition = addAlertCondition.value.trim();
  if (!symbol || !condition) return;

  alerts.push({
    id: Date.now().toString(),
    symbol,
    description: condition,
    delivery: 'Push + email',
    enabled: true,
  });

  saveAlerts();
  renderAlerts();
  addAlertModal.hidden = true;
});

// ===== PWA install prompt =====
let deferredPrompt;
const installBanner = document.getElementById('install-banner');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  if (!localStorage.getItem('installDismissed')) {
    installBanner.hidden = false;
  }
});

document.getElementById('install-btn').addEventListener('click', async () => {
  installBanner.hidden = true;
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
  }
});

document.getElementById('install-dismiss').addEventListener('click', () => {
  installBanner.hidden = true;
  localStorage.setItem('installDismissed', '1');
});

// ===== Service worker =====
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  });
}

// ===== Init =====
async function init() {
  const symbols = loadWatchlistSymbols();
  stocks = symbols.map((symbol) => ({
    symbol,
    name: symbol,
    price: 0,
    changePercent: 0,
    loading: true,
  }));

  renderWatchlist();
  renderAlerts();
  renderTrendChips();

  await refreshQuotes();
  renderTrendChips();
  startAutoRefresh();
}

init();
