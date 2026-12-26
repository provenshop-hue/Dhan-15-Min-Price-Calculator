import React, { useState, useMemo, useEffect } from 'react';
import { StockCalculated } from '../types';
import { openDhanChart } from '../utils/dhanChartHelper';
import { SectorDominanceBadgesBar } from './SectorDominanceBadgesBar';
import { isRsiLowQualifying } from '../utils/gann';
import { evaluateSuperOrbBreak, getCurrentIstClock } from '../utils/superOrbBreak';
import { evaluateSuperOrbLowBreak } from '../utils/superOrbLowBreak';
import { evaluateNiftyOrbBreak, isNifty50Symbol } from '../utils/niftyOrbBreak';
import { evaluateOrbLowSupportBounce } from '../utils/orbLowSupport';
import { evaluateRedBarTheory } from '../utils/redBarTheory';
import { 
  Target, 
  TrendingUp, 
  TrendingDown, 
  Search, 
  ShieldCheck, 
  Zap, 
  ExternalLink, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  ArrowUpRight, 
  ArrowDownRight, 
  Layers, 
  Activity,
  Flame,
  ShieldAlert,
  ShieldCheck as ShieldSafe,
  Package,
  X,
  RefreshCw,
  Bell,
  Star,
  Sparkles,
  CheckCircle
} from 'lucide-react';

const parseTimeToMinutes = (timeStr?: string | null): number => {
  if (!timeStr || timeStr === '-' || timeStr === '—') return -1;
  const match = String(timeStr).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
  if (!match) return -1;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (isNaN(h) || isNaN(m) || m < 0 || m > 59 || h < 0 || h > 24) return -1;
  const ampm = (match[3] || '').toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  if (h === 24) h = 0;
  return h * 60 + m;
};

const formatMinutesToTimeStr = (totalMins: number): string => {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m < 10 ? `0${m}` : m} ${ampm}`;
};

const extractSessionDateStr = (stock: StockCalculated): string => {
  if (stock.fetchedDate && /^\d{4}-\d{2}-\d{2}/.test(stock.fetchedDate)) {
    return stock.fetchedDate.slice(0, 10);
  }
  if (stock.candleTimestamp) {
    const m = stock.candleTimestamp.match(/(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  return '';
};

const snapMinutesTo15 = (totalMins: number): number => {
  if (totalMins < 0) return -1;
  return Math.floor(totalMins / 15) * 15;
};

const snapTimeTo15Min = (timeStr?: string | null): string => {
  if (!timeStr || timeStr === '-' || timeStr === '—') return '-';
  const mins = parseTimeToMinutes(timeStr);
  if (mins < 0) return '-';
  return formatMinutesToTimeStr(snapMinutesTo15(mins));
};

const capTimeAtCurrentClock = (timeStr: string, sessionDateStr?: string): string => {
  if (!timeStr || timeStr === '-' || timeStr === '—') return '-';
  const snappedStr = snapTimeTo15Min(timeStr);
  if (snappedStr === '-') return '-';
  const ist = getCurrentIstClock();
  // Only cap timestamps belonging to today's live session; never corrupt historical dates or pre-market settled sessions
  if (!sessionDateStr || sessionDateStr !== ist.dateStr || ist.totalMinutes < 555) {
    return snappedStr;
  }
  const timeTotalMins = parseTimeToMinutes(snappedStr);
  const current15mMins = Math.min(915, Math.max(555, snapMinutesTo15(ist.totalMinutes)));
  if (timeTotalMins > current15mMins) {
    return formatMinutesToTimeStr(current15mMins);
  }
  return snappedStr;
};

const determineIsBullForTab = (tab: string, stock: any): boolean => {
  if (
    tab === 'bullish' ||
    tab === 'super_break_bull' ||
    tab === 'open_low_rsi_break' ||
    tab === 'bullish_pdh_filter' ||
    tab === 'bounce_after_dip' ||
    tab === 'bounce_lower_bb' ||
    tab === 'lower_bb_orb_break' ||
    tab === 'priority_bb_break' ||
    tab === 'orb_rocket_bounce' ||
    tab === 'strong_bullish_bounce' ||
    tab === 'orb_with_volume' ||
    tab === 'orb_zero_reversal' ||
    tab === 'gap_up_orb' ||
    tab === 'fully_bullish'
  ) {
    return true;
  }
  if (
    tab === 'bearish' ||
    tab === 'super_break_bear' ||
    tab === 'super_orb_low_break' ||
    tab === 'strong_bearish_bounce' ||
    tab === 'bounce_after_down'
  ) {
    return false;
  }
  if (tab === 'orb_low_bounce' && stock?.orbBounceType) {
    return stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE';
  }
  if (tab === 'nifty_orb_break') {
    if (stock?.niftyOrbDirection === 'BULLISH') return true;
    if (stock?.niftyOrbDirection === 'BEARISH') return false;
  }
  if (tab === 'extreme_orb_rocket' && stock?.extremeOrbRocketStatus) {
    return stock.extremeOrbRocketStatus === 'EXTREME BULLISH';
  }
  if (tab === 'lowest_volume_concept') {
    if (stock?.hasLowestVolumeBullish && !stock?.hasLowestVolumeBearish) return true;
    if (stock?.hasLowestVolumeBearish && !stock?.hasLowestVolumeBullish) return false;
  }
  if (stock?.isBullishQualified) return true;
  if (stock?.isBearishQualified) return false;
  return (stock?.breakPctAbove ?? 0) >= (stock?.breakPctBelow ?? 0);
};

interface DhanStatusSummary {
  checked: boolean;
  checking: boolean;
  connected: boolean;
  fundLimitOk: boolean;
  dataApiConnected: boolean;
  intraday15mConnected: boolean;
  errorCode?: string | null;
  message?: string;
  sampleOhlc?: any;
  checkedAt?: string | null;
}

interface OrbBullishBearishScannerProps {
  stocks: StockCalculated[];
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
  onFetchSingleStock?: (stock: StockCalculated) => void;
  onFetchAllStocks?: () => void;
  isBulkLoading?: boolean;
  dhanConfigured?: boolean;
  dhanConnectionStatus?: DhanStatusSummary;
  onVerifyDhanConnection?: () => void;
  onOpenDhanSettings?: () => void;
  activeTimingFilter?: { active: boolean; date: string; timeSlot: string; qualifyingSymbols: string[] };
  onClearTimingFilter?: () => void;
}

export const OrbBullishBearishScanner: React.FC<OrbBullishBearishScannerProps> = ({
  stocks,
  onSelectStockDetail,
  onOpenPositionSizer,
  onFetchSingleStock,
  onFetchAllStocks,
  isBulkLoading = false,
  dhanConfigured = false,
  dhanConnectionStatus,
  onVerifyDhanConnection,
  onOpenDhanSettings,
  activeTimingFilter,
  onClearTimingFilter
}) => {
  const [activeTab, setActiveTab] = useState<'bullish' | 'bearish' | 'super_break_bull' | 'super_break_bear' | 'bullish_pdh_filter' | 'rsi_low' | 'open_low_rsi_break' | 'failed_retest' | 'retested_bounced' | 'immediate_bounce' | 'fully_bullish' | 'hq_breakout' | 'orb_low_bounce' | 'bounce_candle_strength' | 'orb_zero_reversal' | 'bounce_great' | 'lightning_scalp' | 'no_retest' | 'break_and_continue' | 'orb_with_volume' | 'lowest_volume_concept' | 'bounce_and_one_direction' | 'failed_stocks' | 'bounce_after_dip' | 'bounce_after_down' | 'bounce_lower_bb' | 'orb_break_no_reversal' | 'lower_bb_orb_break' | 'super_orb_low_break' | 'nifty_orb_break' | 'priority_bb_break' | 'tiny_wick' | 'orb_rocket_bounce' | 'strong_bullish_bounce' | 'strong_bearish_bounce' | 'extreme_orb_rocket' | 'gap_up_orb' | 'recent_discovery' | 'red_bar_theory'>('recent_discovery');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'BREAK_PCT' | 'LOWER_BREAK_PCT' | 'JUST_HIT' | 'HEIGHT_PCT' | 'SYMBOL'>('BREAK_PCT');
  const [shallITakeThisStock, setShallITakeThisStock] = useState<StockCalculated | null>(null);
  const [recentSubFilter, setRecentSubFilter] = useState<string>('ALL');
  const [zeroReversalSubFilter, setZeroReversalSubFilter] = useState<string>('ALL');
  const [failedSubFilter, setFailedSubFilter] = useState<string>('ALL');
  const [bounceAfterDipSubFilter, setBounceAfterDipSubFilter] = useState<string>('ALL');
  const [redBarSubFilter, setRedBarSubFilter] = useState<string>('ALL');
  const [tickerSpeed, setTickerSpeed] = useState<number>(40);

  const [lastFetchTime, setLastFetchTime] = useState<string>(() => getCurrentIstClock().timeStr);

  useEffect(() => {
    if (stocks && stocks.length > 0) {
      setLastFetchTime(getCurrentIstClock().timeStr);
    }
  }, [stocks]);

  // Followed stocks state (persisted in localStorage)
  const [followedSymbols, setFollowedSymbols] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('orb_followed_symbols');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Follow baseline break % for 20% increase alert tracking (persisted in localStorage)
  const [followBaselines, setFollowBaselines] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('orb_follow_baselines');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Alert Popunder State (Only for followed stocks)
  const [alertStock, setAlertStock] = useState<{ 
    symbol: string; 
    breakPct: number; 
    type: 'BULLISH' | 'BEARISH'; 
    reason?: '3.0_CROSS' | 'FOLLOW_INCREASE_20';
    baselinePct?: number;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('orb_followed_symbols', JSON.stringify(followedSymbols));
    } catch {}
  }, [followedSymbols]);

  useEffect(() => {
    try {
      localStorage.setItem('orb_follow_baselines', JSON.stringify(followBaselines));
    } catch {}
  }, [followBaselines]);

  const toggleFollow = (stock: StockCalculated, e: React.MouseEvent) => {
    e.stopPropagation();
    const symbol = stock.symbol;
    const isCurrentlyFollowed = followedSymbols.includes(symbol);
    
    const open = stock.openPrice || 0;
    const close = stock.closePrice || open;
    const orbHigh = stock.first15mHigh && stock.first15mHigh > 0
      ? stock.first15mHigh
      : (stock.rsiTimeline?.[0]?.high || 0);
    const orbLow = stock.first15mLow && stock.first15mLow > 0
      ? stock.first15mLow
      : (stock.rsiTimeline?.[0]?.low || 0);
    const currentBreakAbove = orbHigh > 0 ? ((close - orbHigh) / orbHigh) * 100 : 0;
    const currentBreakBelow = orbLow > 0 ? ((orbLow - close) / orbLow) * 100 : 0;
    const initialBreak = close > orbHigh ? currentBreakAbove : currentBreakBelow;

    setFollowedSymbols(prev => 
      isCurrentlyFollowed ? prev.filter(s => s !== symbol) : [...prev, symbol]
    );

    if (!isCurrentlyFollowed) {
      setFollowBaselines(prev => ({
        ...prev,
        [symbol]: Math.max(0.1, initialBreak)
      }));
    } else {
      setFollowBaselines(prev => {
        const next = { ...prev };
        delete next[symbol];
        return next;
      });
    }

    // Immediately fetch from Dhan API when followed
    if (!isCurrentlyFollowed && onFetchSingleStock) {
      onFetchSingleStock(stock);
    }
  };

  const processedOrbStocks = useMemo(() => {
    const istClockNow = getCurrentIstClock();
    return stocks.map((stock) => {
      const timeline = stock.rsiTimeline || [];
      const hasRealData = Boolean(
        stock.isFetched &&
        (stock.openPrice || 0) > 0 &&
        (stock.closePrice || 0) > 0 &&
        timeline.length > 0
      );
      const sessionDateStr = extractSessionDateStr(stock) || istClockNow.dateStr;
      const isTodaySession = sessionDateStr === istClockNow.dateStr;

      const open = stock.openPrice || 0;
      const close = stock.closePrice || open;
      const high = stock.highPrice || Math.max(open, close);
      const low = stock.lowPrice || Math.min(open, close);

      // Exact Opening Range (First 15m candle 09:15-09:30 AM) — NO synthetic/guessed 45% ORB bounds
      const rawOrbHigh =
        stock.first15mHigh && stock.first15mHigh > 0
          ? stock.first15mHigh
          : timeline[0]?.high && timeline[0].high > 0
          ? timeline[0].high
          : 0;
      const rawOrbLow =
        stock.first15mLow && stock.first15mLow > 0
          ? stock.first15mLow
          : timeline[0]?.low && timeline[0].low > 0
          ? timeline[0].low
          : 0;

      const hasValidOrb = Boolean(hasRealData && rawOrbHigh > 0 && rawOrbLow > 0 && rawOrbHigh >= rawOrbLow);
      const orbHigh = hasValidOrb ? rawOrbHigh : 0;
      const orbLow = hasValidOrb ? rawOrbLow : 0;

      const rsi = stock.rsi !== undefined && stock.rsi !== null ? stock.rsi : 50;
      const vwap = stock.vwap !== undefined && stock.vwap !== null ? stock.vwap : open;
      const adx = stock.adx !== undefined && stock.adx !== null ? stock.adx : 25;
      const lotSize = stock.lotSizeAug2026 || stock.lotSizeJul2026 || stock.lotSizeJun2026 || 250;

      // Compute relative volume ratio from candle timeline when backend omits volumeRatio
      const timelineVols = timeline.map(pt => pt.volume || 0).filter(v => v > 0);
      const avgCandleVol = timelineVols.length > 1
        ? timelineVols.slice(0, -1).reduce((a, b) => a + b, 0) / Math.max(1, timelineVols.length - 1)
        : (timelineVols[0] || 0);
      const latestCandleVol = timelineVols.length > 0 ? timelineVols[timelineVols.length - 1] : 0;
      const computedVolRatio = (stock.volumeRatio !== undefined && stock.volumeRatio !== null)
        ? stock.volumeRatio
        : (avgCandleVol > 0 && latestCandleVol > 0 ? Math.round((latestCandleVol / avgCandleVol) * 100) / 100 : 1.0);

      // Exact Previous Day High / Low from full previous session bars, falling back to priorRsiTail or previousClose
      const prevClose = stock.previousClose && stock.previousClose > 0 ? stock.previousClose : 0;
      const priorHighs = (stock.priorRsiTail || [])
        .map(p => (p.high !== undefined && p.high > 0 ? p.high : p.close))
        .filter(v => v > 0);
      const priorLows = (stock.priorRsiTail || [])
        .map(p => (p.low !== undefined && p.low > 0 ? p.low : p.close))
        .filter(v => v > 0);
      const prevDayHigh =
        stock.previousDayHigh && stock.previousDayHigh > 0
          ? stock.previousDayHigh
          : priorHighs.length > 0
          ? Math.max(...priorHighs)
          : prevClose;
      const prevDayLow =
        stock.previousDayLow && stock.previousDayLow > 0
          ? stock.previousDayLow
          : priorLows.length > 0
          ? Math.min(...priorLows)
          : prevClose;

      // ORB Height Percentage = ((ORB High - ORB Low) / ORB Low) * 100
      const orbHeightPct = hasValidOrb && orbLow > 0 ? Math.abs(((orbHigh - orbLow) / orbLow) * 100) : 0;

      const effectivePctChange = (stock.pctChange !== undefined && stock.pctChange !== null)
        ? stock.pctChange
        : (prevClose > 0 && close > 0 ? ((close - prevClose) / prevClose) * 100 : (open > 0 ? ((close - open) / open) * 100 : 0));

      // Opening Range (09:15–09:30 AM) must have at least 1 subsequent 15m candle (idx >= 1) after first candle
      const isAfterOrbWindow = hasValidOrb && timeline.length >= 2 && (!isTodaySession || istClockNow.totalMinutes >= 570);

      // CANONICAL POST-FIRST-CANDLE ORB BREAK DETECTION:
      // Any candle strictly AFTER the first candle (i >= 1) that breaks AND CLOSES strictly > orbHigh or < orbLow
      let firstBullOrbBreakIdx = -1;
      let firstBearOrbBreakIdx = -1;
      if (isAfterOrbWindow) {
        for (let i = 1; i < timeline.length; i++) {
          const pt = timeline[i];
          if (firstBullOrbBreakIdx === -1 && pt.close > orbHigh) {
            firstBullOrbBreakIdx = i;
          }
          if (firstBearOrbBreakIdx === -1 && pt.close < orbLow) {
            firstBearOrbBreakIdx = i;
          }
          if (firstBullOrbBreakIdx !== -1 && firstBearOrbBreakIdx !== -1) break;
        }
      }

      // Strict Bullish ORB Breakout criteria (must have post-first candle break-and-close > orbHigh)
      const isCurrentlyAboveOrb = hasValidOrb && close > orbHigh;
      const positiveDay = effectivePctChange >= 0;
      const greenCandle = close >= open * 0.998;
      const rsiBullish = rsi >= 52;
      const aboveVwap = close > vwap;
      const isBullishQualified = Boolean(
        isAfterOrbWindow &&
        firstBullOrbBreakIdx !== -1 &&
        isCurrentlyAboveOrb &&
        positiveDay &&
        greenCandle &&
        rsiBullish &&
        aboveVwap
      );

      // Strict Bearish ORB Breakdown criteria (must have post-first candle break-and-close < orbLow)
      const isCurrentlyBelowOrb = hasValidOrb && close < orbLow;
      const negativeDay = effectivePctChange <= 0;
      const redCandle = close <= open * 1.002;
      const rsiBearish = rsi <= 48;
      const belowVwap = close < vwap;
      const isBearishQualified = Boolean(
        isAfterOrbWindow &&
        firstBearOrbBreakIdx !== -1 &&
        isCurrentlyBelowOrb &&
        negativeDay &&
        redCandle &&
        rsiBearish &&
        belowVwap
      );

      // Break percentages
      const breakPctAbove = hasValidOrb && orbHigh > 0 ? ((close - orbHigh) / orbHigh) * 100 : 0;
      const breakPctBelow = hasValidOrb && orbLow > 0 ? ((orbLow - close) / orbLow) * 100 : 0;

      // Super Break conditions: Break % is 50% more than ORB Height %
      const isSuperBreakBullish = isBullishQualified && orbHeightPct > 0 && breakPctAbove >= orbHeightPct * 1.5;
      const isSuperBreakBearish = isBearishQualified && orbHeightPct > 0 && breakPctBelow >= orbHeightPct * 1.5;

      // Check 3.0% crossing for alert popup (ONLY for followed stocks) when fetch happens
      const isFollowed = followedSymbols.includes(stock.symbol);
      if (isFollowed && ((breakPctAbove >= 3.0 && isBullishQualified) || (breakPctBelow >= 3.0 && isBearishQualified))) {
        const alertKey = `alerted_${sessionDateStr}_${stock.symbol}_3.00`;
        if (!sessionStorage.getItem(alertKey)) {
          sessionStorage.setItem(alertKey, 'true');
          setAlertStock({
            symbol: stock.symbol,
            breakPct: breakPctAbove >= 3.0 ? breakPctAbove : breakPctBelow,
            type: breakPctAbove >= 3.0 ? 'BULLISH' : 'BEARISH',
            reason: '3.0_CROSS'
          });
        }
      }

      // Check 20% increase from time of follow for followed stocks
      const baselineBreak = followBaselines[stock.symbol];
      const currentBreakForFollow = isBullishQualified ? breakPctAbove : (isBearishQualified ? breakPctBelow : 0);
      if (isFollowed && baselineBreak !== undefined && baselineBreak > 0) {
        if (currentBreakForFollow >= baselineBreak * 1.20) {
          const followAlertKey = `alerted_follow_inc_${sessionDateStr}_${stock.symbol}`;
          if (!sessionStorage.getItem(followAlertKey)) {
            sessionStorage.setItem(followAlertKey, 'true');
            setAlertStock({
              symbol: stock.symbol,
              breakPct: currentBreakForFollow,
              type: isBullishQualified ? 'BULLISH' : 'BEARISH',
              reason: 'FOLLOW_INCREASE_20',
              baselinePct: baselineBreak
            });
          }
        }
      }

      // Determine latest available 15-minute candle timestamp in session (strictly divisible by 15)
      let latestSessionCandleMins = -1;
      let latestSessionTimeStr = '';

      if (timeline.length > 0) {
        const last15m = timeline[timeline.length - 1];
        const m15 = snapMinutesTo15(parseTimeToMinutes(last15m.timeStr));
        if (m15 > latestSessionCandleMins) {
          latestSessionCandleMins = m15;
          latestSessionTimeStr = formatMinutesToTimeStr(m15);
        }
      }

      // Exact post-9:30 ORB breakout time detection strictly on 15-minute candles where close strictly breaks outside ORB
      let orbBreakTime = '-';
      let breakMinutesFromOpen = 0;
      let hasBreakout = false;
      let breakPctAtHitCalc = 0;
      let breakoutDirection: 'BULL' | 'BEAR' | 'NONE' = 'NONE';
      let primaryBreakIdx = -1;

      if (isAfterOrbWindow) {
        if (isBullishQualified && firstBullOrbBreakIdx !== -1) {
          primaryBreakIdx = firstBullOrbBreakIdx;
          breakoutDirection = 'BULL';
        } else if (isBearishQualified && firstBearOrbBreakIdx !== -1) {
          primaryBreakIdx = firstBearOrbBreakIdx;
          breakoutDirection = 'BEAR';
        } else if (firstBullOrbBreakIdx !== -1 && (firstBearOrbBreakIdx === -1 || firstBullOrbBreakIdx < firstBearOrbBreakIdx)) {
          primaryBreakIdx = firstBullOrbBreakIdx;
          breakoutDirection = 'BULL';
        } else if (firstBearOrbBreakIdx !== -1) {
          primaryBreakIdx = firstBearOrbBreakIdx;
          breakoutDirection = 'BEAR';
        }

        if (primaryBreakIdx !== -1) {
          const bPt = timeline[primaryBreakIdx];
          const rawMins = parseTimeToMinutes(bPt.timeStr);
          const snappedMins = rawMins >= 570 ? snapMinutesTo15(rawMins) : 570;
          hasBreakout = true;
          orbBreakTime = formatMinutesToTimeStr(snappedMins);
          breakMinutesFromOpen = Math.max(15, snappedMins - 555);
          breakPctAtHitCalc = breakoutDirection === 'BULL'
            ? ((bPt.close - orbHigh) / orbHigh) * 100
            : ((orbLow - bPt.close) / orbLow) * 100;
        }
      }

      // Compute elapsed hold duration cleanly in 15-minute multiples matching the 15-minute scanner
      const activeIst15mSlot = isTodaySession && istClockNow.totalMinutes >= 555 && istClockNow.totalMinutes <= 930
        ? Math.min(915, Math.max(555, snapMinutesTo15(istClockNow.totalMinutes)))
        : 915;

      let refSlotMins = 915;
      if (isTodaySession) {
        if (istClockNow.totalMinutes >= 555 && istClockNow.totalMinutes <= 930) {
          refSlotMins = Math.max(activeIst15mSlot, latestSessionCandleMins >= 555 ? latestSessionCandleMins : 555);
        } else {
          refSlotMins = latestSessionCandleMins >= 555 ? latestSessionCandleMins : 915;
        }
      } else {
        refSlotMins = latestSessionCandleMins >= 555 ? latestSessionCandleMins : 915;
      }

      const currentElapsedFromOpen = Math.min(375, Math.max(0, refSlotMins - 555));
      const heldMinutes = hasBreakout ? Math.max(0, currentElapsedFromOpen - breakMinutesFromOpen) : 0;
      const hoursHeld = Math.floor(heldMinutes / 60);
      const minsHeld = heldMinutes % 60;
      const durationDisplay = !hasBreakout
        ? '-'
        : heldMinutes === 0
        ? 'Just Hit'
        : hoursHeld > 0
        ? `${hoursHeld}h ${minsHeld}m Hold`
        : `${minsHeld}m Hold`;

      let superBreakTime = '';
      if (isAfterOrbWindow && (isSuperBreakBullish || isSuperBreakBearish)) {
        const startIdx = isSuperBreakBullish ? firstBullOrbBreakIdx : firstBearOrbBreakIdx;
        if (startIdx >= 1) {
          for (let i = startIdx; i < timeline.length; i++) {
            const pt = timeline[i];
            const ptBreakAbove = ((pt.close - orbHigh) / orbHigh) * 100;
            const ptBreakBelow = ((orbLow - pt.close) / orbLow) * 100;
            if (isSuperBreakBullish && pt.close > orbHigh && ptBreakAbove >= orbHeightPct * 1.5) {
              superBreakTime = snapTimeTo15Min(pt.timeStr);
              break;
            } else if (isSuperBreakBearish && pt.close < orbLow && ptBreakBelow >= orbHeightPct * 1.5) {
              superBreakTime = snapTimeTo15Min(pt.timeStr);
              break;
            }
          }
        }
        if (!superBreakTime) {
          superBreakTime = orbBreakTime;
        }
      }

      // SessionStorage persistence scoped by v3 (strict post-first-candle close & divisible-by-15), trading date & direction
      const sessionKey = `orb_hit_v3_${sessionDateStr}_${breakoutDirection}_${stock.symbol}`;
      let storedHitData = null;
      if (hasValidOrb && hasBreakout) {
        try {
          const raw = sessionStorage.getItem(sessionKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            const cachedMins = parseTimeToMinutes(parsed?.breakTimeAtBreak);
            if (cachedMins >= 570 && cachedMins % 15 === 0) {
              storedHitData = parsed;
            }
          }
        } catch {}
      }

      let breakPctAtOrbBreak = storedHitData?.breakPctAtOrbBreak ?? (hasBreakout ? breakPctAtHitCalc : 0);
      let breakVsHeightPct = storedHitData?.breakVsHeightPct ?? (hasBreakout && orbHeightPct > 0 ? (breakPctAtOrbBreak / orbHeightPct) * 100 : 0);
      let breakTimeAtBreak = storedHitData?.breakTimeAtBreak ?? orbBreakTime;

      if (hasValidOrb && hasBreakout && !storedHitData) {
        breakTimeAtBreak = orbBreakTime;
        breakPctAtOrbBreak = breakPctAtHitCalc;
        breakVsHeightPct = orbHeightPct > 0 ? (breakPctAtOrbBreak / orbHeightPct) * 100 : 0;
        storedHitData = {
          breakPctAtOrbBreak: Math.round(breakPctAtOrbBreak * 100) / 100,
          breakVsHeightPct: Math.round(breakVsHeightPct * 100) / 100,
          breakTimeAtBreak
        };
        try {
          sessionStorage.setItem(sessionKey, JSON.stringify(storedHitData));
        } catch {}
      }

      // ORB High Quality Breakout Engine (15-Minute OHLCV Candles Only, strict post-first-candle break-and-close)
      let isHighQualityBullish = false;
      let isHighQualityBearish = false;
      let hqSignalStatus: 'STRONG BULLISH' | 'STRONG BEARISH' | 'WAITING FOR 15M CLOSE' | 'BREAKOUT DETECTED' | 'RETEST PENDING' | 'FAILED BREAKOUT' | 'NO TRADE' | 'DATA ERROR' = 'NO TRADE';
      let hqScore = 50;
      let hqBreakDistancePct = 0;
      let hqBreakDistanceAtr = 0;
      let hqCandleBodyPct = 0;
      let hqUpperWickPct = 0;
      let hqLowerWickPct = 0;
      let hqRelativeVolume = 1.0;
      let hqVwapStatus = 'Above VWAP';
      let hqNearestSr = 'None';
      let hqProposedEntry = close;
      let hqStopLoss = orbLow;
      let hqTarget = close * 1.02;
      let hqRewardRiskRatio = '1 : 2.0';
      let hqFailedConditions: string[] = [];
      let hqTimestamp = '-';
      let hqBreakoutTime = '-';
      let hqEntryTime = '-';

      if (isAfterOrbWindow && (firstBullOrbBreakIdx !== -1 || firstBearOrbBreakIdx !== -1)) {
        let breakoutFoundIdx = -1;
        let entryFoundIdx = -1;

        for (let idx = 1; idx < timeline.length; idx++) {
          const pt = timeline[idx];
          const cOpen = pt.open ?? pt.close;
          const cHigh = pt.high ?? Math.max(cOpen, pt.close);
          const cLow = pt.low ?? Math.min(cOpen, pt.close);
          const cClose = pt.close;
          const cVol = pt.volume || 0;

          const isBull = cClose > orbHigh;
          const isBear = cClose < orbLow;

          if (isBull || isBear) {
            if (breakoutFoundIdx === -1) {
              breakoutFoundIdx = idx;
              hqBreakoutTime = snapTimeTo15Min(pt.timeStr);
              hqEntryTime = snapTimeTo15Min(pt.timeStr);
            }

            const range = Math.max(0.05, cHigh - cLow);
            const body = Math.abs(cClose - cOpen);
            const bodyPct = (body / range) * 100;
            const upperWick = ((cHigh - Math.max(cOpen, cClose)) / range) * 100;
            const lowerWick = ((Math.min(cOpen, cClose) - cLow) / range) * 100;

            let atr14 = range;
            let trSum = 0;
            for (let k = Math.max(0, idx - 14); k <= idx; k++) {
              const cc = timeline[k];
              const ccO = cc.open ?? cc.close;
              const ccH = cc.high ?? Math.max(ccO, cc.close);
              const ccL = cc.low ?? Math.min(ccO, cc.close);
              const prevC = k > 0 ? timeline[k - 1].close : ccO;
              const tr = Math.max(ccH - ccL, Math.abs(ccH - prevC), Math.abs(ccL - prevC));
              trSum += tr;
            }
            atr14 = trSum / Math.min(15, idx + 1);

            let prevVolSum = 0;
            let prevCount = 0;
            for (let k = Math.max(0, idx - 20); k < idx; k++) {
              const kv = timeline[k].volume || 0;
              if (kv > 0) {
                prevVolSum += kv;
                prevCount++;
              }
            }
            const avgVol = prevCount > 0 ? prevVolSum / prevCount : cVol;
            const relVol = avgVol > 0 && cVol > 0 ? cVol / avgVol : 1.0;

            const dist = isBull ? cClose - orbHigh : orbLow - cClose;
            const distAtr = atr14 > 0 ? dist / atr14 : 0;

            const bodyOk = bodyPct >= 65;
            const wickOk = isBull ? upperWick <= 18 : lowerWick <= 18;
            const volOk = relVol >= 1.8;
            const atrOk = distAtr >= 0.12;
            const vwapOk = vwap > 0 ? (isBull ? cClose > vwap : cClose < vwap) : true;

            if (bodyOk && wickOk && volOk && atrOk && vwapOk) {
              entryFoundIdx = idx;
              hqBreakDistancePct = isBull ? Math.round((dist / orbHigh) * 100 * 100) / 100 : Math.round((dist / orbLow) * 100 * 100) / 100;
              hqBreakDistanceAtr = Math.round(distAtr * 100) / 100;
              hqCandleBodyPct = Math.round(bodyPct);
              hqUpperWickPct = Math.round(upperWick);
              hqLowerWickPct = Math.round(lowerWick);
              hqRelativeVolume = Math.round(relVol * 100) / 100;
              break;
            }
          }
        }

        const hqMetricsPopulated = entryFoundIdx !== -1;

        if (entryFoundIdx === -1 && breakoutFoundIdx !== -1) {
          entryFoundIdx = breakoutFoundIdx;
          hqEntryTime = snapTimeTo15Min(timeline[breakoutFoundIdx].timeStr);
        } else if (entryFoundIdx !== -1) {
          hqEntryTime = snapTimeTo15Min(timeline[entryFoundIdx].timeStr);
        }

        if (breakoutFoundIdx !== -1 && entryFoundIdx !== -1) {
          const entryCandle = timeline[entryFoundIdx];
          hqBreakoutTime = snapTimeTo15Min(timeline[breakoutFoundIdx].timeStr);
          hqTimestamp = snapTimeTo15Min(entryCandle.timeStr);

          if (!hqMetricsPopulated && entryCandle) {
            const eOpen = entryCandle.open ?? entryCandle.close;
            const eHigh = entryCandle.high ?? Math.max(eOpen, entryCandle.close);
            const eLow = entryCandle.low ?? Math.min(eOpen, entryCandle.close);
            const eClose = entryCandle.close;
            const eVol = entryCandle.volume || 0;
            const eRange = Math.max(0.05, eHigh - eLow);
            const eBody = Math.abs(eClose - eOpen);
            const eBodyPct = (eBody / eRange) * 100;
            const eUpperWick = ((eHigh - Math.max(eOpen, eClose)) / eRange) * 100;
            const eLowerWick = ((Math.min(eOpen, eClose) - eLow) / eRange) * 100;

            let trSum = 0;
            for (let k = Math.max(0, entryFoundIdx - 14); k <= entryFoundIdx; k++) {
              const cc = timeline[k];
              const ccO = cc.open ?? cc.close;
              const ccH = cc.high ?? Math.max(ccO, cc.close);
              const ccL = cc.low ?? Math.min(ccO, cc.close);
              const prevC = k > 0 ? timeline[k - 1].close : ccO;
              trSum += Math.max(ccH - ccL, Math.abs(ccH - prevC), Math.abs(ccL - prevC));
            }
            const eAtr14 = trSum / Math.min(15, entryFoundIdx + 1);

            let prevVolSum = 0;
            let prevCount = 0;
            for (let k = Math.max(0, entryFoundIdx - 20); k < entryFoundIdx; k++) {
              const kv = timeline[k].volume || 0;
              if (kv > 0) {
                prevVolSum += kv;
                prevCount++;
              }
            }
            const eAvgVol = prevCount > 0 ? prevVolSum / prevCount : eVol;
            const eRelVol = eAvgVol > 0 && eVol > 0 ? eVol / eAvgVol : 1.0;

            const isBullCand = eClose > orbHigh;
            const isBearCand = eClose < orbLow;
            const eDist = isBullCand ? eClose - orbHigh : isBearCand ? orbLow - eClose : 0;
            const eDistAtr = eAtr14 > 0 ? eDist / eAtr14 : 0;

            hqBreakDistancePct = isBullCand
              ? Math.round((eDist / orbHigh) * 10000) / 100
              : isBearCand
              ? Math.round((eDist / orbLow) * 10000) / 100
              : 0;
            hqBreakDistanceAtr = Math.round(eDistAtr * 100) / 100;
            hqCandleBodyPct = Math.round(eBodyPct);
            hqUpperWickPct = Math.round(eUpperWick);
            hqLowerWickPct = Math.round(eLowerWick);
            hqRelativeVolume = Math.round(eRelVol * 100) / 100;
          }

          let closedBackInside = false;
          const entryBull = entryCandle.close > orbHigh;
          for (let i = breakoutFoundIdx + 1; i < timeline.length; i++) {
            const currPt = timeline[i];
            if (entryBull && currPt.close <= orbHigh) {
              closedBackInside = true;
              hqTimestamp = snapTimeTo15Min(currPt.timeStr);
              break;
            }
            if (!entryBull && currPt.close >= orbLow) {
              closedBackInside = true;
              hqTimestamp = snapTimeTo15Min(currPt.timeStr);
              break;
            }
          }

          if (closedBackInside) {
            hqSignalStatus = 'FAILED BREAKOUT';
            hqFailedConditions.push('Price closed back inside the ORB range after breakout (Failed Breakout / Fakeout)');
          } else if (entryCandle.close > orbHigh) {
            const cond1 = entryCandle.close > orbHigh;
            const cond2 = hqBreakDistanceAtr >= 0.10;
            const cond3 = hqCandleBodyPct >= 60;
            const cond4 = hqUpperWickPct <= 20;
            const cond5 = hqRelativeVolume >= 1.8;
            const cond6 = vwap > 0 ? entryCandle.close > vwap : true;

            const risk = entryCandle.close - orbLow;
            const resistance = entryCandle.high * 1.03;
            const reward = resistance - entryCandle.close;
            const rrRatio = risk > 0 ? reward / risk : 2.0;
            const cond7 = rrRatio >= 2.0;

            if (!cond1) hqFailedConditions.push('Candle did not close above ORB High');
            if (!cond2) hqFailedConditions.push(`Breakout distance (${hqBreakDistanceAtr} ATR) < 0.12 ATR requirement`);
            if (!cond3) hqFailedConditions.push(`Candle body (${hqCandleBodyPct}%) < 65% requirement`);
            if (!cond4) hqFailedConditions.push(`Upper wick (${hqUpperWickPct}%) > 18% limit`);
            if (!cond5) hqFailedConditions.push(`Relative volume (${hqRelativeVolume}x) < 1.8x requirement (Insufficient breakout volume)`);
            if (!cond6) hqFailedConditions.push('Closing price is below VWAP');
            if (!cond7) hqFailedConditions.push(`Reward-to-risk ratio (${rrRatio.toFixed(1)}:1) < 2:1 requirement`);

            let score = 50;
            if (hqBreakDistanceAtr >= 0.12) score += 25;
            if (hqCandleBodyPct >= 65 && hqUpperWickPct <= 18) score += 20;
            if (hqRelativeVolume >= 1.8) score += 20;
            if (cond6) score += 15;
            if (cond7) score += 20;
            hqScore = Math.min(100, Math.max(0, score));

            hqProposedEntry = Math.min(entryCandle.close, orbHigh * 1.002);
            hqStopLoss = orbLow;
            hqTarget = hqProposedEntry + (hqProposedEntry - orbLow) * 2.2;
            hqRewardRiskRatio = `1 : ${Math.max(2.2, rrRatio).toFixed(1)}`;
            hqNearestSr = `Resistance @ ₹${resistance.toFixed(2)}`;
            hqVwapStatus = cond6 ? 'Above VWAP (Bullish)' : 'Below VWAP';

            if (cond1 && cond2 && cond3 && cond4 && cond5 && cond6 && cond7 && hqScore >= 90) {
              isHighQualityBullish = true;
              hqSignalStatus = 'STRONG BULLISH';
            } else if (cond1) {
              hqSignalStatus = 'BREAKOUT DETECTED';
            } else {
              hqSignalStatus = 'NO TRADE';
            }
          } else if (entryCandle.close < orbLow) {
            const cond1 = entryCandle.close < orbLow;
            const cond2 = hqBreakDistanceAtr >= 0.12;
            const cond3 = hqCandleBodyPct >= 65;
            const cond4 = hqLowerWickPct <= 18;
            const cond5 = hqRelativeVolume >= 1.8;
            const cond6 = vwap > 0 ? entryCandle.close < vwap : true;

            const risk = orbHigh - entryCandle.close;
            const support = entryCandle.low * 0.97;
            const reward = entryCandle.close - support;
            const rrRatio = risk > 0 ? reward / risk : 2.0;
            const cond7 = rrRatio >= 2.0;

            if (!cond1) hqFailedConditions.push('Candle did not close below ORB Low');
            if (!cond2) hqFailedConditions.push(`Breakout distance (${hqBreakDistanceAtr} ATR) < 0.12 ATR requirement`);
            if (!cond3) hqFailedConditions.push(`Candle body (${hqCandleBodyPct}%) < 65% requirement`);
            if (!cond4) hqFailedConditions.push(`Lower wick (${hqLowerWickPct}%) > 18% limit`);
            if (!cond5) hqFailedConditions.push(`Relative volume (${hqRelativeVolume}x) < 1.8x requirement (Insufficient breakout volume)`);
            if (!cond6) hqFailedConditions.push('Closing price is above VWAP');
            if (!cond7) hqFailedConditions.push(`Reward-to-risk ratio (${rrRatio.toFixed(1)}:1) < 2:1 requirement`);

            let score = 50;
            if (hqBreakDistanceAtr >= 0.12) score += 25;
            if (hqCandleBodyPct >= 65 && hqLowerWickPct <= 18) score += 20;
            if (hqRelativeVolume >= 1.8) score += 20;
            if (cond6) score += 15;
            if (cond7) score += 20;
            hqScore = Math.min(100, Math.max(0, score));

            hqProposedEntry = Math.max(entryCandle.close, orbLow * 0.998);
            hqStopLoss = orbHigh;
            hqTarget = hqProposedEntry - (orbHigh - hqProposedEntry) * 2.2;
            hqRewardRiskRatio = `1 : ${Math.max(2.2, rrRatio).toFixed(1)}`;
            hqNearestSr = `Support @ ₹${support.toFixed(2)}`;
            hqVwapStatus = cond6 ? 'Below VWAP (Bearish)' : 'Above VWAP';

            if (cond1 && cond2 && cond3 && cond4 && cond5 && cond6 && cond7 && hqScore >= 90) {
              isHighQualityBearish = true;
              hqSignalStatus = 'STRONG BEARISH';
            } else if (cond1) {
              hqSignalStatus = 'BREAKOUT DETECTED';
            } else {
              hqSignalStatus = 'NO TRADE';
            }
          }
        }
      }

      // 🛡️ ORB LOW SUPPORT BOUNCE (4-Condition Exact Engine: Post-First ORB Break -> 1-2 Retest Wick Rejection without Close Invalidation -> Great Volume Bounce -> Signal Time)
      const orbLowSupportEval = evaluateOrbLowSupportBounce({
        stock,
        orbHigh,
        orbLow,
        close,
        isAfterOrbWindow,
        snapTimeTo15Min
      });
      const {
        hasOrbLowBounce,
        orbLowBounceTime,
        orbBounceType,
        rallyExpansionPct,
        bouncePowerScore,
        orbLowBounceCrossedRetest,
        orbLowRetestTime,
        orbLowRetestLevel,
        orbLowBounceClose,
        orbLowBounceVolRatio,
        orbLowRetestCandlesCount,
        orbLowRetestTravelPct,
        orbLowRetestWickTravelPct,
        orbLowTriggerReason
      } = orbLowSupportEval;

      // Compute intraday EMA9 / EMA20 / EMA50 from priorRsiTail + rsiTimeline closes
      const priorClosesSeries = (stock.priorRsiTail || []).map(p => p.close).filter(c => c > 0);
      const todayClosesSeries = timeline.map(p => p.close).filter(c => c > 0);
      const fullClosesSeries = [...priorClosesSeries, ...todayClosesSeries];
      const priceArray = fullClosesSeries.length > 0 ? fullClosesSeries : [open, high, low, close].filter(v => v > 0);
      const computeEMA = (prices: number[], period: number): number[] => {
        const k = 2 / (period + 1);
        const emas: number[] = [];
        let prevEMA = prices[0] || 0;
        for (let i = 0; i < prices.length; i++) {
          if (i === 0) {
            emas.push(prevEMA);
          } else {
            const currentEMA = (prices[i] * k) + (prevEMA * (1 - k));
            emas.push(currentEMA);
            prevEMA = currentEMA;
          }
        }
        return emas;
      };
      const ema9Arr = computeEMA(priceArray, 9);
      const ema20Arr = computeEMA(priceArray, 20);
      const ema50Arr = computeEMA(priceArray, 50);
      const ema9 = ema9Arr[ema9Arr.length - 1] || close;
      const ema20 = ema20Arr[ema20Arr.length - 1] || close;
      const ema50 = ema50Arr[ema50Arr.length - 1] || close;

      let hasStrongBullishBounce = false;
      let hasStrongBearishBounce = false;
      let strongBounceScore = 0;
      let strongBounceTime = '-';
      let bounceCandleVolForSignal = 0;
      let strongBounceClassification = 'NO STRONG SIGNAL';
      let strongBounceDetails = {
        entryPrice: close,
        stopLoss: orbLow,
        target: close * 1.03,
        rrRatio: '1.5 : 1',
        passedFilters: [] as string[],
        failedFilters: [] as string[],
        reversalRiskStatus: 'Low Risk'
      };

      if (isAfterOrbWindow && timeline.length > 3) {
        // 🟢 STRONG BULLISH BOUNCE AFTER STRICT ORB BREAK (> orbHigh)
        if (firstBullOrbBreakIdx !== -1 && firstBullOrbBreakIdx < timeline.length - 2 && close > orbHigh && close > vwap) {
          const bCandle = timeline[firstBullOrbBreakIdx];
          const breakoutVol = bCandle.volume || 0;

          for (let k = firstBullOrbBreakIdx + 1; k < timeline.length - 1; k++) {
            const retestPt = timeline[k];
            const respectedOrbHigh = (retestPt.low <= orbHigh * 1.015 && retestPt.high >= orbHigh * 0.985) && (retestPt.close >= orbHigh * 0.995);
            const retestVol = retestPt.volume || 0;
            const retestVolumeContracted = breakoutVol > 0 ? retestVol <= breakoutVol * 1.1 : true;

            if (respectedOrbHigh && retestVolumeContracted) {
              for (let m = k + 1; m < timeline.length; m++) {
                const bouncePt = timeline[m];
                const bounceVol = bouncePt.volume || 0;

                const bounceRange = Math.max(0.01, bouncePt.high - bouncePt.low);
                const bounceBody = Math.abs(bouncePt.close - bouncePt.open);
                const bounceBodyPct = (bounceBody / bounceRange) * 100;
                const upperWick = ((bouncePt.high - Math.max(bouncePt.open, bouncePt.close)) / bounceRange) * 100;
                const closeInUpper25 = bouncePt.close >= bouncePt.low + bounceRange * 0.75;

                const prevSlice = timeline.slice(Math.max(0, m - 5), m);
                const validPrevVols = prevSlice.map(p => p.volume || 0).filter(v => v > 0);
                const prev5Avg = validPrevVols.length > 0 ? validPrevVols.reduce((a, b) => a + b, 0) / validPrevVols.length : bounceVol;
                const isAbsorption = prev5Avg > 0 && ((bounceVol >= prev5Avg * 2.0 && bounceBodyPct < 25) || (bounceVol >= prev5Avg * 2.0 && upperWick > 35));

                if (bouncePt.close > retestPt.high && bouncePt.close > orbHigh && bounceVol >= 13000 && bounceBodyPct >= 50 && !isAbsorption) {
                  let score = 0;
                  const passed: string[] = [];
                  const failed: string[] = [];

                  if (bounceBodyPct >= 60) { score += 10; passed.push('Candle Body >= 60% (+10)'); } else { failed.push('Candle Body < 60%'); }
                  if (closeInUpper25) { score += 5; passed.push('Close in Upper 25% (+5)'); } else { failed.push('Close not in Upper 25%'); }
                  if (prev5Avg > 0 && bounceVol >= prev5Avg * 1.5) { score += 10; passed.push('Volume >= 1.5x Avg (+10)'); } else { failed.push('Volume < 1.5x Avg'); }
                  if (bounceBodyPct >= 65) { score += 5; passed.push('Strong Upward Displacement (+5)'); } else { failed.push('Weak Upward Displacement'); }
                  if (close >= vwap * 0.998) { score += 15; passed.push('Price Above Rising VWAP (+15)'); } else { failed.push('VWAP Filter Failed'); }
                  const ema20Val = (stock as any).ema20 || ema20;
                  if (close > ema20Val) { score += 10; passed.push('Price Above Rising EMA 20 (+10)'); } else { failed.push('EMA 20 Filter Failed'); }
                  if (bouncePt.high > retestPt.high && retestPt.low >= (bCandle.low ?? bCandle.close) * 0.995) {
                    score += 15; passed.push('Higher Highs & Higher Lows (+15)');
                  } else {
                    failed.push('Structure HH/HL Weak');
                  }
                  if (effectivePctChange >= 0) { score += 10; passed.push('Positive Relative Strength (+10)'); } else { failed.push('Relative Strength Negative'); }
                  if (rsi >= 55) { score += 10; passed.push('Bullish RSI >= 55 Momentum (+10)'); } else { failed.push('RSI < 55 Momentum Weak'); }
                  if (adx >= 20) { score += 10; passed.push('ADX > 20 Trend Strength (+10)'); } else { score += 5; passed.push('ADX Moderate (+5)'); }

                  let classification = 'MODERATE';
                  if (score >= 85) classification = 'VERY STRONG';
                  else if (score >= 75) classification = 'STRONG';
                  else if (score >= 60) classification = 'MODERATE';
                  else classification = 'NO STRONG SIGNAL';

                  if (score >= 60) {
                    hasStrongBullishBounce = true;
                    strongBounceTime = snapTimeTo15Min(bouncePt.timeStr);
                    bounceCandleVolForSignal = bounceVol;
                    strongBounceScore = score;
                    strongBounceClassification = classification;
                    strongBounceDetails = {
                      entryPrice: close,
                      stopLoss: orbLow,
                      target: Math.round((close + (orbHigh - orbLow) * 1.8) * 100) / 100,
                      rrRatio: '1.8 : 1',
                      passedFilters: passed,
                      failedFilters: failed,
                      reversalRiskStatus: classification
                    };
                    break;
                  }
                }
              }
              if (hasStrongBullishBounce) break;
            }
          }
        }

        // 🔴 STRONG BEARISH BOUNCE AFTER STRICT ORB BREAK (< orbLow)
        if (firstBearOrbBreakIdx !== -1 && firstBearOrbBreakIdx < timeline.length - 2 && !hasStrongBullishBounce && close < orbLow && close < vwap) {
          const brCandle = timeline[firstBearOrbBreakIdx];
          const breakdownVol = brCandle.volume || 0;

          for (let k = firstBearOrbBreakIdx + 1; k < timeline.length - 1; k++) {
            const retestPt = timeline[k];
            const respectedOrbLow = (retestPt.high >= orbLow * 0.985 && retestPt.low <= orbLow * 1.015) && (retestPt.close <= orbLow * 1.005);
            const retestVol = retestPt.volume || 0;
            const retestVolumeContracted = breakdownVol > 0 ? retestVol <= breakdownVol * 1.1 : true;

            if (respectedOrbLow && retestVolumeContracted) {
              for (let m = k + 1; m < timeline.length; m++) {
                const bouncePt = timeline[m];
                const bounceVol = bouncePt.volume || 0;

                const bounceRange = Math.max(0.01, bouncePt.high - bouncePt.low);
                const bounceBody = Math.abs(bouncePt.close - bouncePt.open);
                const bounceBodyPct = (bounceBody / bounceRange) * 100;
                const lowerWick = ((Math.min(bouncePt.open, bouncePt.close) - bouncePt.low) / bounceRange) * 100;
                const closeInBottom25 = bouncePt.close <= bouncePt.low + bounceRange * 0.25;

                const prevSlice = timeline.slice(Math.max(0, m - 5), m);
                const validPrevVols = prevSlice.map(p => p.volume || 0).filter(v => v > 0);
                const prev5Avg = validPrevVols.length > 0 ? validPrevVols.reduce((a, b) => a + b, 0) / validPrevVols.length : bounceVol;
                const isAbsorption = prev5Avg > 0 && ((bounceVol >= prev5Avg * 2.0 && bounceBodyPct < 25) || (bounceVol >= prev5Avg * 2.0 && lowerWick > 35));

                if (bouncePt.close < retestPt.low && bouncePt.close < orbLow && bounceVol >= 13000 && bounceBodyPct >= 50 && !isAbsorption) {
                  let score = 0;
                  const passed: string[] = [];
                  const failed: string[] = [];

                  if (bounceBodyPct >= 60) { score += 10; passed.push('Candle Body >= 60% (+10)'); } else { failed.push('Candle Body < 60%'); }
                  if (closeInBottom25) { score += 5; passed.push('Close in Bottom 25% (+5)'); } else { failed.push('Close not in Bottom 25%'); }
                  if (prev5Avg > 0 && bounceVol >= prev5Avg * 1.5) { score += 10; passed.push('Volume >= 1.5x Avg (+10)'); } else { failed.push('Volume < 1.5x Avg'); }
                  if (bounceBodyPct >= 65) { score += 5; passed.push('Strong Downward Displacement (+5)'); } else { failed.push('Weak Downward Displacement'); }
                  if (close <= vwap * 1.002) { score += 15; passed.push('Price Below Falling VWAP (+15)'); } else { failed.push('VWAP Filter Failed'); }
                  const ema20Val = (stock as any).ema20 || ema20;
                  if (close < ema20Val) { score += 10; passed.push('Price Below Falling EMA 20 (+10)'); } else { failed.push('EMA 20 Filter Failed'); }
                  if (bouncePt.low < retestPt.low && retestPt.high <= (brCandle.high ?? brCandle.close) * 1.005) {
                    score += 15; passed.push('Lower Highs & Lower Lows (+15)');
                  } else {
                    failed.push('Structure LH/LL Weak');
                  }
                  if (effectivePctChange <= 0) { score += 10; passed.push('Negative Relative Strength (+10)'); } else { failed.push('Relative Strength Positive'); }
                  if (rsi <= 45) { score += 10; passed.push('Bearish RSI <= 45 Momentum (+10)'); } else { failed.push('RSI > 45 Momentum Weak'); }
                  if (adx >= 20) { score += 10; passed.push('ADX > 20 Trend Strength (+10)'); } else { score += 5; passed.push('ADX Moderate (+5)'); }

                  let classification = 'MODERATE';
                  if (score >= 85) classification = 'VERY STRONG';
                  else if (score >= 75) classification = 'STRONG';
                  else if (score >= 60) classification = 'MODERATE';
                  else classification = 'NO STRONG SIGNAL';

                  if (score >= 60) {
                    hasStrongBearishBounce = true;
                    strongBounceTime = snapTimeTo15Min(bouncePt.timeStr);
                    bounceCandleVolForSignal = bounceVol;
                    strongBounceScore = score;
                    strongBounceClassification = classification;
                    strongBounceDetails = {
                      entryPrice: close,
                      stopLoss: orbHigh,
                      target: Math.round((close - (orbHigh - orbLow) * 1.8) * 100) / 100,
                      rrRatio: '1.8 : 1',
                      passedFilters: passed,
                      failedFilters: failed,
                      reversalRiskStatus: classification
                    };
                    break;
                  }
                }
              }
              if (hasStrongBearishBounce) break;
            }
          }
        }
      }

      // SUPER ORB Low Break Filter (9:30 AM Opening Candle Close: RSI 25-32, Cross S1 Pivot, Close Outside Lower BB)
      const superOrbLowEval = hasValidOrb
        ? evaluateSuperOrbLowBreak({
            stock,
            open,
            high,
            low,
            close,
            priorClosesSeries,
            istTotalMinutes: istClockNow.totalMinutes,
            isTodaySession
          })
        : {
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
      const {
        hasSuperOrbLowBreak,
        superOrbLowBreakTime,
        superOrbLowRsi,
        superOrbLowS1Level,
        superOrbLowS1Status,
        superOrbLowAboveS1Pct,
        superOrbLowSupertrendLine,
        superOrbLowBbLower,
        superOrbLowOpeningOpen,
        superOrbLowOpeningHigh,
        superOrbLowOpeningLow,
        superOrbLowOpeningClose
      } = superOrbLowEval;

      let hasBounceAfterDip = false;
      let hasBounceAfterDown = false;
      let bounceAfterDipTime = '-';
      let bounceAfterDownTime = '-';

      if (hasOrbLowBounce && timeline.length > 0) {
        const bounceIdx = timeline.findIndex(pt => snapTimeTo15Min(pt.timeStr) === orbLowBounceTime);
        if (bounceIdx !== -1 && bounceIdx + 1 < timeline.length) {
          const veryNextCandle = timeline[bounceIdx + 1];
          const nextOpen = veryNextCandle.open ?? veryNextCandle.close;
          if (veryNextCandle.close < nextOpen) {
            if (orbBounceType === 'BULLISH_SUPPORT_BOUNCE') {
              hasBounceAfterDip = true;
              bounceAfterDipTime = snapTimeTo15Min(veryNextCandle.timeStr);
            } else if (orbBounceType === 'BEARISH_SUPPORT_BOUNCE') {
              hasBounceAfterDown = true;
              bounceAfterDownTime = snapTimeTo15Min(veryNextCandle.timeStr);
            }
          }
        }
      }

      let hasBounceLowerBb = false;
      let bounceLowerBbTime = '-';

      if (isBullishQualified && firstBullOrbBreakIdx !== -1) {
        const breakoutCandle = timeline[firstBullOrbBreakIdx];
        let lowerBandVal = breakoutCandle.bollingerLower ?? stock.bollingerLower;
        if (lowerBandVal === undefined || lowerBandVal === null) {
          const closesUpToBreak = [
            ...priorClosesSeries,
            ...timeline.slice(0, firstBullOrbBreakIdx + 1).map(p => p.close).filter(c => c > 0)
          ];
          const slice = closesUpToBreak.slice(-20);
          if (slice.length > 0) {
            const sma = slice.reduce((a, b) => a + b, 0) / slice.length;
            const variance = slice.reduce((a, b) => a + Math.pow(b - sma, 2), 0) / slice.length;
            const sd = Math.sqrt(variance) || (breakoutCandle.close * 0.015);
            lowerBandVal = sma - (2 * sd);
          }
        }

        if (lowerBandVal && lowerBandVal > 0) {
          const bOpen = breakoutCandle.open ?? breakoutCandle.close;
          const bLow = breakoutCandle.low ?? Math.min(bOpen, breakoutCandle.close);
          const wickOrBodyTouchesBbLower = bLow <= lowerBandVal * 1.002 || Math.min(bOpen, breakoutCandle.close) <= lowerBandVal * 1.005;

          if (wickOrBodyTouchesBbLower) {
            hasBounceLowerBb = true;
            bounceLowerBbTime = snapTimeTo15Min(breakoutCandle.timeStr);
          }
        }
      }

      let hasOrbBreakNoReversal = false;
      let orbBreakNoReversalTime = '-';

      if (isAfterOrbWindow && timeline.length > 1) {
        let breakoutIdx = -1;
        let isBull = false;

        for (let i = 1; i < timeline.length; i++) {
          const pt = timeline[i];
          if (pt.close > orbHigh) {
            breakoutIdx = i;
            isBull = true;
            break;
          } else if (pt.close < orbLow) {
            breakoutIdx = i;
            isBull = false;
            break;
          }
        }

        if (breakoutIdx !== -1) {
          let validNoReversal = true;
          orbBreakNoReversalTime = snapTimeTo15Min(timeline[breakoutIdx].timeStr);

          for (let k = breakoutIdx + 1; k < timeline.length; k++) {
            const pt = timeline[k];
            const ptLow = pt.low ?? pt.close;
            const ptHigh = pt.high ?? pt.close;
            if (isBull && (pt.close <= orbHigh || ptLow < orbHigh)) {
              validNoReversal = false;
              break;
            }
            if (!isBull && (pt.close >= orbLow || ptHigh > orbLow)) {
              validNoReversal = false;
              break;
            }
          }

          if (validNoReversal) {
            const liveStillValid = isBull ? close > orbHigh : close < orbLow;
            const rsiOk = isBull ? (rsi >= 48) : (rsi <= 52);
            const vwapOk = isBull ? (close >= vwap * 0.997) : (close <= vwap * 1.003);

            if (liveStillValid && rsiOk && vwapOk) {
              hasOrbBreakNoReversal = true;
            }
          }
        }
      }

      const superOrbEval = evaluateSuperOrbBreak({
        stock,
        orbHigh,
        orbLow,
        open,
        high,
        low,
        close,
        breakPctAbove,
        isBullishQualified,
        currentIstTimeStr: formatMinutesToTimeStr(activeIst15mSlot),
        istTotalMinutes: istClockNow.totalMinutes,
        isTodaySession,
        fallbackTimeStr: isTodaySession
          ? formatMinutesToTimeStr(Math.min(915, Math.max(570, activeIst15mSlot)))
          : (latestSessionTimeStr || orbBreakTime)
      });
      const hasLowerBbOrbBreak = superOrbEval.hasLowerBbOrbBreak;
      const lowerBbOrbBreakTime = superOrbEval.lowerBbOrbBreakTime;
      const lowerBbOpeningRsi = superOrbEval.lowerBbOpeningRsi;
      const lowerBbOpeningOpen = superOrbEval.lowerBbOpeningOpen;
      const lowerBbOpeningHigh = superOrbEval.lowerBbOpeningHigh;
      const lowerBbOpeningLow = superOrbEval.lowerBbOpeningLow;
      const lowerBbOpeningClose = superOrbEval.lowerBbOpeningClose;
      const lowerBbR1Level = superOrbEval.lowerBbR1Level;
      const lowerBbR1Status = superOrbEval.lowerBbR1Status;

      // Exclusive NIFTY 50 ORB Break (Bullish = Super ORB Break conditions, Bearish = SUPER ORB Low Break conditions)
      const {
        hasNiftyOrbBreak,
        niftyOrbDirection,
        niftyOrbBreakTime
      } = evaluateNiftyOrbBreak({
        symbol: stock.symbol,
        bullishEval: superOrbEval,
        bearishEval: superOrbLowEval
      });

      let hasTinyWick = false;
      let tinyWickTime = '-';
      let tinyWickRsi = 0;

      if (hasValidOrb && (!isTodaySession || istClockNow.totalMinutes >= 570) && timeline.length > 0) {
        const firstCandle = timeline[0];
        const fOpen = firstCandle.open ?? open;
        const fHigh = firstCandle.high ?? Math.max(fOpen, firstCandle.close);
        const fLow = firstCandle.low ?? Math.min(fOpen, firstCandle.close);
        const fRsi = firstCandle.rsi || 0;
        const range = fHigh - fLow;

        if (range > 0) {
          const body = Math.abs(firstCandle.close - fOpen);
          const upperWick = fHigh - Math.max(fOpen, firstCandle.close);
          const lowerWick = Math.min(fOpen, firstCandle.close) - fLow;

          const bodyPct = (body / range) * 100;
          const upperWickPct = (upperWick / range) * 100;
          const lowerWickPct = (lowerWick / range) * 100;

          const isBearishCandle = firstCandle.close < fOpen;

          if (fRsi >= 52 && isBearishCandle && bodyPct <= 25 && upperWickPct >= 40 && lowerWickPct <= 20) {
            hasTinyWick = true;
            tinyWickTime = '9:30 AM'; // Completion time of the opening 09:15-09:30 AM 15m candle
            tinyWickRsi = Math.round(fRsi * 10) / 10;
          }
        }
      }

      // 🌅 GAP UP ORB (First 15-min candle open & close strictly above all previous day candles / PDH & previous close, first 4 candles not crossing day low, one retest & bounce, signal at 10:15 AM)
      let hasGapUpOrb = false;
      let gapUpOrbTime = '-';

      if (hasValidOrb && timeline.length >= 4 && prevDayHigh > 0) {
        const firstCandle = timeline[0];
        const fcOpen = firstCandle.open ?? open;
        const fcClose = firstCandle.close ?? close;

        // Strict condition: First 15m candle opens AND closes strictly above previous day high and previous close
        const first15mStrictAbovePrevDay = fcOpen > prevDayHigh && fcClose > prevDayHigh && (prevClose <= 0 || fcClose > prevClose);

        const first4 = timeline.slice(0, 4);
        const refLow = stock.first15mLow || stock.dayLow || (stock.previousClose ? stock.previousClose * 0.99 : 0);
        const notCrossedDayLow = first4.every(c => (c.low ?? c.close) >= refLow * 0.998);
        const currentRsi = rsi >= 52;

        let hasRetestAndBounce = false;
        for (let k = 1; k < first4.length; k++) {
          const prevC = first4[k - 1];
          const currC = first4[k];
          const currLow = currC.low ?? currC.close;
          const currOpen = currC.open ?? currC.close;

          const retested = currLow <= orbHigh * 1.006 && currLow >= orbHigh * 0.990;
          const bounced = currC.close > prevC.close && currC.close > currOpen;

          if (retested && bounced) {
            hasRetestAndBounce = true;
            break;
          }
        }
        
        if (first15mStrictAbovePrevDay && notCrossedDayLow && hasRetestAndBounce && currentRsi) {
          hasGapUpOrb = true;
          gapUpOrbTime = '10:15 AM';
        }
      }

      let hasPriorityBbBreak = false;
      let priorityBbBreakTime = '-';

      if (isBullishQualified && firstBullOrbBreakIdx !== -1) {
        const firstCandle = timeline[0];
        const fcOpen = firstCandle.open ?? open;
        const fcHigh = firstCandle.high ?? Math.max(fcOpen, firstCandle.close);
        const fcLow = firstCandle.low ?? Math.min(fcOpen, firstCandle.close);

        const priorSlice = priorClosesSeries.slice(-19).concat([firstCandle.close]);
        const fcSma = priorSlice.length > 0 ? priorSlice.reduce((a, b) => a + b, 0) / priorSlice.length : firstCandle.close;
        const fcVar = priorSlice.length > 0 ? priorSlice.reduce((a, b) => a + Math.pow(b - fcSma, 2), 0) / priorSlice.length : 0;
        const fcStd = Math.sqrt(fcVar) || (close * 0.015);

        const middleBand = firstCandle.bollingerMiddle ?? fcSma;
        const lowerBand = firstCandle.bollingerLower ?? (middleBand - (2 * fcStd));
        const upperBand = firstCandle.bollingerUpper ?? (middleBand + (2 * fcStd));

        // Condition 1: First 15m candle starts from or touches lower BB
        const touchesLowerBb = fcLow <= lowerBand * 1.025 || fcOpen <= lowerBand * 1.025 || (fcLow <= lowerBand * 1.05 && fcHigh <= middleBand);

        if (touchesLowerBb) {
          // Condition 2: ORB breaks after opening range candle and closes strictly above orbHigh & below upper BB
          const breakPt = timeline[firstBullOrbBreakIdx];
          const brCloses = [...priorClosesSeries, ...timeline.slice(0, firstBullOrbBreakIdx + 1).map(p => p.close)].slice(-20);
          const brSma = brCloses.length > 0 ? brCloses.reduce((a, b) => a + b, 0) / brCloses.length : middleBand;
          const brVar = brCloses.length > 0 ? brCloses.reduce((a, b) => a + Math.pow(b - brSma, 2), 0) / brCloses.length : 0;
          const brUpperBand = breakPt.bollingerUpper ?? stock.bollingerUpper ?? (brSma + 2 * (Math.sqrt(brVar) || fcStd));
          if (breakPt.close > orbHigh && breakPt.close < brUpperBand) {
            hasPriorityBbBreak = true;
            priorityBbBreakTime = snapTimeTo15Min(breakPt.timeStr);
          }
        }
      }

      let isExtremeBullishOrbRocket = false;
      let isExtremeBearishOrbRocket = false;
      let extremeOrbRocketStatus: 'EXTREME BULLISH' | 'EXTREME BEARISH' | 'NO TRADE' = 'NO TRADE';
      let extremeOrbRocketDetails = {
        bodyPct: 0,
        wickPct: 0,
        volumeRatio: 1.0,
        rsi: rsi,
        adx: adx,
        isBullishSlope: true,
        hasRetest: false,
        hasConfirmation: false,
        stopLoss: orbLow,
        target: close * 1.03,
        rrRatio: '1 : 2.0',
        timestamp: orbBreakTime
      };

      if (isAfterOrbWindow && timeline.length > 3) {
        if (firstBullOrbBreakIdx !== -1 && close > orbHigh) {
          const bCandle = timeline[firstBullOrbBreakIdx];
          const bOpen = bCandle.open ?? bCandle.close;
          const bHigh = bCandle.high ?? Math.max(bOpen, bCandle.close);
          const bLow = bCandle.low ?? Math.min(bOpen, bCandle.close);
          const bRange = Math.max(0.01, bHigh - bLow);
          const bBody = Math.abs(bCandle.close - bOpen);
          const bBodyPct = (bBody / bRange) * 100;
          const bUpperWick = ((bHigh - Math.max(bOpen, bCandle.close)) / bRange) * 100;

          let prevVolSum = 0;
          let prevVolCount = 0;
          for (let k = Math.max(0, firstBullOrbBreakIdx - 10); k < firstBullOrbBreakIdx; k++) {
            const v = timeline[k].volume || 0;
            if (v > 0) { prevVolSum += v; prevVolCount++; }
          }
          const bAvgVol = prevVolCount > 0 ? prevVolSum / prevVolCount : (bCandle.volume || 10000);
          const bVolRatio = bAvgVol > 0 ? (bCandle.volume || 0) / bAvgVol : 1.0;

          const extremeAboveVwap = close > vwap;
          const emaBullish = ema9 > ema20 && ema20 >= ema50;
          const extremeRsiBullish = rsi >= 60 && rsi <= 75;
          const adxBullish = adx > 25;

          let hasRetest = false;
          let hasConfirmation = false;
          let confTimestamp = bCandle.timeStr;

          for (let k = firstBullOrbBreakIdx + 1; k < timeline.length; k++) {
            const pt = timeline[k];
            const ptLow = pt.low ?? pt.close;
            const ptHigh = pt.high ?? pt.close;
            if (ptLow <= orbHigh * 1.008 && ptLow >= orbHigh * 0.985) {
              hasRetest = true;
            }
            if (hasRetest && k + 1 < timeline.length) {
              const confPt = timeline[k + 1];
              const cO = confPt.open ?? confPt.close;
              const cH = confPt.high ?? Math.max(cO, confPt.close);
              const cL = confPt.low ?? Math.min(cO, confPt.close);
              const cRange = Math.max(0.01, cH - cL);
              const cBody = Math.abs(confPt.close - cO);
              const cBodyPct = (cBody / cRange) * 100;
              const cVolRatio = bAvgVol > 0 ? (confPt.volume || 0) / bAvgVol : 1.0;

              if (confPt.close > ptHigh && confPt.close > orbHigh && cBodyPct >= 70 && cVolRatio >= 1.5) {
                hasConfirmation = true;
                confTimestamp = snapTimeTo15Min(confPt.timeStr);
                break;
              }
            }
          }

          if (bBodyPct >= 70 && bUpperWick <= 15 && bVolRatio >= 1.5 && extremeAboveVwap && emaBullish && extremeRsiBullish && adxBullish && hasRetest && hasConfirmation) {
            isExtremeBullishOrbRocket = true;
            extremeOrbRocketStatus = 'EXTREME BULLISH';
            const risk = orbHigh - orbLow;
            const target = close + risk * 2.2;
            extremeOrbRocketDetails = {
              bodyPct: Math.round(bBodyPct),
              wickPct: Math.round(bUpperWick),
              volumeRatio: Math.round(bVolRatio * 100) / 100,
              rsi: Math.round(rsi),
              adx: Math.round(adx),
              isBullishSlope: true,
              hasRetest,
              hasConfirmation,
              stopLoss: orbLow,
              target: Math.round(target * 100) / 100,
              rrRatio: '1 : 2.2',
              timestamp: capTimeAtCurrentClock(confTimestamp, sessionDateStr)
            };
          }
        }

        if (firstBearOrbBreakIdx !== -1 && !isExtremeBullishOrbRocket && close < orbLow) {
          const brCandle = timeline[firstBearOrbBreakIdx];
          const brO = brCandle.open ?? brCandle.close;
          const brH = brCandle.high ?? Math.max(brO, brCandle.close);
          const brL = brCandle.low ?? Math.min(brO, brCandle.close);
          const brRange = Math.max(0.01, brH - brL);
          const brBody = Math.abs(brCandle.close - brO);
          const brBodyPct = (brBody / brRange) * 100;
          const brLowerWick = ((Math.min(brO, brCandle.close) - brL) / brRange) * 100;

          let prevVolSum = 0;
          let prevVolCount = 0;
          for (let k = Math.max(0, firstBearOrbBreakIdx - 10); k < firstBearOrbBreakIdx; k++) {
            const v = timeline[k].volume || 0;
            if (v > 0) { prevVolSum += v; prevVolCount++; }
          }
          const brAvgVol = prevVolCount > 0 ? prevVolSum / prevVolCount : (brCandle.volume || 10000);
          const brVolRatio = brAvgVol > 0 ? (brCandle.volume || 0) / brAvgVol : 1.0;

          const extremeBelowVwap = close < vwap;
          const emaBearish = ema9 < ema20 && ema20 <= ema50;
          const extremeRsiBearish = rsi >= 25 && rsi <= 40;
          const adxBearish = adx > 25;

          let hasBearRetest = false;
          let hasBearConfirmation = false;
          let bearConfTimestamp = brCandle.timeStr;

          for (let k = firstBearOrbBreakIdx + 1; k < timeline.length; k++) {
            const pt = timeline[k];
            const ptHigh = pt.high ?? pt.close;
            const ptLow = pt.low ?? pt.close;
            if (ptHigh >= orbLow * 0.992 && ptHigh <= orbLow * 1.015) {
              hasBearRetest = true;
            }
            if (hasBearRetest && k + 1 < timeline.length) {
              const confPt = timeline[k + 1];
              const cO = confPt.open ?? confPt.close;
              const cH = confPt.high ?? Math.max(cO, confPt.close);
              const cL = confPt.low ?? Math.min(cO, confPt.close);
              const cRange = Math.max(0.01, cH - cL);
              const cBody = Math.abs(confPt.close - cO);
              const cBodyPct = (cBody / cRange) * 100;
              const cVolRatio = brAvgVol > 0 ? (confPt.volume || 0) / brAvgVol : 1.0;

              if (confPt.close < ptLow && confPt.close < orbLow && cBodyPct >= 70 && cVolRatio >= 1.5) {
                hasBearConfirmation = true;
                bearConfTimestamp = snapTimeTo15Min(confPt.timeStr);
                break;
              }
            }
          }

          if (brBodyPct >= 70 && brLowerWick <= 15 && brVolRatio >= 1.5 && extremeBelowVwap && emaBearish && extremeRsiBearish && adxBearish && hasBearRetest && hasBearConfirmation) {
            isExtremeBearishOrbRocket = true;
            extremeOrbRocketStatus = 'EXTREME BEARISH';
            const risk = orbHigh - orbLow;
            const target = close - risk * 2.2;
            extremeOrbRocketDetails = {
              bodyPct: Math.round(brBodyPct),
              wickPct: Math.round(brLowerWick),
              volumeRatio: Math.round(brVolRatio * 100) / 100,
              rsi: Math.round(rsi),
              adx: Math.round(adx),
              isBullishSlope: false,
              hasRetest: hasBearRetest,
              hasConfirmation: hasBearConfirmation,
              stopLoss: orbHigh,
              target: Math.round(target * 100) / 100,
              rrRatio: '1 : 2.2',
              timestamp: capTimeAtCurrentClock(bearConfTimestamp, sessionDateStr)
            };
          }
        }
      }

      let hasBounceCandleStrength = false;
      let bounceCandleTime = '-';
      let bounceCandleScore = 0;
      let bounceCandleDetails = '';

      if (isAfterOrbWindow && timeline.length > 2) {
        let breakoutIdx = -1;
        let isBull = false;

        for (let i = 1; i < timeline.length; i++) {
          const pt = timeline[i];
          if (pt.close > orbHigh) {
            breakoutIdx = i;
            isBull = true;
            break;
          } else if (pt.close < orbLow) {
            breakoutIdx = i;
            isBull = false;
            break;
          }
        }

        if (breakoutIdx !== -1 && breakoutIdx < timeline.length - 1) {
          for (let i = breakoutIdx + 1; i < timeline.length - 1; i++) {
            const pt = timeline[i];
            const isRetest = isBull 
              ? (pt.close <= orbHigh * 1.006 && pt.close >= orbLow)
              : (pt.close >= orbLow * 0.994 && pt.close <= orbHigh);

            if (isRetest) {
              const bouncePt = timeline[i + 1];
              const bOpen = bouncePt.open ?? bouncePt.close;
              const bHigh = bouncePt.high ?? Math.max(bOpen, bouncePt.close);
              const bLow = bouncePt.low ?? Math.min(bOpen, bouncePt.close);
              const isBounce = isBull
                ? (bouncePt.close > pt.close && bouncePt.close > bOpen && bouncePt.close > orbHigh)
                : (bouncePt.close < pt.close && bouncePt.close < bOpen && bouncePt.close < orbLow);

              if (isBounce) {
                const range = Math.max(0.05, bHigh - bLow);
                const body = Math.abs(bouncePt.close - bOpen);
                const bodyRatio = body / range;

                if (bodyRatio >= 0.45) {
                  hasBounceCandleStrength = true;
                  bounceCandleTime = snapTimeTo15Min(bouncePt.timeStr);
                  bounceCandleScore = Math.min(100, Math.round(bodyRatio * 70 + (rsi >= 50 && isBull ? 30 : 20)));
                  bounceCandleDetails = `Strong ${isBull ? 'Bullish' : 'Bearish'} Bounce Candle (${Math.round(bodyRatio * 100)}% body strength)`;
                  break;
                }
              }
            }
          }
        }
      }

      // 🚀 ORB ZERO REVERSAL (Must follow a strict post-first-candle ORB break > orbHigh)
      let hasOrbZeroReversal = false;
      let zeroReversalTime = '-';

      if (isAfterOrbWindow && firstBullOrbBreakIdx !== -1 && timeline.length > 3) {
        let lowestIdx = 0;
        let lowestPrice = timeline[0].low ?? timeline[0].close;

        for (let i = 1; i < timeline.length - 1; i++) {
          const ptLow = timeline[i].low ?? timeline[i].close;
          if (ptLow < lowestPrice) {
            lowestPrice = ptLow;
            lowestIdx = i;
          }
        }

        if (lowestIdx >= 0 && lowestIdx < timeline.length - 1) {
          let hasHigherHigh = false;
          let reversalTime = '';
          let bounceIdx = -1;
          const baseHigh = Math.max(orbHigh, ...timeline.slice(0, lowestIdx + 1).map(p => p.high ?? p.close));

          for (let i = Math.max(firstBullOrbBreakIdx, lowestIdx + 1); i < timeline.length; i++) {
            const pt = timeline[i];
            const ptHigh = pt.high ?? pt.close;
            if (ptHigh > baseHigh && pt.close > orbHigh) {
              hasHigherHigh = true;
              reversalTime = snapTimeTo15Min(pt.timeStr);
              bounceIdx = i;
              break;
            }
          }

          let zeroDrawdownAfterBounce = true;
          if (hasHigherHigh && bounceIdx !== -1) {
            const bounceCandleLow = timeline[bounceIdx].low ?? timeline[bounceIdx].close;
            for (let k = bounceIdx + 1; k < timeline.length; k++) {
              const checkLow = timeline[k].low ?? timeline[k].close;
              if (checkLow < bounceCandleLow) {
                zeroDrawdownAfterBounce = false;
                break;
              }
            }
          } else {
            zeroDrawdownAfterBounce = false;
          }

          const rsiStrong = rsi >= 50;
          const vwapStrong = vwap > 0 ? close >= vwap : true;

          if (hasHigherHigh && zeroDrawdownAfterBounce && rsiStrong && vwapStrong && close > orbHigh) {
            hasOrbZeroReversal = true;
            zeroReversalTime = reversalTime;
          }
        }
      }

      let hasBounceGreat = false;
      let bounceGreatTime = '-';

      if (isAfterOrbWindow && timeline.length > 3) {
        let breakoutIdx = -1;
        let isBull = false;

        for (let i = 1; i < timeline.length; i++) {
          const pt = timeline[i];
          if (pt.close > orbHigh) {
            breakoutIdx = i;
            isBull = true;
            break;
          } else if (pt.close < orbLow) {
            breakoutIdx = i;
            isBull = false;
            break;
          }
        }

        if (breakoutIdx !== -1 && breakoutIdx < timeline.length - 2) {
          for (let i = breakoutIdx + 1; i <= Math.min(breakoutIdx + 3, timeline.length - 2); i++) {
            const pt = timeline[i];
            const ptLow = pt.low ?? pt.close;
            const ptHigh = pt.high ?? pt.close;
            const isRetest = isBull 
              ? (ptLow <= orbHigh * 1.006 && ptLow >= orbHigh * 0.990)
              : (ptHigh >= orbLow * 0.994 && ptHigh <= orbLow * 1.010);

            if (isRetest) {
              const nextPt = timeline[i + 1];
              const nextOpen = nextPt.open ?? nextPt.close;
              const closingHigher = isBull 
                ? (nextPt.close > pt.close && nextPt.close > nextOpen && nextPt.close > orbHigh)
                : (nextPt.close < pt.close && nextPt.close < nextOpen && nextPt.close < orbLow);

              if (closingHigher) {
                let steadyMomentum = true;
                for (let k = i + 2; k < timeline.length; k++) {
                  if (isBull && timeline[k].close < ptLow * 0.998) {
                    steadyMomentum = false;
                    break;
                  } else if (!isBull && timeline[k].close > ptHigh * 1.002) {
                    steadyMomentum = false;
                    break;
                  }
                }

                if (steadyMomentum) {
                  hasBounceGreat = true;
                  bounceGreatTime = snapTimeTo15Min(nextPt.timeStr);
                  break;
                }
              }
            }
          }
        }
      }

      let hasNoRetest = false;
      let noRetestTime = '-';

      if (isAfterOrbWindow && timeline.length >= 2) {
        let breakoutIdx = -1;
        let isBull = false;

        for (let i = 1; i < timeline.length; i++) {
          const pt = timeline[i];
          if (pt.close > orbHigh) {
            breakoutIdx = i;
            isBull = true;
            break;
          } else if (pt.close < orbLow) {
            breakoutIdx = i;
            isBull = false;
            break;
          }
        }

        if (breakoutIdx !== -1 && breakoutIdx < timeline.length - 1) {
          let stayedOut = true;
          noRetestTime = snapTimeTo15Min(timeline[breakoutIdx].timeStr);

          for (let k = breakoutIdx + 1; k < timeline.length; k++) {
            const pt = timeline[k];
            const ptLow = pt.low ?? pt.close;
            const ptHigh = pt.high ?? pt.close;
            if (isBull && (ptLow < orbHigh || pt.close <= orbHigh)) {
              stayedOut = false;
              break;
            } else if (!isBull && (ptHigh > orbLow || pt.close >= orbLow)) {
              stayedOut = false;
              break;
            }
          }

          if (stayedOut && (isBull ? close > orbHigh : close < orbLow)) {
            hasNoRetest = true;
          }
        }
      }

      let hasBreakAndContinue = false;
      let breakAndContinueTime = '-';

      if (isAfterOrbWindow && timeline.length > 2) {
        let breakoutIdx = -1;
        let isBull = false;

        for (let i = 1; i < timeline.length - 1; i++) {
          const pt = timeline[i];
          if (pt.close > orbHigh) {
            breakoutIdx = i;
            isBull = true;
            break;
          } else if (pt.close < orbLow) {
            breakoutIdx = i;
            isBull = false;
            break;
          }
        }

        if (breakoutIdx !== -1 && breakoutIdx + 1 < timeline.length) {
          const breakoutPt = timeline[breakoutIdx];
          const breakVol = breakoutPt.volume !== undefined && breakoutPt.volume > 0 ? breakoutPt.volume : 0;

          const nextPt = timeline[breakoutIdx + 1];
          const nextLow = nextPt.low ?? nextPt.close;
          const nextHigh = nextPt.high ?? nextPt.close;
          const nextOpen = nextPt.open ?? nextPt.close;
          const testsOrb = isBull 
            ? (nextLow <= orbHigh * 1.008 && nextLow >= orbHigh * 0.992)
            : (nextHigh >= orbLow * 0.992 && nextHigh <= orbLow * 1.008);

          if (testsOrb) {
            const nextVol = nextPt.volume !== undefined && nextPt.volume > 0 ? nextPt.volume : 0;
            const isVolumeMoreThanBreak = breakVol > 0 ? (nextVol >= breakVol * 1.5) : true;

            const resumes = isBull 
              ? (nextPt.close > nextOpen && nextPt.close > orbHigh)
              : (nextPt.close < nextOpen && nextPt.close < orbLow);

            if (resumes && isVolumeMoreThanBreak) {
              hasBreakAndContinue = true;
              breakAndContinueTime = snapTimeTo15Min(nextPt.timeStr);
            } else if (breakoutIdx + 2 < timeline.length) {
              const resumePt = timeline[breakoutIdx + 2];
              const resumeOpen = resumePt.open ?? resumePt.close;
              const resumeVol = resumePt.volume !== undefined && resumePt.volume > 0 ? resumePt.volume : 0;
              const isResumeVolMore = breakVol > 0 ? (resumeVol >= breakVol * 1.5) : true;

              const resumedNext = isBull 
                ? (resumePt.close > nextPt.close && resumePt.close > orbHigh && resumePt.close > resumeOpen)
                : (resumePt.close < nextPt.close && resumePt.close < orbLow && resumePt.close < resumeOpen);

              if (resumedNext && isResumeVolMore) {
                hasBreakAndContinue = true;
                breakAndContinueTime = snapTimeTo15Min(resumePt.timeStr);
              }
            }
          }
        }
      }

      // Compute Retested & Bounced, Immediate Retest Bounce, and Failed Retest from post-ORB timeline
      let hasRetestedAndBounced = false;
      let retestTime = '-';
      let bounceTime = '-';
      let hasImmediateBounce = false;
      let immediateRetestTime = '-';
      let immediateBounceTime = '-';
      let hasFailedRetest = false;
      let failTime = '-';
      let failReason = '';

      if (isAfterOrbWindow && timeline.length > 2) {
        let breakoutIdx = -1;
        let isBull = false;

        for (let i = 1; i < timeline.length; i++) {
          const pt = timeline[i];
          if (pt.close > orbHigh) {
            breakoutIdx = i;
            isBull = true;
            break;
          } else if (pt.close < orbLow) {
            breakoutIdx = i;
            isBull = false;
            break;
          }
        }

        if (breakoutIdx !== -1 && breakoutIdx < timeline.length - 1) {
          for (let k = breakoutIdx + 1; k < timeline.length; k++) {
            const pt = timeline[k];
            const ptLow = pt.low ?? pt.close;
            const ptHigh = pt.high ?? pt.close;

            if (isBull ? (pt.close <= orbHigh) : (pt.close >= orbLow)) {
              if (!hasFailedRetest) {
                hasFailedRetest = true;
                failTime = snapTimeTo15Min(pt.timeStr);
                failReason = isBull
                  ? 'Breakout failed & closed back below ORB High'
                  : 'Breakdown failed & closed back above ORB Low';
              }
            }

            const touchedOrb = isBull
              ? (ptLow <= orbHigh * 1.008 && pt.close >= orbHigh * 0.994)
              : (ptHigh >= orbLow * 0.992 && pt.close <= orbLow * 1.006);

            if (touchedOrb && k + 1 < timeline.length && !hasRetestedAndBounced) {
              const bouncePt = timeline[k + 1];
              const bOpen = bouncePt.open ?? bouncePt.close;
              const bounced = isBull
                ? (bouncePt.close > pt.close && bouncePt.close > bOpen && bouncePt.close > orbHigh)
                : (bouncePt.close < pt.close && bouncePt.close < bOpen && bouncePt.close < orbLow);

              if (bounced) {
                hasRetestedAndBounced = true;
                retestTime = snapTimeTo15Min(pt.timeStr);
                bounceTime = snapTimeTo15Min(bouncePt.timeStr);
                if (k <= breakoutIdx + 2) {
                  hasImmediateBounce = true;
                  immediateRetestTime = retestTime;
                  immediateBounceTime = bounceTime;
                }
                break;
              }
            }
          }
        }
      }

      let hasOrbWithVolume = false;
      let orbWithVolumeTime = '-';

      if (isBullishQualified && firstBullOrbBreakIdx !== -1 && prevDayHigh > 0) {
        const baselineVol = avgCandleVol > 0 ? avgCandleVol : 0;
        for (let i = firstBullOrbBreakIdx; i < timeline.length; i++) {
          const pt = timeline[i];
          const isBreak = pt.close > orbHigh;
          const vol = pt.volume ?? 0;
          const has1xVolume = baselineVol > 0 ? (vol >= baselineVol && vol > 0) : (computedVolRatio >= 1.0);
          const closingAbovePrevHigh = pt.close > prevDayHigh;

          if (isBreak && has1xVolume && closingAbovePrevHigh) {
            hasOrbWithVolume = true;
            orbWithVolumeTime = snapTimeTo15Min(pt.timeStr);
            break;
          }
        }
      }

      let hasLowestVolumeBullish = false;
      let hasLowestVolumeBearish = false;
      let lowestVolumeTime = '-';

      if (hasValidOrb && timeline.length >= 2 && prevDayHigh > 0 && prevDayLow > 0) {
        const c1 = timeline[0];
        const c2 = timeline[1];

        const c1Open = c1.open ?? open;
        const c1Close = c1.close ?? close;
        const c1Vol = c1.volume ?? 0;

        const c2Open = c2.open ?? open;
        const c2Close = c2.close ?? close;
        const c2Vol = c2.volume ?? 0;

        if (c1Vol > 0 && c2Vol > 0) {
          const c1Bullish = c1Open > prevDayHigh && c1Close > prevDayHigh;
          const c2RedLowVol = c2Close < c2Open && c2Vol <= c1Vol * 0.30 && c2Vol >= c1Vol * 0.05;

          if (c1Bullish && c2RedLowVol) {
            hasLowestVolumeBullish = true;
            lowestVolumeTime = snapTimeTo15Min(c2.timeStr);
          }

          const c1Bearish = c1Open < prevDayLow && c1Close < prevDayLow;
          const c2GreenLowVol = c2Close > c2Open && c2Vol <= c1Vol * 0.30 && c2Vol >= c1Vol * 0.05;

          if (c1Bearish && c2GreenLowVol) {
            hasLowestVolumeBearish = true;
            lowestVolumeTime = snapTimeTo15Min(c2.timeStr);
          }
        }
      }

      const hasLowestVolumeConcept = hasLowestVolumeBullish || hasLowestVolumeBearish;

      // ⚡ Lightning Scalp: Post-first-candle break-and-close within 15m-30m of market open (09:30 or 09:45 AM slot)
      const hasLightningScalp = Boolean(
        hasValidOrb &&
        hasBreakout &&
        (isBullishQualified || isBearishQualified) &&
        breakMinutesFromOpen >= 15 &&
        breakMinutesFromOpen <= 30 &&
        orbHeightPct <= 1.5 &&
        (breakPctAbove >= 0.25 || breakPctBelow >= 0.25)
      );

      let discoveryLabel = '';
      let triggerTimeStr = orbBreakTime;

      const meetsAnyCriteria = hasValidOrb && (
        isBullishQualified ||
        isBearishQualified ||
        isSuperBreakBullish ||
        isSuperBreakBearish ||
        isHighQualityBullish ||
        isHighQualityBearish ||
        hqSignalStatus === 'FAILED BREAKOUT' ||
        hasOrbLowBounce ||
        hasBounceCandleStrength ||
        hasOrbZeroReversal ||
        hasBounceGreat ||
        hasLightningScalp ||
        hasNoRetest ||
        hasLowerBbOrbBreak ||
        hasImmediateBounce ||
        hasBreakAndContinue ||
        hasOrbWithVolume ||
        hasStrongBullishBounce ||
        hasStrongBearishBounce ||
        hasSuperOrbLowBreak ||
        hasNiftyOrbBreak ||
        hasPriorityBbBreak ||
        hasGapUpOrb
      );

      if (isSuperBreakBullish || isSuperBreakBearish) {
        discoveryLabel = isSuperBreakBullish ? 'Super Break (Bullish)' : 'Super Break (Bearish)';
        triggerTimeStr = superBreakTime || orbBreakTime;
      } else if (hasGapUpOrb) {
        discoveryLabel = 'Gap Up ORB (10:15 AM)';
        triggerTimeStr = gapUpOrbTime;
      } else if (hasNiftyOrbBreak) {
        discoveryLabel = niftyOrbDirection === 'BULLISH' ? 'Nifty ORB Break (Bullish)' : 'Nifty ORB Break (Bearish)';
        triggerTimeStr = niftyOrbBreakTime !== '-' ? niftyOrbBreakTime : orbBreakTime;
      } else if (hasLowerBbOrbBreak) {
        discoveryLabel = 'Super ORB Break';
        triggerTimeStr = lowerBbOrbBreakTime !== '-' ? lowerBbOrbBreakTime : orbBreakTime;
      } else if (hasSuperOrbLowBreak) {
        discoveryLabel = 'SUPER ORB Low Break';
        triggerTimeStr = superOrbLowBreakTime !== '-' ? superOrbLowBreakTime : '9:30 AM';
      } else if (hasOrbZeroReversal) {
        discoveryLabel = 'ORB Zero Reversal';
        triggerTimeStr = zeroReversalTime !== '-' ? zeroReversalTime : orbBreakTime;
      } else if (hasBounceGreat) {
        discoveryLabel = 'Bounce Great (One-Direction)';
        triggerTimeStr = bounceGreatTime !== '-' ? bounceGreatTime : orbBreakTime;
      } else if (hasLightningScalp) {
        discoveryLabel = 'ORB Lightning Scalp';
        triggerTimeStr = orbBreakTime;
      } else if (hasNoRetest) {
        discoveryLabel = 'No Retest / Pure Rocket';
        triggerTimeStr = noRetestTime !== '-' ? noRetestTime : orbBreakTime;
      } else if (hasStrongBullishBounce || hasStrongBearishBounce) {
        discoveryLabel = hasStrongBullishBounce ? 'Strong Bullish Bounce' : 'Strong Bearish Bounce';
        triggerTimeStr = strongBounceTime !== '-' ? strongBounceTime : orbBreakTime;
      } else if (hasImmediateBounce) {
        discoveryLabel = 'Immediate Retest & Bounce';
        triggerTimeStr = immediateBounceTime !== '-' ? immediateBounceTime : orbBreakTime;
      } else if (hasOrbLowBounce) {
        discoveryLabel = 'ORB Low Support Bounce';
        triggerTimeStr = orbLowBounceTime !== '-' ? orbLowBounceTime : orbBreakTime;
      } else if (hasBreakAndContinue) {
        discoveryLabel = 'Break & Continue';
        triggerTimeStr = breakAndContinueTime !== '-' ? breakAndContinueTime : orbBreakTime;
      } else if (hasPriorityBbBreak) {
        discoveryLabel = 'Priority BB Break';
        triggerTimeStr = priorityBbBreakTime !== '-' ? priorityBbBreakTime : orbBreakTime;
      } else if (hasOrbWithVolume) {
        discoveryLabel = 'ORB with Volume';
        triggerTimeStr = orbWithVolumeTime !== '-' ? orbWithVolumeTime : orbBreakTime;
      } else if (isHighQualityBullish || isHighQualityBearish) {
        discoveryLabel = isHighQualityBullish ? 'ORB High Quality Bullish' : 'ORB High Quality Bearish';
        triggerTimeStr = hqTimestamp !== '-' ? hqTimestamp : orbBreakTime;
      } else if (hqSignalStatus === 'FAILED BREAKOUT') {
        discoveryLabel = 'Failed Breakout / Fakeout';
        triggerTimeStr = hqTimestamp !== '-' ? hqTimestamp : orbBreakTime;
      } else if (hasBounceCandleStrength) {
        discoveryLabel = 'Bounce Candle Strength';
        triggerTimeStr = bounceCandleTime !== '-' ? bounceCandleTime : orbBreakTime;
      } else if (isBullishQualified || isBearishQualified) {
        discoveryLabel = isBullishQualified ? 'ORB Bullish Breakout' : 'ORB Bearish Breakdown';
        triggerTimeStr = orbBreakTime;
      } else {
        discoveryLabel = 'ORB Qualified Setup';
        triggerTimeStr = orbBreakTime;
      }

      const discoveryTime = snapTimeTo15Min(triggerTimeStr);
      const istFetchSlotMins = snapMinutesTo15(parseTimeToMinutes(lastFetchTime));
      const referenceClockMins = isTodaySession && istClockNow.totalMinutes >= 555 && istClockNow.totalMinutes <= 935
        ? Math.max(activeIst15mSlot, istFetchSlotMins >= 555 ? istFetchSlotMins : 0, latestSessionCandleMins)
        : (latestSessionCandleMins >= 555 ? latestSessionCandleMins : 915);
      const triggerMins = parseTimeToMinutes(discoveryTime);
      const timeDiff = triggerMins >= 0 && referenceClockMins >= 0 ? (referenceClockMins - triggerMins) : -1;

      // Must meet criteria AND trigger 15m slot must be within 0 to 30 minutes of the session reference 15m slot
      const hasRecentDiscovery = meetsAnyCriteria && triggerMins >= 0 && timeDiff >= 0 && timeDiff <= 30;

      const maintainingEma9 = isBullishQualified ? (close >= ema9) : (isBearishQualified ? (close <= ema9) : true);
      const maintainingVwap = isBullishQualified ? (close >= vwap) : (isBearishQualified ? (close <= vwap) : true);

      const isFullyBullish = isBullishQualified && firstBullOrbBreakIdx !== -1 && rsi >= 60 && close > vwap && close >= ema9 && effectivePctChange >= 1.2 && breakPctAbove >= 1.2 && computedVolRatio >= 1.15;
      const isEarlyIgnition = isBullishQualified && hasBreakout && breakMinutesFromOpen >= 15 && breakMinutesFromOpen <= 30 && orbHeightPct <= 2.0 && (breakPctAbove >= 0.3 || computedVolRatio >= 1.1);
      const isConfirmedSignal = (isBullishQualified || isBearishQualified) && (isHighQualityBullish || isHighQualityBearish || hasBreakAndContinue || hasOrbLowBounce || hasBounceGreat) && (isBullishQualified ? (rsi >= 55 && close > vwap) : (rsi <= 45 && close < vwap));
      const hasBounceAndOneDirection = hasOrbLowBounce && hasBounceGreat;
      const hasOrbRocketBounce = hasOrbLowBounce && isSuperBreakBullish;

      let hasFailedStock = false;
      let failedFilterType = 'ORB Breakout Setup';
      let failureReason = '';
      let failureTime = orbBreakTime;
      let failedConditionsList: string[] = [];

      if (hasValidOrb) {
        if (hqSignalStatus === 'FAILED BREAKOUT' || hasFailedRetest) {
          hasFailedStock = true;
          failedFilterType = breakoutDirection === 'BULL' ? 'ORB Bullish Breakout' : 'ORB Bearish Breakdown';
          failureReason = failReason || 'Price closed back inside the ORB range (Failed Breakout / Fakeout)';
          failureTime = failTime !== '-' ? failTime : (hqTimestamp !== '-' ? hqTimestamp : orbBreakTime);
          failedConditionsList = [failureReason];
        } else if ((hasBreakout || hqSignalStatus === 'BREAKOUT DETECTED') && hqFailedConditions && hqFailedConditions.length > 0) {
          hasFailedStock = true;
          failedFilterType = isHighQualityBullish || isHighQualityBearish ? 'High Quality Breakout' : 'ORB Breakout Setup';
          failureReason = hqFailedConditions[0];
          failureTime = hqTimestamp !== '-' ? hqTimestamp : orbBreakTime;
          failedConditionsList = hqFailedConditions;
        }
      }

      // --- BULLISH PDH FILTER (Real Previous Day High via previousDayHigh / priorRsiTail) ---
      const hasOpening15mCandle = Boolean(hasValidOrb && timeline.length >= 1);
      const firstC = timeline[0] || { open, high, low, close };
      const fOpen = firstC.open ?? open;
      const fClose = firstC.close ?? close;
      const fHigh = firstC.high ?? Math.max(fOpen, fClose);
      const fLow = firstC.low ?? Math.min(fOpen, fClose);

      const gapPct = prevDayHigh > 0 ? ((fOpen - prevDayHigh) / prevDayHigh) * 100 : 99;
      const isGapValid = prevDayHigh > 0 && gapPct >= -0.20 && gapPct <= 2.0;
      const isR1Closed = prevDayHigh > 0 && fClose >= prevDayHigh * 0.995;
      const upperW = fHigh - Math.max(fOpen, fClose);
      const cRange = Math.max(0.01, fHigh - fLow);
      const noRej = upperW <= cRange * 0.50;
      const isRsiOk = rsi >= 55 && rsi <= 85;
      const isVolOk = computedVolRatio >= 1.1;
      const isVwapOk = fClose >= vwap * 0.998;

      const hasBullishPdhFilter = hasValidOrb && hasOpening15mCandle && isGapValid && isR1Closed && noRej && isRsiOk && isVolOk && isVwapOk && effectivePctChange >= 0;

      // 📉 RSI LOW FILTER (RSI < 30 AND Stochastic %K < 19)
      const rsiLowCheck = hasValidOrb ? isRsiLowQualifying(stock) : { isMatch: false, rsiVal: null, stochK: null };
      const hasRsiLow = rsiLowCheck.isMatch;
      const rsiLowValue = rsiLowCheck.rsiVal ?? Math.round(rsi * 10) / 10;
      const rsiLowStochK = rsiLowCheck.stochK ?? 0;

      // 🔥 OPEN LOW RSI BREAK (Open = Low, 1st candle bullish >= 65% body & close near high, RSI 65-75)
      const openLowTol = Math.max(0.05, open * 0.0005);
      const isOpenLowMatch = Boolean(
        hasValidOrb && (
          (stock.isOpenEqualLow && low >= open - openLowTol) ||
          (open > 0 && low > 0 && Math.abs(open - low) <= openLowTol) ||
          (stock.first15mOpen && stock.first15mLow && low >= open - openLowTol && Math.abs(stock.first15mOpen - stock.first15mLow) <= Math.max(0.05, stock.first15mOpen * 0.0005))
        )
      );
      const latestTimelinePt = timeline.length > 0 ? timeline[timeline.length - 1] : null;
      const effectiveRsiForOpenLow = stock.rsi !== undefined && stock.rsi !== null ? stock.rsi : (latestTimelinePt?.rsi ?? rsi);
      const isRsi65To75 = effectiveRsiForOpenLow >= 65 && effectiveRsiForOpenLow <= 75;

      const firstCForOpenLow = timeline.length > 0 ? timeline[0] : null;
      const fcOpen = firstCForOpenLow?.open ?? stock.first15mOpen ?? open;
      const fcHigh = firstCForOpenLow?.high ?? stock.first15mHigh ?? high;
      const fcLow = firstCForOpenLow?.low ?? stock.first15mLow ?? low;
      const fcClose = firstCForOpenLow?.close ?? stock.first15mClose ?? close;

      const fcRange = fcHigh - fcLow;
      const fcBody = fcClose - fcOpen;
      const fcIsBullish = fcClose > fcOpen;
      const fcBodyPct = fcRange > 0 ? (fcBody / fcRange) * 100 : 0;
      const fcUpperWickPct = fcRange > 0 ? ((fcHigh - fcClose) / fcRange) * 100 : 100;
      const fcHas65PctBody = fcRange > 0 && fcBodyPct >= 65;
      const fcCloseToUpperWick = fcRange > 0 && fcUpperWickPct <= 20;

      const hasOpenLowRsiBreak = Boolean(isOpenLowMatch && fcIsBullish && fcHas65PctBody && fcCloseToUpperWick && isRsi65To75);
      const openLowRsiBreakTime = hasOpenLowRsiBreak ? '9:30 AM' : '-';
      const openLowRsiBreakBodyPct = Math.round(fcBodyPct * 10) / 10;
      const openLowRsiBreakUpperWickPct = Math.round(fcUpperWickPct * 10) / 10;
      const openLowRsiBreakRsi = Math.round(effectiveRsiForOpenLow * 10) / 10;

      const redBarTheory = evaluateRedBarTheory(stock);

      return {
        ...stock,
        volumeRatio: computedVolRatio,
        hasBullishPdhFilter,
        hasRsiLow,
        rsiLowValue,
        rsiLowStochK,
        hasOpenLowRsiBreak,
        openLowRsiBreakTime: capTimeAtCurrentClock(openLowRsiBreakTime, sessionDateStr),
        openLowRsiBreakBodyPct,
        openLowRsiBreakUpperWickPct,
        openLowRsiBreakRsi,
        redBarTheory: {
          ...redBarTheory,
          breakTime: capTimeAtCurrentClock(redBarTheory.breakTime, sessionDateStr),
          entrySignalTime: capTimeAtCurrentClock(redBarTheory.entrySignalTime, sessionDateStr),
          orbRedCandleTime: capTimeAtCurrentClock(redBarTheory.orbRedCandleTime, sessionDateStr),
        },
        orbHigh: Math.round(orbHigh * 100) / 100,
        orbLow: Math.round(orbLow * 100) / 100,
        orbHeightPct: Math.round(orbHeightPct * 100) / 100,
        isBullishQualified,
        isBearishQualified,
        isSuperBreakBullish,
        isSuperBreakBearish,
        isFullyBullish,
        isEarlyIgnition,
        isConfirmedSignal,
        breakPctAbove: Math.round(breakPctAbove * 100) / 100,
        breakPctBelow: Math.round(breakPctBelow * 100) / 100,
        orbBreakTime: capTimeAtCurrentClock(orbBreakTime, sessionDateStr),
        superBreakTime: capTimeAtCurrentClock(superBreakTime || '-', sessionDateStr),
        breakPctAtOrbBreak: Math.round(breakPctAtOrbBreak * 100) / 100,
        breakVsHeightPct: Math.round(breakVsHeightPct * 100) / 100,
        breakTimeAtBreak: capTimeAtCurrentClock(breakTimeAtBreak, sessionDateStr),
        breakMinutesFromOpen,
        hasBreakout,
        durationDisplay,
        lotSize,
        rsi: Math.round(rsi * 10) / 10,
        vwap: Math.round(vwap * 100) / 100,
        ema9: Math.round(ema9 * 100) / 100,
        maintainingEma9,
        maintainingVwap,
        isHighQualityBullish,
        isHighQualityBearish,
        hqSignalStatus,
        hqScore,
        hqBreakDistancePct,
        hqBreakDistanceAtr,
        hqCandleBodyPct,
        hqUpperWickPct,
        hqLowerWickPct,
        hqRelativeVolume,
        hqVwapStatus,
        hqNearestSr,
        hqProposedEntry,
        hqStopLoss,
        hqTarget,
        hqRewardRiskRatio,
        hqFailedConditions,
        hqTimestamp: capTimeAtCurrentClock(hqTimestamp, sessionDateStr),
        hqBreakoutTime: capTimeAtCurrentClock(hqBreakoutTime, sessionDateStr),
        hqEntryTime: capTimeAtCurrentClock(hqEntryTime, sessionDateStr),
        hasRetestedAndBounced,
        retestTime: capTimeAtCurrentClock(retestTime, sessionDateStr),
        bounceTime: capTimeAtCurrentClock(bounceTime, sessionDateStr),
        hasImmediateBounce,
        immediateRetestTime: capTimeAtCurrentClock(immediateRetestTime, sessionDateStr),
        immediateBounceTime: capTimeAtCurrentClock(immediateBounceTime, sessionDateStr),
        hasFailedRetest,
        failTime: capTimeAtCurrentClock(failTime, sessionDateStr),
        failReason,
        hasOrbLowBounce,
        orbLowBounceTime: capTimeAtCurrentClock(orbLowBounceTime, sessionDateStr),
        orbLowBounceCrossedRetest,
        orbLowRetestTime: capTimeAtCurrentClock(orbLowRetestTime, sessionDateStr),
        orbLowRetestLevel,
        orbLowBounceClose,
        orbLowBounceVolRatio,
        orbLowRetestCandlesCount,
        orbLowRetestTravelPct,
        orbLowRetestWickTravelPct,
        orbLowTriggerReason,
        hasBounceAndOneDirection,
        orbBounceType,
        rallyExpansionPct,
        bouncePowerScore,
        hasBounceCandleStrength,
        bounceCandleTime: capTimeAtCurrentClock(bounceCandleTime, sessionDateStr),
        bounceCandleScore,
        bounceCandleDetails,
        hasOrbZeroReversal,
        zeroReversalTime: capTimeAtCurrentClock(zeroReversalTime, sessionDateStr),
        hasBounceGreat,
        bounceGreatTime: capTimeAtCurrentClock(bounceGreatTime, sessionDateStr),
        hasLightningScalp,
        hasNoRetest,
        noRetestTime: capTimeAtCurrentClock(noRetestTime, sessionDateStr),
        hasBreakAndContinue,
        breakAndContinueTime: capTimeAtCurrentClock(breakAndContinueTime, sessionDateStr),
        hasOrbWithVolume,
        orbWithVolumeTime: capTimeAtCurrentClock(orbWithVolumeTime, sessionDateStr),
        hasLowestVolumeConcept,
        hasLowestVolumeBullish,
        hasLowestVolumeBearish,
        lowestVolumeTime: capTimeAtCurrentClock(lowestVolumeTime, sessionDateStr),
        hasBounceAfterDip,
        bounceAfterDipTime: capTimeAtCurrentClock(bounceAfterDipTime, sessionDateStr),
        hasBounceAfterDown,
        bounceAfterDownTime: capTimeAtCurrentClock(bounceAfterDownTime, sessionDateStr),
        hasBounceLowerBb,
        bounceLowerBbTime: capTimeAtCurrentClock(bounceLowerBbTime, sessionDateStr),
        hasOrbBreakNoReversal,
        orbBreakNoReversalTime: capTimeAtCurrentClock(orbBreakNoReversalTime, sessionDateStr),
        hasLowerBbOrbBreak,
        lowerBbOrbBreakTime: capTimeAtCurrentClock(lowerBbOrbBreakTime, sessionDateStr),
        lowerBbOpeningRsi,
        lowerBbOpeningOpen,
        lowerBbOpeningHigh,
        lowerBbOpeningLow,
        lowerBbOpeningClose,
        lowerBbR1Level,
        lowerBbR1Status,
        hasPriorityBbBreak,
        priorityBbBreakTime: capTimeAtCurrentClock(priorityBbBreakTime, sessionDateStr),
        hasTinyWick,
        tinyWickTime: capTimeAtCurrentClock(tinyWickTime, sessionDateStr),
        tinyWickRsi,
        isExtremeBullishOrbRocket,
        isExtremeBearishOrbRocket,
        hasStrongBullishBounce,
        hasStrongBearishBounce,
        strongBounceScore,
        strongBounceVolume: bounceCandleVolForSignal,
        strongBounceClassification,
        strongBounceTime: capTimeAtCurrentClock(strongBounceTime, sessionDateStr),
        strongBounceDetails,
        hasSuperOrbLowBreak,
        superOrbLowBreakTime: capTimeAtCurrentClock(superOrbLowBreakTime, sessionDateStr),
        superOrbLowRsi,
        superOrbLowS1Level,
        superOrbLowS1Status,
        superOrbLowAboveS1Pct,
        superOrbLowSupertrendLine,
        superOrbLowBbLower,
        superOrbLowOpeningOpen,
        superOrbLowOpeningHigh,
        superOrbLowOpeningLow,
        superOrbLowOpeningClose,
        hasGapUpOrb,
        gapUpOrbTime: capTimeAtCurrentClock(gapUpOrbTime, sessionDateStr),
        hasNiftyOrbBreak,
        niftyOrbDirection,
        niftyOrbBreakTime: capTimeAtCurrentClock(niftyOrbBreakTime, sessionDateStr),
        extremeOrbRocketStatus,
        extremeOrbRocketDetails,
        hasFailedStock,
        failedFilterType,
        failureReason,
        failureTime: capTimeAtCurrentClock(failureTime, sessionDateStr),
        failedConditionsList,
        subFiltersList: [
          { name: 'ORB Breakout Qualified', passed: isBullishQualified || isBearishQualified },
          { name: 'Super Break (50%+)', passed: isSuperBreakBullish || isSuperBreakBearish },
          { name: 'High Quality Breakout', passed: isHighQualityBullish || isHighQualityBearish },
          { name: 'ORB Low Support Bounce', passed: hasOrbLowBounce },
          { name: 'Bounce Candle Strength', passed: hasBounceCandleStrength },
          { name: 'Zero Reversal', passed: hasOrbZeroReversal },
          { name: 'Lightning Scalp', passed: hasLightningScalp },
          { name: 'Pure Rocket (No Retest)', passed: hasNoRetest },
          { name: 'Break & Continue', passed: hasBreakAndContinue },
          { name: 'Lower BB Level Bounce', passed: hasBounceLowerBb },
          { name: 'Tiny Wick Pattern', passed: hasTinyWick },
          { name: 'Gap Up ORB (10:15 AM)', passed: hasGapUpOrb },
          { name: 'Strong Bullish Bounce', passed: hasStrongBullishBounce },
          { name: 'Strong Bearish Bounce', passed: hasStrongBearishBounce },
          { name: 'SUPER ORB Low Break', passed: hasSuperOrbLowBreak },
          ...(isNifty50Symbol(stock.symbol) ? [{ name: 'Nifty ORB Break', passed: hasNiftyOrbBreak }] : []),
          { name: 'ORB Rocket Bounce', passed: hasOrbRocketBounce },
          { name: 'RSI Low (RSI < 30 & Stoch < 19)', passed: hasRsiLow },
          { name: 'OPEN LOW RSI BREAK', passed: hasOpenLowRsiBreak },
          { name: 'Red Bar Theory', passed: redBarTheory.hasRedBarSetup },
        ],
        hasRecentDiscovery,
        discoveryLabel,
        discoveryTime: capTimeAtCurrentClock(discoveryTime, sessionDateStr),
      };
    });
  }, [stocks, followedSymbols, followBaselines, lastFetchTime]);

  // Auto-fetch for followed stocks every 2 minutes (120,000 ms) from Dhan API
  useEffect(() => {
    if (!onFetchSingleStock || followedSymbols.length === 0) return;

    const intervalId = setInterval(() => {
      followedSymbols.forEach(sym => {
        const found = stocks.find(s => s.symbol.toUpperCase() === sym.toUpperCase());
        if (found && onFetchSingleStock) {
          onFetchSingleStock(found);
        }
      });
    }, 120000);

    return () => clearInterval(intervalId);
  }, [followedSymbols, stocks, onFetchSingleStock]);

  const filteredStocks = useMemo(() => {
    return processedOrbStocks.filter((s) => {
      if (activeTab === 'bullish' && !s.isBullishQualified) return false;
      if (activeTab === 'bearish' && !s.isBearishQualified) return false;
      if (activeTab === 'super_break_bull' && !s.isSuperBreakBullish) return false;
      if (activeTab === 'super_break_bear' && !s.isSuperBreakBearish) return false;
      if (activeTab === 'bullish_pdh_filter' && !s.hasBullishPdhFilter) return false;
      if (activeTab === 'rsi_low' && !s.hasRsiLow) return false;
      if (activeTab === 'open_low_rsi_break' && !s.hasOpenLowRsiBreak) return false;
      if (activeTab === 'fully_bullish' && !s.isFullyBullish) return false;
      if (activeTab === 'hq_breakout' && !s.isHighQualityBullish && !s.isHighQualityBearish && s.hqSignalStatus !== 'BREAKOUT DETECTED' && s.hqSignalStatus !== 'FAILED BREAKOUT') return false;

      if (activeTab === 'failed_retest' && !s.hasFailedRetest) return false;
      if (activeTab === 'retested_bounced' && !s.hasRetestedAndBounced) return false;
      if (activeTab === 'immediate_bounce' && !s.hasImmediateBounce) return false;
      if (activeTab === 'orb_low_bounce' && !s.hasOrbLowBounce) return false;
      if (activeTab === 'bounce_candle_strength' && !s.hasBounceCandleStrength) return false;
      if (activeTab === 'orb_zero_reversal') {
        if (!s.hasOrbZeroReversal) return false;
        if (zeroReversalSubFilter === 'MAINTAINING_9_EMA' && !s.maintainingEma9) return false;
        if (zeroReversalSubFilter === 'MAINTAINING_VWAP' && !s.maintainingVwap) return false;
        if (zeroReversalSubFilter === 'MAINTAINING_BOTH' && (!s.maintainingEma9 || !s.maintainingVwap)) return false;
      }
      if (activeTab === 'bounce_great' && !s.hasBounceGreat) return false;
      if (activeTab === 'lightning_scalp' && !s.hasLightningScalp) return false;
      if (activeTab === 'no_retest' && !s.hasNoRetest) return false;
      if (activeTab === 'break_and_continue' && !s.hasBreakAndContinue) return false;
      if (activeTab === 'orb_with_volume' && !s.hasOrbWithVolume) return false;
      if (activeTab === 'lowest_volume_concept' && !s.hasLowestVolumeConcept) return false;
      if (activeTab === 'bounce_and_one_direction' && !s.hasBounceAndOneDirection) return false;
      if (activeTab === 'failed_stocks') {
        if (!s.hasFailedStock) return false;
        if (failedSubFilter !== 'ALL') {
          const matchesSub = s.subFiltersList?.some((sf: any) => sf.name === failedSubFilter && !sf.passed);
          if (!matchesSub) return false;
        }
      }
      if (activeTab === 'bounce_after_dip') {
        if (!s.hasBounceAfterDip) return false;
        if (bounceAfterDipSubFilter !== 'ALL') {
          if (s.bounceAfterDipTime !== bounceAfterDipSubFilter) return false;
        }
      }
      if (activeTab === 'bounce_after_down' && !s.hasBounceAfterDown) return false;
      if (activeTab === 'bounce_lower_bb' && !s.hasBounceLowerBb) return false;
      if (activeTab === 'orb_break_no_reversal' && !s.hasOrbBreakNoReversal) return false;
      if (activeTab === 'lower_bb_orb_break') {
        if (!s.hasLowerBbOrbBreak) return false;
        const parseMins = (timeStr?: string): number => {
          if (!timeStr || timeStr === '-') return 0;
          const match = String(timeStr).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
          if (!match) return 0;
          let h = parseInt(match[1], 10);
          const min = parseInt(match[2], 10);
          if (isNaN(h) || isNaN(min)) return 0;
          const ampm = (match[3] || '').toUpperCase();
          if (ampm === 'PM' && h < 12) h += 12;
          if (ampm === 'AM' && h === 12) h = 0;
          return h * 60 + min;
        };
        if (parseMins(s.lowerBbOrbBreakTime) > 630) return false;
      }
      if (activeTab === 'priority_bb_break' && !s.hasPriorityBbBreak) return false;
      if (activeTab === 'tiny_wick' && !s.hasTinyWick) return false;
      if (activeTab === 'gap_up_orb' && !s.hasGapUpOrb) return false;
      if (activeTab === 'strong_bullish_bounce' && !s.hasStrongBullishBounce) return false;
      if (activeTab === 'strong_bearish_bounce' && !s.hasStrongBearishBounce) return false;
      if (activeTab === 'super_orb_low_break' && !s.hasSuperOrbLowBreak) return false;
      if (activeTab === 'nifty_orb_break' && (!s.hasNiftyOrbBreak || !isNifty50Symbol(s.symbol))) return false;
      if (activeTab === 'orb_rocket_bounce' && !s.hasOrbRocketBounce) return false;
      if (activeTab === 'extreme_orb_rocket' && (!s.extremeOrbRocketStatus || s.extremeOrbRocketStatus === 'NO TRADE')) return false;
      if (activeTab === 'red_bar_theory') {
        if (!s.redBarTheory?.hasRedBarSetup) return false;
        if (redBarSubFilter === 'LIQUIDITY_SWEEP' && !s.redBarTheory?.hasLiquiditySweep) return false;
      }
      if (activeTab === 'recent_discovery') {
        if (!s.hasRecentDiscovery) return false;
        if (recentSubFilter === 'SUPER_BREAK' && !s.isSuperBreakBullish && !s.isSuperBreakBearish) return false;
        if (recentSubFilter === 'SUPPORT_BOUNCE' && !s.hasOrbLowBounce) return false;
        if (recentSubFilter === 'LIGHTNING_SCALP' && !s.hasLightningScalp) return false;
        if (recentSubFilter === 'NO_RETEST' && !s.hasNoRetest) return false;
        if (recentSubFilter === 'ZERO_REVERSAL' && !s.hasOrbZeroReversal) return false;
        if (recentSubFilter === 'BOUNCE_CANDLE' && !s.hasBounceCandleStrength) return false;
        if (recentSubFilter === 'IMMEDIATE_BOUNCE' && !s.hasImmediateBounce) return false;
        if (recentSubFilter === 'BOUNCE_GREAT' && !s.hasBounceGreat) return false;
      }

      if (activeTimingFilter?.active && activeTimingFilter.qualifyingSymbols && activeTimingFilter.qualifyingSymbols.length > 0) {
        if (!activeTimingFilter.qualifyingSymbols.includes(s.symbol)) return false;
      }

      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchesSymbol = s.symbol.toLowerCase().includes(q);
        const matchesCompany = s.companyName.toLowerCase().includes(q);
        const matchesFailedType = s.failedFilterType?.toLowerCase().includes(q) || false;
        const matchesReason = s.failureReason?.toLowerCase().includes(q) || false;
        const matchesSubFilters = s.subFiltersList?.some((sf: any) => {
          const sfName = sf.name.toLowerCase();
          if (sfName.includes(q)) return true;
          if ((q.includes('super') || q.includes('orb break') || q.includes('super orb')) && (sfName.includes('super break') || sfName.includes('rocket bounce'))) return true;
          if (q.includes('support') && sfName.includes('support bounce')) return true;
          if (q.includes('retest') && sfName.includes('rocket')) return true;
          return false;
        }) || false;
        const matchesConditions = s.failedConditionsList?.some((c: string) => c.toLowerCase().includes(q)) || false;

        return matchesSymbol || matchesCompany || matchesFailedType || matchesReason || matchesSubFilters || matchesConditions;
      }
      return true;
    }).sort((a, b) => {
      if (activeTab === 'lower_bb_orb_break') {
        const parseBreakMins = (timeStr?: string): number => {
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

        const timeA = parseBreakMins((a as any).lowerBbOrbBreakTime);
        const timeB = parseBreakMins((b as any).lowerBbOrbBreakTime);
        if (timeA !== timeB) {
          return timeA - timeB; // Earliest breakout time first (9:30 AM -> 3:00 PM)
        }
        return (b.volumeRatio || 1) - (a.volumeRatio || 1);
      }

      if (activeTab === 'super_orb_low_break') {
        const rsiDiff = (a.superOrbLowRsi ?? 99) - (b.superOrbLowRsi ?? 99);
        if (Math.abs(rsiDiff) > 0.1) return rsiDiff;
        return (b.volumeRatio || 1) - (a.volumeRatio || 1);
      }

      if (activeTab === 'open_low_rsi_break') {
        const bodyDiff = (b.openLowRsiBreakBodyPct ?? 0) - (a.openLowRsiBreakBodyPct ?? 0);
        if (Math.abs(bodyDiff) > 0.5) return bodyDiff;
        const wickDiff = (a.openLowRsiBreakUpperWickPct ?? 99) - (b.openLowRsiBreakUpperWickPct ?? 99);
        if (Math.abs(wickDiff) > 0.5) return wickDiff;
        return (b.openLowRsiBreakRsi ?? b.rsi ?? 0) - (a.openLowRsiBreakRsi ?? a.rsi ?? 0);
      }

      if (activeTab === 'rsi_low') {
        const scoreA = (a.rsiLowValue ?? 99) + (a.rsiLowStochK ?? 99);
        const scoreB = (b.rsiLowValue ?? 99) + (b.rsiLowStochK ?? 99);
        if (Math.abs(scoreA - scoreB) > 0.01) {
          return scoreA - scoreB;
        }
        return (a.rsiLowValue ?? 99) - (b.rsiLowValue ?? 99);
      }

      if (activeTab === 'bullish_pdh_filter') {
        const volA = (a.volumeRatio || 1.0);
        const volB = (b.volumeRatio || 1.0);
        const aTop = volA >= 1.5 ? 1 : 0;
        const bTop = volB >= 1.5 ? 1 : 0;
        if (aTop !== bTop) {
          return bTop - aTop;
        }
        return volB - volA;
      }

      if (activeTab === 'recent_discovery') {
        const timeA = parseTimeToMinutes(a.discoveryTime);
        const timeB = parseTimeToMinutes(b.discoveryTime);
        if (timeA !== timeB) {
          return timeB - timeA; // Latest time first; un-timed (-1) pushed to end
        }
      }

      if (activeTab === 'orb_low_bounce') {
        const priA = a.orbLowBounceCrossedRetest ? 1 : 0;
        const priB = b.orbLowBounceCrossedRetest ? 1 : 0;
        if (priA !== priB) {
          return priB - priA;
        }
      }

      const isBearA = !determineIsBullForTab(activeTab, a);
      const isBearB = !determineIsBullForTab(activeTab, b);
      const valA = isBearA ? a.breakPctBelow : a.breakPctAbove;
      const valB = isBearB ? b.breakPctBelow : b.breakPctAbove;

      if (sortBy === 'BREAK_PCT') {
        if (Math.abs(valB - valA) > 0.0001) {
          return valB - valA;
        }
        return a.breakMinutesFromOpen - b.breakMinutesFromOpen;
      }
      if (sortBy === 'LOWER_BREAK_PCT') {
        const heightA = a.breakVsHeightPct || 0;
        const heightB = b.breakVsHeightPct || 0;
        if (Math.abs(heightA - heightB) > 0.0001) {
          return heightA - heightB; // Lowest to highest break % in height
        }
        return a.breakMinutesFromOpen - b.breakMinutesFromOpen;
      }
      if (sortBy === 'JUST_HIT') {
        const minsA = a.hasBreakout ? a.breakMinutesFromOpen : -1;
        const minsB = b.hasBreakout ? b.breakMinutesFromOpen : -1;
        if (minsA !== minsB) {
          return minsB - minsA; // Most recently broken (latest minute) first
        }
        return valB - valA;
      }
      if (sortBy === 'HEIGHT_PCT') {
        return b.orbHeightPct - a.orbHeightPct;
      }
      return a.symbol.localeCompare(b.symbol);
    });
  }, [processedOrbStocks, activeTab, searchTerm, sortBy, activeTimingFilter, recentSubFilter, zeroReversalSubFilter, failedSubFilter]);

  const bullishCount = processedOrbStocks.filter(s => s.isBullishQualified).length;
  const bearishCount = processedOrbStocks.filter(s => s.isBearishQualified).length;
  const superBreakBullCount = processedOrbStocks.filter(s => s.isSuperBreakBullish).length;
  const superBreakBearCount = processedOrbStocks.filter(s => s.isSuperBreakBearish).length;

  const failedRetestCount = processedOrbStocks.filter(s => s.hasFailedRetest).length;
  const orbLowBounceCount = processedOrbStocks.filter(s => s.hasOrbLowBounce).length;
  const bounceCandleCount = processedOrbStocks.filter(s => s.hasBounceCandleStrength).length;
  const zeroReversalCount = processedOrbStocks.filter(s => s.hasOrbZeroReversal).length;
  const bounceGreatCount = processedOrbStocks.filter(s => s.hasBounceGreat).length;
  const lightningScalpCount = processedOrbStocks.filter(s => s.hasLightningScalp).length;
  const noRetestCount = processedOrbStocks.filter(s => s.hasNoRetest).length;
  const breakAndContinueCount = processedOrbStocks.filter(s => s.hasBreakAndContinue).length;
  const orbWithVolumeCount = processedOrbStocks.filter(s => s.hasOrbWithVolume).length;
  const lowestVolumeCount = processedOrbStocks.filter(s => s.hasLowestVolumeConcept).length;
  const bounceAndOneDirectionCount = processedOrbStocks.filter(s => s.hasBounceAndOneDirection).length;
  const failedStocksCount = processedOrbStocks.filter(s => s.hasFailedStock).length;
  const bounceAfterDipCount = processedOrbStocks.filter(s => s.hasBounceAfterDip).length;
  const bounceAfterDownCount = processedOrbStocks.filter(s => s.hasBounceAfterDown).length;
  const bounceLowerBbCount = processedOrbStocks.filter(s => s.hasBounceLowerBb).length;
  const orbBreakNoReversalCount = processedOrbStocks.filter(s => s.hasOrbBreakNoReversal).length;
  const lowerBbOrbBreakCount = processedOrbStocks.filter(s => s.hasLowerBbOrbBreak).length;
  const tinyWickCount = processedOrbStocks.filter(s => s.hasTinyWick).length;
  const gapUpOrbCount = processedOrbStocks.filter(s => s.hasGapUpOrb).length;
  const priorityBbBreakCount = processedOrbStocks.filter(s => s.hasPriorityBbBreak).length;
  const orbRocketBounceCount = processedOrbStocks.filter(s => s.hasOrbRocketBounce).length;
  const strongBullishBounceCount = processedOrbStocks.filter(s => s.hasStrongBullishBounce).length;
  const strongBearishBounceCount = processedOrbStocks.filter(s => s.hasStrongBearishBounce).length;
  const superOrbLowBreakCount = processedOrbStocks.filter(s => s.hasSuperOrbLowBreak).length;
  const niftyOrbBreakCount = processedOrbStocks.filter(s => s.hasNiftyOrbBreak && isNifty50Symbol(s.symbol)).length;
  const extremeOrbRocketCount = processedOrbStocks.filter(s => s?.extremeOrbRocketStatus && s.extremeOrbRocketStatus !== 'NO TRADE').length;
  const recentDiscoveryCount = processedOrbStocks.filter(s => s.hasRecentDiscovery).length;
  const bullishPdhFilterCount = processedOrbStocks.filter(s => s.hasBullishPdhFilter).length;
  const rsiLowCount = processedOrbStocks.filter(s => s.hasRsiLow).length;
  const openLowRsiBreakCount = processedOrbStocks.filter(s => s.hasOpenLowRsiBreak).length;
  const redBarTheoryCount = processedOrbStocks.filter(s => s.redBarTheory?.hasRedBarSetup).length;
  const orbValidatedCount = processedOrbStocks.filter(
    (s) => Boolean(s.isFetched && s.orbHigh > 0 && s.orbLow > 0 && (s.rsiTimeline?.length || 0) >= 1)
  ).length;
  const postFirstCandleReadyCount = processedOrbStocks.filter(
    (s) => Boolean(s.isFetched && s.orbHigh > 0 && s.orbLow > 0 && (s.rsiTimeline?.length || 0) >= 2)
  ).length;

  return (
    <div className="space-y-6 animate-fade-in pb-20 relative">
      <SectorDominanceBadgesBar 
        stocks={stocks} 
        onSelectStock={(stk) => onSelectStockDetail(stk)} 
        title="🏢 ORB Scanner Sector Dominance & Stock Badges"
      />

      {/* 3.0% BUY ALERT POPUNDER MODAL (ONLY FOR FOLLOWED STOCKS) */}
      {alertStock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in">
          <div className="bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 border-2 border-amber-400 rounded-3xl p-8 max-w-md w-full shadow-2xl text-white text-center space-y-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-40 h-40 bg-amber-500/20 rounded-full blur-2xl pointer-events-none"></div>
            
            <div className="w-16 h-16 bg-amber-500/20 border-2 border-amber-400 rounded-2xl flex items-center justify-center mx-auto animate-bounce">
              <Bell className="w-8 h-8 text-amber-300" />
            </div>

            <div className="space-y-2">
              <span className="bg-amber-400 text-slate-950 text-xs px-3 py-1 rounded-full font-black uppercase tracking-wider">
                🚨 {alertStock.reason === 'FOLLOW_INCREASE_20' ? 'Followed Stock Increased 20%+ Since Follow' : `Followed Stock 3.0% ${alertStock.type === 'BULLISH' ? 'Breakout' : 'Breakdown'} Alert`}
              </span>
              <h3 className="text-3xl font-black font-mono tracking-tight text-white">
                {alertStock.symbol}
              </h3>
              <p className="text-sm text-slate-300">
                {alertStock.reason === 'FOLLOW_INCREASE_20' ? (
                  <>Your followed stock increased over <strong className="text-amber-300 font-mono text-base">20%</strong> from follow time! Current: <strong className="text-emerald-400 font-mono">{alertStock.breakPct >= 0 ? '+' : ''}{alertStock.breakPct.toFixed(2)}%</strong> (Baseline: {alertStock.baselinePct?.toFixed(2)}%)</>
                ) : (
                  <>Your followed stock crossed <strong className="text-amber-300 font-mono text-base">{alertStock.breakPct >= 0 ? '+' : ''}{alertStock.breakPct.toFixed(2)}%</strong> {alertStock.type === 'BULLISH' ? 'breakout' : 'breakdown'} threshold (&gt;= 3.0%)!</>
                )}
              </p>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 grid grid-cols-2 gap-3 text-left font-mono text-xs">
              <div>
                <span className="text-slate-400 block text-[10px]">Action Signal</span>
                <strong className="text-emerald-400 text-sm font-black">STRONG BUY</strong>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Follow Status</span>
                <strong className="text-cyan-300 text-sm font-black">ACTIVE FOLLOW</strong>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setAlertStock(null)}
                className="flex-1 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-slate-950 font-black py-3 px-6 rounded-xl shadow-lg transition-all cursor-pointer text-sm"
              >
                Acknowledge &amp; Trade
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Timing Filter Banner */}
      {activeTimingFilter?.active && (
        <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 rounded-2xl p-4 text-white shadow-lg flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Clock className="w-5 h-5 text-yellow-300 animate-spin" />
            <div>
              <div className="text-xs font-black uppercase tracking-wider">⏱️ Precision Timing Filter Active</div>
              <div className="text-xs text-indigo-100">Showing qualifying stocks for {activeTimingFilter.date} @ {activeTimingFilter.timeSlot}</div>
            </div>
          </div>
          {onClearTimingFilter && (
            <button
              onClick={onClearTimingFilter}
              className="bg-white/20 hover:bg-white/30 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear Filter</span>
            </button>
          )}
        </div>
      )}

      {/* Header Banner + Dhan API & OHLC Connection Status */}
      <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl border border-indigo-500/30 relative overflow-hidden space-y-4">
        <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center space-x-2.5 mb-2">
              <div className="p-2.5 bg-indigo-600/30 rounded-xl border border-indigo-400/40">
                <Target className="w-6 h-6 text-indigo-400 animate-pulse" />
              </div>
              <h1 className="text-2xl font-black tracking-tight">
                ORB Bullish &amp; Bearish Conviction Hub (15m Dhan OHLC Engine)
              </h1>
            </div>
            <p className="text-slate-300 text-sm max-w-3xl leading-relaxed">
              Every ORB break triggers strictly after the first 15m candle (9:15–9:30 AM) when a subsequent 15m candle breaks and closes above ORB High or below ORB Low, with signal timings strictly on 15-minute intervals.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="bg-amber-950/80 border border-amber-500/40 px-4 py-3 rounded-xl flex items-center space-x-3">
              <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
              <div>
                <div className="text-[10px] uppercase font-bold text-amber-400 tracking-wider">Followed Stocks</div>
                <div className="text-lg font-black text-white">{followedSymbols.length} Active</div>
              </div>
            </div>
          </div>
        </div>

        {/* Dhan API & Live OHLC Accuracy Telemetry Strip */}
        <div className={`relative z-10 rounded-xl border p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs ${
          !dhanConfigured || (dhanConnectionStatus?.checked && !dhanConnectionStatus.connected)
            ? 'bg-rose-950/70 border-rose-500/50 text-rose-100'
            : dhanConnectionStatus?.connected
            ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-100'
            : 'bg-slate-900/80 border-slate-700 text-slate-200'
        }`}>
          <div className="flex items-start sm:items-center gap-2.5">
            {dhanConnectionStatus?.connected ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div className="space-y-0.5">
              <div className="font-bold flex flex-wrap items-center gap-2">
                <span>
                  {!dhanConfigured
                    ? 'Dhan API Not Configured'
                    : dhanConnectionStatus?.checking
                    ? 'Checking Dhan API & OHLC Feed...'
                    : dhanConnectionStatus?.connected
                    ? 'Dhan HQ API Connected & 15m OHLC Feed Verified'
                    : dhanConnectionStatus?.checked
                    ? `Dhan API Auth / Feed Error${dhanConnectionStatus.errorCode ? ` (${dhanConnectionStatus.errorCode})` : ''}`
                    : 'Dhan API Connection Pending Check'}
                </span>
                <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-950/70 border border-slate-700 text-cyan-300">
                  Valid ORB OHLC: {orbValidatedCount}/{stocks.length} ({postFirstCandleReadyCount} post-9:30 ready)
                </span>
              </div>
              <div className="text-[11px] opacity-90">
                {dhanConnectionStatus?.connected && dhanConnectionStatus.sampleOhlc
                  ? `Probe ${dhanConnectionStatus.sampleOhlc.symbol || 'HDFCBANK'} Live LTP: ₹${dhanConnectionStatus.sampleOhlc.ltp ?? dhanConnectionStatus.sampleOhlc.lastPrice ?? '-'} | NIFTY: ₹${dhanConnectionStatus.sampleOhlc.niftyLtp || '-'} | Tested @ ${dhanConnectionStatus.checkedAt || lastFetchTime}`
                  : (dhanConnectionStatus?.message || 'Paste a valid daily Dhan Access Token in Settings, then fetch 15m candles.')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {onVerifyDhanConnection && (
              <button
                type="button"
                onClick={onVerifyDhanConnection}
                disabled={Boolean(dhanConnectionStatus?.checking)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-600 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                {dhanConnectionStatus?.checking ? 'Checking...' : 'Check Dhan OHLC'}
              </button>
            )}
            {onOpenDhanSettings && (
              <button
                type="button"
                onClick={onOpenDhanSettings}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition-colors cursor-pointer"
              >
                Dhan Settings
              </button>
            )}
            {onFetchAllStocks && (
              <button
                type="button"
                onClick={onFetchAllStocks}
                disabled={isBulkLoading}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isBulkLoading ? 'Fetching 15m Candles...' : 'Fetch All 15m Candles'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Layout: Vertical Sub-Filters Sidebar on Left, Content & Grid on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Left Column: Vertical Sub-Filters Sidebar */}
        <div className="lg:col-span-1 bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl space-y-3">
          <div className="text-xs font-black text-slate-400 uppercase tracking-wider px-2 pb-1 flex items-center justify-between">
            <span>ORB Sub-Filters</span>
            <span className="text-[10px] bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full font-mono font-bold">32 Filters</span>
          </div>
          <div className="flex flex-col space-y-1.5 max-h-[720px] overflow-y-auto pr-1">
            {[
              { id: 'recent_discovery', label: `✨ Recent Discovery (${recentDiscoveryCount})`, icon: Sparkles, color: 'text-amber-300', activeClass: 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/40 border border-amber-300' },
              { id: 'red_bar_theory', label: `🕯️ Red Bar Theory (${redBarTheoryCount})`, icon: Sparkles, color: 'text-amber-300', activeClass: 'bg-amber-600 text-white font-black shadow-lg shadow-amber-600/30 border border-amber-400' },
              { id: 'nifty_orb_break', label: `🎯 Nifty ORB Break (${niftyOrbBreakCount})`, icon: Target, color: 'text-cyan-300', activeClass: 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white font-black shadow-lg shadow-cyan-500/40 border border-cyan-300' },
              { id: 'open_low_rsi_break', label: `🔥 OPEN LOW RSI BREAK (${openLowRsiBreakCount})`, icon: Flame, color: 'text-emerald-300', activeClass: 'bg-emerald-500 text-slate-950 font-black shadow-lg shadow-emerald-500/40 border border-emerald-300' },
              { id: 'rsi_low', label: `📉 RSI Low (${rsiLowCount})`, icon: TrendingDown, color: 'text-rose-300', activeClass: 'bg-rose-600 text-white font-black shadow-lg shadow-rose-600/30 border border-rose-400' },
              { id: 'bullish_pdh_filter', label: `🟢 Bullish PDH (${bullishPdhFilterCount})`, icon: Zap, color: 'text-emerald-300', activeClass: 'bg-emerald-600 text-white font-black shadow-lg shadow-emerald-600/30 border border-emerald-500' },
              { id: 'bullish', label: `🟢 Bullish (${bullishCount})`, icon: ArrowUpRight, color: 'text-emerald-300', activeClass: 'bg-emerald-600 text-white font-black shadow-lg shadow-emerald-600/30 border border-emerald-500' },
              { id: 'bearish', label: `🔴 Bearish (${bearishCount})`, icon: ArrowDownRight, color: 'text-rose-300', activeClass: 'bg-rose-600 text-white font-black shadow-lg shadow-rose-600/30 border border-rose-500' },
              { id: 'super_break_bull', label: `🚀 Super Break (50%+) (${superBreakBullCount})`, icon: Zap, color: 'text-amber-300', activeClass: 'bg-amber-600 text-white font-black shadow-lg shadow-amber-600/30 border border-amber-500' },
              { id: 'super_break_bear', label: `💥 Super Breakdown (50%+) (${superBreakBearCount})`, icon: Zap, color: 'text-orange-300', activeClass: 'bg-orange-600 text-white font-black shadow-lg shadow-orange-600/30 border border-orange-500' },
              { id: 'orb_low_bounce', label: `🛡️ ORB Low Support (${orbLowBounceCount})`, icon: ShieldCheck, color: 'text-emerald-300', activeClass: 'bg-emerald-700 text-white font-black shadow-lg shadow-emerald-700/30 border border-emerald-500' },
              { id: 'bounce_after_dip', label: `📉 Bounce after Dip (${bounceAfterDipCount})`, icon: TrendingDown, color: 'text-emerald-300', activeClass: 'bg-emerald-600 text-white font-black shadow-lg shadow-emerald-600/30 border border-emerald-500' },
              { id: 'bounce_after_down', label: `📉 Bounce after Down (${bounceAfterDownCount})`, icon: TrendingDown, color: 'text-rose-300', activeClass: 'bg-rose-600 text-white font-black shadow-lg shadow-rose-600/30 border border-rose-500' },
              { id: 'bounce_lower_bb', label: `📉 Lower BB Level (${bounceLowerBbCount})`, icon: ShieldCheck, color: 'text-cyan-300', activeClass: 'bg-cyan-600 text-white font-black shadow-lg shadow-cyan-600/30 border border-cyan-400' },
              { id: 'lower_bb_orb_break', label: `🚀 Super ORB Break (${lowerBbOrbBreakCount})`, icon: Zap, color: 'text-amber-300', activeClass: 'bg-amber-600 text-slate-950 font-black shadow-lg shadow-amber-500/40 border border-amber-300' },
              { id: 'super_orb_low_break', label: `💥 SUPER ORB Low Break (${superOrbLowBreakCount})`, icon: TrendingDown, color: 'text-rose-300', activeClass: 'bg-rose-600 text-white font-black shadow-lg shadow-rose-500/40 border border-rose-400' },
              { id: 'tiny_wick', label: `🕯️ Tiny Wick (${tinyWickCount})`, icon: Sparkles, color: 'text-amber-300', activeClass: 'bg-amber-600 text-white font-black shadow-lg shadow-amber-500/30 border border-amber-400' },
              { id: 'gap_up_orb', label: `🌅 Gap Up ORB (${gapUpOrbCount})`, icon: Sparkles, color: 'text-amber-300', activeClass: 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/40 border border-amber-300' },
              { id: 'priority_bb_break', label: `⭐ Priority BB Break (${priorityBbBreakCount})`, icon: Zap, color: 'text-amber-300', activeClass: 'bg-amber-600 text-slate-950 font-black shadow-lg shadow-amber-500/40 border border-amber-300' },
              { id: 'orb_rocket_bounce', label: `🚀 ORB Rocket Bounce (${orbRocketBounceCount})`, icon: Sparkles, color: 'text-purple-300', activeClass: 'bg-purple-600 text-white font-black shadow-lg shadow-purple-600/30 border border-purple-500' },

              { id: 'strong_bullish_bounce', label: `🟢 Strong Bullish Bounce (${strongBullishBounceCount})`, icon: TrendingUp, color: 'text-emerald-300', activeClass: 'bg-emerald-600 text-white font-black shadow-lg shadow-emerald-600/30 border border-emerald-500' },
              { id: 'strong_bearish_bounce', label: `🔴 Strong Bearish Bounce (${strongBearishBounceCount})`, icon: TrendingDown, color: 'text-rose-300', activeClass: 'bg-rose-600 text-white font-black shadow-lg shadow-rose-600/30 border border-rose-500' },
              { id: 'extreme_orb_rocket', label: `🚀 Extreme ORB Rocket (${extremeOrbRocketCount})`, icon: Zap, color: 'text-amber-300', activeClass: 'bg-gradient-to-r from-amber-600 to-yellow-600 text-slate-950 font-black shadow-lg shadow-amber-500/40 border border-amber-300' },
              { id: 'orb_break_no_reversal', label: `🚀 ORB Break No Reversal (${orbBreakNoReversalCount})`, icon: Target, color: 'text-amber-300', activeClass: 'bg-amber-600 text-white font-black shadow-lg shadow-amber-600/30 border border-amber-400' },
              { id: 'bounce_and_one_direction', label: `⚡ Bounce & One Direction (${bounceAndOneDirectionCount})`, icon: Flame, color: 'text-amber-300', activeClass: 'bg-amber-600 text-white font-black shadow-lg shadow-amber-600/30 border border-amber-400' },
              { id: 'bounce_candle_strength', label: `📈 Bounce Strength (${bounceCandleCount})`, icon: Sparkles, color: 'text-indigo-300', activeClass: 'bg-indigo-600 text-white font-black shadow-lg shadow-indigo-600/30 border border-indigo-500' },
              { id: 'orb_zero_reversal', label: `🚀 Zero Reversal (${zeroReversalCount})`, icon: TrendingUp, color: 'text-amber-300', activeClass: 'bg-amber-600 text-white font-black shadow-lg shadow-amber-600/30 border border-amber-500' },
              { id: 'bounce_great', label: `🔥 Bounce Great (${bounceGreatCount})`, icon: Flame, color: 'text-rose-300', activeClass: 'bg-rose-600 text-white font-black shadow-lg shadow-rose-600/30 border border-rose-500' },
              { id: 'lightning_scalp', label: `⚡ Lightning Scalp (${lightningScalpCount})`, icon: Zap, color: 'text-cyan-300', activeClass: 'bg-cyan-600 text-white font-black shadow-lg shadow-cyan-600/30 border border-cyan-400' },
              { id: 'no_retest', label: `🚀 Pure Rocket (${noRetestCount})`, icon: ArrowUpRight, color: 'text-purple-300', activeClass: 'bg-purple-600 text-white font-black shadow-lg shadow-purple-600/30 border border-purple-400' },
              { id: 'break_and_continue', label: `⚡ Break & Continue (${breakAndContinueCount})`, icon: Zap, color: 'text-amber-300', activeClass: 'bg-amber-600 text-white font-black shadow-lg shadow-amber-600/30 border border-amber-400' },
              { id: 'orb_with_volume', label: `📊 ORB with Volume (${orbWithVolumeCount})`, icon: Activity, color: 'text-emerald-300', activeClass: 'bg-emerald-600 text-white font-black shadow-lg shadow-emerald-600/30 border border-emerald-400' },
              { id: 'failed_stocks', label: `❌ Stocks that Failed (${failedStocksCount})`, icon: AlertCircle, color: 'text-rose-400', activeClass: 'bg-rose-600 text-white font-black shadow-lg shadow-rose-600/30 border border-rose-500' },
            ].map((tab) => {
              const IconComp = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold tracking-wide uppercase transition-all flex items-center justify-between cursor-pointer text-left ${
                    isActive
                      ? tab.activeClass
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/60'
                  }`}
                >
                  <span className="flex items-center space-x-2 truncate">
                    <IconComp className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : tab.color}`} />
                    <span className="truncate">{tab.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Controls, Banners & Cards Grid */}
        <div className="lg:col-span-3 space-y-6">
          {/* Controls Bar: Search & Sort + Sub-bars */}
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-lg flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
              {/* Search */}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search symbol..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 text-sm text-white rounded-xl pl-9 pr-4 py-2 focus:outline-none focus:border-indigo-500 transition-colors placeholder:text-slate-600"
                />
              </div>

              {/* Sort */}
              <div className="flex items-center space-x-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                <span className="text-xs font-bold text-slate-400 whitespace-nowrap">Sort:</span>
                <button
                  onClick={() => setSortBy('BREAK_PCT')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    sortBy === 'BREAK_PCT'
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                  }`}
                >
                  🚀 Highest Break %
                </button>
                <button
                  onClick={() => setSortBy('LOWER_BREAK_PCT')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    sortBy === 'LOWER_BREAK_PCT'
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                  }`}
                >
                  📉 Lowest Break %
                </button>
                <button
                  onClick={() => setSortBy('JUST_HIT')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    sortBy === 'JUST_HIT'
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                  }`}
                >
                  ⏰ Just Hit
                </button>
              </div>
            </div>

            {/* 🕯️ RED BAR THEORY SUB-BAR */}
            {activeTab === 'red_bar_theory' && (
              <div className="bg-slate-950/90 p-3 rounded-xl border border-amber-500/40 flex flex-wrap items-center gap-2 shadow-inner">
                <span className="text-xs font-black text-amber-300 uppercase tracking-wider mr-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 animate-bounce" /> Red Bar Sub-Filters:
                </span>
                {[
                  { id: 'ALL', label: 'All Red Bar Theory' },
                  { id: 'LIQUIDITY_SWEEP', label: '🌊 Liquidity Sweep Signal' },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => setRedBarSubFilter(sub.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      redBarSubFilter === sub.id
                        ? 'bg-amber-500 text-slate-950 shadow-md font-black ring-2 ring-amber-300/50'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

            {/* ✨ RECENT DISCOVERY SUB-CATEGORIES SUB-BAR */}
            {activeTab === 'recent_discovery' && (
              <div className="bg-slate-950/90 p-3 rounded-xl border border-amber-500/40 flex flex-wrap items-center gap-2 shadow-inner">
                <span className="text-xs font-black text-amber-300 uppercase tracking-wider mr-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 animate-bounce" /> Sub-Filters:
                </span>
                {[
                  { id: 'ALL', label: 'All Recent' },
                  { id: 'SUPER_BREAK', label: '🚀 Super Break' },
                  { id: 'SUPPORT_BOUNCE', label: '🛡️ Support Bounce' },
                  { id: 'LIGHTNING_SCALP', label: '⚡ Lightning Scalp' },
                  { id: 'NO_RETEST', label: '🚀 Pure Rocket' },
                  { id: 'ZERO_REVERSAL', label: '📈 Zero Reversal' },
                  { id: 'BOUNCE_CANDLE', label: '📈 Bounce Candle' },
                  { id: 'IMMEDIATE_BOUNCE', label: '⚡ Immediate Bounce' },
                  { id: 'BOUNCE_GREAT', label: '🔥 Bounce Great' },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => setRecentSubFilter(sub.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      recentSubFilter === sub.id
                        ? 'bg-amber-500 text-slate-950 shadow-md font-black ring-2 ring-amber-300/50'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

            {/* ❌ STOCKS THAT FAILED SUB-FILTERS SUB-BAR */}
            {activeTab === 'failed_stocks' && (
              <div className="bg-slate-950/90 p-3 rounded-xl border border-rose-500/40 flex flex-wrap items-center gap-2 shadow-inner">
                <span className="text-xs font-black text-rose-300 uppercase tracking-wider mr-1 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 animate-pulse" /> Filter by Failed Sub-Filter:
                </span>
                {[
                  { id: 'ALL', label: 'All Failed' },
                  { id: 'ORB Breakout Qualified', label: 'ORB Qualified' },
                  { id: 'Super Break (50%+)', label: 'Super ORB Break' },
                  { id: 'High Quality Breakout', label: 'High Quality' },
                  { id: 'ORB Low Support Bounce', label: 'Support Bounce' },
                  { id: 'Bounce Candle Strength', label: 'Bounce Strength' },
                  { id: 'Zero Reversal', label: 'Zero Reversal' },
                  { id: 'Lightning Scalp', label: 'Lightning Scalp' },
                  { id: 'Pure Rocket (No Retest)', label: 'Pure Rocket' },
                  { id: 'Break & Continue', label: 'Break & Continue' },
                  { id: 'Lower BB Level Bounce', label: 'Lower BB' },
                  { id: 'Tiny Wick Pattern', label: 'Tiny Wick' },
                  { id: 'ORB Rocket Bounce', label: 'Rocket Bounce' },
                  { id: 'Strong Bullish Bounce', label: 'Strong Bullish' },
                  { id: 'Strong Bearish Bounce', label: 'Strong Bearish' },
                  { id: 'SUPER ORB Low Break', label: 'SUPER ORB Low' },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => setFailedSubFilter(sub.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      failedSubFilter === sub.id
                        ? 'bg-rose-500 text-white shadow-md font-black ring-2 ring-rose-300/50'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

            {/* 📉 BOUNCE AFTER DIP SUB-FILTERS SUB-BAR */}
            {activeTab === 'bounce_after_dip' && (
              <div className="bg-slate-950/90 p-3 rounded-xl border border-emerald-500/40 flex flex-wrap items-center gap-2 shadow-inner">
                <span className="text-xs font-black text-emerald-300 uppercase tracking-wider mr-1 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 animate-pulse" /> Bounce Timing Sub-Filter:
                </span>
                {[
                  { id: 'ALL', label: 'All Bounce After Dip' },
                  { id: '9:45 AM', label: '9:45 AM' },
                  { id: '10:00 AM', label: '10:00 AM' },
                  { id: '10:15 AM', label: '10:15 AM' },
                  { id: '10:30 AM', label: '10:30 AM' },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => setBounceAfterDipSubFilter(sub.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      bounceAfterDipSubFilter === sub.id
                        ? 'bg-emerald-500 text-slate-950 shadow-md font-black ring-2 ring-emerald-300/50'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

            {/* 🚀 ORB ZERO REVERSAL SUB-FILTERS SUB-BAR */}
            {activeTab === 'orb_zero_reversal' && (
              <div className="bg-slate-950/90 p-3 rounded-xl border border-amber-500/40 flex flex-wrap items-center gap-2 shadow-inner">
                <span className="text-xs font-black text-amber-300 uppercase tracking-wider mr-1 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 animate-pulse" /> Zero Reversal Sub-Filters:
                </span>
                {[
                  { id: 'ALL', label: 'All Zero Reversal' },
                  { id: 'MAINTAINING_9_EMA', label: '📈 Maintaining 9 EMA' },
                  { id: 'MAINTAINING_VWAP', label: '🛡️ Maintaining VWAP' },
                  { id: 'MAINTAINING_BOTH', label: '⚡ Maintaining Both' },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => setZeroReversalSubFilter(sub.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      zeroReversalSubFilter === sub.id
                        ? 'bg-amber-500 text-slate-950 shadow-md font-black ring-2 ring-amber-300/50'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Educational Banner for Fully Bullish / Confirmed Signals */}
          {activeTab === 'fully_bullish' && (
            <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-950 p-4 rounded-2xl border border-emerald-500/50 shadow-lg text-emerald-200 text-xs font-mono space-y-1.5">
              <div className="font-black text-emerald-300 flex items-center gap-2 text-sm uppercase tracking-wider">
                <Zap className="w-4 h-4 fill-emerald-300 animate-pulse" />
                <span>Why Traders Take Fully Bullish Parabolic Rallies (Zero Pullback Confidence)</span>
              </div>
              <p className="text-slate-300 font-sans leading-relaxed">
                Fully Bullish stocks represent institutional breakout perfection: RSI &ge; 60, trading strictly above VWAP and 9 EMA, day gain &ge; 1.2%, breakout &ge; 1.2% above ORB High, and supported by heavy volume surge. <strong>Why this prevents pullbacks:</strong> These conditions ensure aggressive institutional buying pressure where sellers are overwhelmed, creating a parabolic upward trajectory that sustains momentum without sharp retracements.
              </p>
            </div>
          )}

          {/* Exclusive NIFTY 50 Banner */}
          {activeTab === 'nifty_orb_break' && (
            <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-cyan-950 p-4 rounded-2xl border border-cyan-500/50 shadow-lg text-slate-200 text-xs space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="font-black text-cyan-300 flex items-center gap-2 text-sm uppercase tracking-wider font-mono">
                  <Target className="w-4 h-4 text-cyan-300" />
                  <span>Nifty ORB Break (Exclusive to NIFTY 50 Only)</span>
                </div>
                {onFetchSingleStock && (() => {
                  const niftyBase = stocks.find(s => isNifty50Symbol(s.symbol));
                  if (!niftyBase) return null;
                  return (
                    <button
                      onClick={() => onFetchSingleStock(niftyBase)}
                      className="px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Fetch NIFTY 50 15m</span>
                    </button>
                  );
                })()}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div className="bg-emerald-950/50 border border-emerald-500/40 rounded-xl p-2.5">
                  <div className="font-bold text-emerald-300 mb-0.5">🟢 Bullish = Super ORB Break Conditions</div>
                  <p className="text-[11px] text-slate-300">Post-first 15m break &amp; close &gt; 0.20% above ORB High, bullish opening candle with RSI 69–76, lower wick bounce off ORB Low, crossed / close to R1 Pivot.</p>
                </div>
                <div className="bg-rose-950/50 border border-rose-500/40 rounded-xl p-2.5">
                  <div className="font-bold text-rose-300 mb-0.5">🔴 Bearish = SUPER ORB Low Break Conditions</div>
                  <p className="text-[11px] text-slate-300">9:30 AM bearish opening candle close with RSI 25–32, Bearish SuperTrend(10, 3), crossed S1 Pivot (&le; 20% above S1), closed outside Lower Bollinger Band.</p>
                </div>
              </div>
            </div>
          )}

          {/* Stock Cards Grid */}
          {filteredStocks.length === 0 ? (
            <div className="bg-slate-900 rounded-2xl p-12 text-center border border-slate-800 text-slate-400 space-y-3">
              <AlertCircle className="w-10 h-10 text-slate-600 mx-auto" />
              <h3 className="text-lg font-bold text-white">
                {activeTab === 'nifty_orb_break' ? 'NIFTY 50 Does Not Meet Conditions Yet' : `No Stocks Found in ${activeTab}`}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {activeTab === 'nifty_orb_break'
                  ? 'Exclusive to NIFTY 50: NIFTY currently has not triggered Bullish (Super ORB Break) or Bearish (SUPER ORB Low Break) conditions.'
                  : 'No F&O stocks currently meet this specific filter criteria.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredStocks.map((stock, idx) => {
            if (activeTab === 'hq_breakout') {
              const isStrongBull = stock.hqSignalStatus === 'STRONG BULLISH';
              const isStrongBear = stock.hqSignalStatus === 'STRONG BEARISH';
              const isFailed = stock.hqSignalStatus === 'FAILED BREAKOUT';
              const isDetected = stock.hqSignalStatus === 'BREAKOUT DETECTED';

              return (
                <div 
                  key={stock.symbol}
                  onClick={() => {
                    openDhanChart(stock);
                    onSelectStockDetail(stock);
                  }}
                  className={`rounded-2xl border-2 transition-all cursor-pointer overflow-hidden flex flex-col hover:shadow-2xl ${
                    isStrongBull 
                      ? 'bg-slate-900 border-emerald-500 ring-4 ring-emerald-500/20 shadow-emerald-500/20' 
                      : isStrongBear
                      ? 'bg-slate-900 border-rose-500 ring-4 ring-rose-500/20 shadow-rose-500/20'
                      : isFailed
                      ? 'bg-slate-900 border-amber-500 ring-2 ring-amber-500/20'
                      : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  {/* Header */}
                  <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span className={`text-[10px] px-2.5 py-1 rounded-lg font-black uppercase tracking-wider ${
                        isStrongBull ? 'bg-emerald-500 text-slate-950 animate-pulse' :
                        isStrongBear ? 'bg-rose-500 text-slate-950 animate-pulse' :
                        isFailed ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                      }`}>
                        {stock.hqSignalStatus || 'NO TRADE'}
                      </span>
                      <span className="text-xs font-mono font-bold text-cyan-300 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-800/50">
                        Score: {stock.hqScore || 50}/100
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">15m Close: {stock.hqTimestamp}</span>
                  </div>

                  {/* ⚡ BIG FONT TIMING BANNER: EXACT BREAKOUT & ENTRY TIMING */}
                  <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950/90 to-slate-950 border-b border-indigo-500/40 flex items-center justify-between font-mono">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-bold">Exact Breakout Timing</span>
                      <span className="text-3xl font-black text-amber-300 tracking-tight drop-shadow">
                        {stock.orbBreakTime || stock.hqTimestamp}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-bold">Entry Timing</span>
                      <span className="text-3xl font-black text-cyan-300 tracking-tight drop-shadow">
                        {stock.hqTimestamp}
                      </span>
                    </div>
                  </div>

                  {/* Symbol & CMP */}
                  <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
                    <div>
                      <h3 className="font-bold text-xl text-white font-mono flex items-center gap-2">
                        {stock.symbol}
                        {isStrongBull ? <ArrowUpRight className="w-5 h-5 text-emerald-400" /> : <ArrowDownRight className="w-5 h-5 text-rose-400" />}
                      </h3>
                      <span className="text-xs text-slate-400">{stock.companyName}</span>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-base font-black text-white">₹{stock.closePrice?.toFixed(2)}</div>
                      <div className={`text-xs font-bold ${stock.pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {stock.pctChange > 0 ? '+' : ''}{stock.pctChange?.toFixed(2)}%
                      </div>
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  <div className="p-4 space-y-3 text-xs font-mono">
                    {/* Passed Conditions Above (Most Promising) */}
                    <div className="bg-emerald-950/35 border border-emerald-500/40 p-3.5 rounded-2xl space-y-2">
                      <span className="font-black uppercase tracking-wide block text-[11px] text-emerald-300 flex items-center gap-1.5 mb-1">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Passed & Promising Conditions (Above):
                      </span>
                      <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                        <div className="bg-slate-950/60 p-2 rounded-xl border border-emerald-500/20">
                          <span className="text-slate-400 text-[10px] block">Break Distance</span>
                          <strong className="text-amber-300 text-xs">{stock.hqBreakDistancePct}% ({stock.hqBreakDistanceAtr} ATR)</strong>
                        </div>
                        <div className="bg-slate-950/60 p-2 rounded-xl border border-emerald-500/20">
                          <span className="text-slate-400 text-[10px] block">Candle Body %</span>
                          <strong className={stock.hqCandleBodyPct >= 60 ? 'text-emerald-400 text-xs' : 'text-rose-400 text-xs'}>{stock.hqCandleBodyPct}%</strong>
                        </div>
                        <div className="bg-slate-950/60 p-2 rounded-xl border border-emerald-500/20">
                          <span className="text-slate-400 text-[10px] block">Relative Volume</span>
                          <strong className={stock.hqRelativeVolume >= 1.5 ? 'text-emerald-400 text-xs' : 'text-amber-400 text-xs'}>{stock.hqRelativeVolume}x</strong>
                        </div>
                        <div className="bg-slate-950/60 p-2 rounded-xl border border-emerald-500/20">
                          <span className="text-slate-400 text-[10px] block">VWAP Status</span>
                          <strong className="text-cyan-300 text-xs">{stock.hqVwapStatus}</strong>
                        </div>
                      </div>
                    </div>

                    {/* S/R & Trade Plan */}
                    <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400">Nearest S/R Zone:</span>
                        <span className="font-bold text-white">{stock.hqNearestSr}</span>
                      </div>
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400">Proposed Entry:</span>
                        <span className="font-bold text-emerald-400">₹{stock.hqProposedEntry?.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400">Stop Loss:</span>
                        <span className="font-bold text-rose-400">₹{stock.hqStopLoss?.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400">Target (2:1+):</span>
                        <span className="font-bold text-amber-300">₹{stock.hqTarget?.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400">Reward-to-Risk:</span>
                        <span className="font-bold text-cyan-300">{stock.hqRewardRiskRatio}</span>
                      </div>
                    </div>

                    {/* Failed Conditions Below */}
                    {stock.hqFailedConditions && stock.hqFailedConditions.length > 0 && (
                      <div className="bg-rose-950/50 border border-rose-500/50 p-3.5 rounded-2xl text-[11px] text-rose-200 space-y-1.5">
                        <span className="font-black uppercase tracking-wide block text-[11px] text-rose-400 flex items-center gap-1.5">
                          <X className="w-4 h-4 text-rose-400" /> Failed Conditions (Below):
                        </span>
                        <ul className="list-disc list-inside space-y-1 text-slate-300">
                          {stock.hqFailedConditions.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            const isBull = determineIsBullForTab(activeTab, stock);
            const breakPct = isBull ? stock.breakPctAbove : stock.breakPctBelow;
            const isSuper = (isBull && stock.isSuperBreakBullish) || (!isBull && stock.isSuperBreakBearish);
            const is25Above = (isBull && (stock.breakPctAbove >= stock.orbHeightPct * 1.25 || stock.breakVsHeightPct >= 125)) || (!isBull && (stock.breakPctBelow >= stock.orbHeightPct * 1.25 || stock.breakVsHeightPct >= 125));
            const isFollowed = followedSymbols.includes(stock.symbol);

            return (
              <div 
                key={stock.symbol}
                onClick={() => {
                  openDhanChart(stock);
                  onSelectStockDetail(stock);
                }}
                className={`rounded-2xl border transition-all cursor-pointer overflow-hidden flex flex-col hover:shadow-xl ${
                  isSuper 
                    ? 'bg-amber-950/50 border-amber-400 ring-2 ring-amber-500/30 shadow-amber-500/20'
                    : is25Above
                    ? 'bg-purple-950/80 border-purple-500 ring-2 ring-purple-500/30 shadow-purple-500/20 text-white'
                    : idx === 0 
                    ? (isBull ? 'bg-slate-900 border-emerald-400 ring-2 ring-emerald-500/30 shadow-emerald-500/20' : 'bg-slate-900 border-rose-400 ring-2 ring-rose-500/30 shadow-rose-500/20')
                    : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Card Header Top: #1 Crown / Super Break / 25%+ Purple Badge */}
                <div className="px-4 py-2 flex items-center justify-between border-b bg-slate-950 border-slate-800 text-slate-300">
                  <div className="flex items-center space-x-2">
                    {activeTab === 'nifty_orb_break' && stock.hasNiftyOrbBreak ? (
                      <span className={`text-[10px] px-2.5 py-1 rounded font-black uppercase tracking-wider border ${
                        stock.niftyOrbDirection === 'BULLISH'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60'
                          : 'bg-rose-500/20 text-rose-300 border-rose-400/60'
                      }`}>
                        {stock.niftyOrbDirection === 'BULLISH'
                          ? '🎯 NIFTY 50 BULLISH • Super ORB Break'
                          : '🎯 NIFTY 50 BEARISH • SUPER ORB Low Break'}
                      </span>
                    ) : stock.hasOpenLowRsiBreak && activeTab === 'open_low_rsi_break' ? (
                      <span className="bg-emerald-500 text-slate-950 text-[10px] px-2 py-1 rounded font-black uppercase tracking-wider">🔥 OPEN LOW RSI BREAK</span>
                    ) : stock.hasLowerBbOrbBreak ? (
                      <span className="bg-amber-600/30 text-amber-300 text-[10px] px-2 py-1 rounded font-bold">🚀 Super ORB Break</span>
                    ) : activeTab === 'super_orb_low_break' || stock.hasSuperOrbLowBreak ? (
                      <span className="bg-rose-600/30 text-rose-300 border border-rose-500/40 text-[10px] px-2 py-1 rounded font-black">💥 SUPER ORB Low Break @ 9:30 AM</span>
                    ) : activeTab === 'orb_low_bounce' || stock.hasOrbLowBounce ? (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[10px] px-2.5 py-1 rounded font-black uppercase tracking-wider ${
                          stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' 
                            ? 'bg-emerald-500 text-slate-950 flex items-center gap-1 shadow-md animate-pulse' 
                            : 'bg-rose-500 text-slate-950 flex items-center gap-1 shadow-md animate-pulse'
                        }`}>
                          {stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' ? '🟢 BULLISH SIGNAL (Support Bounce)' : '🔴 BEARISH SIGNAL (Support Bounce)'}
                        </span>
                        {stock.orbLowBounceCrossedRetest && (
                          <span className="bg-amber-400 text-slate-950 text-[10px] px-2 py-1 rounded font-black uppercase tracking-wider shadow">
                            ⭐ PRIORITY: Crossed Retest
                          </span>
                        )}
                      </div>
                    ) : isSuper ? (
                      <span className="bg-amber-400 text-slate-950 text-[10px] px-2 py-0.5 rounded font-black uppercase tracking-wider shadow-sm flex items-center gap-1">
                        <Zap className="w-3 h-3 fill-slate-950" /> Super {isBull ? 'Break (50%+)' : 'Breakdown (50%+)'}
                      </span>
                    ) : is25Above ? (
                      <span className="bg-purple-500 text-slate-950 text-[10px] px-2 py-0.5 rounded font-black uppercase tracking-wider shadow-sm flex items-center gap-1">
                        💜 25%+ Above ORB Height
                      </span>
                    ) : idx === 0 ? (
                      <span className={`${isBull ? 'bg-emerald-500' : 'bg-rose-500'} text-slate-950 text-[10px] px-2 py-0.5 rounded font-black uppercase tracking-wider`}>
                        👑 #1 Top {isBull ? 'Break' : 'Breakdown'}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400 font-mono">ORB Setup</span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">F&O Live</span>
                </div>

                {/* Card Main Info Bar: Symbol, CMP, Lot Size */}
                <div className="px-4 py-3 bg-slate-950/60 border-b border-slate-800 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-lg text-white font-mono flex items-center gap-2">
                      {stock.symbol}
                      {isBull ? <ArrowUpRight className="w-4 h-4 text-emerald-400" /> : <ArrowDownRight className="w-4 h-4 text-rose-400" />}
                    </h3>
                    <div className="flex items-center space-x-2 mt-0.5">
                      <span className="text-xs text-slate-400 truncate max-w-[130px]">{stock.companyName}</span>
                      <span className="bg-indigo-950 text-indigo-300 border border-indigo-800 px-1.5 py-0.2 rounded text-[10px] font-mono font-bold flex items-center gap-1">
                        <Package className="w-3 h-3 text-indigo-400" /> Lot: {stock.lotSize.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-black font-mono text-white">₹{stock.closePrice?.toFixed(2)}</div>
                    <div className={`text-xs font-bold font-mono ${stock.pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {stock.pctChange > 0 ? '+' : ''}{stock.pctChange?.toFixed(2)}%
                    </div>
                  </div>
                </div>

                {/* ⏰ BIG PROMINENT ORB BREAK TIMING BANNER */}
                <div className="px-4 py-3 bg-gradient-to-r from-slate-950 via-purple-950/40 to-slate-950 border-b border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">ORB Break Timing</span>
                    <span className="text-2xl font-black font-mono text-amber-300 tracking-tight drop-shadow-sm">
                      {activeTab === 'nifty_orb_break' && stock.hasNiftyOrbBreak
                        ? stock.niftyOrbBreakTime
                        : activeTab === 'super_orb_low_break' && stock.hasSuperOrbLowBreak
                        ? stock.superOrbLowBreakTime
                        : stock.orbBreakTime !== '-'
                        ? stock.orbBreakTime
                        : 'Inside ORB'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Holding Duration</span>
                    <span className="text-sm font-black font-mono text-cyan-300">
                      {stock.durationDisplay}
                    </span>
                  </div>
                </div>

                {/* 🎯 ORB BREAK HIT METRICS BANNER (STORED FOR SESSION) */}
                {stock.hasBreakout && (
                  <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between text-xs font-mono">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-sans">Break % at Initial Hit</span>
                      <strong className="text-amber-300 font-black text-sm">
                        {stock.breakPctAtOrbBreak > 0 ? '+' : ''}{stock.breakPctAtOrbBreak?.toFixed(2)}% @ {stock.breakTimeAtBreak || stock.orbBreakTime}
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block font-sans">vs ORB Height %</span>
                      <strong className="text-cyan-300 font-black text-sm">
                        {stock.breakVsHeightPct?.toFixed(1)}% of Height
                      </strong>
                    </div>
                  </div>
                )}

                {/* ⚡ SUPER BREAK 50%+ TIMING BANNER */}
                {isSuper && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-amber-950/90 via-yellow-950/50 to-amber-950/90 border-b border-amber-500/40 text-xs font-mono text-amber-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-amber-300 fill-amber-300 animate-pulse" />
                      <span>50%+ Super Break Met @:</span>
                    </span>
                    <strong className="text-white font-black text-sm px-2 py-0.5 bg-amber-500/20 border border-amber-400 rounded-lg">
                      {stock.superBreakTime && stock.superBreakTime !== '-' ? stock.superBreakTime : stock.orbBreakTime}
                    </strong>
                  </div>
                )}

                {/* 🚀 ORB BREAK NO REVERSAL TIMING BANNER */}
                {stock.hasOrbBreakNoReversal && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-emerald-950/90 via-slate-950 to-emerald-950/90 border-b border-emerald-500/50 text-xs font-mono text-emerald-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Target className="w-4 h-4 text-emerald-400 animate-pulse" />
                      <span>ORB Break No Reversal Time:</span>
                    </span>
                    <strong className="text-white font-black text-sm px-2.5 py-0.5 bg-emerald-500/20 border border-emerald-400 rounded-lg">
                      {stock.orbBreakNoReversalTime}
                    </strong>
                  </div>
                )}

                {/* 🕯️ TINY WICK SETUP BANNER */}
                {stock.hasTinyWick && (
                  <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-amber-950/95 to-slate-950 border-b border-amber-500/50 space-y-3 font-mono shadow-inner">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-amber-300 uppercase tracking-widest block font-sans font-bold">Tiny Wick 9:30 AM RSI</span>
                        <span className="text-3xl font-black text-amber-300 tracking-tight drop-shadow">
                          {stock.tinyWickRsi || Math.round(stock.rsi || 60)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-bold">Signal Time</span>
                        <span className="text-2xl font-black text-cyan-300 tracking-tight drop-shadow">
                          {stock.tinyWickTime}
                        </span>
                      </div>
                    </div>

                    <div className="bg-emerald-500 text-slate-950 font-black text-xs px-3 py-1.5 rounded-xl text-center shadow animate-pulse tracking-wide">
                      🕯️ TINY BODY + LONG UPPER WICK + MIN RSI &ge; 60 @ 9:30 AM
                    </div>
                  </div>
                )}

                {/* 🚀 SUPER ORB BREAK EXACT OPENING RSI & OHLC BANNER */}
                {stock.hasLowerBbOrbBreak && (
                  <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-amber-950/95 to-slate-950 border-b border-amber-500/50 space-y-3 font-mono shadow-inner">
                    {(stock.isOpenEqualLow || ((stock.openPrice || 0) > 0 && (stock.lowPrice || 0) > 0 && Math.abs((stock.openPrice || 0) - (stock.lowPrice || 0)) <= 0.005)) && (
                      <div className="bg-emerald-500 text-slate-950 font-black text-xs sm:text-sm px-3 py-1.5 rounded-xl text-center shadow-lg animate-pulse tracking-wide flex items-center justify-center gap-1.5">
                        <span>⭐ TOP PRIORITY: OPEN = LOW + ALL SUPER ORB CONDITIONS</span>
                      </div>
                    )}
                    {stock.hasLowerBbOrbBreak && (() => {
                      const sAny = stock as any;
                      const open = sAny.openPrice ?? 0;
                      const close = sAny.closePrice ?? open;
                      const prevClose = sAny.previousClose ?? open;
                      const prevHighRef = (sAny.previousDayHigh && sAny.previousDayHigh > 0) ? sAny.previousDayHigh : prevClose;

                      const firstCandle = sAny.rsiTimeline?.[0];
                      const fOpen = firstCandle?.open ?? open;
                      const firstCandleBullish = firstCandle && firstCandle.close > fOpen;
                      const firstCandleClosesAbovePrevHigh = firstCandle && prevHighRef > 0 && firstCandle.close > prevHighRef;

                      const rsi = sAny.rsi ?? 0;
                      const isRsiValid = rsi >= 65 && rsi <= 75;
                      const isBullishCandle = close > open;
                      const isOpenLow = Boolean(sAny.isOpenEqualLow || (open > 0 && (sAny.lowPrice || 0) > 0 && Math.abs(open - (sAny.lowPrice || 0)) <= 0.005));

                      const isPriority = Boolean(
                        firstCandleBullish &&
                        (firstCandleClosesAbovePrevHigh || isOpenLow) &&
                        isRsiValid &&
                        isBullishCandle
                      );

                      if (!isPriority) return null;
                      return (
                        <div className="bg-amber-400 text-slate-950 font-black text-xs px-3 py-1.5 rounded-xl text-center shadow-lg animate-pulse tracking-wide flex items-center justify-center gap-1.5">
                          <span>🔥 HIGH CONVICTION {isOpenLow ? '(OPEN = LOW)' : ''} (1st Candle Green &gt; PDH, RSI 65-75, Green Candle)</span>
                        </div>
                      );
                    })()}
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-amber-300 uppercase tracking-widest block font-sans font-bold">Super ORB Opening Candle RSI (69 - 76)</span>
                        <span className="text-3xl font-black text-amber-300 tracking-tight drop-shadow">
                          {stock.lowerBbOpeningRsi || Math.round(stock.rsi || 69)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-bold">ORB Break Time</span>
                        <span className="text-2xl font-black text-cyan-300 tracking-tight drop-shadow">
                          {stock.lowerBbOrbBreakTime}
                        </span>
                      </div>
                    </div>

                    {stock.lowerBbR1Level ? (
                      <div className="bg-amber-500/15 border border-amber-400/50 text-amber-200 font-black text-xs px-3 py-1.5 rounded-xl flex items-center justify-between">
                        <span>🎯 R1 Pivot Target: ₹{stock.lowerBbR1Level.toFixed(2)}</span>
                        <span className="bg-emerald-500 text-slate-950 px-2 py-0.5 rounded-lg text-[10px] uppercase">
                          {stock.lowerBbR1Status}
                        </span>
                      </div>
                    ) : null}

                    <div className="bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 font-black text-xs px-3 py-1.5 rounded-xl flex items-center justify-between">
                      <span>🕯️ Lower Wick Touched &amp; Bounced ORB Low</span>
                      <span className="text-emerald-300">₹{stock.orbLow?.toFixed(2)}</span>
                    </div>

                    {/* Opening 15m Candle OHLC */}
                    <div className="bg-slate-950/90 border border-amber-500/40 rounded-xl p-3.5 grid grid-cols-4 divide-x divide-amber-500/30 text-center">
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Open</span>
                        <strong className="text-amber-200 font-black text-xs sm:text-sm">₹{stock.lowerBbOpeningOpen?.toFixed(2) ?? stock.openPrice?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">High</span>
                        <strong className="text-emerald-300 font-black text-xs sm:text-sm">₹{stock.lowerBbOpeningHigh?.toFixed(2) ?? stock.highPrice?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Low</span>
                        <strong className="text-rose-300 font-black text-xs sm:text-sm">₹{stock.lowerBbOpeningLow?.toFixed(2) ?? stock.lowPrice?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Close</span>
                        <strong className="text-cyan-300 font-black text-xs sm:text-sm">₹{stock.lowerBbOpeningClose?.toFixed(2) ?? stock.closePrice?.toFixed(2)}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* 🕯️ RED BAR THEORY BANNER */}
                {stock.redBarTheory?.hasRedBarSetup && (
                  <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-amber-950/95 to-slate-950 border-b border-amber-500/60 space-y-3 font-mono shadow-inner">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-amber-300 uppercase tracking-widest block font-sans font-bold">Break Time (Big Font)</span>
                        <span className="text-3xl font-black text-amber-300 tracking-tight drop-shadow">
                          {stock.redBarTheory.breakTime}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-bold">Entry Signal Time</span>
                        <span className="text-2xl font-black text-emerald-300 tracking-tight drop-shadow">
                          {stock.redBarTheory.entrySignalTime}
                        </span>
                      </div>
                    </div>

                    <div className="bg-amber-500/20 border border-amber-400/50 text-amber-200 font-black text-xs px-3 py-1.5 rounded-xl flex items-center justify-between gap-2">
                      <span>🕯️ {stock.redBarTheory.isBullishRedBar ? 'Bullish Red Bar Breakout (Green Close Above Wick)' : 'Bearish Red Bar Breakdown (Red Close Below Wick)'}</span>
                      <span className="bg-amber-500 text-slate-950 px-2 py-0.5 rounded-lg text-[10px] uppercase shrink-0">
                        Body Midpoint: ₹{stock.redBarTheory.bodyMidpoint}
                      </span>
                    </div>

                    {stock.redBarTheory.hasLiquiditySweep && (
                      <div className="bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 font-black text-xs px-3 py-1.5 rounded-xl flex items-center justify-between gap-2">
                        <span>🌊 Liquidity Sweep Signal (Retest to Lower Wick &amp; Bounce &gt; 50% Body)</span>
                        <span className="bg-cyan-500 text-slate-950 px-2 py-0.5 rounded-lg text-[10px] uppercase shrink-0">
                          Entry @ {stock.redBarTheory.liquiditySweepEntryTime}
                        </span>
                      </div>
                    )}

                    <div className="bg-slate-950/90 border border-amber-500/40 rounded-xl p-3 grid grid-cols-4 divide-x divide-amber-500/30 text-center">
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Open</span>
                        <strong className="text-amber-200 font-black text-xs sm:text-sm">₹{stock.redBarTheory.orbRedOpen?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">High (Wick)</span>
                        <strong className="text-emerald-300 font-black text-xs sm:text-sm">₹{stock.redBarTheory.orbRedHigh?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Low (Wick)</span>
                        <strong className="text-rose-300 font-black text-xs sm:text-sm">₹{stock.redBarTheory.orbRedLow?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Close</span>
                        <strong className="text-cyan-300 font-black text-xs sm:text-sm">₹{stock.redBarTheory.orbRedClose?.toFixed(2)}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* 🔥 OPEN LOW RSI BREAK BANNER */}
                {stock.hasOpenLowRsiBreak && (
                  <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-950 via-slate-950 to-emerald-950 border-b border-emerald-500/50 space-y-2 font-mono shadow-inner">
                    <div className="bg-emerald-500 text-slate-950 font-black text-xs px-3 py-1 rounded-lg flex items-center justify-between gap-2 tracking-wide">
                      <span>🔥 OPEN = LOW + 1ST CANDLE BULLISH (&ge;65% BODY)</span>
                      <span className="bg-slate-950 text-emerald-300 px-2 py-0.5 rounded font-mono text-[10px]">@{stock.openLowRsiBreakTime}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] text-emerald-300 uppercase tracking-widest block font-sans font-bold">
                          14-Period RSI (65 - 75)
                        </span>
                        <span className="text-2xl font-black text-emerald-300 tracking-tight drop-shadow">
                          {stock.openLowRsiBreakRsi}
                        </span>
                      </div>
                      <div className="text-center">
                        <span className="text-[10px] text-amber-300 uppercase tracking-widest block font-sans font-bold">
                          1st Candle Body
                        </span>
                        <span className="text-lg font-black text-amber-300 tracking-tight drop-shadow">
                          {stock.openLowRsiBreakBodyPct?.toFixed(1)}%
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-cyan-300 uppercase tracking-widest block font-sans font-bold">
                          Upper Wick
                        </span>
                        <span className="text-lg font-black text-cyan-300 tracking-tight drop-shadow">
                          {stock.openLowRsiBreakUpperWickPct?.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 📉 RSI LOW (< 30 & STOCHASTIC < 19) BANNER */}
                {stock.hasRsiLow && (
                  <div className="px-5 py-3.5 bg-gradient-to-r from-rose-950 via-slate-950 to-rose-950 border-b border-rose-500/50 space-y-2 font-mono shadow-inner">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] text-rose-300 uppercase tracking-widest block font-sans font-bold">
                          14-Period RSI (&lt; 30)
                        </span>
                        <span className="text-2xl font-black text-rose-300 tracking-tight drop-shadow">
                          {stock.rsiLowValue}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-amber-300 uppercase tracking-widest block font-sans font-bold">
                          Stochastic %K (&lt; 19)
                        </span>
                        <span className="text-2xl font-black text-amber-300 tracking-tight drop-shadow">
                          {stock.rsiLowStochK}
                        </span>
                      </div>
                    </div>
                    <div className="bg-rose-500/20 border border-rose-400/50 text-rose-200 font-black text-[11px] px-3 py-1 rounded-lg text-center tracking-wide">
                      📉 RSI LOW MATCH — RSI &lt; 30 &amp; STOCHASTIC &lt; 19
                    </div>
                  </div>
                )}

                {/* ✨ RECENT DISCOVERY TOP LABEL & TIMING */}
                {stock.hasRecentDiscovery && (
                  <div className="px-4 py-2 bg-gradient-to-r from-amber-950 via-yellow-950/80 to-amber-950 border-b border-amber-500/60 text-xs font-mono text-amber-200 flex items-center justify-between shadow-inner">
                    <span className="font-black flex items-center gap-1.5 uppercase tracking-wide text-amber-300">
                      <Sparkles className="w-4 h-4 text-amber-400 animate-bounce" />
                      <span>{stock.discoveryLabel}</span>
                    </span>
                    <span className="text-[11px] bg-amber-400/20 border border-amber-300/40 text-amber-200 font-black px-2 py-0.5 rounded-lg">
                      Discovered @ {stock.discoveryTime}
                    </span>
                  </div>
                )}

                {/* 🔄 RETEST & BOUNCE CONFIRMED BANNER */}
                {stock.hasRetestedAndBounced && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-purple-950/70 to-slate-950 border-b border-purple-500/40 text-xs font-mono text-purple-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <RefreshCw className="w-4 h-4 text-purple-400 animate-spin" />
                      <span>Retest &amp; Bounce Confirmed:</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-300 font-medium">Retest: <strong className="text-amber-300">{stock.retestTime}</strong></span>
                      <span className="text-slate-500">→</span>
                      <span className="text-slate-300 font-medium">Bounce: <strong className="text-emerald-300">{stock.bounceTime}</strong></span>
                    </div>
                  </div>
                )}

                {/* ❌ FAILED RETEST / FAKEOUT WARNING BANNER */}
                {stock.hasFailedRetest && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-rose-950 via-red-950/80 to-rose-950 border-b border-rose-500/50 text-xs font-mono text-rose-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-rose-400 animate-bounce" />
                      <span>{stock.failReason || 'Failed Retest / Fakeout'}</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-rose-500/20 border border-rose-400 rounded-lg">
                      @{stock.failTime}
                    </strong>
                  </div>
                )}

                {/* ❌ STOCKS THAT FAILED BANNER */}
                {activeTab === 'failed_stocks' && stock.hasFailedStock && (
                  <div className="px-4 py-3.5 bg-gradient-to-r from-rose-950 via-red-950/95 to-rose-950 border-b border-rose-500/70 text-xs font-mono text-rose-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-black flex items-center gap-1.5 text-rose-300">
                        <ShieldAlert className="w-4 h-4 text-rose-400 animate-pulse shrink-0" />
                        <span>❌ FAILED SETUP: {stock.failedFilterType}</span>
                      </span>
                      <strong className="text-white font-black text-xs px-2 py-0.5 bg-rose-500/20 border border-rose-400 rounded-lg">
                        @{stock.failureTime}
                      </strong>
                    </div>

                    {/* PROMINENT FAILED SUB-FILTER NAME CALLOUT */}
                    <div className="bg-red-900/40 border border-red-500/60 rounded-lg p-2.5 space-y-1">
                      <div className="text-[10px] uppercase font-black text-rose-300 tracking-wider flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                        <span>Failed Sub-Filter Trigger Name:</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {stock.subFiltersList && stock.subFiltersList.filter((sf: any) => !sf.passed).length > 0 ? (
                          stock.subFiltersList.filter((sf: any) => !sf.passed).map((sf: any, sfIdx: number) => (
                            <span key={sfIdx} className="px-2 py-1 bg-rose-950 text-rose-200 border border-rose-500/60 font-black rounded text-[11px] flex items-center gap-1">
                              <span>❌</span> {sf.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-rose-300 font-bold">{stock.failedFilterType || 'ORB Breakout Failure'}</span>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-rose-100 font-sans pl-3 border-l-2 border-rose-500/60 space-y-2">
                      <div><strong>Primary Failure Reason:</strong> {stock.failureReason}</div>
                      
                      {stock.failedConditionsList && stock.failedConditionsList.length > 0 && (
                        <div>
                          <div className="font-extrabold text-rose-300 uppercase tracking-wider text-[10px] mb-1">Failed Filter Criteria Checklist:</div>
                          <ul className="list-disc list-inside space-y-1 text-[11px] text-rose-200 font-mono">
                            {stock.failedConditionsList.map((cond: string, cIdx: number) => (
                              <li key={cIdx} className="bg-rose-950/80 px-2 py-1 rounded border border-rose-800/60 text-rose-300">{cond}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {stock.subFiltersList && stock.subFiltersList.length > 0 && (
                        <div className="pt-1">
                          <div className="font-extrabold text-indigo-300 uppercase tracking-wider text-[10px] mb-1.5">All ORB Sub-Filters Evaluation Status:</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px]">
                            {stock.subFiltersList.map((sf: any, sfIdx: number) => (
                              <div key={sfIdx} className={`px-2.5 py-1 rounded border flex items-center justify-between ${
                                sf.passed 
                                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300' 
                                  : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                              }`}>
                                <span className="truncate pr-2">{sf.name}</span>
                                <span className="font-black shrink-0">{sf.passed ? '✅ Passed' : '❌ Failed'}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 📉 BOUNCE AFTER DIP BANNER */}
                {stock.hasBounceAfterDip && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-amber-950/70 to-slate-950 border-b border-amber-500/40 text-xs font-mono text-amber-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <TrendingDown className="w-4 h-4 text-amber-400 animate-pulse" />
                      <span>📉 Bounce after Dip (Bearish Candle Next):</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-amber-500/20 border border-amber-400 rounded-lg">
                      @{stock.bounceAfterDipTime}
                    </strong>
                  </div>
                )}

                {/* 📉 BOUNCE AFTER DOWN BANNER */}
                {stock.hasBounceAfterDown && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-rose-950/70 to-slate-950 border-b border-rose-500/40 text-xs font-mono text-rose-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <TrendingDown className="w-4 h-4 text-rose-400 animate-pulse" />
                      <span>📉 Bounce after Down (Bearish Continuation):</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-rose-500/20 border border-rose-400 rounded-lg">
                      @{stock.bounceAfterDownTime}
                    </strong>
                  </div>
                )}

                {/* 📉 LOWER BB LEVEL BOUNCE BANNER */}
                {stock.hasBounceLowerBb && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-cyan-950/70 to-slate-950 border-b border-cyan-500/40 text-xs font-mono text-cyan-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-cyan-400 animate-pulse" />
                      <span>📉 Lower BB Level Bounce + ORB Break:</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-cyan-500/20 border border-cyan-400 rounded-lg">
                      @{stock.bounceLowerBbTime}
                    </strong>
                  </div>
                )}

                {/* ⭐ PRIORITY BB BREAK BANNER */}
                {stock.hasPriorityBbBreak && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-amber-950/75 to-slate-950 border-b border-amber-500/40 text-xs font-mono text-amber-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-amber-400 animate-pulse" />
                      <span>⭐ Priority BB Break (Lower BB Open ➔ ORB Break &lt; Upper BB):</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-amber-500/20 border border-amber-400 rounded-lg">
                      @{stock.priorityBbBreakTime}
                    </strong>
                  </div>
                )}

                {/* 💥 SUPER ORB LOW BREAK (9:30 AM OPENING RSI 25-32 + S1 PIVOT + OUTSIDE LOWER BB) BANNER */}
                {stock.hasSuperOrbLowBreak && (
                  <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-rose-950/95 to-slate-950 border-b border-rose-500/60 space-y-3 font-mono shadow-inner">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-rose-300 uppercase tracking-widest block font-sans font-bold">Opening 15m RSI (25 - 32)</span>
                        <span className="text-3xl font-black text-rose-300 tracking-tight drop-shadow">
                          {stock.superOrbLowRsi}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-bold">Signal Appeared</span>
                        <span className="text-2xl font-black text-amber-300 tracking-tight drop-shadow">
                          {stock.superOrbLowBreakTime}
                        </span>
                      </div>
                    </div>

                    <div className="bg-rose-500/20 border border-rose-400/50 text-rose-200 font-black text-xs px-3 py-1.5 rounded-xl flex items-center justify-between gap-2">
                      <span>🎯 S1 Pivot: ₹{Number(stock.superOrbLowS1Level || 0).toFixed(2)} (Above S1: {Number(stock.superOrbLowAboveS1Pct || 0).toFixed(1)}% &le; 20%)</span>
                      <span className="bg-rose-500 text-slate-950 px-2 py-0.5 rounded-lg text-[10px] uppercase shrink-0">
                        {stock.superOrbLowS1Status || 'Crossed S1'}
                      </span>
                    </div>

                    <div className="bg-red-950/70 border border-red-400/50 text-red-200 font-black text-xs px-3 py-1.5 rounded-xl flex items-center justify-between">
                      <span>🐻 SuperTrend: BEARISH</span>
                      <span className="text-rose-300">ST Line: ₹{Number(stock.superOrbLowSupertrendLine || 0).toFixed(2)}</span>
                    </div>

                    <div className="bg-amber-500/15 border border-amber-400/50 text-amber-200 font-black text-xs px-3 py-1.5 rounded-xl flex items-center justify-between">
                      <span>📉 Closed Outside Lower BB</span>
                      <span className="text-amber-300">Lower BB: ₹{Number(stock.superOrbLowBbLower || 0).toFixed(2)}</span>
                    </div>

                    <div className="bg-slate-950/90 border border-rose-500/40 rounded-xl p-3 grid grid-cols-4 divide-x divide-rose-500/30 text-center">
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Open</span>
                        <strong className="text-amber-200 font-black text-xs sm:text-sm">₹{stock.superOrbLowOpeningOpen?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">High</span>
                        <strong className="text-emerald-300 font-black text-xs sm:text-sm">₹{stock.superOrbLowOpeningHigh?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Low</span>
                        <strong className="text-rose-300 font-black text-xs sm:text-sm">₹{stock.superOrbLowOpeningLow?.toFixed(2)}</strong>
                      </div>
                      <div className="px-1.5">
                        <span className="text-slate-400 text-[10px] block font-sans font-bold uppercase tracking-wider mb-1">Close</span>
                        <strong className="text-cyan-300 font-black text-xs sm:text-sm">₹{stock.superOrbLowOpeningClose?.toFixed(2)}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* 🚀 EXTREME ORB ROCKET BANNER */}
                {stock.extremeOrbRocketStatus && stock.extremeOrbRocketStatus !== 'NO TRADE' && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-amber-950/85 to-slate-950 border-b border-amber-400/60 text-xs font-mono text-amber-200 flex items-center justify-between">
                    <span className="font-black flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-amber-300 fill-amber-300 animate-pulse" />
                      <span>🚀 {stock.extremeOrbRocketStatus} (Body {stock.extremeOrbRocketDetails?.bodyPct}% • {stock.extremeOrbRocketDetails?.volumeRatio}x Vol):</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-amber-500/25 border border-amber-300 rounded-lg">
                      @{stock.extremeOrbRocketDetails?.timestamp || stock.orbBreakTime}
                    </strong>
                  </div>
                )}

                {/* ⚡ IMMEDIATE RETEST & BOUNCE BANNER */}
                {stock.hasImmediateBounce && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-cyan-950/70 to-slate-950 border-b border-cyan-500/40 text-xs font-mono text-cyan-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-cyan-400 fill-cyan-400 animate-pulse" />
                      <span>Immediate Retest &amp; Bounce:</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-300 font-medium">Retest: <strong className="text-amber-300">{stock.immediateRetestTime}</strong></span>
                      <span className="text-slate-500">→</span>
                      <span className="text-slate-300 font-medium">Bounce: <strong className="text-emerald-300">{stock.immediateBounceTime}</strong></span>
                    </div>
                  </div>
                )}

                {/* 🛡️ ORB SUPPORT/RESISTANCE BOUNCE & RALLY BANNER */}
                {stock.hasOrbLowBounce && (
                  <div className={`px-4 py-3.5 bg-gradient-to-r ${
                    stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' 
                      ? 'from-slate-950 via-emerald-950/95 to-slate-950 border-b border-emerald-500/80 shadow-lg shadow-emerald-500/20' 
                      : 'from-slate-950 via-rose-950/95 to-slate-950 border-b border-rose-500/80 shadow-lg shadow-rose-500/20'
                  } text-xs font-mono space-y-2`}>
                    {stock.orbLowBounceCrossedRetest && (
                      <div className="bg-amber-400 text-slate-950 font-black text-[11px] px-3 py-1 rounded-xl flex items-center justify-between shadow">
                        <span>⭐ PRIORITY CROSS: Bounce Candle Crossed Retest Candle</span>
                        <span>
                          ₹{Number(stock.orbLowBounceClose || 0).toFixed(2)}{' '}
                          {stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' ? '>' : '<'} Retest{' '}
                          {stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' ? 'High' : 'Low'} ₹
                          {Number(stock.orbLowRetestLevel || 0).toFixed(2)} (@{stock.orbLowRetestTime})
                        </span>
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                      <span className="font-black flex items-center gap-1.5 uppercase tracking-wide">
                        <ShieldCheck className={`w-4 h-4 ${stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' ? 'text-emerald-400' : 'text-rose-400'} shrink-0 animate-pulse`} />
                        <span className={stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' ? 'text-emerald-200' : 'text-rose-200'}>
                          {stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' ? '🟢 BULLISH SIGNAL: ORB Low Support Bounce' : '🔴 BEARISH SIGNAL: ORB Low Support Bounce'}
                        </span>
                      </span>
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className={`${stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' ? 'text-emerald-300 bg-emerald-500/30 border-emerald-400' : 'text-rose-300 bg-rose-500/30 border-rose-400'} font-black border px-2.5 py-1 rounded-xl shadow`}>
                          {stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE' ? 'BULLISH SIGNAL 🟢' : 'BEARISH SIGNAL 🔴'}
                        </strong>
                        {stock.orbLowRetestTravelPct !== undefined ? (
                          <span className="text-cyan-200 bg-cyan-950/60 border border-cyan-500/40 px-2 py-0.5 rounded-lg text-[10px]">
                            Body &lt;10% ({stock.orbLowRetestTravelPct.toFixed(1)}%){stock.orbLowRetestWickTravelPct !== undefined ? ` / Wick ${stock.orbLowRetestWickTravelPct.toFixed(0)}%` : ''}
                          </span>
                        ) : stock.orbLowRetestCandlesCount > 0 ? (
                          <span className="text-cyan-200 bg-cyan-950/60 border border-cyan-500/40 px-2 py-0.5 rounded-lg text-[10px]">
                            {stock.orbLowRetestCandlesCount}-Candle Wick Retest
                          </span>
                        ) : null}
                        {stock.orbLowTriggerReason && (
                          <span className="text-amber-200 bg-amber-950/60 border border-amber-500/40 px-2 py-0.5 rounded-lg text-[10px]">
                            {stock.orbLowTriggerReason}
                          </span>
                        )}
                        <span className="text-slate-300 font-medium">Power: <strong className="text-amber-300">{stock.bouncePowerScore}/100</strong></span>
                        <span className="text-white font-black bg-slate-900/90 px-2 py-0.5 rounded-lg border border-slate-700">@{stock.orbLowBounceTime}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 📈 BOUNCE CANDLE STRENGTH BANNER */}
                {stock.hasBounceCandleStrength && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-indigo-950/70 to-slate-950 border-b border-indigo-500/40 text-xs font-mono text-indigo-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-indigo-400 animate-pulse" />
                      <span>{stock.bounceCandleDetails || 'Bounce Candle Strength Confirmed'}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-300 font-medium">Score: <strong className="text-amber-300">{stock.bounceCandleScore}/100</strong></span>
                      <span className="text-slate-500">@</span>
                      <span className="text-white font-black">{stock.bounceCandleTime}</span>
                    </div>
                  </div>
                )}

                {/* 🚀 ORB ZERO REVERSAL BANNER */}
                {stock.hasOrbZeroReversal && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-amber-950/70 to-slate-950 border-b border-amber-500/40 text-xs font-mono text-amber-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-amber-400 animate-pulse" />
                      <span>Zero Reversal &amp; Higher High Confirmed:</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-amber-500/20 border border-amber-400 rounded-lg">
                      @{stock.zeroReversalTime}
                    </strong>
                  </div>
                )}

                {/* 🔥 STRONG BOUNCE SIGNAL CANDLE VOLUME & SCORING BANNER */}
                {(stock.hasStrongBullishBounce || stock.hasStrongBearishBounce) && (
                  <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950/90 to-slate-950 border-b border-indigo-500/50 space-y-3 font-mono shadow-inner">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-cyan-400 uppercase tracking-widest block font-sans font-black">
                          {stock.hasStrongBullishBounce ? '🟢 Bullish Signal Candle Volume' : '🔴 Bearish Signal Candle Volume'}
                        </span>
                        <span className="text-3xl font-black text-cyan-200 tracking-tight drop-shadow">
                          {(stock.strongBounceVolume || 0).toLocaleString()} <span className="text-xs font-sans text-cyan-300">shares</span>
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-bold">Signal Time &amp; Classification</span>
                        <span className="text-lg font-black text-amber-300 block">
                          @{stock.strongBounceTime}
                        </span>
                        <span className={`text-xs font-black px-2 py-0.5 rounded-full uppercase ${
                          stock.strongBounceClassification === 'VERY STRONG' ? 'bg-emerald-500 text-slate-950' :
                          stock.strongBounceClassification === 'STRONG' ? 'bg-cyan-500 text-slate-950' : 'bg-amber-500 text-slate-950'
                        }`}>
                          {stock.strongBounceClassification || 'STRONG'} ({stock.strongBounceScore || 75}/100)
                        </span>
                      </div>
                    </div>

                    {/* Confluence Passed / Failed Breakdown */}
                    {stock.strongBounceDetails && (
                      <div className="bg-slate-950/80 border border-indigo-500/30 rounded-xl p-3 space-y-2 text-[11px]">
                        <div>
                          <span className="text-emerald-400 font-bold block mb-1">✅ Passed Confluences ({stock.strongBounceDetails.passedFilters?.length || 0}):</span>
                          <div className="flex flex-wrap gap-1">
                            {stock.strongBounceDetails.passedFilters?.map((f: string, i: number) => (
                              <span key={i} className="bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 px-2 py-0.5 rounded-md text-[10px]">
                                {f}
                              </span>
                            ))}
                          </div>
                        </div>
                        {stock.strongBounceDetails.failedFilters && stock.strongBounceDetails.failedFilters.length > 0 && (
                          <div>
                            <span className="text-rose-400 font-bold block mb-1">❌ Failed Confluences ({stock.strongBounceDetails.failedFilters.length}):</span>
                            <div className="flex flex-wrap gap-1">
                              {stock.strongBounceDetails.failedFilters.map((f: string, i: number) => (
                                <span key={i} className="bg-rose-950/60 border border-rose-500/40 text-rose-300 px-2 py-0.5 rounded-md text-[10px]">
                                  {f}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 🔥 BOUNCE GREAT BANNER */}
                {stock.hasBounceGreat && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-rose-950/70 to-slate-950 border-b border-rose-500/40 text-xs font-mono text-rose-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Flame className="w-4 h-4 text-rose-400 fill-rose-400 animate-pulse" />
                      <span>🔥 Bounce Great (One-Direction Momentum):</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-rose-500/20 border border-rose-400 rounded-lg">
                      @{stock.bounceGreatTime}
                    </strong>
                  </div>
                )}

                {/* 🚀 FULLY BULLISH HIGH CONVICTION BANNER */}
                {stock.isFullyBullish && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-emerald-950/90 to-slate-950 border-b border-emerald-500/60 text-xs font-mono text-emerald-200 flex items-center justify-between shadow">
                    <span className="font-black flex items-center gap-1.5 uppercase tracking-wide text-emerald-300">
                      <Zap className="w-4 h-4 text-emerald-400 fill-emerald-400 animate-pulse" />
                      <span>🚀 Fully Bullish High Conviction Breakout</span>
                    </span>
                    <strong className="text-emerald-300 bg-emerald-500/20 border border-emerald-400 px-2 py-0.5 rounded-lg">
                      RSI {stock.rsi} • VWAP &amp; EMA9 OK
                    </strong>
                  </div>
                )}

                {/* ⚡ EARLY IGNITION BANNER */}
                {stock.isEarlyIgnition && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-amber-950/90 to-slate-950 border-b border-amber-500/60 text-xs font-mono text-amber-200 flex items-center justify-between shadow">
                    <span className="font-black flex items-center gap-1.5 uppercase tracking-wide text-amber-300">
                      <Sparkles className="w-4 h-4 text-amber-400 animate-bounce" />
                      <span>⚡ Early Ignition Breakout ({stock.breakMinutesFromOpen}m)</span>
                    </span>
                    <strong className="text-amber-200 bg-amber-500/20 border border-amber-400 px-2 py-0.5 rounded-lg">
                      Early Setup
                    </strong>
                  </div>
                )}

                {/* 🛡️ CONFIRMED SIGNAL BANNER */}
                {stock.isConfirmedSignal && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-purple-950/90 to-slate-950 border-b border-purple-500/60 text-xs font-mono text-purple-200 flex items-center justify-between shadow">
                    <span className="font-black flex items-center gap-1.5 uppercase tracking-wide text-purple-300">
                      <ShieldCheck className="w-4 h-4 text-purple-400" />
                      <span>🛡️ Bullish/Bearish Confirmed Signal</span>
                    </span>
                    <strong className="text-purple-200 bg-purple-500/20 border border-purple-400 px-2 py-0.5 rounded-lg">
                      Tested &amp; Respected
                    </strong>
                  </div>
                )}

                {/* ⚡ ORB LIGHTNING SCALP BANNER */}
                {stock.hasLightningScalp && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-cyan-950/70 to-slate-950 border-b border-cyan-500/40 text-xs font-mono text-cyan-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-cyan-400 fill-cyan-400 animate-bounce" />
                      <span>⚡ Lightning Scalp Setup ({stock.breakMinutesFromOpen}m from open, {stock.orbHeightPct}% height):</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-cyan-500/20 border border-cyan-400 rounded-lg">
                      @{stock.orbBreakTime}
                    </strong>
                  </div>
                )}

                {/* 🚀 NO RETEST / PURE ROCKET BANNER */}
                {stock.hasNoRetest && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-purple-950/70 to-slate-950 border-b border-purple-500/40 text-xs font-mono text-purple-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <ArrowUpRight className="w-4 h-4 text-purple-400 animate-pulse" />
                      <span>🚀 No Retest / Pure Rocket Run (Never Touched Back):</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-purple-500/20 border border-purple-400 rounded-lg">
                      @{stock.noRetestTime}
                    </strong>
                  </div>
                )}

                {/* ⚡ BREAK & CONTINUE BANNER */}
                {stock.hasBreakAndContinue && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-amber-950/70 to-slate-950 border-b border-amber-500/40 text-xs font-mono text-amber-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-amber-400 fill-amber-400 animate-pulse" />
                      <span>⚡ Break &amp; Continue (ORB Break @ {stock.orbBreakTime} ➔ Retest &amp; Volume Reversal):</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-amber-500/20 border border-amber-400 rounded-lg">
                      @{stock.breakAndContinueTime}
                    </strong>
                  </div>
                )}

                {/* 📊 ORB WITH VOLUME BANNER */}
                {stock.hasOrbWithVolume && (
                  <div className="px-4 py-2.5 bg-gradient-to-r from-slate-950 via-emerald-950/70 to-slate-950 border-b border-emerald-500/40 text-xs font-mono text-emerald-200 flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Activity className="w-4 h-4 text-emerald-400 animate-pulse" />
                      <span>📊 ORB with 1x+ Volume &amp; Closing Above Prev Day High:</span>
                    </span>
                    <strong className="text-white font-black text-xs px-2 py-0.5 bg-emerald-500/20 border border-emerald-400 rounded-lg">
                      @{stock.orbWithVolumeTime}
                    </strong>
                  </div>
                )}

                {/* ORB Metrics Grid (High, Low, Height %, Break %) */}
                <div className="p-4 space-y-3 flex-1">
                  {/* FOLLOW CONFIDENCE BADGE (IF FOLLOWED) */}
                  {isFollowed && (() => {
                    const rsiInFavor = isBull ? (stock.rsi >= 50) : (stock.rsi <= 50);
                    const vwapInFavor = isBull ? ((stock.closePrice || 0) >= stock.vwap) : ((stock.closePrice || 0) <= stock.vwap);
                    const isConfidenceInFavor = rsiInFavor && vwapInFavor;
                    return (
                      <div className={`p-3 rounded-xl border flex items-center justify-between text-xs font-mono font-bold ${
                        isConfidenceInFavor 
                          ? (isBull ? 'bg-emerald-950/90 border-emerald-500 text-emerald-300 shadow-lg shadow-emerald-500/20' : 'bg-rose-950/90 border-rose-500 text-rose-300 shadow-lg shadow-rose-500/20')
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}>
                        <span className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 shrink-0 text-amber-300" />
                          <span>Follow Confidence: {isConfidenceInFavor ? (isBull ? 'RSI & VWAP Bullish IN FAVOR 🟢' : 'RSI & VWAP Bearish IN FAVOR 🔴') : 'Evaluating Data...'}</span>
                        </span>
                        <span className="text-[10px] bg-slate-900 px-2 py-0.5 rounded text-amber-300 font-black">ACTIVE</span>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                      <span className="text-slate-400 text-[10px] block font-sans">ORB High Level</span>
                      <strong className="text-emerald-400 text-sm font-black">₹{stock.orbHigh}</strong>
                    </div>
                    <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                      <span className="text-slate-400 text-[10px] block font-sans">ORB Low Level</span>
                      <strong className="text-rose-400 text-sm font-black">₹{stock.orbLow}</strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    <div className={`p-2.5 rounded-xl border ${isBull ? 'bg-emerald-950/40 border-emerald-800/60' : 'bg-rose-950/40 border-rose-800/60'}`}>
                      <span className="text-slate-400 text-[10px] block font-sans">{isBull ? 'Break % Above High' : 'Break % Below Low'}</span>
                      <strong className={`text-sm font-black ${breakPct >= 3.0 ? 'text-amber-300 animate-pulse' : isBull ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {breakPct > 0 ? '+' : ''}{breakPct.toFixed(2)}% {breakPct >= 3.0 ? '🔥' : ''}
                      </strong>
                    </div>
                    <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                      <span className="text-slate-400 text-[10px] block font-sans">ORB Height %</span>
                      <strong className="text-amber-300 text-sm font-black">+{stock.orbHeightPct.toFixed(2)}%</strong>
                    </div>
                  </div>

                  {/* Technical Formulas (RSI, VWAP, ADX) */}
                  <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs font-mono">
                    <div className="flex items-center space-x-1.5">
                      <Activity className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="text-slate-400">RSI:</span>
                      <span className={`font-bold ${stock.rsi >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>{stock.rsi}</span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <span className="text-slate-400">VWAP:</span>
                      <span className="text-white font-bold">₹{stock.vwap}</span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <span className="text-slate-400">ADX:</span>
                      <span className="text-amber-300 font-bold">{stock.adx}</span>
                    </div>
                  </div>
                </div>

                {/* Footer Action: Follow & Refresh Buttons at the bottom */}
                <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-slate-400 text-[11px] hidden sm:inline">15m Analysis &amp; Sizer</span>
                  <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
                    {/* Follow Toggle Button */}
                    <button
                      onClick={(e) => toggleFollow(stock, e)}
                      title={isFollowed ? 'Following (Auto-fetching every 2 mins from Dhan API)' : 'Click to Follow stock (Fetches data immediately & every 2 mins)'}
                      className={`px-3 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center space-x-1 cursor-pointer min-h-[38px] ${
                        isFollowed 
                          ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30' 
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isFollowed ? 'fill-slate-950' : ''}`} />
                      <span>{isFollowed ? 'Following ON' : 'Follow'}</span>
                    </button>

                    {/* Per-Stock Refresh */}
                    {onFetchSingleStock && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onFetchSingleStock(stock);
                        }}
                        disabled={stock.isLoading}
                        title="Immediately fetch live data from Dhan API for this stock"
                        className="px-3 py-2 text-blue-300 hover:text-white hover:bg-blue-600/40 bg-blue-950/80 border border-blue-800/60 rounded-lg text-xs font-bold transition-colors cursor-pointer min-h-[38px] flex items-center space-x-1"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${stock.isLoading ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    )}

                    {/* Dhan Chart Button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openDhanChart(stock);
                      }}
                      className="px-3 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white rounded-lg text-xs font-black shadow-md transition-all cursor-pointer min-h-[38px] flex items-center space-x-1"
                      title="Open Dhan Chart & Web Trading Platform"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Dhan Chart</span>
                    </button>

                    {/* Shall I Take This Button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setShallITakeThisStock(stock);
                      }}
                      className="px-3 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white rounded-lg text-xs font-black shadow-md transition-all cursor-pointer min-h-[38px] flex items-center space-x-1"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Shall I take this</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </div>
      </div>

      {/* 🧠 SHALL I TAKE THIS - INSTITUTIONAL TRADE EXPLAINER MODAL */}
      {shallITakeThisStock && (() => {
        const isBull = determineIsBullForTab(activeTab, shallITakeThisStock);
        const breakPct = isBull ? (shallITakeThisStock.breakPctAbove || 0) : (shallITakeThisStock.breakPctBelow || 0);
        const breakHeight = shallITakeThisStock.breakVsHeightPct || 0;
        const lotSz = shallITakeThisStock.lotSize || 250;
        const ltp = shallITakeThisStock.closePrice || 100;
        const breakTime = shallITakeThisStock.orbBreakTime || '-';
        const tradeDir = isBull ? 'Bullish Breakout (Long 🟢)' : 'Bearish Breakdown (Short 🔴)';

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in" onClick={() => setShallITakeThisStock(null)}>
            <div className="bg-slate-900 border border-indigo-500/40 rounded-2xl max-w-lg w-full p-6 text-white shadow-2xl space-y-5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div className="flex items-center space-x-2.5">
                  <div className="p-2.5 bg-indigo-600/30 rounded-xl border border-indigo-400/40">
                    <Sparkles className="w-5 h-5 text-indigo-400 animate-pulse" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black tracking-tight">Shall I Take This Trade?</h3>
                    <p className="text-xs text-indigo-200 font-mono">{shallITakeThisStock.symbol} ({shallITakeThisStock.companyName})</p>
                  </div>
                </div>
                <button
                  onClick={() => setShallITakeThisStock(null)}
                  className="w-8 h-8 rounded-xl bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center font-bold"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-3.5 font-mono text-xs">
                {/* 1. When ORB hit */}
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 font-sans">1. When ORB Hit:</span>
                  <strong className="text-amber-300 font-black">{breakTime} ({shallITakeThisStock.breakMinutesFromOpen}m from open)</strong>
                </div>

                {/* 2. Trade Direction */}
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 font-sans">2. Trade Bias:</span>
                  <strong className={isBull ? 'text-emerald-400 font-black' : 'text-rose-400 font-black'}>{tradeDir}</strong>
                </div>

                {/* 3. Stock Price */}
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 font-sans">3. Stock Price (LTP):</span>
                  <strong className="text-white font-black text-sm">₹{ltp.toFixed(2)} ({shallITakeThisStock.pctChange >= 0 ? '+' : ''}{shallITakeThisStock.pctChange?.toFixed(2)}%)</strong>
                </div>

                {/* 4. Break% Height */}
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 font-sans">4. Break % in Height:</span>
                  <strong className="text-cyan-300 font-black">{breakHeight.toFixed(1)}% of ORB Height (Initial Break: {breakPct.toFixed(2)}%)</strong>
                </div>

                {/* 5. Lot Size */}
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 font-sans">5. F&amp;O Lot Size:</span>
                  <strong className="text-indigo-300 font-black">{lotSz.toLocaleString('en-IN')} shares</strong>
                </div>

                {/* 6. Is it a guaranteed profitable trade? */}
                <div className="bg-gradient-to-br from-amber-950/80 via-slate-950 to-amber-950/80 p-4 rounded-xl border border-amber-500/50 space-y-2">
                  <div className="flex items-center space-x-2 text-amber-300 font-bold font-sans">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>6. Is it a guaranteed profitable trade?</span>
                  </div>
                  <p className="text-slate-300 text-[11px] font-sans leading-relaxed">
                    <strong>No trade in the stock market is 100% guaranteed.</strong> While this setup meets strict institutional Opening Range Breakout (ORB) criteria (RSI, VWAP, Volume, and Height Expansion), market conditions can shift rapidly. Always enforce strict risk management, appropriate position sizing, and a stop-loss near the ORB level.
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setShallITakeThisStock(null)}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition-all shadow-lg cursor-pointer"
                >
                  Got It
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 🚀 ORB LOW SUPPORT BOUNCE ENTRY POPUNDER TICKER BAR */}
      {activeTab === 'orb_low_bounce' && (
        <div className="fixed bottom-0 left-0 w-full z-50 bg-slate-950 border-t-2 border-emerald-500 shadow-[0_-15px_40px_rgba(16,185,129,0.4)] px-4 py-3 text-white overflow-hidden pointer-events-auto">
          <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-center justify-between gap-3">
            <div className="flex items-center space-x-3 shrink-0 bg-emerald-950/80 px-3 py-1.5 rounded-xl border border-emerald-500/50">
              <span className="p-1.5 bg-emerald-500 text-slate-950 rounded-lg animate-pulse shrink-0">
                <ShieldCheck className="w-4 h-4 font-black" />
              </span>
              <div className="text-xs font-black text-emerald-300 uppercase tracking-wider flex items-center gap-2">
                <span>⚡ ORB Low Support Bounce Ticker</span>
                <span className="bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded text-[10px] border border-emerald-500/40 font-mono">
                  {processedOrbStocks.filter(s => s.hasOrbLowBounce).length} Active Setups (All Rules Met)
                </span>
              </div>
            </div>

            {/* Speed Control (+ / -) */}
            <div className="flex items-center gap-2 bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-700 text-xs font-mono shrink-0">
              <span className="text-slate-400">Speed:</span>
              <button 
                onClick={() => setTickerSpeed(prev => Math.max(15, prev - 5))}
                className="w-6 h-6 bg-slate-800 hover:bg-slate-700 text-emerald-400 font-black rounded flex items-center justify-center cursor-pointer shadow"
                title="Speed Up (-)"
              >
                -
              </button>
              <span className="font-bold text-amber-300 w-8 text-center">{tickerSpeed}s</span>
              <button 
                onClick={() => setTickerSpeed(prev => Math.min(100, prev + 5))}
                className="w-6 h-6 bg-slate-800 hover:bg-slate-700 text-rose-400 font-black rounded flex items-center justify-center cursor-pointer shadow"
                title="Slow Down (+)"
              >
                +
              </button>
            </div>

            <div className="flex-1 overflow-hidden relative w-full lg:w-auto">
              {processedOrbStocks.filter(s => s.hasOrbLowBounce).length === 0 ? (
                <div className="text-xs text-slate-400 italic py-1 text-center font-mono">
                  ⏳ Scanning live session candles for ORB Low Support Bounce setups...
                </div>
              ) : (
                <div className="overflow-x-auto scrollbar-none flex items-center gap-3 py-1 animate-marquee whitespace-nowrap" style={{ animationDuration: `${tickerSpeed}s` }}>
                  {(() => {
                    const prioritizedOrbLow = processedOrbStocks
                      .filter(s => s.hasOrbLowBounce)
                      .sort((a, b) => (b.orbLowBounceCrossedRetest ? 1 : 0) - (a.orbLowBounceCrossedRetest ? 1 : 0));
                    return prioritizedOrbLow.concat(prioritizedOrbLow);
                  })().map((stock, idx) => {
                    const isBull = stock.orbBounceType === 'BULLISH_SUPPORT_BOUNCE';
                    return (
                      <div 
                        key={`${stock.symbol}-${idx}`} 
                        onClick={() => onSelectStockDetail(stock)}
                        className={`bg-slate-900 border ${stock.orbLowBounceCrossedRetest ? 'border-amber-400 ring-1 ring-amber-400/50' : isBull ? 'border-emerald-500/85 hover:border-emerald-400 shadow-emerald-950/60' : 'border-rose-500/85 hover:border-rose-400 shadow-rose-950/60'} rounded-2xl p-3.5 flex flex-col gap-2.5 font-mono text-xs shrink-0 shadow-2xl transition-all cursor-pointer w-80`}
                      >
                        {/* Row 1: Time, Direction, Signal Strength */}
                        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                          <div className="flex items-center gap-2">
                            <div className={`flex items-center gap-1 px-2 py-0.5 rounded-lg ${isBull ? 'bg-emerald-500 text-slate-950' : 'bg-rose-500 text-slate-950'} font-black text-xs`}>
                              <Clock className="w-3 h-3 animate-pulse" />
                              <span>{stock.orbLowBounceTime}</span>
                            </div>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${isBull ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40' : 'bg-rose-950 text-rose-300 border border-rose-500/40'}`}>
                              {isBull ? '🟢 BULLISH SIGNAL' : '🔴 BEARISH SIGNAL'}
                            </span>
                          </div>
                          <div className="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded font-black text-[10px]">
                            ⚡ Strength: {stock.bouncePowerScore}/100
                          </div>
                        </div>

                        {/* Row 2: Symbol & Price */}
                        <div className="flex items-center justify-between">
                          <div>
                            <strong className="text-white font-black text-sm">{stock.symbol}</strong>
                            <p className="text-[10px] text-slate-400 font-sans truncate max-w-[140px]">{stock.companyName}</p>
                          </div>
                          <div className="text-right">
                            <strong className="text-white font-black text-sm">₹{stock.closePrice?.toFixed(2)}</strong>
                            <span className={`block text-[10px] font-bold ${stock.pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {stock.pctChange >= 0 ? '+' : ''}{stock.pctChange?.toFixed(2)}%
                            </span>
                          </div>
                        </div>

                        {/* Row 3: ORB Levels & Break % */}
                        <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-950 p-2 rounded-xl border border-slate-800">
                          <div>
                            <span className="text-slate-400 text-[9px] block">ORB High / Low</span>
                            <span className="text-emerald-400 font-bold">₹{stock.orbHigh}</span> / <span className="text-rose-400 font-bold">₹{stock.orbLow}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[9px] block">Break &amp; Height</span>
                            <span className="text-amber-300 font-bold">{stock.breakPctAbove > 0 ? `+${stock.breakPctAbove}%` : `+${stock.breakPctBelow}%`}</span> ({stock.orbHeightPct}%)
                          </div>
                        </div>

                        {/* Row 4: Technicals & Rally */}
                        <div className="flex items-center justify-between text-[10px] text-slate-300 pt-1 border-t border-slate-800">
                          <span>RSI: <strong className={stock.rsi >= 50 ? 'text-emerald-400' : 'text-rose-400'}>{stock.rsi}</strong></span>
                          <span>VWAP: <strong>₹{stock.vwap}</strong></span>
                          <span>ADX: <strong className="text-amber-300">{stock.adx}</strong></span>
                          <span className="text-emerald-300 font-bold">+{stock.rallyExpansionPct}% 🚀</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
