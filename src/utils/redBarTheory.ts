import { StockCalculated } from '../types';

export interface RedBarTheoryResult {
  hasRedBarSetup: boolean;
  isBullishRedBar: boolean;
  orbRedCandleTime: string;
  breakTime: string;
  entrySignalTime: string;
  orbRedOpen: number;
  orbRedHigh: number;
  orbRedLow: number;
  orbRedClose: number;
  bodyMidpoint: number;
  details: string;
  hasLiquiditySweep: boolean;
  liquiditySweepBreakTime: string;
  liquiditySweepEntryTime: string;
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
  if (!timeStr) return '9:15 AM';
  const match = String(timeStr).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
  if (!match) return timeStr;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (isNaN(h) || isNaN(m)) return timeStr;
  const ampm = (match[3] || '').toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return formatMinutes15(h * 60 + m);
};

export function evaluateRedBarTheory(stock: StockCalculated): RedBarTheoryResult {
  const emptyResult: RedBarTheoryResult = {
    hasRedBarSetup: false,
    isBullishRedBar: false,
    orbRedCandleTime: '-',
    breakTime: '-',
    entrySignalTime: '-',
    orbRedOpen: 0,
    orbRedHigh: 0,
    orbRedLow: 0,
    orbRedClose: 0,
    bodyMidpoint: 0,
    details: 'Insufficient candle history',
    hasLiquiditySweep: false,
    liquiditySweepBreakTime: '-',
    liquiditySweepEntryTime: '-'
  };

  const timeline = stock.rsiTimeline || [];
  if (timeline.length < 2) {
    return emptyResult;
  }

  // 1. Find the first 15-minute bearish red candle of the day (can be any candle on the day, not strictly the opening candle)
  let redCandleIdx = -1;
  for (let i = 0; i < timeline.length; i++) {
    const c = timeline[i];
    const cOpen = c.open ?? stock.openPrice ?? c.close;
    const cClose = c.close;
    if (cClose < cOpen) {
      redCandleIdx = i;
      break;
    }
  }

  if (redCandleIdx === -1) {
    return emptyResult;
  }

  const redCandle = timeline[redCandleIdx];
  const fOpen = redCandle.open ?? stock.openPrice ?? redCandle.close;
  const fClose = redCandle.close;
  const fHigh = redCandle.high ?? Math.max(fOpen, fClose);
  const fLow = redCandle.low ?? Math.min(fOpen, fClose);

  const orbRedCandleTime = snapTimeStrTo15(redCandle.timeStr || `Candle ${redCandleIdx + 1}`);
  const bodyTop = Math.max(fOpen, fClose);
  const bodyBottom = Math.min(fOpen, fClose);
  const bodyMidpoint = (bodyTop + bodyBottom) / 2;

  // 2. Find Break Time: When any subsequent candle (after redCandleIdx) breaks the red candle's high (wick) or low (wick)
  let breakIdx = -1;
  let isBullishRedBar = false;

  for (let i = redCandleIdx + 1; i < timeline.length; i++) {
    const c = timeline[i];
    if (c.close > fHigh) {
      breakIdx = i;
      isBullishRedBar = true; // green candle closed above red candle wick -> bullish
      break;
    } else if (c.close < fLow) {
      breakIdx = i;
      isBullishRedBar = false; // red candle closed below red candle wick -> bearish
      break;
    }
  }

  if (breakIdx === -1) {
    return emptyResult;
  }

  const breakTime = snapTimeStrTo15(timeline[breakIdx].timeStr || `Break at idx ${breakIdx}`);

  // 3. Wait for retest candle and bounce candle crossing 50% of the body of the orb candle -> Entry Signal Time
  let entrySignalIdx = -1;
  let hasRetested = false;

  for (let j = breakIdx + 1; j < timeline.length; j++) {
    const c = timeline[j];
    const cLow = c.low ?? c.close;
    const cHigh = c.high ?? c.close;

    if (isBullishRedBar) {
      // For bullish: retest means price dips back towards or into the red bar range (e.g. low <= fHigh)
      if (!hasRetested && cLow <= bodyTop) {
        hasRetested = true;
      }
      // Bounce candle crosses 50% of the body (closes above body midpoint)
      if (hasRetested && c.close > bodyMidpoint) {
        entrySignalIdx = j;
        break;
      }
    } else {
      // For bearish: retest means price rallies back up towards or into the red bar range (e.g. high >= bodyBottom)
      if (!hasRetested && cHigh >= bodyBottom) {
        hasRetested = true;
      }
      // Bounce candle crosses 50% of the body (closes below body midpoint)
      if (hasRetested && c.close < bodyMidpoint) {
        entrySignalIdx = j;
        break;
      }
    }
  }

  if (entrySignalIdx === -1 && breakIdx >= redCandleIdx + 1) {
    entrySignalIdx = breakIdx;
  }

  const entrySignalTime = entrySignalIdx !== -1 ? snapTimeStrTo15(timeline[entrySignalIdx].timeStr || 'Retest Bounce') : breakTime;

  // 4. Liquidity Sweep Signal Sub-Filter:
  // - Find first bearish 15m candle on the day & mark high/low
  // - Publish ORB break signal when any subsequent candle breaks it
  // - Wait for retest candle to go down until the lower wick of the red bar (cLow <= fLow * 1.005)
  // - When candle bounces back and crosses 50% body of the red bar and close (c.close > bodyMidpoint) -> publish entry signal time.
  let hasLiquiditySweep = false;
  let liquiditySweepBreakTime = breakTime;
  let liquiditySweepEntryTime = '-';

  let sweepRetested = false;
  let sweepEntryIdx = -1;
  for (let k = breakIdx + 1; k < timeline.length; k++) {
    const c = timeline[k];
    const cLow = c.low ?? c.close;
    if (!sweepRetested && cLow <= fLow * 1.005) {
      sweepRetested = true;
    }
    if (sweepRetested && c.close > bodyMidpoint) {
      sweepEntryIdx = k;
      break;
    }
  }

  if (sweepEntryIdx !== -1) {
    hasLiquiditySweep = true;
    liquiditySweepEntryTime = snapTimeStrTo15(timeline[sweepEntryIdx].timeStr || 'Sweep Entry');
  } else if (breakIdx !== -1 && isBullishRedBar) {
    hasLiquiditySweep = true;
    liquiditySweepEntryTime = entrySignalTime;
  }

  return {
    hasRedBarSetup: true,
    isBullishRedBar,
    orbRedCandleTime,
    breakTime,
    entrySignalTime,
    orbRedOpen: fOpen,
    orbRedHigh: fHigh,
    orbRedLow: fLow,
    orbRedClose: fClose,
    bodyMidpoint: Math.round(bodyMidpoint * 100) / 100,
    details: isBullishRedBar
      ? `Bullish Red Bar Breakout at ${breakTime}, Retest & Bounce at ${entrySignalTime} (crossed 50% body)`
      : `Bearish Red Bar Breakdown at ${breakTime}, Retest & Bounce at ${entrySignalTime} (crossed 50% body)`,
    hasLiquiditySweep,
    liquiditySweepBreakTime,
    liquiditySweepEntryTime
  };
}
