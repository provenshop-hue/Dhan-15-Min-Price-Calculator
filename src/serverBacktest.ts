import { GoogleGenAI, Type } from '@google/genai';
import { getDhanSecurityId, isIndexSymbol } from './data/dhanSecurityMap.js';
import type {
  BacktestDateMatch,
  BacktestMatchMetrics,
  BacktestRule,
  BacktestRuleCondition,
  BacktestStockResult,
  BacktestStrategy,
  BacktestSymbolError
} from './types.js';

export interface BacktestCandle {
  tsSec: number;
  dateStr: string;
  hours: number;
  minutes: number;
  timeStr: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isOpening15m: boolean;
  isSessionClose: boolean;
}

export interface BacktestStockInput {
  symbol: string;
  companyName?: string;
  securityId?: string;
  exchangeSegment?: string;
}

export interface ParsedBacktestQueryResponse {
  explanation: string;
  strategy: BacktestStrategy;
}

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const IST_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: 'numeric',
  minute: 'numeric',
  hour12: false
});

function formatIstYmd(date: Date): string {
  try {
    return IST_DATE_FORMATTER.format(date);
  } catch {
    const ist = new Date(date.getTime() + 19800 * 1000);
    return ist.toISOString().split('T')[0];
  }
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().split('T')[0];
}

function parseDhanTimestamp(tsVal: unknown): {
  tsSec: number;
  dateStr: string;
  hours: number;
  minutes: number;
  timeStr: string;
} | null {
  if (tsVal === undefined || tsVal === null) return null;

  const num = Number(tsVal);
  if (!Number.isNaN(num) && num > 0) {
    const sec = num > 1e11 ? Math.floor(num / 1000) : Math.floor(num);
    const dateObj = new Date(sec * 1000);
    try {
      const formatted = IST_DATETIME_FORMATTER.format(dateObj);
      const parts = formatted.split(', ');
      if (parts.length >= 2) {
        const [dPart, tPart] = parts;
        const [rawH, rawM] = tPart.split(':').map((n) => parseInt(n, 10));
        const hours = rawH === 24 ? 0 : rawH;
        const minutes = rawM || 0;
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const displayH = hours % 12 === 0 ? 12 : hours % 12;
        const displayM = String(minutes).padStart(2, '0');
        return {
          tsSec: sec,
          dateStr: dPart.trim(),
          hours,
          minutes,
          timeStr: `${String(displayH).padStart(2, '0')}:${displayM} ${ampm}`
        };
      }
    } catch {
      const istDate = new Date(sec * 1000 + 19800 * 1000);
      const y = istDate.getUTCFullYear();
      const m = String(istDate.getUTCMonth() + 1).padStart(2, '0');
      const d = String(istDate.getUTCDate()).padStart(2, '0');
      const hours = istDate.getUTCHours();
      const minutes = istDate.getUTCMinutes();
      const ampm = hours >= 12 ? 'PM' : 'AM';
      const displayH = hours % 12 === 0 ? 12 : hours % 12;
      return {
        tsSec: sec,
        dateStr: `${y}-${m}-${d}`,
        hours,
        minutes,
        timeStr: `${String(displayH).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${ampm}`
      };
    }
  }

  if (typeof tsVal === 'string') {
    const match = tsVal.match(/(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
    if (match) {
      const dateStr = match[1];
      const hours = match[2] ? parseInt(match[2], 10) : 15;
      const minutes = match[3] ? parseInt(match[3], 10) : 30;
      const ampm = hours >= 12 ? 'PM' : 'AM';
      const displayH = hours % 12 === 0 ? 12 : hours % 12;
      const tsMs = Date.parse(`${dateStr}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00+05:30`);
      return {
        tsSec: Number.isNaN(tsMs) ? 0 : Math.floor(tsMs / 1000),
        dateStr,
        hours,
        minutes,
        timeStr: match[2] ? `${String(displayH).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${ampm}` : 'Daily Close'
      };
    }
  }

  return null;
}

class DhanAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

async function postDhanChart(
  url: string,
  payload: Record<string, unknown>,
  clientId: string,
  accessToken: string
): Promise<any> {
  let lastError = 'Dhan API request failed';

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'client-id': clientId,
          'access-token': accessToken
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000)
      });

      const body = await res.json().catch(() => null);

      if (res.status === 401 || res.status === 403) {
        const msg = body?.errorMessage || body?.remarks || body?.message || 'Invalid or expired Dhan Client ID / Access Token.';
        throw new DhanAuthError(msg, res.status);
      }

      if (body && typeof body.remarks === 'string') {
        const lower = body.remarks.toLowerCase();
        if (lower.includes('token') || lower.includes('unauthorized') || lower.includes('invalid client')) {
          throw new DhanAuthError(body.remarks, 401);
        }
      }

      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        lastError = 'Dhan API rate limit (429)';
        continue;
      }

      if (!res.ok) {
        lastError = body?.errorMessage || body?.message || body?.remarks || `HTTP ${res.status}`;
        if (res.status >= 500 && attempt < 2) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        return null;
      }

      return body;
    } catch (err: any) {
      if (err instanceof DhanAuthError) {
        throw err;
      }
      lastError = err?.message || 'Network timeout calling Dhan API';
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
  }

  throw new Error(lastError);
}

function appendRawChartToMap(
  raw: any,
  candleMap: Map<string, BacktestCandle>,
  isDaily: boolean
) {
  if (!raw || !Array.isArray(raw.open) || raw.open.length === 0) return;

  const timestamps = raw.start_time || raw.timestamp || raw.t || raw.time || [];
  const len = raw.open.length;

  for (let i = 0; i < len; i++) {
    const o = Number(raw.open[i]);
    const h = Number(raw.high?.[i] ?? o);
    const l = Number(raw.low?.[i] ?? o);
    const c = Number(raw.close?.[i] ?? o);
    const v = Number(raw.volume?.[i] ?? raw.v?.[i] ?? raw.vol?.[i] ?? 0);

    if (!Number.isFinite(o) || !Number.isFinite(c) || o <= 0 || c <= 0) continue;

    const parsed = parseDhanTimestamp(timestamps[i]);
    if (!parsed) continue;

    if (!isDaily) {
      const minsOfDay = parsed.hours * 60 + parsed.minutes;
      if (minsOfDay < 9 * 60 + 15 || minsOfDay > 15 * 60 + 30) continue;
    }

    const dedupKey = isDaily
      ? parsed.dateStr
      : `${parsed.dateStr}_${String(parsed.hours).padStart(2, '0')}:${String(parsed.minutes).padStart(2, '0')}`;

    candleMap.set(dedupKey, {
      tsSec: parsed.tsSec,
      dateStr: parsed.dateStr,
      hours: parsed.hours,
      minutes: parsed.minutes,
      timeStr: isDaily ? 'Daily Close' : parsed.timeStr,
      open: Math.round(o * 100) / 100,
      high: Math.round(h * 100) / 100,
      low: Math.round(l * 100) / 100,
      close: Math.round(c * 100) / 100,
      volume: Math.max(0, Math.round(v)),
      isOpening15m: isDaily,
      isSessionClose: isDaily
    });
  }
}

async function fetchDhanSeriesForStock(
  stock: BacktestStockInput,
  strategy: BacktestStrategy,
  clientId: string,
  accessToken: string,
  defaultSegment: string
): Promise<{ candles: BacktestCandle[]; securityId: string }> {
  const symbol = stock.symbol.trim().toUpperCase();
  const secId = stock.securityId || getDhanSecurityId(symbol);

  if (!secId) {
    throw new Error(`No Dhan Security ID mapped for symbol "${symbol}".`);
  }

  const isIndex = isIndexSymbol(symbol);
  const exchangeSegment = isIndex ? 'IDX_I' : (stock.exchangeSegment || defaultSegment || 'NSE_EQ');
  const instrument = isIndex ? 'INDEX' : exchangeSegment === 'NSE_FNO' ? 'FUTSTK' : 'EQUITY';

  const todayYmd = formatIstYmd(new Date());
  const days = Math.max(1, Math.min(365, Number(strategy.days) || 30));
  const candleMap = new Map<string, BacktestCandle>();

  if (strategy.timeframe === 'daily') {
    const maxMaPeriod = strategy.rules.reduce((acc, r) => Math.max(acc, r.period || 0, r.period2 || 0), 200);
    const warmupCalendarDays = Math.ceil(maxMaPeriod * 1.55) + 40;
    const fromDate = addDaysYmd(todayYmd, -(days + warmupCalendarDays));

    const data = await postDhanChart(
      'https://api.dhan.co/v2/charts/historical',
      {
        securityId: String(secId),
        exchangeSegment,
        instrument,
        expiryCode: 0,
        fromDate,
        toDate: todayYmd
      },
      clientId,
      accessToken
    );

    appendRawChartToMap(data, candleMap, true);
  } else {
    // 15-minute intraday candles with chunking (<= 38 days per request) and warm-up buffer
    const warmupDays = Math.max(35, days > 60 ? 35 : 25);
    const totalFetchDays = days + warmupDays;
    const startYmd = addDaysYmd(todayYmd, -totalFetchDays);

    const chunkRanges: Array<{ fromDate: string; toDate: string }> = [];
    let cursor = startYmd;
    while (cursor <= todayYmd) {
      const candidateEnd = addDaysYmd(cursor, 38);
      const chunkEnd = candidateEnd > todayYmd ? todayYmd : candidateEnd;
      chunkRanges.push({ fromDate: cursor, toDate: chunkEnd });
      if (chunkEnd >= todayYmd) break;
      cursor = addDaysYmd(chunkEnd, 1);
    }

    for (const range of chunkRanges) {
      const data = await postDhanChart(
        'https://api.dhan.co/v2/charts/intraday',
        {
          securityId: String(secId),
          exchangeSegment,
          instrument,
          instrumentType: instrument,
          fromDate: range.fromDate,
          toDate: range.toDate,
          interval: '15'
        },
        clientId,
        accessToken
      );
      appendRawChartToMap(data, candleMap, false);
      if (chunkRanges.length > 1) {
        await new Promise((r) => setTimeout(r, 80));
      }
    }
  }

  const sorted = Array.from(candleMap.values()).sort((a, b) => {
    if (a.tsSec && b.tsSec && a.tsSec !== b.tsSec) return a.tsSec - b.tsSec;
    if (a.dateStr !== b.dateStr) return a.dateStr.localeCompare(b.dateStr);
    return a.hours * 60 + a.minutes - (b.hours * 60 + b.minutes);
  });

  if (strategy.timeframe === '15m' && sorted.length > 0) {
    // Mark opening 15m candle (earliest candle on each date, preferring 09:15) and session close candle
    const byDate = new Map<string, number[]>();
    sorted.forEach((c, idx) => {
      const list = byDate.get(c.dateStr) || [];
      list.push(idx);
      byDate.set(c.dateStr, list);
    });

    for (const indices of byDate.values()) {
      if (indices.length === 0) continue;
      let openingIdx = indices[0];
      const exact915 = indices.find((idx) => sorted[idx].hours === 9 && sorted[idx].minutes === 15);
      if (exact915 !== undefined) openingIdx = exact915;
      sorted[openingIdx].isOpening15m = true;
      sorted[indices[indices.length - 1]].isSessionClose = true;
    }
  }

  return { candles: sorted, securityId: String(secId) };
}

// ============================================================================
// Technical Indicator Series Computation
// ============================================================================

function computeSmaSeries(values: number[], period: number): (number | null)[] {
  const n = values.length;
  const p = Math.max(1, Math.round(period));
  const out: (number | null)[] = new Array(n).fill(null);
  if (n < p) return out;

  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += values[i];
    if (i >= p) sum -= values[i - p];
    if (i >= p - 1) out[i] = sum / p;
  }
  return out;
}

function computeEmaSeries(values: number[], period: number): (number | null)[] {
  const n = values.length;
  const p = Math.max(1, Math.round(period));
  const out: (number | null)[] = new Array(n).fill(null);
  if (n < p) return out;

  let sum = 0;
  for (let i = 0; i < p; i++) sum += values[i];
  let ema = sum / p;
  out[p - 1] = ema;

  const k = 2 / (p + 1);
  for (let i = p; i < n; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function computeRsiSeries(closes: number[], period = 14): (number | null)[] {
  const n = closes.length;
  const p = Math.max(2, Math.round(period));
  const out: (number | null)[] = new Array(n).fill(null);
  if (n <= p) return out;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= p; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }

  let avgGain = gains / p;
  let avgLoss = losses / p;
  out[p] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = p + 1; i < n; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (p - 1) + gain) / p;
    avgLoss = (avgLoss * (p - 1) + loss) / p;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function computeStochasticSeries(
  highs: number[],
  lows: number[],
  closes: number[],
  kPeriod = 14,
  kSmooth = 3,
  dPeriod = 3
): { k: (number | null)[]; d: (number | null)[] } {
  const n = closes.length;
  const kp = Math.max(2, Math.round(kPeriod));
  const ks = Math.max(1, Math.round(kSmooth));
  const dp = Math.max(1, Math.round(dPeriod));

  const rawK: (number | null)[] = new Array(n).fill(null);
  for (let i = kp - 1; i < n; i++) {
    let highestHigh = -Infinity;
    let lowestLow = Infinity;
    for (let j = i - kp + 1; j <= i; j++) {
      if (highs[j] > highestHigh) highestHigh = highs[j];
      if (lows[j] < lowestLow) lowestLow = lows[j];
    }
    const denom = highestHigh - lowestLow;
    rawK[i] = denom <= 0 ? 50 : ((closes[i] - lowestLow) / denom) * 100;
  }

  const smoothK: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (i < kp - 1 + ks - 1) continue;
    let sum = 0;
    let valid = true;
    for (let j = i - ks + 1; j <= i; j++) {
      const val = rawK[j];
      if (val === null) {
        valid = false;
        break;
      }
      sum += val;
    }
    if (valid) smoothK[i] = sum / ks;
  }

  const dLine: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (i < kp - 1 + ks - 1 + dp - 1) continue;
    let sum = 0;
    let valid = true;
    for (let j = i - dp + 1; j <= i; j++) {
      const val = smoothK[j];
      if (val === null) {
        valid = false;
        break;
      }
      sum += val;
    }
    if (valid) dLine[i] = sum / dp;
  }

  return { k: smoothK, d: dLine };
}

function computeMacdSeries(
  closes: number[],
  fast = 12,
  slow = 26,
  signal = 9
): {
  macd: (number | null)[];
  signal: (number | null)[];
  hist: (number | null)[];
} {
  const n = closes.length;
  const f = Math.max(2, Math.round(fast));
  const s = Math.max(f + 1, Math.round(slow));
  const sigP = Math.max(2, Math.round(signal));

  const emaFast = computeEmaSeries(closes, f);
  const emaSlow = computeEmaSeries(closes, s);

  const macd: (number | null)[] = new Array(n).fill(null);
  const validMacdVals: number[] = [];
  const validMacdIndices: number[] = [];

  for (let i = 0; i < n; i++) {
    if (emaFast[i] !== null && emaSlow[i] !== null) {
      const val = (emaFast[i] as number) - (emaSlow[i] as number);
      macd[i] = val;
      validMacdVals.push(val);
      validMacdIndices.push(i);
    }
  }

  const sigOnValid = computeEmaSeries(validMacdVals, sigP);
  const signalArr: (number | null)[] = new Array(n).fill(null);
  const histArr: (number | null)[] = new Array(n).fill(null);

  for (let k = 0; k < validMacdIndices.length; k++) {
    const idx = validMacdIndices[k];
    const sigVal = sigOnValid[k];
    if (sigVal !== null && macd[idx] !== null) {
      signalArr[idx] = sigVal;
      histArr[idx] = (macd[idx] as number) - sigVal;
    }
  }

  return { macd: macd, signal: signalArr, hist: histArr };
}

function computeBollingerSeries(
  closes: number[],
  period = 20,
  stdDevMult = 2
): {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
} {
  const n = closes.length;
  const p = Math.max(2, Math.round(period));
  const mid = computeSmaSeries(closes, p);
  const upper: (number | null)[] = new Array(n).fill(null);
  const lower: (number | null)[] = new Array(n).fill(null);

  for (let i = p - 1; i < n; i++) {
    const mean = mid[i];
    if (mean === null) continue;
    let sqSum = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const diff = closes[j] - mean;
      sqSum += diff * diff;
    }
    const sd = Math.sqrt(sqSum / p);
    upper[i] = mean + stdDevMult * sd;
    lower[i] = mean - stdDevMult * sd;
  }

  return { upper, middle: mid, lower };
}

function round2(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return Math.round(v * 100) / 100;
}

function formatRuleTag(rule: BacktestRule): string {
  if (rule.label && rule.label.trim()) return rule.label.trim();
  const p = rule.period ?? (rule.indicator === 'RSI' ? 14 : rule.indicator === 'BOLLINGER' ? 20 : 20);
  switch (rule.indicator) {
    case 'RSI':
      if (rule.condition === 'between') return `RSI(${p}) ${rule.value ?? 50}–${rule.valueMax ?? 70}`;
      return `RSI(${p}) ${rule.condition.replace(/_/g, ' ')} ${rule.value ?? 50}`;
    case 'STOCHASTIC':
      return `Stoch(${p}) ${rule.condition.replace('stoch_', '').replace(/_/g, ' ')}${rule.value !== undefined ? ` ${rule.value}` : ''}`;
    case 'MACD':
      return `MACD ${rule.condition.replace('macd_', '').replace(/_/g, ' ')}`;
    case 'BOLLINGER':
      return `BB(${p}) ${rule.condition.replace('bb_', '').replace(/_/g, ' ')}`;
    case 'EMA':
    case 'SMA':
      return `${rule.indicator}(${p}${rule.period2 ? `/${rule.period2}` : ''}) ${rule.condition.replace(/_/g, ' ')}`;
    case 'CANDLE_PATTERN':
      return rule.condition === 'open_equal_low'
        ? 'Open = Low'
        : rule.condition === 'open_equal_high'
          ? 'Open = High'
          : rule.condition.replace(/_/g, ' ');
    default:
      return rule.condition;
  }
}

export function evaluateStockStrategy(
  stock: BacktestStockInput,
  candles: BacktestCandle[],
  securityId: string,
  strategy: BacktestStrategy
): BacktestStockResult | null {
  if (candles.length === 0) return null;

  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const volumes = candles.map((c) => c.volume);

  const smaCache = new Map<number, (number | null)[]>();
  const emaCache = new Map<number, (number | null)[]>();
  const rsiCache = new Map<number, (number | null)[]>();
  const stochCache = new Map<string, { k: (number | null)[]; d: (number | null)[] }>();
  const macdCache = new Map<string, { macd: (number | null)[]; signal: (number | null)[]; hist: (number | null)[] }>();
  const bbCache = new Map<string, { upper: (number | null)[]; middle: (number | null)[]; lower: (number | null)[] }>();

  const getSma = (p: number) => {
    const key = Math.max(1, Math.round(p));
    if (!smaCache.has(key)) smaCache.set(key, computeSmaSeries(closes, key));
    return smaCache.get(key)!;
  };
  const getEma = (p: number) => {
    const key = Math.max(1, Math.round(p));
    if (!emaCache.has(key)) emaCache.set(key, computeEmaSeries(closes, key));
    return emaCache.get(key)!;
  };
  const getRsi = (p: number) => {
    const key = Math.max(2, Math.round(p));
    if (!rsiCache.has(key)) rsiCache.set(key, computeRsiSeries(closes, key));
    return rsiCache.get(key)!;
  };
  const getStoch = (kp: number, dp: number) => {
    const key = `${Math.round(kp)}_${Math.round(dp)}`;
    if (!stochCache.has(key)) stochCache.set(key, computeStochasticSeries(highs, lows, closes, kp, 3, dp));
    return stochCache.get(key)!;
  };
  const getMacd = (f: number, s: number, sig: number) => {
    const key = `${Math.round(f)}_${Math.round(s)}_${Math.round(sig)}`;
    if (!macdCache.has(key)) macdCache.set(key, computeMacdSeries(closes, f, s, sig));
    return macdCache.get(key)!;
  };
  const getBb = (p: number, sd: number) => {
    const key = `${Math.round(p)}_${sd}`;
    if (!bbCache.has(key)) bbCache.set(key, computeBollingerSeries(closes, p, sd));
    return bbCache.get(key)!;
  };

  // Standard baseline indicators for result snapshots
  const baseRsi = getRsi(14);
  const baseStoch = getStoch(14, 3);
  const baseMacd = getMacd(12, 26, 9);
  const baseBb = getBb(20, 2);
  const volSma20 = computeSmaSeries(volumes, 20);

  const emaPeriods = new Set<number>([9, 20, 50, 200]);
  const smaPeriods = new Set<number>([20, 50, 200]);

  const activeRules = strategy.rules.filter((r) => r.enabled);
  for (const r of activeRules) {
    if (r.indicator === 'EMA') {
      if (r.period) emaPeriods.add(r.period);
      if (r.period2) emaPeriods.add(r.period2);
    } else if (r.indicator === 'SMA') {
      if (r.period) smaPeriods.add(r.period);
      if (r.period2) smaPeriods.add(r.period2);
    }
  }
  for (const p of emaPeriods) getEma(p);
  for (const p of smaPeriods) getSma(p);

  const todayYmd = formatIstYmd(new Date());
  const days = Math.max(1, Math.min(365, Number(strategy.days) || 30));
  const cutoffDateStr = addDaysYmd(todayYmd, -days);

  const matches: BacktestDateMatch[] = [];
  let candlesAnalyzed = 0;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.dateStr < cutoffDateStr) continue;

    if (strategy.timeframe === '15m') {
      if (strategy.candleScope === 'opening_15m' && !c.isOpening15m) continue;
      if (strategy.candleScope === 'session_close' && !c.isSessionClose) continue;
    }

    candlesAnalyzed++;

    const prevC = i > 0 ? candles[i - 1] : null;
    const isBullish = c.close > c.open || (c.close === c.open && prevC !== null && c.close > prevC.close);
    const isBearish = c.close < c.open || (c.close === c.open && prevC !== null && c.close < prevC.close);

    if (strategy.direction === 'BULLISH' && !isBullish) continue;
    if (strategy.direction === 'BEARISH' && !isBearish) continue;

    const matchedLabels: string[] = [];
    let failedAnd = false;

    for (const rule of activeRules) {
      let passed = false;

      if (rule.indicator === 'RSI') {
        const rsiArr = getRsi(rule.period ?? 14);
        const cur = rsiArr[i];
        const prev = i > 0 ? rsiArr[i - 1] : null;
        const val = rule.value ?? 50;
        const valMax = rule.valueMax ?? 70;

        if (cur !== null) {
          switch (rule.condition) {
            case 'gt': passed = cur > val; break;
            case 'gte': passed = cur >= val; break;
            case 'lt': passed = cur < val; break;
            case 'lte': passed = cur <= val; break;
            case 'between': passed = cur >= Math.min(val, valMax) && cur <= Math.max(val, valMax); break;
            case 'crosses_above': passed = prev !== null && prev <= val && cur > val; break;
            case 'crosses_below': passed = prev !== null && prev >= val && cur < val; break;
          }
        }
      } else if (rule.indicator === 'STOCHASTIC') {
        const stoch = getStoch(rule.period ?? 14, rule.period2 ?? 3);
        const k = stoch.k[i];
        const d = stoch.d[i];
        const prevK = i > 0 ? stoch.k[i - 1] : null;
        const prevD = i > 0 ? stoch.d[i - 1] : null;
        const val = rule.value ?? 20;
        const valMax = rule.valueMax ?? 80;

        if (k !== null && d !== null) {
          switch (rule.condition) {
            case 'stoch_k_gt': passed = k > val; break;
            case 'stoch_k_lt': passed = k < val; break;
            case 'stoch_k_between': passed = k >= Math.min(val, valMax) && k <= Math.max(val, valMax); break;
            case 'stoch_d_gt': passed = d > val; break;
            case 'stoch_d_lt': passed = d < val; break;
            case 'stoch_k_cross_above_d': passed = prevK !== null && prevD !== null && prevK <= prevD && k > d; break;
            case 'stoch_k_cross_below_d': passed = prevK !== null && prevD !== null && prevK >= prevD && k < d; break;
            case 'stoch_overbought': passed = k >= (rule.value ?? 80); break;
            case 'stoch_oversold': passed = k <= (rule.value ?? 20); break;
          }
        }
      } else if (rule.indicator === 'MACD') {
        const macdObj = getMacd(rule.period ?? 12, rule.period2 ?? 26, rule.signalPeriod ?? 9);
        const m = macdObj.macd[i];
        const s = macdObj.signal[i];
        const h = macdObj.hist[i];
        const prevM = i > 0 ? macdObj.macd[i - 1] : null;
        const prevS = i > 0 ? macdObj.signal[i - 1] : null;
        const prevH = i > 0 ? macdObj.hist[i - 1] : null;

        if (m !== null && s !== null && h !== null) {
          switch (rule.condition) {
            case 'macd_cross_above_signal': passed = prevM !== null && prevS !== null && prevM <= prevS && m > s; break;
            case 'macd_cross_below_signal': passed = prevM !== null && prevS !== null && prevM >= prevS && m < s; break;
            case 'macd_above_signal': passed = m > s; break;
            case 'macd_below_signal': passed = m < s; break;
            case 'macd_above_zero': passed = m > 0; break;
            case 'macd_below_zero': passed = m < 0; break;
            case 'macd_hist_positive': passed = h > 0; break;
            case 'macd_hist_negative': passed = h < 0; break;
            case 'macd_hist_rising': passed = prevH !== null && h > prevH; break;
          }
        }
      } else if (rule.indicator === 'BOLLINGER') {
        const bb = getBb(rule.period ?? 20, rule.stdDev ?? 2);
        const up = bb.upper[i];
        const mid = bb.middle[i];
        const low = bb.lower[i];
        const prevUp = i > 0 ? bb.upper[i - 1] : null;
        const prevMid = i > 0 ? bb.middle[i - 1] : null;
        const prevLow = i > 0 ? bb.lower[i - 1] : null;

        if (up !== null && mid !== null && low !== null) {
          switch (rule.condition) {
            case 'bb_close_above_upper': passed = c.close > up; break;
            case 'bb_close_below_lower': passed = c.close < low; break;
            case 'bb_high_above_upper': passed = c.high >= up; break;
            case 'bb_low_below_lower': passed = c.low <= low; break;
            case 'bb_close_above_middle': passed = c.close > mid; break;
            case 'bb_close_below_middle': passed = c.close < mid; break;
            case 'bb_cross_above_upper': passed = prevC !== null && prevUp !== null && prevC.close <= prevUp && c.close > up; break;
            case 'bb_cross_below_lower': passed = prevC !== null && prevLow !== null && prevC.close >= prevLow && c.close < low; break;
            case 'bb_cross_above_middle': passed = prevC !== null && prevMid !== null && prevC.close <= prevMid && c.close > mid; break;
            case 'bb_cross_below_middle': passed = prevC !== null && prevMid !== null && prevC.close >= prevMid && c.close < mid; break;
          }
        }
      } else if (rule.indicator === 'EMA' || rule.indicator === 'SMA') {
        const getter = rule.indicator === 'EMA' ? getEma : getSma;
        const ma1Series = getter(rule.period ?? 20);
        const ma1 = ma1Series[i];
        const prevMa1 = i > 0 ? ma1Series[i - 1] : null;

        const ma2Series = rule.period2 ? getter(rule.period2) : null;
        const ma2 = ma2Series ? ma2Series[i] : null;
        const prevMa2 = ma2Series && i > 0 ? ma2Series[i - 1] : null;

        if (ma1 !== null) {
          switch (rule.condition) {
            case 'price_above_ma': passed = c.close > ma1; break;
            case 'price_below_ma': passed = c.close < ma1; break;
            case 'price_cross_above_ma': passed = prevC !== null && prevMa1 !== null && prevC.close <= prevMa1 && c.close > ma1; break;
            case 'price_cross_below_ma': passed = prevC !== null && prevMa1 !== null && prevC.close >= prevMa1 && c.close < ma1; break;
            case 'ma_above_ma2': passed = ma2 !== null && ma1 > ma2; break;
            case 'ma_below_ma2': passed = ma2 !== null && ma1 < ma2; break;
            case 'ma_cross_above_ma2': passed = ma2 !== null && prevMa1 !== null && prevMa2 !== null && prevMa1 <= prevMa2 && ma1 > ma2; break;
            case 'ma_cross_below_ma2': passed = ma2 !== null && prevMa1 !== null && prevMa2 !== null && prevMa1 >= prevMa2 && ma1 < ma2; break;
          }
        }
      } else if (rule.indicator === 'CANDLE_PATTERN') {
        const tolPct = rule.value ?? 0.15;
        const openLowPct = c.open > 0 ? (Math.abs(c.open - c.low) / c.open) * 100 : 999;
        const openHighPct = c.open > 0 ? (Math.abs(c.high - c.open) / c.open) * 100 : 999;
        const highClosePct = c.close > 0 ? (Math.abs(c.high - c.close) / c.close) * 100 : 999;
        const range = c.high - c.low;
        const bodyPct = range > 0 ? (Math.abs(c.close - c.open) / range) * 100 : 0;
        const movePct = c.open > 0 ? (Math.abs(c.close - c.open) / c.open) * 100 : 0;
        const avgVol = volSma20[i];

        switch (rule.condition) {
          case 'open_equal_low': passed = openLowPct <= tolPct; break;
          case 'open_equal_high': passed = openHighPct <= tolPct; break;
          case 'high_equal_close': passed = highClosePct <= tolPct; break;
          case 'bullish_candle': passed = c.close > c.open; break;
          case 'bearish_candle': passed = c.close < c.open; break;
          case 'body_pct_gte': passed = bodyPct >= (rule.value ?? 65); break;
          case 'breakout_pct_gte': passed = movePct >= (rule.value ?? 0.2); break;
          case 'volume_spike': passed = avgVol !== null && avgVol > 0 && c.volume >= avgVol * (rule.value ?? 1.5); break;
        }
      }

      if (passed) {
        matchedLabels.push(formatRuleTag(rule));
      } else if (strategy.logic === 'AND') {
        failedAnd = true;
        break;
      }
    }

    const overallPassed =
      activeRules.length === 0
        ? true
        : strategy.logic === 'AND'
          ? !failedAnd
          : matchedLabels.length > 0;

    if (!overallPassed) continue;

    const range = c.high - c.low;
    const bodyPct = range > 0 ? Math.round((Math.abs(c.close - c.open) / range) * 1000) / 10 : 0;
    const isOpenEqualLow = c.open > 0 && (Math.abs(c.open - c.low) / c.open) * 100 <= 0.15;
    const isOpenEqualHigh = c.open > 0 && (Math.abs(c.high - c.open) / c.open) * 100 <= 0.15;

    const emas: Record<string, number> = {};
    for (const p of emaPeriods) {
      const val = getEma(p)[i];
      if (val !== null) emas[String(p)] = Math.round(val * 100) / 100;
    }

    const smas: Record<string, number> = {};
    for (const p of smaPeriods) {
      const val = getSma(p)[i];
      if (val !== null) smas[String(p)] = Math.round(val * 100) / 100;
    }

    const metrics: BacktestMatchMetrics = {
      rsi: round2(baseRsi[i]),
      stochK: round2(baseStoch.k[i]),
      stochD: round2(baseStoch.d[i]),
      macd: round2(baseMacd.macd[i]),
      macdSignal: round2(baseMacd.signal[i]),
      macdHist: round2(baseMacd.hist[i]),
      bbUpper: round2(baseBb.upper[i]),
      bbMiddle: round2(baseBb.middle[i]),
      bbLower: round2(baseBb.lower[i]),
      emas,
      smas,
      isOpenEqualLow,
      isOpenEqualHigh,
      bodyPct
    };

    const refPrice = c.open > 0 ? c.open : c.close;
    const changePct = refPrice > 0 ? Math.round(((c.close - refPrice) / refPrice) * 10000) / 100 : 0;

    matches.push({
      date: c.dateStr,
      time: c.timeStr,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      changePct,
      direction: c.close >= c.open ? 'BULLISH' : 'BEARISH',
      metrics,
      matchedRules: matchedLabels.length > 0 ? matchedLabels : [strategy.direction === 'BEARISH' ? 'Bearish Candle' : 'Bullish Candle']
    });
  }

  if (matches.length === 0) return null;

  // Sort newest date/time first
  matches.sort((a, b) => {
    const dCmp = b.date.localeCompare(a.date);
    if (dCmp !== 0) return dCmp;
    return b.time.localeCompare(a.time);
  });

  const bullishCount = matches.filter((m) => m.direction === 'BULLISH').length;
  const bearishCount = matches.filter((m) => m.direction === 'BEARISH').length;

  return {
    symbol: stock.symbol.toUpperCase(),
    companyName: stock.companyName || stock.symbol.toUpperCase(),
    securityId,
    matchCount: matches.length,
    bullishCount,
    bearishCount,
    latestMatchDate: matches[0].date,
    candlesAnalyzed,
    matches
  };
}

export async function runDhanBatchBacktest(params: {
  stocks: BacktestStockInput[];
  strategy: BacktestStrategy;
  clientId: string;
  accessToken: string;
  defaultSegment: string;
}): Promise<{
  results: BacktestStockResult[];
  errors: BacktestSymbolError[];
  scannedCount: number;
}> {
  const { stocks, strategy, clientId, accessToken, defaultSegment } = params;
  const results: BacktestStockResult[] = [];
  const errors: BacktestSymbolError[] = [];

  // Process sequentially inside each small batch to respect Dhan rate limits cleanly
  for (const stk of stocks) {
    try {
      const { candles, securityId } = await fetchDhanSeriesForStock(
        stk,
        strategy,
        clientId,
        accessToken,
        defaultSegment
      );

      if (candles.length === 0) {
        errors.push({
          symbol: stk.symbol,
          error: 'No historical candles returned from Dhan HQ for the requested window.'
        });
        continue;
      }

      const evaluated = evaluateStockStrategy(stk, candles, securityId, strategy);
      if (evaluated) {
        results.push(evaluated);
      }
    } catch (err: any) {
      if (err instanceof DhanAuthError) {
        throw err;
      }
      errors.push({
        symbol: stk.symbol,
        error: err?.message || 'Failed to backtest symbol'
      });
    }

    await new Promise((r) => setTimeout(r, 90));
  }

  return {
    results,
    errors,
    scannedCount: stocks.length
  };
}

// ============================================================================
// Server-Side Gemini NLP Strategy Parser (@google/genai)
// ============================================================================

const VALID_CONDITIONS = new Set<BacktestRuleCondition>([
  'gt', 'gte', 'lt', 'lte', 'between', 'crosses_above', 'crosses_below',
  'stoch_k_gt', 'stoch_k_lt', 'stoch_k_between', 'stoch_d_gt', 'stoch_d_lt',
  'stoch_k_cross_above_d', 'stoch_k_cross_below_d', 'stoch_overbought', 'stoch_oversold',
  'macd_cross_above_signal', 'macd_cross_below_signal', 'macd_above_signal', 'macd_below_signal',
  'macd_above_zero', 'macd_below_zero', 'macd_hist_positive', 'macd_hist_negative', 'macd_hist_rising',
  'bb_close_above_upper', 'bb_close_below_lower', 'bb_high_above_upper', 'bb_low_below_lower',
  'bb_close_above_middle', 'bb_close_below_middle', 'bb_cross_above_upper', 'bb_cross_below_lower',
  'bb_cross_above_middle', 'bb_cross_below_middle',
  'price_above_ma', 'price_below_ma', 'price_cross_above_ma', 'price_cross_below_ma',
  'ma_above_ma2', 'ma_below_ma2', 'ma_cross_above_ma2', 'ma_cross_below_ma2',
  'open_equal_low', 'open_equal_high', 'high_equal_close', 'bullish_candle', 'bearish_candle',
  'body_pct_gte', 'breakout_pct_gte', 'volume_spike'
]);

export async function parseNaturalLanguageBacktestQuery(
  prompt: string,
  currentStrategy?: Partial<BacktestStrategy>
): Promise<ParsedBacktestQueryResponse> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Check Settings > Secrets.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  const systemInstruction = `You convert natural-language Indian stock market backtesting queries into a structured technical indicator strategy JSON for NSE stocks queried via Dhan HQ API.

Rules & Conventions:
1. Default timeframe is "15m" and default candleScope is "opening_15m" (first 15-minute candle 09:15 IST) UNLESS the user explicitly asks for "daily" / "1D" candles or "any candle" / "all 15m candles" / "session close".
2. Only two timeframes exist: "15m" and "daily". If timeframe is "daily", set candleScope to "session_close".
3. Extract lookback period in calendar days (e.g., "last 90 days" -> 90, "past 1 month" -> 30, "2 weeks" -> 14). Default to ${currentStrategy?.days || 30} if omitted.
4. Extract direction: "BULLISH", "BEARISH", or "BOTH". Default to "${currentStrategy?.direction || 'BOTH'}" if ambiguous, or "BULLISH" if user mentions bullish/long/buy/open=low, or "BEARISH" if bearish/short/sell/open=high.
5. Map indicators strictly to allowed enums:
   - RSI: gt, gte, lt, lte, between, crosses_above, crosses_below (default period 14).
   - STOCHASTIC: stoch_k_gt, stoch_k_lt, stoch_k_between, stoch_d_gt, stoch_d_lt, stoch_k_cross_above_d, stoch_k_cross_below_d, stoch_overbought, stoch_oversold (default period 14, period2 3).
   - MACD: macd_cross_above_signal, macd_cross_below_signal, macd_above_signal, macd_below_signal, macd_above_zero, macd_below_zero, macd_hist_positive, macd_hist_negative, macd_hist_rising (default period 12, period2 26, signalPeriod 9).
   - BOLLINGER: bb_close_above_upper, bb_close_below_lower, bb_high_above_upper, bb_low_below_lower, bb_close_above_middle, bb_close_below_middle, bb_cross_above_upper, bb_cross_below_lower, bb_cross_above_middle, bb_cross_below_middle (default period 20, stdDev 2).
   - EMA: price_above_ma, price_below_ma, price_cross_above_ma, price_cross_below_ma, ma_above_ma2, ma_below_ma2, ma_cross_above_ma2, ma_cross_below_ma2 (e.g. "20 ema crosses above 50 ema" -> indicator="EMA", condition="ma_cross_above_ma2", period=20, period2=50).
   - SMA: same conditions as EMA (e.g. "close above 200 sma" -> indicator="SMA", condition="price_above_ma", period=200).
   - CANDLE_PATTERN: open_equal_low, open_equal_high, high_equal_close, bullish_candle, bearish_candle, body_pct_gte, breakout_pct_gte, volume_spike. (For open=low use open_equal_low with value 0.15 tolerance %; for body >= 65% use body_pct_gte with value 65).
6. Keep explanation concise (1-2 sentences) summarizing exact extracted parameters.`;

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: `User query: "${prompt}"`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          explanation: {
            type: Type.STRING,
            description: 'Short plain-English summary of the parsed strategy conditions, timeframe, and lookback days.'
          },
          days: {
            type: Type.INTEGER,
            description: 'Lookback period in calendar days (between 1 and 365).'
          },
          timeframe: {
            type: Type.STRING,
            description: 'Either "15m" or "daily".'
          },
          candleScope: {
            type: Type.STRING,
            description: 'One of "opening_15m", "any_candle", or "session_close".'
          },
          direction: {
            type: Type.STRING,
            description: 'One of "BULLISH", "BEARISH", or "BOTH".'
          },
          logic: {
            type: Type.STRING,
            description: 'Either "AND" or "OR".'
          },
          rules: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                indicator: {
                  type: Type.STRING,
                  description: 'One of RSI, STOCHASTIC, MACD, BOLLINGER, EMA, SMA, CANDLE_PATTERN.'
                },
                condition: {
                  type: Type.STRING,
                  description: 'Condition enum matching the indicator.'
                },
                period: { type: Type.INTEGER },
                period2: { type: Type.INTEGER },
                signalPeriod: { type: Type.INTEGER },
                stdDev: { type: Type.NUMBER },
                value: { type: Type.NUMBER },
                valueMax: { type: Type.NUMBER },
                label: { type: Type.STRING }
              },
              required: ['indicator', 'condition']
            }
          }
        },
        required: ['explanation', 'days', 'timeframe', 'candleScope', 'direction', 'logic', 'rules']
      }
    }
  });

  const rawText = (response.text || '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response while parsing the strategy query.');
  }

  const parsed = JSON.parse(rawText);
  const timeframe = parsed.timeframe === 'daily' ? 'daily' : '15m';
  const candleScope =
    timeframe === 'daily'
      ? 'session_close'
      : parsed.candleScope === 'any_candle' || parsed.candleScope === 'session_close'
        ? parsed.candleScope
        : 'opening_15m';
  const direction =
    parsed.direction === 'BULLISH' || parsed.direction === 'BEARISH' || parsed.direction === 'BOTH'
      ? parsed.direction
      : 'BOTH';
  const logic = parsed.logic === 'OR' ? 'OR' : 'AND';
  const days = Math.max(1, Math.min(365, Number(parsed.days) || 30));

  const validIndicators = new Set(['RSI', 'STOCHASTIC', 'MACD', 'BOLLINGER', 'EMA', 'SMA', 'CANDLE_PATTERN']);
  const rawRules = Array.isArray(parsed.rules) ? parsed.rules : [];
  const rules: BacktestRule[] = rawRules
    .filter((r: any) => validIndicators.has(r?.indicator) && VALID_CONDITIONS.has(r?.condition))
    .map((r: any, idx: number) => ({
      id: `rule_${Date.now()}_${idx}`,
      enabled: true,
      indicator: r.indicator,
      condition: r.condition,
      period: typeof r.period === 'number' ? r.period : undefined,
      period2: typeof r.period2 === 'number' ? r.period2 : undefined,
      signalPeriod: typeof r.signalPeriod === 'number' ? r.signalPeriod : undefined,
      stdDev: typeof r.stdDev === 'number' ? r.stdDev : undefined,
      value: typeof r.value === 'number' ? r.value : undefined,
      valueMax: typeof r.valueMax === 'number' ? r.valueMax : undefined,
      label: typeof r.label === 'string' && r.label.trim() ? r.label.trim() : undefined
    }));

  return {
    explanation: parsed.explanation || 'Parsed backtesting conditions.',
    strategy: {
      days,
      timeframe,
      candleScope,
      direction,
      logic,
      rules
    }
  };
}
