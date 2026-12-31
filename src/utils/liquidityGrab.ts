import { Intraday15mBar, CurrentIstClockInfo, getIstNowInfo, is15mBarClosed } from './rsiFiftyCrossover';

export type LiquidityReversalType = 'BULLISH_REVERSAL' | 'BEARISH_REVERSAL';
export type SweptLevelType = 'PDL' | 'PDH' | 'SWING_LOW' | 'SWING_HIGH';

export interface LiquidityGrabEvent {
  symbol: string;
  dateStr: string;
  reversalType: LiquidityReversalType;
  levelType: SweptLevelType;
  sweptLevel: number;
  sweepExtreme: number;
  sweepDepthPts: number;
  sweepDepthPct: number;
  rejectionWickPct: number;
  volumeRatio: number;
  convictionScore: number;
  /** Candle start time in IST, e.g. "10:15 AM" */
  startTimeStr: string;
  /** Candle close time in IST, e.g. "10:30 AM" */
  closeTimeStr: string;
  /** Combined display range, e.g. "10:15–10:30 AM" */
  intervalStr: string;
  closeMinutesOfDay: number;
  candleOpen: number;
  candleHigh: number;
  candleLow: number;
  candleClose: number;
  candleVolume: number;
  isGreenCandle: boolean;
  barsSinceGrab: number;
  /** Exact price level that must NOT be broken after the grab candle (Bullish: grab low, Bearish: grab open) */
  invalidationLevel: number;
  invalidationLabel: string;
  /** True if NO subsequent closed 15m candle broke the invalidation level */
  isStillValid: boolean;
  invalidatedAtTimeStr: string | null;
  invalidatedReason: string | null;
  latestCandleTimeStr: string;
  latestClose: number;
  reason: string;
}

export interface LiquidityGrabScanResult {
  events: LiquidityGrabEvent[];
  prevDayHigh: number | null;
  prevDayLow: number | null;
  targetDayBarsCount: number;
  closedTargetDayBarsCount: number;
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

export function detectLiquidityGrabCandles(params: {
  symbol: string;
  bars: Intraday15mBar[];
  targetDate: string;
  swingLookback?: number;
  minWickPct?: number;
  onlyClosedCandles?: boolean;
  nowIst?: CurrentIstClockInfo;
}): LiquidityGrabScanResult {
  const {
    symbol,
    bars,
    targetDate,
    swingLookback = 12,
    minWickPct = 40,
    onlyClosedCandles = true,
    nowIst = getIstNowInfo()
  } = params;

  const lookback = Math.max(4, Math.min(50, Math.floor(swingLookback)));
  const wickThreshold = Math.max(20, Math.min(75, Number(minWickPct) || 40));

  if (!bars || bars.length === 0) {
    return {
      events: [],
      prevDayHigh: null,
      prevDayLow: null,
      targetDayBarsCount: 0,
      closedTargetDayBarsCount: 0
    };
  }

  const scopedBars = bars.filter((b) => b.dateStr <= targetDate);
  const targetDayBarsAll = scopedBars.filter((b) => b.dateStr === targetDate);
  const evalBars = onlyClosedCandles
    ? scopedBars.filter((b) => is15mBarClosed(b, nowIst))
    : scopedBars;
  const closedTargetDayBars = evalBars.filter((b) => b.dateStr === targetDate);

  // Compute previous trading day High (PDH) & Low (PDL)
  const priorDates = Array.from(
    new Set(scopedBars.filter((b) => b.dateStr < targetDate).map((b) => b.dateStr))
  ).sort();
  let prevDayHigh: number | null = null;
  let prevDayLow: number | null = null;

  if (priorDates.length > 0) {
    const prevDate = priorDates[priorDates.length - 1];
    const prevBars = scopedBars.filter((b) => b.dateStr === prevDate);
    if (prevBars.length > 0) {
      prevDayHigh = round2(Math.max(...prevBars.map((b) => b.high)));
      prevDayLow = round2(Math.min(...prevBars.map((b) => b.low)));
    }
  }

  let lastTargetIdx = -1;
  for (let i = evalBars.length - 1; i >= 0; i--) {
    if (evalBars[i].dateStr === targetDate) {
      lastTargetIdx = i;
      break;
    }
  }

  const events: LiquidityGrabEvent[] = [];

  for (let i = 0; i < evalBars.length; i++) {
    const bar = evalBars[i];
    if (bar.dateStr !== targetDate) continue;
    if (i < Math.min(4, lookback)) continue;

    const range = bar.high - bar.low;
    if (range <= 0) continue;

    const startSlice = Math.max(0, i - lookback);
    const priorSlice = evalBars.slice(startSlice, i);
    if (priorSlice.length < 4) continue;

    const swingHigh = Math.max(...priorSlice.map((b) => b.high));
    const swingLow = Math.min(...priorSlice.map((b) => b.low));

    const volSlice = evalBars.slice(Math.max(0, i - 20), i);
    const avgVol =
      volSlice.length > 0
        ? volSlice.reduce((sum, b) => sum + (b.volume || 0), 0) / volSlice.length
        : 0;
    const volumeRatio = avgVol > 0 ? round2((bar.volume || 0) / avgVol) : 1;

    const bodyTop = Math.max(bar.open, bar.close);
    const bodyBottom = Math.min(bar.open, bar.close);
    const upperWick = bar.high - bodyTop;
    const lowerWick = bodyBottom - bar.low;
    const upperWickPct = (upperWick / range) * 100;
    const lowerWickPct = (lowerWick / range) * 100;
    const isGreenCandle = bar.close >= bar.open;
    const closePosRatio = (bar.close - bar.low) / range;

    // Candidate 1: Bullish Reversal Liquidity Grab (sweeps below PDL or Swing Low & closes back above)
    let bullCandidate: { score: number; level: number; levelType: SweptLevelType; depthPts: number; depthPct: number } | null = null;
    const bullRefLevels: Array<{ level: number; type: SweptLevelType }> = [];
    if (prevDayLow !== null && prevDayLow > 0) {
      bullRefLevels.push({ level: prevDayLow, type: 'PDL' });
    }
    if (swingLow > 0) {
      bullRefLevels.push({ level: swingLow, type: 'SWING_LOW' });
    }

    if (lowerWickPct >= wickThreshold && lowerWick > upperWick) {
      for (const ref of bullRefLevels) {
        if (bar.low < ref.level && bar.close > ref.level) {
          const depthPts = ref.level - bar.low;
          const depthPct = (depthPts / ref.level) * 100;
          if (depthPct < 0.03) continue;

          let score = 20;
          if (ref.type === 'PDL') score += 25;
          else score += 12;
          score += Math.min(25, Math.round((lowerWickPct - 25) * 0.6));
          if (closePosRatio >= 0.55) score += 12;
          if (isGreenCandle) score += 8;
          if (volumeRatio >= 1.5) score += 10;
          else if (volumeRatio >= 1.2) score += 6;
          score = Math.min(100, Math.max(0, score));

          if (!bullCandidate || score > bullCandidate.score) {
            bullCandidate = {
              score,
              level: round2(ref.level),
              levelType: ref.type,
              depthPts: round2(depthPts),
              depthPct: round2(depthPct)
            };
          }
        }
      }
    }

    // Candidate 2: Bearish Reversal Liquidity Grab (sweeps above PDH or Swing High & closes back below)
    let bearCandidate: { score: number; level: number; levelType: SweptLevelType; depthPts: number; depthPct: number } | null = null;
    const bearRefLevels: Array<{ level: number; type: SweptLevelType }> = [];
    if (prevDayHigh !== null && prevDayHigh > 0) {
      bearRefLevels.push({ level: prevDayHigh, type: 'PDH' });
    }
    if (swingHigh > 0) {
      bearRefLevels.push({ level: swingHigh, type: 'SWING_HIGH' });
    }

    if (upperWickPct >= wickThreshold && upperWick > lowerWick) {
      for (const ref of bearRefLevels) {
        if (bar.high > ref.level && bar.close < ref.level) {
          const depthPts = bar.high - ref.level;
          const depthPct = (depthPts / ref.level) * 100;
          if (depthPct < 0.03) continue;

          let score = 20;
          if (ref.type === 'PDH') score += 25;
          else score += 12;
          score += Math.min(25, Math.round((upperWickPct - 25) * 0.6));
          if (closePosRatio <= 0.45) score += 12;
          if (!isGreenCandle) score += 8;
          if (volumeRatio >= 1.5) score += 10;
          else if (volumeRatio >= 1.2) score += 6;
          score = Math.min(100, Math.max(0, score));

          if (!bearCandidate || score > bearCandidate.score) {
            bearCandidate = {
              score,
              level: round2(ref.level),
              levelType: ref.type,
              depthPts: round2(depthPts),
              depthPct: round2(depthPct)
            };
          }
        }
      }
    }

    if (!bullCandidate && !bearCandidate) continue;

    const pickBull =
      bullCandidate !== null &&
      (bearCandidate === null ||
        bullCandidate.score > bearCandidate.score ||
        (bullCandidate.score === bearCandidate.score && lowerWickPct >= upperWickPct));

    const closeMinutesOfDay = bar.hours * 60 + bar.minutes + 15;
    const barsSinceGrab = lastTargetIdx >= i ? lastTargetIdx - i : 0;
    const latestBar = lastTargetIdx >= 0 ? evalBars[lastTargetIdx] : bar;

    const subsequentBars = evalBars.slice(i + 1).filter((b) => b.dateStr === targetDate);

    if (pickBull && bullCandidate) {
      const invalidationLevel = round2(bar.low);
      let invalidatedBar: Intraday15mBar | null = null;
      for (const nextBar of subsequentBars) {
        if (nextBar.low < bar.low) {
          invalidatedBar = nextBar;
          break;
        }
      }

      const levelName = bullCandidate.levelType === 'PDL' ? 'Previous Day Low (PDL)' : `${lookback}-Bar Swing Low`;
      events.push({
        symbol,
        dateStr: bar.dateStr,
        reversalType: 'BULLISH_REVERSAL',
        levelType: bullCandidate.levelType,
        sweptLevel: bullCandidate.level,
        sweepExtreme: round2(bar.low),
        sweepDepthPts: bullCandidate.depthPts,
        sweepDepthPct: bullCandidate.depthPct,
        rejectionWickPct: round2(lowerWickPct),
        volumeRatio,
        convictionScore: bullCandidate.score,
        startTimeStr: bar.startTimeStr,
        closeTimeStr: bar.endTimeStr,
        intervalStr: formatCompactInterval(bar.startTimeStr, bar.endTimeStr),
        closeMinutesOfDay,
        candleOpen: round2(bar.open),
        candleHigh: round2(bar.high),
        candleLow: round2(bar.low),
        candleClose: round2(bar.close),
        candleVolume: bar.volume,
        isGreenCandle,
        barsSinceGrab,
        invalidationLevel,
        invalidationLabel: 'Must Hold Above Low',
        isStillValid: invalidatedBar === null,
        invalidatedAtTimeStr: invalidatedBar ? invalidatedBar.endTimeStr : null,
        invalidatedReason: invalidatedBar
          ? `Low ₹${invalidationLevel.toFixed(2)} broken at ${invalidatedBar.endTimeStr} (L: ₹${invalidatedBar.low.toFixed(2)})`
          : null,
        latestCandleTimeStr: latestBar.endTimeStr,
        latestClose: round2(latestBar.close),
        reason: `Sell-side liquidity sweep below ${levelName} (₹${bullCandidate.level.toFixed(2)}) down to ₹${bar.low.toFixed(2)}, rejected with ${lowerWickPct.toFixed(0)}% lower wick and closed back above at ₹${bar.close.toFixed(2)}.`
      });
    } else if (bearCandidate) {
      const invalidationLevel = round2(bar.open);
      let invalidatedBar: Intraday15mBar | null = null;
      for (const nextBar of subsequentBars) {
        if (nextBar.high > bar.open) {
          invalidatedBar = nextBar;
          break;
        }
      }

      const levelName = bearCandidate.levelType === 'PDH' ? 'Previous Day High (PDH)' : `${lookback}-Bar Swing High`;
      events.push({
        symbol,
        dateStr: bar.dateStr,
        reversalType: 'BEARISH_REVERSAL',
        levelType: bearCandidate.levelType,
        sweptLevel: bearCandidate.level,
        sweepExtreme: round2(bar.high),
        sweepDepthPts: bearCandidate.depthPts,
        sweepDepthPct: bearCandidate.depthPct,
        rejectionWickPct: round2(upperWickPct),
        volumeRatio,
        convictionScore: bearCandidate.score,
        startTimeStr: bar.startTimeStr,
        closeTimeStr: bar.endTimeStr,
        intervalStr: formatCompactInterval(bar.startTimeStr, bar.endTimeStr),
        closeMinutesOfDay,
        candleOpen: round2(bar.open),
        candleHigh: round2(bar.high),
        candleLow: round2(bar.low),
        candleClose: round2(bar.close),
        candleVolume: bar.volume,
        isGreenCandle,
        barsSinceGrab,
        invalidationLevel,
        invalidationLabel: 'Must Stay Below Open',
        isStillValid: invalidatedBar === null,
        invalidatedAtTimeStr: invalidatedBar ? invalidatedBar.endTimeStr : null,
        invalidatedReason: invalidatedBar
          ? `Open ₹${invalidationLevel.toFixed(2)} crossed at ${invalidatedBar.endTimeStr} (H: ₹${invalidatedBar.high.toFixed(2)})`
          : null,
        latestCandleTimeStr: latestBar.endTimeStr,
        latestClose: round2(latestBar.close),
        reason: `Buy-side liquidity sweep above ${levelName} (₹${bearCandidate.level.toFixed(2)}) up to ₹${bar.high.toFixed(2)}, rejected with ${upperWickPct.toFixed(0)}% upper wick and closed back below at ₹${bar.close.toFixed(2)}.`
      });
    }
  }

  return {
    events,
    prevDayHigh,
    prevDayLow,
    targetDayBarsCount: targetDayBarsAll.length,
    closedTargetDayBarsCount: closedTargetDayBars.length
  };
}
