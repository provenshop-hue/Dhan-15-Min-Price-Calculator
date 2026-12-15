import { StockCalculated } from '../types';
import { calculateSupertrend } from './supertrend';

export interface SuperOrbLowBreakParams {
  stock: StockCalculated;
  open: number;
  high: number;
  low: number;
  close: number;
  priorClosesSeries: number[];
  istTotalMinutes: number;
  isTodaySession: boolean;
}

export interface SuperOrbLowBreakResult {
  hasSuperOrbLowBreak: boolean;
  superOrbLowBreakTime: string;
  superOrbLowRsi: number;
  superOrbLowS1Level: number;
  superOrbLowS1Status: string;
  superOrbLowAboveS1Pct: number;
  superOrbLowSupertrendLine: number;
  superOrbLowBbLower: number;
  superOrbLowOpeningOpen: number;
  superOrbLowOpeningHigh: number;
  superOrbLowOpeningLow: number;
  superOrbLowOpeningClose: number;
}

/**
 * Evaluates SUPER ORB Low Break on the opening 09:15–09:30 AM 15m candle close:
 * 1. Opening candle RSI between 25 and 32 (25 <= RSI <= 32).
 * 2. SuperTrend(10, 3) must be BEARISH on the opening 15m candle close.
 * 3. Opening break candle crosses S1 Pivot Point AND does NOT cross more than 20% above S1
 *    (at most 20% of the break candle's range sits above S1 Pivot).
 * 4. Opening candle closes strictly OUTSIDE (below) the Lower Bollinger Band.
 * Signal appears at 9:30 AM once the opening 15-minute candle closes.
 */
export function evaluateSuperOrbLowBreak({
  stock,
  open,
  high,
  low,
  close,
  priorClosesSeries,
  istTotalMinutes,
  isTodaySession
}: SuperOrbLowBreakParams): SuperOrbLowBreakResult {
  const emptyResult: SuperOrbLowBreakResult = {
    hasSuperOrbLowBreak: false,
    superOrbLowBreakTime: '-',
    superOrbLowRsi: 0,
    superOrbLowS1Level: 0,
    superOrbLowS1Status: '',
    superOrbLowAboveS1Pct: 0,
    superOrbLowSupertrendLine: 0,
    superOrbLowBbLower: 0,
    superOrbLowOpeningOpen: 0,
    superOrbLowOpeningHigh: 0,
    superOrbLowOpeningLow: 0,
    superOrbLowOpeningClose: 0
  };

  const timeline = stock.rsiTimeline || [];
  if (timeline.length === 0) {
    return emptyResult;
  }

  // Must wait until 9:30 AM when the opening 15m candle (09:15–09:30 AM) closes on today's live session
  if (isTodaySession && istTotalMinutes < 570) {
    return emptyResult;
  }

  const firstCandle = timeline[0];
  const fOpen = firstCandle.open ?? open;
  const fHigh = firstCandle.high ?? Math.max(fOpen, firstCandle.close);
  const fLow = firstCandle.low ?? Math.min(fOpen, firstCandle.close);
  const fClose = firstCandle.close;
  const fRsi = firstCandle.rsi ?? stock.rsi ?? 0;

  if (fOpen <= 0 || fHigh <= 0 || fLow <= 0 || fClose <= 0) {
    return emptyResult;
  }

  // Must be a bearish opening candle
  const isBearishOpening = fClose < fOpen;
  if (!isBearishOpening) {
    return emptyResult;
  }

  // Condition 1: Opening candle RSI in 25 to 32 range
  const openingRsiOk = fRsi >= 25 && fRsi <= 32;
  if (!openingRsiOk) {
    return emptyResult;
  }

  // Condition 2: SuperTrend(10, 3) MUST be BEARISH as of the 9:30 AM candle close
  const priorCandles = (stock.priorRsiTail || [])
    .map((p) => {
      const pOpen = p.open ?? p.close;
      const pHigh = p.high ?? Math.max(pOpen, p.close);
      const pLow = p.low ?? Math.min(pOpen, p.close);
      return { high: pHigh, low: pLow, close: p.close };
    })
    .filter((c) => c.high > 0 && c.low > 0 && c.close > 0);

  const stCandles = [...priorCandles, { high: fHigh, low: fLow, close: fClose }];
  if (stCandles.length < 2) {
    return emptyResult;
  }
  const stResult = calculateSupertrend(stCandles, 10, 3);
  if (!stResult.isBearish) {
    return emptyResult;
  }

  // Condition 3: Cross S1 Pivot Point AND break candle must not cross more than 20% above S1 Pivot Point
  const prevC = stock.previousClose && stock.previousClose > 0 ? stock.previousClose : fOpen;
  const prevHigh =
    stock.previousDayHigh && stock.previousDayHigh > 0 ? stock.previousDayHigh : (high > 0 ? high : fHigh);
  const prevLow =
    stock.previousDayLow && stock.previousDayLow > 0 ? stock.previousDayLow : (low > 0 ? low : fLow);
  const pivot = (prevHigh + prevLow + prevC) / 3;
  const s1Level = 2 * pivot - prevHigh;

  const crossedS1 = s1Level > 0 && (fLow <= s1Level || fClose <= s1Level);
  if (!crossedS1) {
    return emptyResult;
  }

  const candleRange = Math.max(0.0001, fHigh - fLow);
  const aboveS1Dist = Math.max(0, fHigh - s1Level);
  const aboveS1Pct = Math.round((aboveS1Dist / candleRange) * 100 * 100) / 100;
  if (aboveS1Pct > 20) {
    return emptyResult;
  }

  // Condition 4: Close strictly OUTSIDE (below) the Lower Bollinger Band
  let lowerBand = firstCandle.bollingerLower ?? 0;
  if (!lowerBand || lowerBand <= 0) {
    const bbSlice = priorClosesSeries.slice(-19).concat([fClose]);
    if (bbSlice.length > 0) {
      const sma = bbSlice.reduce((a, b) => a + b, 0) / bbSlice.length;
      const variance = bbSlice.reduce((a, b) => a + Math.pow(b - sma, 2), 0) / bbSlice.length;
      const sd = Math.sqrt(variance) || close * 0.015;
      lowerBand = sma - 2 * sd;
    }
  }

  const closedOutsideLowerBb = lowerBand > 0 && fClose < lowerBand;
  if (!closedOutsideLowerBb) {
    return emptyResult;
  }

  return {
    hasSuperOrbLowBreak: true,
    superOrbLowBreakTime: '9:30 AM',
    superOrbLowRsi: Math.round(fRsi * 10) / 10,
    superOrbLowS1Level: Math.round(s1Level * 100) / 100,
    superOrbLowS1Status: fClose <= s1Level ? 'Closed Below S1' : 'Crossed S1',
    superOrbLowAboveS1Pct: aboveS1Pct,
    superOrbLowSupertrendLine: stResult.supertrendLine,
    superOrbLowBbLower: Math.round(lowerBand * 100) / 100,
    superOrbLowOpeningOpen: Math.round(fOpen * 100) / 100,
    superOrbLowOpeningHigh: Math.round(fHigh * 100) / 100,
    superOrbLowOpeningLow: Math.round(fLow * 100) / 100,
    superOrbLowOpeningClose: Math.round(fClose * 100) / 100
  };
}
