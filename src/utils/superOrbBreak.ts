import { StockCalculated } from '../types';

export interface SuperOrbBreakParams {
  stock: StockCalculated;
  orbHigh: number;
  orbLow: number;
  open: number;
  high: number;
  low: number;
  close: number;
  breakPctAbove: number;
  isBullishQualified: boolean;
  currentIstTimeStr: string;
  istTotalMinutes?: number;
  isTodaySession?: boolean;
  fallbackTimeStr?: string;
}

export interface SuperOrbBreakResult {
  hasLowerBbOrbBreak: boolean;
  lowerBbOrbBreakTime: string;
  lowerBbOpeningRsi: number;
  lowerBbOpeningOpen: number;
  lowerBbOpeningHigh: number;
  lowerBbOpeningLow: number;
  lowerBbOpeningClose: number;
  lowerBbR1Level: number;
  lowerBbR1Status: string;
}

const formatMinutes15 = (totalMins: number): string => {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, Math.floor(totalMins / 15) * 15));
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m < 10 ? `0${m}` : m} ${ampm}`;
};

const snapTimeStrTo15 = (timeStr?: string): string => {
  if (!timeStr) return '';
  const match = String(timeStr).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
  if (!match) return '';
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (isNaN(h) || isNaN(m) || h < 0 || h > 24 || m < 0 || m > 59) return '';
  const ampm = (match[3] || '').toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  if (h === 24) h = 0;
  return formatMinutes15(h * 60 + m);
};

export function getCurrentIstClock(): { hours: number; minutes: number; seconds: number; totalMinutes: number; timeStr: string; dateStr: string } {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false
    }).formatToParts(now);
    const rawHour = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10);
    const hours = rawHour === 24 ? 0 : rawHour;
    const minutes = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10);
    const seconds = parseInt(parts.find((p) => p.type === 'second')?.value || '0', 10);
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const displayH = hours % 12 === 0 ? 12 : hours % 12;
    const displayM = minutes < 10 ? `0${minutes}` : `${minutes}`;
    const dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now);
    return {
      hours,
      minutes,
      seconds,
      totalMinutes: hours * 60 + minutes,
      timeStr: `${displayH}:${displayM} ${ampm}`,
      dateStr
    };
  } catch {
    const now = new Date();
    const ist = new Date(now.getTime() + 19800 * 1000);
    const hours = ist.getUTCHours();
    const minutes = ist.getUTCMinutes();
    const seconds = ist.getUTCSeconds();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const displayH = hours % 12 === 0 ? 12 : hours % 12;
    const displayM = minutes < 10 ? `0${minutes}` : `${minutes}`;
    return {
      hours,
      minutes,
      seconds,
      totalMinutes: hours * 60 + minutes,
      timeStr: `${displayH}:${displayM} ${ampm}`,
      dateStr: ist.toISOString().split('T')[0]
    };
  }
}

export function evaluateSuperOrbBreak({
  stock,
  orbHigh,
  orbLow,
  open,
  high,
  low,
  close,
  breakPctAbove,
  isBullishQualified,
  currentIstTimeStr,
  istTotalMinutes,
  isTodaySession,
  fallbackTimeStr
}: SuperOrbBreakParams): SuperOrbBreakResult {
  const emptyResult: SuperOrbBreakResult = {
    hasLowerBbOrbBreak: false,
    lowerBbOrbBreakTime: '-',
    lowerBbOpeningRsi: 0,
    lowerBbOpeningOpen: 0,
    lowerBbOpeningHigh: 0,
    lowerBbOpeningLow: 0,
    lowerBbOpeningClose: 0,
    lowerBbR1Level: 0,
    lowerBbR1Status: ''
  };

  if (!stock.rsiTimeline || stock.rsiTimeline.length < 2 || orbHigh <= 0 || orbLow <= 0) {
    return emptyResult;
  }

  const effectiveIstMins = istTotalMinutes ?? getCurrentIstClock().totalMinutes;
  const active15mSlot =
    isTodaySession && effectiveIstMins >= 570 && effectiveIstMins <= 930
      ? formatMinutes15(Math.min(915, Math.floor(effectiveIstMins / 15) * 15))
      : snapTimeStrTo15(fallbackTimeStr) || snapTimeStrTo15(currentIstTimeStr) || '9:30 AM';

  const hasPost930Data =
    stock.rsiTimeline.length >= 2 && (!isTodaySession || effectiveIstMins >= 570);
  if (!hasPost930Data) {
    return emptyResult;
  }

  // 1. Bullish ORB Qualified: Price at or above ORB High, positive day change, green day candle, current RSI >= 55, price above VWAP
  const currentRsi = stock.rsi ?? stock.rsiTimeline[stock.rsiTimeline.length - 1]?.rsi ?? 0;
  const vwapVal = stock.vwap ?? 0;
  const isPositiveDay = close > open;
  const isAboveVwap = vwapVal <= 0 || close >= vwapVal;
  const bullishOrbQualified = close >= orbHigh && isPositiveDay && currentRsi >= 55 && isAboveVwap;

  if (!bullishOrbQualified) {
    return emptyResult;
  }

  // 2. Green 1st 15-Minute Candle: Opening 15m candle closed bullish (Close > Open)
  const firstCandle = stock.rsiTimeline[0];
  const fOpen = firstCandle.open !== undefined ? firstCandle.open : open;
  const fHigh = firstCandle.high !== undefined ? firstCandle.high : Math.max(fOpen, firstCandle.close);
  const fLow = firstCandle.low !== undefined ? firstCandle.low : Math.min(fOpen, firstCandle.close);
  const fClose = firstCandle.close;
  const fRsi = firstCandle.rsi || 0;

  const greenFirstCandle = fClose > fOpen;
  if (!greenFirstCandle) {
    return emptyResult;
  }

  // 3. Lower Bollinger Band & Lower-Half ORB:
  // Opening 15m candle's low sits near or above Lower BB (between 92% of Lower BB and up to Middle BB / 103% of Lower BB)
  // ORB Low is in the lower half (<= 101% of Middle BB)
  const lowerBb = firstCandle.bollingerLower ?? stock.bollingerLower ?? 0;
  const middleBb = firstCandle.bollingerMiddle ?? stock.bollingerMiddle ?? (lowerBb > 0 ? lowerBb * 1.03 : (orbHigh + orbLow) / 2);

  const openingLowNearLowerBb = lowerBb > 0 && fLow >= lowerBb * 0.92 && fLow <= (middleBb > 0 ? middleBb * 1.03 : lowerBb * 1.05);
  const orbLowInLowerHalf = middleBb > 0 && orbLow <= middleBb * 1.01;
  const lowerBbAndLowerHalfOk = lowerBb > 0 && openingLowNearLowerBb && orbLowInLowerHalf;

  if (!lowerBbAndLowerHalfOk) {
    return emptyResult;
  }

  // 4. ORB Breakout Confirmed: At least one 15m candle closed at or above ORB High
  let firstOrbBreakIdx = -1;
  for (let i = 1; i < stock.rsiTimeline.length; i++) {
    if (stock.rsiTimeline[i].close >= orbHigh) {
      firstOrbBreakIdx = i;
      break;
    }
  }
  const breakoutConfirmed = firstOrbBreakIdx !== -1 || close >= orbHigh;
  if (!breakoutConfirmed) {
    return emptyResult;
  }

  // 5. Volume: Volume ratio >= 1.2x
  const volumeRatio = stock.volumeRatio !== undefined && stock.volumeRatio !== null ? stock.volumeRatio : 1.5;
  const volumeOk = volumeRatio >= 1.2;
  if (!volumeOk) {
    return emptyResult;
  }

  // 6. RSI Threshold: Opening candle RSI >= 55, or breakout candle RSI >= 62, or current RSI >= 63
  const breakoutRsi = firstOrbBreakIdx !== -1 && stock.rsiTimeline[firstOrbBreakIdx] ? stock.rsiTimeline[firstOrbBreakIdx].rsi : currentRsi;
  const rsiThresholdOk = fRsi >= 55 || breakoutRsi >= 62 || currentRsi >= 63;
  if (!rsiThresholdOk) {
    return emptyResult;
  }

  let fifteenMinBreakTime = active15mSlot;
  if (firstOrbBreakIdx !== -1) {
    fifteenMinBreakTime = snapTimeStrTo15(stock.rsiTimeline[firstOrbBreakIdx].timeStr) || active15mSlot;
  }

  // Do not show stocks that break ORB after 10:30 AM (10:30 AM = 630 minutes from midnight)
  const parseTimeStrToMins = (timeStr?: string): number => {
    if (!timeStr || timeStr === '-') return 9999;
    const match = String(timeStr).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
    if (!match) return 9999;
    let h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    if (isNaN(h) || isNaN(m)) return 9999;
    const ampm = (match[3] || '').toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  };

  if (parseTimeStrToMins(fifteenMinBreakTime) > 630) {
    return emptyResult;
  }

  const prevCForR1 = stock.previousClose || open * 0.995;
  const pivotForR1 = (high + low + prevCForR1) / 3;
  const r1Level = (2 * pivotForR1) - low;

  return {
    hasLowerBbOrbBreak: true,
    lowerBbOrbBreakTime: fifteenMinBreakTime,
    lowerBbOpeningRsi: Math.round(fRsi * 10) / 10,
    lowerBbOpeningOpen: fOpen,
    lowerBbOpeningHigh: fHigh,
    lowerBbOpeningLow: fLow,
    lowerBbOpeningClose: fClose,
    lowerBbR1Level: Math.round(r1Level * 100) / 100,
    lowerBbR1Status: 'Confirmed'
  };
}
