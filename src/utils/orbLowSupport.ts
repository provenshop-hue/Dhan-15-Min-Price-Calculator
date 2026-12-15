import { StockCalculated } from '../types';

export interface OrbLowSupportParams {
  stock: StockCalculated;
  orbHigh: number;
  orbLow: number;
  close: number;
  isAfterOrbWindow: boolean;
  snapTimeTo15Min: (timeStr?: string | null) => string;
}

export interface OrbLowSupportResult {
  hasOrbLowBounce: boolean;
  orbLowBounceTime: string;
  orbBounceType: 'BULLISH_SUPPORT_BOUNCE' | 'BEARISH_SUPPORT_BOUNCE';
  rallyExpansionPct: number;
  bouncePowerScore: number;
  orbLowBounceCrossedRetest: boolean;
  orbLowRetestTime: string;
  orbLowRetestLevel: number;
  orbLowBounceClose: number;
  orbLowBounceVolRatio: number;
  orbLowRetestCandlesCount: number;
  orbLowTriggerReason: string;
}

/**
 * Evaluates the 4-Condition ORB Low Support Bounce Setup:
 * 1. Strict post-first-candle ORB break (close > ORB High for Bullish, or close < ORB Low for Bearish).
 * 2. 1 or 2 retest/pullback candles touch the ORB line (ORB High for Bullish, ORB Low for Bearish),
 *    get rejected back by that ORB line with a clear lower wick (Bullish) or upper wick (Bearish),
 *    and NEVER close across the ORB line (closing below ORB High for Bullish or above ORB Low for Bearish invalidates).
 * 3. Next candle is the Bounce candle closing in the direction of the ORB break with GREAT volume
 *    and holding the rally without closing back inside the ORB line afterward.
 * 4. Signal time (divisible by 15m) prints when the bounce candle confirms with great volume
 *    (and marks Priority Cross when it also crosses and closes beyond the retest candle High/Low).
 */
export function evaluateOrbLowSupportBounce({
  stock,
  orbHigh,
  orbLow,
  close,
  isAfterOrbWindow,
  snapTimeTo15Min
}: OrbLowSupportParams): OrbLowSupportResult {
  const emptyResult: OrbLowSupportResult = {
    hasOrbLowBounce: false,
    orbLowBounceTime: '-',
    orbBounceType: 'BULLISH_SUPPORT_BOUNCE',
    rallyExpansionPct: 0,
    bouncePowerScore: 0,
    orbLowBounceCrossedRetest: false,
    orbLowRetestTime: '-',
    orbLowRetestLevel: 0,
    orbLowBounceClose: 0,
    orbLowBounceVolRatio: 0,
    orbLowRetestCandlesCount: 0,
    orbLowTriggerReason: ''
  };

  const timeline = stock.rsiTimeline || [];
  if (!isAfterOrbWindow || timeline.length < 3 || orbHigh <= 0 || orbLow <= 0) {
    return emptyResult;
  }

  // Condition 1: Strict post-first-candle ORB break (> orbHigh or < orbLow)
  let breakoutIdx = -1;
  let isBullBreak = false;

  for (let i = 1; i < timeline.length; i++) {
    const pt = timeline[i];
    if (pt.close > orbHigh) {
      breakoutIdx = i;
      isBullBreak = true;
      break;
    } else if (pt.close < orbLow) {
      breakoutIdx = i;
      isBullBreak = false;
      break;
    }
  }

  if (breakoutIdx === -1 || breakoutIdx >= timeline.length - 2) {
    return emptyResult;
  }

  const orbLine = isBullBreak ? orbHigh : orbLow;

  // Condition 2: Search for 1 or 2 retest candles starting after breakoutIdx (max lookahead 4 candles),
  // strictly invalidating if any candle closes across the ORB line before the bounce completes.
  const maxStart = Math.min(breakoutIdx + 4, timeline.length - 2);
  for (let rStart = breakoutIdx + 1; rStart <= maxStart; rStart++) {
    // Check all candles prior to rStart (since breakoutIdx) did not invalidate by closing across orbLine
    let invalidatedBeforeStart = false;
    for (let p = breakoutIdx + 1; p < rStart; p++) {
      const prevClose = timeline[p].close;
      if (isBullBreak ? prevClose < orbLine : prevClose > orbLine) {
        invalidatedBeforeStart = true;
        break;
      }
    }
    if (invalidatedBeforeStart) break;

    for (const retestCount of [1, 2]) {
      const rEnd = rStart + retestCount - 1;
      const bounceIdx = rEnd + 1;
      if (bounceIdx >= timeline.length) continue;

      const retestCandles = timeline.slice(rStart, rEnd + 1);

      // Every retest candle MUST NOT close below orbLine (bullish) or above orbLine (bearish)
      const allRetestHoldClose = retestCandles.every((rc) =>
        isBullBreak ? rc.close >= orbLine : rc.close <= orbLine
      );
      if (!allRetestHoldClose) continue;

      // At least one retest candle must touch/probe the ORB line AND get rejected back with a lower/upper wick
      const hasOrbWickRejection = retestCandles.some((rc) => {
        const rOpen = rc.open ?? rc.close;
        const rHigh = rc.high ?? Math.max(rOpen, rc.close);
        const rLow = rc.low ?? Math.min(rOpen, rc.close);
        const rClose = rc.close;
        const rRange = Math.max(0.0001, rHigh - rLow);

        if (isBullBreak) {
          const lowerWick = Math.min(rOpen, rClose) - rLow;
          const touchedOrbLine = rLow <= orbLine * 1.008 && rLow >= orbLine * 0.985;
          const rejectedWithLowerWick = lowerWick > 0 && lowerWick / rRange >= 0.18 && rClose >= orbLine;
          return touchedOrbLine && rejectedWithLowerWick;
        } else {
          const upperWick = rHigh - Math.max(rOpen, rClose);
          const touchedOrbLine = rHigh >= orbLine * 0.992 && rHigh <= orbLine * 1.015;
          const rejectedWithUpperWick = upperWick > 0 && upperWick / rRange >= 0.18 && rClose <= orbLine;
          return touchedOrbLine && rejectedWithUpperWick;
        }
      });
      if (!hasOrbWickRejection) continue;

      // Condition 3: Bounce candle closes in the direction of ORB break with GREAT volume
      const bouncePt = timeline[bounceIdx];
      const bOpen = bouncePt.open ?? bouncePt.close;
      const bClose = bouncePt.close;
      const lastRetestPt = retestCandles[retestCandles.length - 1];

      const closesInBreakDirection = isBullBreak
        ? bClose > bOpen && bClose > orbLine && bClose > lastRetestPt.close
        : bClose < bOpen && bClose < orbLine && bClose < lastRetestPt.close;
      if (!closesInBreakDirection) continue;

      // Volume evaluation for the bounce candle against prior 15m session bars
      const sessionPriorVols = timeline.slice(0, bounceIdx).map((p) => p.volume || 0).filter((v) => v > 0);
      const avgPriorVol = sessionPriorVols.length > 0 ? sessionPriorVols.reduce((a, b) => a + b, 0) / sessionPriorVols.length : 0;
      const retestMaxVol = Math.max(...retestCandles.map((c) => c.volume || 0), 0);
      const bounceVol = bouncePt.volume || 0;
      const volRatioVsAvg = avgPriorVol > 0 ? bounceVol / avgPriorVol : 0;
      const volRatioVsRetest = retestMaxVol > 0 ? bounceVol / retestMaxVol : 0;

      const hasGreatVolume =
        bounceVol > 0 &&
        ((avgPriorVol > 0 && volRatioVsAvg >= 1.35) ||
          (retestMaxVol > 0 && volRatioVsRetest >= 1.25 && (avgPriorVol <= 0 || bounceVol >= avgPriorVol)));

      // Retest candle extremes (for Condition 4 cross check)
      const retestHigh = Math.max(...retestCandles.map((c) => c.high ?? Math.max(c.open ?? c.close, c.close)));
      const retestLow = Math.min(...retestCandles.map((c) => c.low ?? Math.min(c.open ?? c.close, c.close)));
      const crossedRetestCandle = isBullBreak ? bClose > retestHigh : bClose < retestLow;

      // All 4 conditions require Great Volume on the bounce candle (Cond 3) and post-bounce rally hold
      if (!hasGreatVolume) continue;

      // Ensure post-bounce candles hold the rally direction and do not invalidate back inside the ORB line
      let rallyHeld = isBullBreak ? close > orbLine : close < orbLine;
      if (rallyHeld) {
        for (let k = bounceIdx + 1; k < timeline.length; k++) {
          const checkClose = timeline[k].close;
          if (isBullBreak && (checkClose < orbLine || checkClose < retestLow * 0.998)) {
            rallyHeld = false;
            break;
          }
          if (!isBullBreak && (checkClose > orbLine || checkClose > retestHigh * 1.002)) {
            rallyHeld = false;
            break;
          }
        }
      }
      if (!rallyHeld) continue;

      // Condition 4: Signal time printed when Great Volume bounce confirms (or Priority Cross if it also crossed retest candle & closed)
      const endPt = timeline[timeline.length - 1];
      const expansionPct =
        bClose > 0 ? Math.round((Math.abs(endPt.close - bClose) / bClose) * 100 * 100) / 100 : 0;
      const effectiveVolRatio = Math.round(Math.max(volRatioVsAvg, volRatioVsRetest) * 100) / 100;

      const triggerReason = crossedRetestCandle
        ? `Great Vol (${effectiveVolRatio.toFixed(2)}x) + Crossed Retest ${isBullBreak ? 'High' : 'Low'}`
        : `Great Vol Bounce (${effectiveVolRatio.toFixed(2)}x)`;

      return {
        hasOrbLowBounce: true,
        orbLowBounceTime: snapTimeTo15Min(bouncePt.timeStr),
        orbBounceType: isBullBreak ? 'BULLISH_SUPPORT_BOUNCE' : 'BEARISH_SUPPORT_BOUNCE',
        rallyExpansionPct: Math.max(0.25, expansionPct),
        bouncePowerScore: Math.min(
          100,
          Math.round((crossedRetestCandle ? 90 : 80) + Math.min(10, effectiveVolRatio * 2) + expansionPct * 5)
        ),
        orbLowBounceCrossedRetest: crossedRetestCandle,
        orbLowRetestTime: snapTimeTo15Min(lastRetestPt.timeStr),
        orbLowRetestLevel: Math.round((isBullBreak ? retestHigh : retestLow) * 100) / 100,
        orbLowBounceClose: Math.round(bClose * 100) / 100,
        orbLowBounceVolRatio: effectiveVolRatio,
        orbLowRetestCandlesCount: retestCount,
        orbLowTriggerReason: triggerReason
      };
    }
  }

  return emptyResult;
}
