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

  if (!stock.rsiTimeline || stock.rsiTimeline.length < 1 || !isBullishQualified) {
    return emptyResult;
  }

  const effectiveIstMins = istTotalMinutes ?? getCurrentIstClock().totalMinutes;
  const active15mSlot =
    isTodaySession && effectiveIstMins >= 570 && effectiveIstMins <= 930
      ? formatMinutes15(Math.min(915, Math.floor(effectiveIstMins / 15) * 15))
      : snapTimeStrTo15(fallbackTimeStr) || snapTimeStrTo15(currentIstTimeStr) || '9:30 AM';

  // Must be past the 09:15–09:30 ORB formation window (either 2nd 15m bar exists, historical session, or >= 09:30 IST live)
  const hasPost930Data =
    stock.rsiTimeline.length >= 2 ||
    !isTodaySession ||
    effectiveIstMins >= 570;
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

  // Quick 15m + Live LTP Signal: Lower wick must touch and bounce back from the ORB Low line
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

  // Live instant bounce check on active 15m candle / opening range before next 15m candle closes
  const liveBodyBottom = Math.min(open, close);
  const fBodyBottom = Math.min(fOpen, fClose);
  const touchedViaLiveQuickSignal =
    breakPctAbove > 0.20 &&
    ((orbLow > 0 && low <= orbLow * 1.006 && low >= orbLow * 0.988 && liveBodyBottom > low) ||
      (orbLow > 0 && fLow <= orbLow * 1.006 && fBodyBottom > fLow && fClose > orbLow));

  const lowerWickTouchedAndBouncedOrbLow = touchedVia15m || touchedViaLiveQuickSignal;

  // Opening 15m candle RSI must be minimum 69 and maximum 76
  const openingRsiOk = fRsi >= 69 && fRsi <= 76;

  // Must cross or be close to R1 Pivot Point (within 0.5% below R1 or crossed R1)
  const prevCForR1 = stock.previousClose || open * 0.995;
  const pivotForR1 = (high + low + prevCForR1) / 3;
  const r1Level = (2 * pivotForR1) - low;
  const crossedR1 =
    high >= r1Level ||
    close >= r1Level ||
    stock.rsiTimeline.some((pt) => (pt.high !== undefined ? pt.high >= r1Level : false) || pt.close >= r1Level);
  const closeToR1 =
    close >= r1Level * 0.995 ||
    high >= r1Level * 0.995 ||
    stock.rsiTimeline.some((pt) => (pt.high !== undefined ? pt.high >= r1Level * 0.995 : false) || pt.close >= r1Level * 0.995);
  const r1Ok = crossedR1 || closeToR1;

  // Detect > 0.20% break above ORB High via 15m bars first, then instant active 15m slot on live break
  let fifteenMinBreakTime = '';
  if (stock.rsiTimeline.length >= 2) {
    for (let i = 1; i < stock.rsiTimeline.length; i++) {
      const pt = stock.rsiTimeline[i];
      const ptHigh = pt.high !== undefined ? pt.high : Math.max(pt.open !== undefined ? pt.open : pt.close, pt.close);
      const candleEndClose = i === stock.rsiTimeline.length - 1 && close > pt.close ? close : pt.close;
      const candleMovedAbove020 =
        orbHigh > 0 &&
        (((candleEndClose - orbHigh) / orbHigh) * 100 > 0.20 || ((ptHigh - orbHigh) / orbHigh) * 100 > 0.20);
      const liveMovedAbove020 = i === stock.rsiTimeline.length - 1 && breakPctAbove > 0.20;

      if (candleMovedAbove020 || liveMovedAbove020) {
        fifteenMinBreakTime = snapTimeStrTo15(pt.timeStr) || active15mSlot;
        break;
      }
    }
  }

  // Instant quick signal on current 15m slot when live LTP breaks > 0.20% right after 9:30 AM before 15m candle closes
  const liveBreakTime = !fifteenMinBreakTime && breakPctAbove > 0.20 ? active15mSlot : '';

  const resolvedBreakTime = fifteenMinBreakTime || liveBreakTime;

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
      lowerBbR1Status: crossedR1 ? 'Crossed R1' : 'Close to R1'
    };
  }

  return emptyResult;
}
