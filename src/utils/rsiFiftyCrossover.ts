export interface Intraday15mBar {
  timestamp: number;
  dateStr: string;
  hours: number;
  minutes: number;
  startTimeStr: string;
  endTimeStr: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface RsiCrossoverEvent {
  symbol: string;
  dateStr: string;
  direction: 'BULLISH' | 'BEARISH';
  /** Candle start time in IST, e.g. "10:00 AM" */
  startTimeStr: string;
  /** Candle close/trigger time in IST, e.g. "10:15 AM" */
  closeTimeStr: string;
  /** Combined display range, e.g. "10:00–10:15 AM" */
  intervalStr: string;
  /** Sortable minutes-of-day of candle close (e.g. 615 for 10:15 AM) */
  closeMinutesOfDay: number;
  rsiLength: number;
  emaLength: number;
  prevRsi: number;
  prevEma: number;
  rsiValue: number;
  emaValue: number;
  spread: number;
  candleOpen: number;
  candleHigh: number;
  candleLow: number;
  candleClose: number;
  candleVolume: number;
  isBullishCandle: boolean;
  candleIndex: number;
  totalBarsUsed: number;
  /** Latest RSI/EMA on the target day's latest closed candle */
  latestRsi: number;
  latestEma: number;
  latestClose: number;
  latestCandleTimeStr: string;
  barsSinceCross: number;
}

export interface RsiCrossoverScanResult {
  events: RsiCrossoverEvent[];
  latestRsi: number | null;
  latestEma: number | null;
  latestClose: number | null;
  latestCandleTimeStr: string | null;
  targetDayBarsCount: number;
  closedTargetDayBarsCount: number;
  totalBarsUsed: number;
  sufficientWarmup: boolean;
}

export interface CurrentIstClockInfo {
  dateStr: string;
  hours: number;
  minutes: number;
  totalMinutes: number;
}

export function getIstNowInfo(): CurrentIstClockInfo {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(now);

    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    const year = getPart('year');
    const month = getPart('month');
    const day = getPart('day');
    const hours = Number(getPart('hour')) % 24;
    const minutes = Number(getPart('minute'));
    return {
      dateStr: `${year}-${month}-${day}`,
      hours,
      minutes,
      totalMinutes: hours * 60 + minutes
    };
  } catch {
    const ist = new Date(now.getTime() + 19800 * 1000);
    const hours = ist.getUTCHours();
    const minutes = ist.getUTCMinutes();
    return {
      dateStr: ist.toISOString().split('T')[0],
      hours,
      minutes,
      totalMinutes: hours * 60 + minutes
    };
  }
}

/**
 * Computes TradingView-compatible Wilder's RSI (RMA smoothing) on closing prices.
 */
export function computeWilderRsi(closes: number[], length: number): Array<number | null> {
  const n = closes.length;
  const period = Math.max(2, Math.floor(length));
  const rsi: Array<number | null> = new Array(n).fill(null);

  if (n <= period) return rsi;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const delta = closes[i] - closes[i - 1];
    if (delta >= 0) gainSum += delta;
    else lossSum += -delta;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const calcRsi = (g: number, l: number) => {
    if (g === 0 && l === 0) return 50;
    if (l === 0) return 100;
    if (g === 0) return 0;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  rsi[period] = calcRsi(avgGain, avgLoss);

  for (let i = period + 1; i < n; i++) {
    const delta = closes[i] - closes[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    rsi[i] = calcRsi(avgGain, avgLoss);
  }

  return rsi;
}

/**
 * Computes EMA over a series that may contain leading null values (e.g. RSI output).
 * Seeds the first EMA point using the simple moving average of the first `length` valid values.
 */
export function computeEmaOnSeries(values: Array<number | null>, length: number): Array<number | null> {
  const n = values.length;
  const period = Math.max(2, Math.floor(length));
  const ema: Array<number | null> = new Array(n).fill(null);

  const k = 2 / (period + 1);
  let validCount = 0;
  let seedSum = 0;
  let prevEma: number | null = null;

  for (let i = 0; i < n; i++) {
    const val = values[i];
    if (val === null || !Number.isFinite(val)) {
      continue;
    }

    if (prevEma === null) {
      seedSum += val;
      validCount += 1;
      if (validCount === period) {
        prevEma = seedSum / period;
        ema[i] = prevEma;
      }
    } else {
      prevEma = val * k + prevEma * (1 - k);
      ema[i] = prevEma;
    }
  }

  return ema;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function formatCompactInterval(startStr: string, endStr: string): string {
  const startParts = startStr.split(' ');
  const endParts = endStr.split(' ');
  if (startParts.length === 2 && endParts.length === 2 && startParts[1] === endParts[1]) {
    return `${startParts[0]}–${endParts[0]} ${endParts[1]}`;
  }
  return `${startStr}–${endStr}`;
}

export function is15mBarClosed(bar: Intraday15mBar, nowIst: CurrentIstClockInfo): boolean {
  if (bar.dateStr < nowIst.dateStr) return true;
  if (bar.dateStr > nowIst.dateStr) return false;
  const barEndMins = bar.hours * 60 + bar.minutes + 15;
  return nowIst.totalMinutes >= barEndMins;
}

export function detectRsiEmaCrossovers(params: {
  symbol: string;
  bars: Intraday15mBar[];
  targetDate: string;
  rsiLength?: number;
  emaLength?: number;
  onlyClosedCandles?: boolean;
  nowIst?: CurrentIstClockInfo;
}): RsiCrossoverScanResult {
  const {
    symbol,
    bars,
    targetDate,
    rsiLength = 50,
    emaLength = 50,
    onlyClosedCandles = true,
    nowIst = getIstNowInfo()
  } = params;

  const safeRsiLen = Math.max(2, Math.floor(rsiLength));
  const safeEmaLen = Math.max(2, Math.floor(emaLength));
  const minRequiredBars = safeRsiLen + safeEmaLen + 2;

  if (!bars || bars.length === 0) {
    return {
      events: [],
      latestRsi: null,
      latestEma: null,
      latestClose: null,
      latestCandleTimeStr: null,
      targetDayBarsCount: 0,
      closedTargetDayBarsCount: 0,
      totalBarsUsed: 0,
      sufficientWarmup: false
    };
  }

  // Only consider bars up to targetDate (in case future bars ever sneak in)
  const scopedBars = bars.filter((b) => b.dateStr <= targetDate);
  const targetDayBarsAll = scopedBars.filter((b) => b.dateStr === targetDate);
  const targetDayClosedBars = onlyClosedCandles
    ? targetDayBarsAll.filter((b) => is15mBarClosed(b, nowIst))
    : targetDayBarsAll;

  // Compute indicators strictly over closed bars up to targetDate so an in-progress candle doesn't distort values
  const evalBars = onlyClosedCandles
    ? scopedBars.filter((b) => is15mBarClosed(b, nowIst))
    : scopedBars;

  const closes = evalBars.map((b) => b.close);
  const rsiSeries = computeWilderRsi(closes, safeRsiLen);
  const emaSeries = computeEmaOnSeries(rsiSeries, safeEmaLen);

  let lastIdx = -1;
  for (let i = evalBars.length - 1; i >= 0; i--) {
    if (evalBars[i].dateStr === targetDate) {
      lastIdx = i;
      break;
    }
  }

  const latestRsi = lastIdx >= 0 && rsiSeries[lastIdx] !== null ? round2(rsiSeries[lastIdx]!) : null;
  const latestEma = lastIdx >= 0 && emaSeries[lastIdx] !== null ? round2(emaSeries[lastIdx]!) : null;
  const latestClose = lastIdx >= 0 ? round2(evalBars[lastIdx].close) : null;
  const latestCandleTimeStr = lastIdx >= 0 ? evalBars[lastIdx].endTimeStr : null;

  const events: RsiCrossoverEvent[] = [];

  for (let i = 1; i < evalBars.length; i++) {
    const bar = evalBars[i];
    if (bar.dateStr !== targetDate) continue;

    const prevRsi = rsiSeries[i - 1];
    const prevEma = emaSeries[i - 1];
    const currRsi = rsiSeries[i];
    const currEma = emaSeries[i];

    if (prevRsi === null || prevEma === null || currRsi === null || currEma === null) {
      continue;
    }

    const isBullishCross = prevRsi <= prevEma && currRsi > currEma;
    const isBearishCross = prevRsi >= prevEma && currRsi < currEma;

    if (!isBullishCross && !isBearishCross) continue;

    const closeMinutesOfDay = bar.hours * 60 + bar.minutes + 15;
    const barsSinceCross = lastIdx >= i ? lastIdx - i : 0;

    events.push({
      symbol,
      dateStr: bar.dateStr,
      direction: isBullishCross ? 'BULLISH' : 'BEARISH',
      startTimeStr: bar.startTimeStr,
      closeTimeStr: bar.endTimeStr,
      intervalStr: formatCompactInterval(bar.startTimeStr, bar.endTimeStr),
      closeMinutesOfDay,
      rsiLength: safeRsiLen,
      emaLength: safeEmaLen,
      prevRsi: round2(prevRsi),
      prevEma: round2(prevEma),
      rsiValue: round2(currRsi),
      emaValue: round2(currEma),
      spread: round2(currRsi - currEma),
      candleOpen: round2(bar.open),
      candleHigh: round2(bar.high),
      candleLow: round2(bar.low),
      candleClose: round2(bar.close),
      candleVolume: bar.volume,
      isBullishCandle: bar.close >= bar.open,
      candleIndex: i,
      totalBarsUsed: evalBars.length,
      latestRsi: latestRsi ?? round2(currRsi),
      latestEma: latestEma ?? round2(currEma),
      latestClose: latestClose ?? round2(bar.close),
      latestCandleTimeStr: latestCandleTimeStr ?? bar.endTimeStr,
      barsSinceCross
    });
  }

  return {
    events,
    latestRsi,
    latestEma,
    latestClose,
    latestCandleTimeStr,
    targetDayBarsCount: targetDayBarsAll.length,
    closedTargetDayBarsCount: targetDayClosedBars.length,
    totalBarsUsed: evalBars.length,
    sufficientWarmup: evalBars.length >= minRequiredBars
  };
}
