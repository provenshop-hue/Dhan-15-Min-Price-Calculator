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
  detectedViaOneMin: boolean;
}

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
    lowerBbR1Status: '',
    detectedViaOneMin: false
  };

  if (!stock.rsiTimeline || stock.rsiTimeline.length < 1 || !isBullishQualified) {
    return emptyResult;
  }

  const post930Bars = stock.post930OneMinCandles || [];
  const hasPost930Data = stock.rsiTimeline.length >= 2 || post930Bars.length >= 1;
  if (!hasPost930Data) {
    return emptyResult;
  }

  const firstCandle = stock.rsiTimeline[0];
  const fOpen = firstCandle.open !== undefined ? firstCandle.open : open;
  const fHigh = firstCandle.high !== undefined ? firstCandle.high : Math.max(fOpen, firstCandle.close);
  const fLow = firstCandle.low !== undefined ? firstCandle.low : Math.min(fOpen, firstCandle.close);
  const fClose = firstCandle.close;
  const fRsi = firstCandle.rsi || 0;

  const isStrictlyBullishOpening = fClose > fOpen;
  const volumeRatio = stock.volumeRatio !== undefined && stock.volumeRatio !== null ? stock.volumeRatio : 1.5;
  const goodVolume = volumeRatio >= 1.2;

  // Lower wick must touch and bounce back from the ORB Low line:
  // Check BOTH post-9:30 1-minute candles (for immediate 9:30-9:35 AM IST detection) AND 15m bars (from 09:30 onward)
  const touchedVia1m = post930Bars.some((pt, idx) => {
    const bodyBottom = Math.min(pt.open, pt.close);
    const hasLowerWick = bodyBottom > pt.low;
    const touchedOrbLow = orbLow > 0 && pt.low <= orbLow * 1.006 && pt.low >= orbLow * 0.990;
    const nextPt = post930Bars[idx + 1];
    const bouncedBack =
      (pt.close > orbLow && pt.close > pt.low && bodyBottom >= orbLow * 0.997) ||
      (nextPt ? (nextPt.close > pt.close && nextPt.close > orbLow) : (close > pt.close && close > orbLow));
    return hasLowerWick && touchedOrbLow && bouncedBack;
  });

  const touchedVia15m = stock.rsiTimeline.length >= 2 && stock.rsiTimeline.slice(1).some((pt, idxOffset) => {
    const ptOpen = pt.open !== undefined ? pt.open : pt.close;
    const ptLow = pt.low !== undefined ? pt.low : Math.min(ptOpen, pt.close);
    const bodyBottom = Math.min(ptOpen, pt.close);
    const hasLowerWick = bodyBottom > ptLow;
    const touchedOrbLow = orbLow > 0 && ptLow <= orbLow * 1.006 && ptLow >= orbLow * 0.990;
    const nextPt = stock.rsiTimeline![idxOffset + 2];
    const bouncedBack =
      (pt.close > orbLow && pt.close > ptLow && bodyBottom >= orbLow * 0.997) ||
      (nextPt ? (nextPt.close > pt.close && nextPt.close > orbLow) : (close > pt.close && close > orbLow));
    return hasLowerWick && touchedOrbLow && bouncedBack;
  });

  const lowerWickTouchedAndBouncedOrbLow = touchedVia1m || touchedVia15m;

  // Opening 15m candle RSI must be minimum 69 and maximum 76
  const openingRsiOk = fRsi >= 69 && fRsi <= 76;

  // Must cross or be close to R1 Pivot Point (within 0.5% below R1 or crossed R1)
  const prevCForR1 = stock.previousClose || open * 0.995;
  const pivotForR1 = (high + low + prevCForR1) / 3;
  const r1Level = (2 * pivotForR1) - low;
  const crossedR1 =
    high >= r1Level ||
    close >= r1Level ||
    stock.rsiTimeline.some((pt) => (pt.high !== undefined ? pt.high >= r1Level : false) || pt.close >= r1Level) ||
    post930Bars.some((pt) => pt.high >= r1Level || pt.close >= r1Level);
  const closeToR1 =
    close >= r1Level * 0.995 ||
    high >= r1Level * 0.995 ||
    stock.rsiTimeline.some((pt) => (pt.high !== undefined ? pt.high >= r1Level * 0.995 : false) || pt.close >= r1Level * 0.995) ||
    post930Bars.some((pt) => pt.high >= r1Level * 0.995 || pt.close >= r1Level * 0.995);
  const r1Ok = crossedR1 || closeToR1;

  // Detect > 0.20% break above ORB High immediately via 1m post-9:30 candles first, then 15m bars or live LTP
  let oneMinBreakTime = '';
  let detectedViaOneMin = false;
  for (const pt of post930Bars) {
    const movedAbove020 =
      orbHigh > 0 &&
      (((pt.close - orbHigh) / orbHigh) * 100 > 0.20 || ((pt.high - orbHigh) / orbHigh) * 100 > 0.20);
    if (movedAbove020) {
      oneMinBreakTime = pt.timeStr;
      detectedViaOneMin = true;
      break;
    }
  }

  let fifteenMinBreakTime = '';
  if (!oneMinBreakTime && stock.rsiTimeline.length >= 2) {
    for (let i = 1; i < stock.rsiTimeline.length; i++) {
      const pt = stock.rsiTimeline[i];
      const ptHigh = pt.high !== undefined ? pt.high : Math.max(pt.open !== undefined ? pt.open : pt.close, pt.close);
      const candleEndClose = i === stock.rsiTimeline.length - 1 && close > pt.close ? close : pt.close;
      const candleMovedAbove020 =
        orbHigh > 0 &&
        (((candleEndClose - orbHigh) / orbHigh) * 100 > 0.20 || ((ptHigh - orbHigh) / orbHigh) * 100 > 0.20);
      const liveMovedAbove020 = i === stock.rsiTimeline.length - 1 && breakPctAbove > 0.20;

      if (candleMovedAbove020 || liveMovedAbove020) {
        fifteenMinBreakTime = pt.timeStr;
        break;
      }
    }
  }

  let liveBreakTime = '';
  if (!oneMinBreakTime && !fifteenMinBreakTime && touchedVia1m && breakPctAbove > 0.20) {
    liveBreakTime = fallbackTimeStr || currentIstTimeStr;
    detectedViaOneMin = true;
  }

  const resolvedBreakTime = oneMinBreakTime || fifteenMinBreakTime || liveBreakTime;

  if (
    resolvedBreakTime &&
    isStrictlyBullishOpening &&
    goodVolume &&
    lowerWickTouchedAndBouncedOrbLow &&
    openingRsiOk &&
    r1Ok
  ) {
    return {
      hasLowerBbOrbBreak: true,
      lowerBbOrbBreakTime: resolvedBreakTime,
      lowerBbOpeningRsi: Math.round(fRsi * 10) / 10,
      lowerBbOpeningOpen: fOpen,
      lowerBbOpeningHigh: fHigh,
      lowerBbOpeningLow: fLow,
      lowerBbOpeningClose: fClose,
      lowerBbR1Level: Math.round(r1Level * 100) / 100,
      lowerBbR1Status: crossedR1 ? 'Crossed R1' : 'Close to R1',
      detectedViaOneMin
    };
  }

  return emptyResult;
}
