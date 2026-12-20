export interface HeikinAshiInputBar {
  timeStr: string;
  dateStr?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type HeikinAshiPolarity = 'BULLISH' | 'BEARISH';
export type HeikinAshiFlipType = 'BULLISH_FLIP' | 'BEARISH_FLIP' | 'NONE';

export interface HeikinAshiCandle {
  index: number;
  timeStr: string;
  dateStr?: string;
  rawOpen: number;
  rawHigh: number;
  rawLow: number;
  rawClose: number;
  volume: number;
  haOpen: number;
  haHigh: number;
  haLow: number;
  haClose: number;
  polarity: HeikinAshiPolarity;
  isStrongBullish: boolean; // Flat bottom (no/minimal lower wick)
  isStrongBearish: boolean; // Flat top (no/minimal upper wick)
  isDoji: boolean;          // Small body (< 20% of HA range) signaling pause/indecision
  bodyPct: number;
  upperWickPct: number;
  lowerWickPct: number;
  flipType: HeikinAshiFlipType;
  streakCount: number;
}

export interface HeikinAshiAnalysis {
  hasData: boolean;
  candles: HeikinAshiCandle[];         // Session candles (or all candles if no prior split)
  flipsInSession: HeikinAshiCandle[];  // Chronological trend-change bars in session
  hasTrendChange: boolean;
  latestFlipType: HeikinAshiFlipType;
  latestFlipTime: string;
  latestFlipRealClose: number;
  latestFlipHaClose: number;
  latestFlipIsStrong: boolean;
  barsSinceFlip: number;
  currentPolarity: HeikinAshiPolarity | null;
  currentStreak: number;
  currentIsStrong: boolean;
  currentIsDoji: boolean;
  latestCandle: HeikinAshiCandle | null;
  previousSessionPolarity: HeikinAshiPolarity | null;

  // Changeover Candle Breakout / Breakdown Strategy Signals & Distance
  hasChangeoverSignal: boolean;
  changeoverSignalType: 'BULLISH_BREAKOUT' | 'BEARISH_BREAKDOWN' | 'NONE';
  changeoverTime: string;
  changeoverHigh: number;
  changeoverLow: number;
  confirmationTime: string;
  confirmationPrice: number;
  breakoutDistancePoints: number;
  breakoutDistancePct: number;
  hasHaLowBreakout: boolean;
  haLowBreakoutTime: string;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Computes exact Heikin-Ashi candles from real OHLC bars.
 * Evaluates Changeover Candle (complete color change flip from Red->Green or Green->Red),
 * marks its High and Low, and validates that the first subsequent candle(s) with the same color
 * cross and close beyond the changeover high/low without an intervening opposite-color candle.
 */
export function analyzeHeikinAshiTrend(
  sessionBars: HeikinAshiInputBar[],
  priorBars: HeikinAshiInputBar[] = []
): HeikinAshiAnalysis {
  const validPrior = (priorBars || []).filter(
    (b) => b && Number.isFinite(b.open) && Number.isFinite(b.close) && b.open > 0 && b.close > 0
  );
  const validSession = (sessionBars || []).filter(
    (b) => b && Number.isFinite(b.open) && Number.isFinite(b.close) && b.open > 0 && b.close > 0
  );

  const emptyResult: HeikinAshiAnalysis = {
    hasData: false,
    candles: [],
    flipsInSession: [],
    hasTrendChange: false,
    latestFlipType: 'NONE',
    latestFlipTime: '-',
    latestFlipRealClose: 0,
    latestFlipHaClose: 0,
    latestFlipIsStrong: false,
    barsSinceFlip: 0,
    currentPolarity: null,
    currentStreak: 0,
    currentIsStrong: false,
    currentIsDoji: false,
    latestCandle: null,
    previousSessionPolarity: null,
    hasChangeoverSignal: false,
    changeoverSignalType: 'NONE',
    changeoverTime: '-',
    changeoverHigh: 0,
    changeoverLow: 0,
    confirmationTime: '-',
    confirmationPrice: 0,
    breakoutDistancePoints: 0,
    breakoutDistancePct: 0,
    hasHaLowBreakout: false,
    haLowBreakoutTime: '-'
  };

  if (validSession.length === 0) {
    return emptyResult;
  }

  const combined = [...validPrior, ...validSession];
  const allHa: HeikinAshiCandle[] = [];

  let prevHaOpen = 0;
  let prevHaClose = 0;
  let prevPolarity: HeikinAshiPolarity | null = null;
  let streak = 0;

  for (let i = 0; i < combined.length; i++) {
    const bar = combined[i];
    const rawO = bar.open;
    const rawC = bar.close;
    const rawH = Math.max(bar.high || Math.max(rawO, rawC), rawO, rawC);
    const rawL = Math.min(bar.low && bar.low > 0 ? bar.low : Math.min(rawO, rawC), rawO, rawC);

    const haClose = (rawO + rawH + rawL + rawC) / 4;
    const haOpen = i === 0 ? (rawO + rawC) / 2 : (prevHaOpen + prevHaClose) / 2;
    const haHigh = Math.max(rawH, haOpen, haClose);
    const haLow = Math.min(rawL, haOpen, haClose);

    const totalRange = Math.max(0.0001, haHigh - haLow);
    const bodySize = Math.abs(haClose - haOpen);
    const bodyPct = Math.round((bodySize / totalRange) * 100);
    const upperWick = Math.max(0, haHigh - Math.max(haOpen, haClose));
    const lowerWick = Math.max(0, Math.min(haOpen, haClose) - haLow);
    const upperWickPct = Math.round((upperWick / totalRange) * 100);
    const lowerWickPct = Math.round((lowerWick / totalRange) * 100);

    const diffTolerance = Math.max(0.0001, haClose * 0.00005);
    let polarity: HeikinAshiPolarity;
    if (haClose > haOpen + diffTolerance) {
      polarity = 'BULLISH';
    } else if (haClose < haOpen - diffTolerance) {
      polarity = 'BEARISH';
    } else {
      polarity = prevPolarity ?? (haClose >= haOpen ? 'BULLISH' : 'BEARISH');
    }

    const isDoji = bodyPct < 20 && totalRange > haClose * 0.0005;
    const isStrongBullish = polarity === 'BULLISH' && lowerWickPct <= 5 && bodyPct >= 30;
    const isStrongBearish = polarity === 'BEARISH' && upperWickPct <= 5 && bodyPct >= 30;

    let flipType: HeikinAshiFlipType = 'NONE';
    if (prevPolarity !== null && polarity !== prevPolarity) {
      flipType = polarity === 'BULLISH' ? 'BULLISH_FLIP' : 'BEARISH_FLIP';
      streak = 1;
    } else {
      streak = prevPolarity === polarity ? streak + 1 : 1;
    }

    allHa.push({
      index: i,
      timeStr: bar.timeStr || '-',
      dateStr: bar.dateStr,
      rawOpen: round2(rawO),
      rawHigh: round2(rawH),
      rawLow: round2(rawL),
      rawClose: round2(rawC),
      volume: Math.max(0, Math.round(bar.volume || 0)),
      haOpen: round2(haOpen),
      haHigh: round2(haHigh),
      haLow: round2(haLow),
      haClose: round2(haClose),
      polarity,
      isStrongBullish,
      isStrongBearish,
      isDoji,
      bodyPct,
      upperWickPct,
      lowerWickPct,
      flipType,
      streakCount: streak
    });

    prevHaOpen = haOpen;
    prevHaClose = haClose;
    prevPolarity = polarity;
  }

  const sessionStartIdx = validPrior.length;
  const sessionCandles = allHa.slice(sessionStartIdx).map((c, idx) => ({
    ...c,
    index: idx
  }));
  const previousSessionPolarity =
    sessionStartIdx > 0 ? allHa[sessionStartIdx - 1].polarity : null;

  const flipsInSession = sessionCandles.filter((c) => c.flipType !== 'NONE');
  const latestFlip = flipsInSession.length > 0 ? flipsInSession[flipsInSession.length - 1] : null;
  const latestCandle = sessionCandles[sessionCandles.length - 1];

  // ==========================================
  // CHANGEOVER CANDLE & BREAKOUT VALIDATION LOGIC
  // ==========================================
  let hasChangeoverSignal = false;
  let changeoverSignalType: 'BULLISH_BREAKOUT' | 'BEARISH_BREAKDOWN' | 'NONE' = 'NONE';
  let changeoverTime = '-';
  let changeoverHigh = 0;
  let changeoverLow = 0;
  let confirmationTime = '-';
  let confirmationPrice = 0;
  let breakoutDistancePoints = 0;
  let breakoutDistancePct = 0;

  // Evaluate each changeover candle to find the latest valid breakout confirmation
  for (const changeoverCandle of flipsInSession) {
    const cHigh = changeoverCandle.haHigh;
    const cLow = changeoverCandle.haLow;
    const isBullChangeover = changeoverCandle.flipType === 'BULLISH_FLIP';
    const isBearChangeover = changeoverCandle.flipType === 'BEARISH_FLIP';
    const targetPolarity = isBullChangeover ? 'BULLISH' : 'BEARISH';

    let signalFoundForThisFlip = false;

    // Scan subsequent candles starting from the bar after changeover candle
    for (let j = changeoverCandle.index + 1; j < sessionCandles.length; j++) {
      const subsequent = sessionCandles[j];

      // If an opposite-color candle appears before breakout, the changeover is invalidated
      if (subsequent.polarity !== targetPolarity) {
        break;
      }

      // Check if this subsequent same-color candle crosses and closes beyond changeover high/low
      if (isBullChangeover && subsequent.haClose > cHigh) {
        hasChangeoverSignal = true;
        changeoverSignalType = 'BULLISH_BREAKOUT';
        changeoverTime = changeoverCandle.timeStr;
        changeoverHigh = round2(cHigh);
        changeoverLow = round2(cLow);
        confirmationTime = subsequent.timeStr;
        confirmationPrice = round2(subsequent.haClose);
        breakoutDistancePoints = round2(subsequent.haClose - cHigh);
        breakoutDistancePct = cHigh > 0 ? round2(((subsequent.haClose - cHigh) / cHigh) * 100) : 0;
        signalFoundForThisFlip = true;
        break;
      }

      if (isBearChangeover && subsequent.haClose < cLow) {
        hasChangeoverSignal = true;
        changeoverSignalType = 'BEARISH_BREAKDOWN';
        changeoverTime = changeoverCandle.timeStr;
        changeoverHigh = round2(cHigh);
        changeoverLow = round2(cLow);
        confirmationTime = subsequent.timeStr;
        confirmationPrice = round2(subsequent.haClose);
        breakoutDistancePoints = round2(cLow - subsequent.haClose);
        breakoutDistancePct = cLow > 0 ? round2(((cLow - subsequent.haClose) / cLow) * 100) : 0;
        signalFoundForThisFlip = true;
        break;
      }
    }
  }

  let hasHaLowBreakout = false;
  let haLowBreakoutTime = '-';

  for (let i = 1; i < sessionCandles.length; i++) {
    const c = sessionCandles[i];
    const prev = sessionCandles[i - 1];

    const isGreen = c.polarity === 'BULLISH';
    if (!isGreen) continue;

    const priorSlice = sessionCandles.slice(Math.max(0, i - 5), i);
    const redCount = priorSlice.filter(p => p.polarity === 'BEARISH').length;
    const prevPredominantlyRed = redCount >= Math.min(3, priorSlice.length);

    const momentumShift = prev.polarity === 'BEARISH' || c.flipType === 'BULLISH_FLIP';

    const bodySize = Math.abs(c.haClose - c.haOpen);
    const lowerWick = Math.min(c.haOpen, c.haClose) - c.haLow;
    const rejectionOk = bodySize === 0 ? lowerWick > 0 : lowerWick >= bodySize * 1.5;

    const confirmationOk = c.haClose > prev.haHigh || c.rawClose > prev.rawHigh;

    const volSlice = sessionCandles.slice(Math.max(0, i - 20), i);
    const avgVol = volSlice.length > 0 ? volSlice.reduce((sum, b) => sum + b.volume, 0) / volSlice.length : c.volume;
    const rallyStrength = c.volume >= avgVol * 0.90 || avgVol === 0;

    const lookbackSlice = sessionCandles.slice(Math.max(0, i - 20), i);
    const minLow = lookbackSlice.length > 0 ? Math.min(...lookbackSlice.map(b => b.haLow)) : c.haLow;
    const isNearLow = c.haLow <= minLow * 1.02;

    if (prevPredominantlyRed && momentumShift && rejectionOk && confirmationOk && rallyStrength && isNearLow) {
      hasHaLowBreakout = true;
      haLowBreakoutTime = c.timeStr;
      break;
    }
  }

  return {
    hasData: true,
    candles: sessionCandles,
    flipsInSession,
    hasTrendChange: flipsInSession.length > 0,
    latestFlipType: latestFlip ? latestFlip.flipType : 'NONE',
    latestFlipTime: latestFlip ? latestFlip.timeStr : '-',
    latestFlipRealClose: latestFlip ? latestFlip.rawClose : 0,
    latestFlipHaClose: latestFlip ? latestFlip.haClose : 0,
    latestFlipIsStrong: latestFlip
      ? latestFlip.flipType === 'BULLISH_FLIP'
        ? latestFlip.isStrongBullish
        : latestFlip.isStrongBearish
      : false,
    barsSinceFlip: latestFlip ? sessionCandles.length - 1 - latestFlip.index : 0,
    currentPolarity: latestCandle.polarity,
    currentStreak: latestCandle.streakCount,
    currentIsStrong:
      latestCandle.polarity === 'BULLISH' ? latestCandle.isStrongBullish : latestCandle.isStrongBearish,
    currentIsDoji: latestCandle.isDoji,
    latestCandle,
    previousSessionPolarity,
    hasChangeoverSignal,
    changeoverSignalType,
    changeoverTime,
    changeoverHigh,
    changeoverLow,
    confirmationTime,
    confirmationPrice,
    breakoutDistancePoints,
    breakoutDistancePct,
    hasHaLowBreakout,
    haLowBreakoutTime
  };
}
