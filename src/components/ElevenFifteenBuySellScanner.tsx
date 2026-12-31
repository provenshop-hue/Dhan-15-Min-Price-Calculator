import React, { useState, useMemo, useRef, useCallback } from 'react';
import { StockCalculated, DhanApiCredentials } from '../types';
import { openDhanChart } from '../utils/dhanChartHelper';
import { Intraday15mBar, getIstNowInfo } from '../utils/rsiFiftyCrossover';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Search,
  Clock,
  ExternalLink,
  AlertTriangle,
  Square,
  Calendar,
  SlidersHorizontal,
  ShieldCheck,
  Zap
} from 'lucide-react';

interface ElevenFifteenBuySellScannerProps {
  stocks: StockCalculated[];
  credentials: DhanApiCredentials;
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
  onOpenSettings?: () => void;
  onDateChange?: (newDate: string) => void;
}

interface Aggregated1hCandle {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  barsCount: number;
  dateStr: string;
  label: string;
}

interface ElevenFifteenItem {
  stock: StockCalculated;
  bias: 'BULLISH' | 'BEARISH';
  prevDateStr: string;
  prevLast1h: Aggregated1hCandle;
  first1h: Aggregated1hCandle;
  second1h: Aggregated1hCandle;
  /** Gap down between prev day last 1H close and today's 1st 1H open (%) */
  gapDownPct: number;
  /** Untouched clearance between prev day last 1H low and today's 1st 1H high (₹ & %) */
  untouchedGapPts: number;
  untouchedGapPct: number;
  /** First 1H candle metrics */
  firstRange: number;
  firstBody: number;
  firstLowerWick: number;
  firstLowerWickPctOfRange: number;
  firstLowerWickToBodyRatio: number;
  /** Second 1H candle metrics */
  secondRange: number;
  secondBody: number;
  secondToFirstRangePct: number;
  isSecondGreen: boolean;
  isSecondComplete: boolean;
  /** Bullish momentum classification for stocks holding above 1st candle low */
  hasBullishMomentum: boolean;
  momentumScore: number;
  timingStr: string;
  reason: string;
}

interface CachedMultiDayBars {
  bars: Intraday15mBar[];
  latestAvailableDate: string | null;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function aggregateBars(bars: Intraday15mBar[], dateStr: string, label: string): Aggregated1hCandle | null {
  if (!bars || bars.length === 0) return null;
  const open = bars[0].open;
  let high = bars[0].high;
  let low = bars[0].low;
  let volume = 0;
  for (const b of bars) {
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
    volume += b.volume || 0;
  }
  const close = bars[bars.length - 1].close;
  return {
    open: round2(open),
    high: round2(high),
    low: round2(low),
    close: round2(close),
    volume: Math.round(volume),
    barsCount: bars.length,
    dateStr,
    label
  };
}

function evaluateElevenFifteenSetup(params: {
  stock: StockCalculated;
  bars: Intraday15mBar[];
  targetDate: string;
  minLowerWickPct: number;
  maxSecondCandlePct: number;
}): { item: ElevenFifteenItem | null; hasTargetDayBars: boolean; statusTag?: 'NO_PREV' | 'NO_GAP' | 'NOT_RED' | 'SHORT_WICK' | 'NO_2ND' | 'LARGE_2ND' } {
  const { stock, bars, targetDate, minLowerWickPct, maxSecondCandlePct } = params;

  const targetBars = bars.filter((b) => b.dateStr === targetDate);
  if (targetBars.length === 0) {
    return { item: null, hasTargetDayBars: false };
  }

  // Find the most recent trading day strictly before targetDate
  const priorDates = Array.from(new Set(bars.filter((b) => b.dateStr < targetDate).map((b) => b.dateStr))).sort();
  if (priorDates.length === 0) {
    return { item: null, hasTargetDayBars: true, statusTag: 'NO_PREV' };
  }
  const prevDateStr = priorDates[priorDates.length - 1];
  const prevDayBars = bars.filter((b) => b.dateStr === prevDateStr);
  // Last 1-hour candle of the previous trading day (14:30-15:30 IST, i.e., last 4 15m bars)
  const prevLastHourSlice = prevDayBars.slice(-4);
  const prevLast1h = aggregateBars(prevLastHourSlice, prevDateStr, 'Prev Last 1H');
  if (!prevLast1h) {
    return { item: null, hasTargetDayBars: true, statusTag: 'NO_PREV' };
  }

  // Today's 1st 1H candle: 09:15 to 10:15 (15m bars starting 09:15, 09:30, 09:45, 10:00)
  const firstBars = targetBars.filter((b) => {
    const mins = b.hours * 60 + b.minutes;
    return mins >= 9 * 60 + 15 && mins < 10 * 60 + 15;
  });
  // Today's 2nd 1H candle: 10:15 to 11:15 (15m bars starting 10:15, 10:30, 10:45, 11:00)
  const secondBars = targetBars.filter((b) => {
    const mins = b.hours * 60 + b.minutes;
    return mins >= 10 * 60 + 15 && mins < 11 * 60 + 15;
  });

  const first1h = aggregateBars(firstBars, targetDate, '09:15–10:15');
  const second1h = aggregateBars(secondBars, targetDate, '10:15–11:15');
  if (!first1h) {
    return { item: null, hasTargetDayBars: true, statusTag: 'NO_GAP' };
  }

  // Condition 1: Gap down completely untouched by previous day's last 1-hour candle
  // Entire 1st 1H candle (including upper wick) must be strictly below prev day's last 1H low
  const isUntouchedGapDown = first1h.high < prevLast1h.low;
  if (!isUntouchedGapDown) {
    return { item: null, hasTargetDayBars: true, statusTag: 'NO_GAP' };
  }

  // Condition 2: First 1H candle must be RED (Close < Open)
  const isFirstRed = first1h.close < first1h.open;
  if (!isFirstRed) {
    return { item: null, hasTargetDayBars: true, statusTag: 'NOT_RED' };
  }

  // Condition 3: First 1H red candle must have a LONG LOWER WICK
  const firstRange = first1h.high - first1h.low;
  const firstBody = first1h.open - first1h.close;
  const firstLowerWick = first1h.close - first1h.low;
  if (firstRange <= 0) {
    return { item: null, hasTargetDayBars: true, statusTag: 'SHORT_WICK' };
  }
  const lowerWickPctOfRange = (firstLowerWick / firstRange) * 100;
  if (lowerWickPctOfRange < minLowerWickPct) {
    return { item: null, hasTargetDayBars: true, statusTag: 'SHORT_WICK' };
  }

  // Need 2nd 1H candle (10:15–11:15)
  if (!second1h) {
    return { item: null, hasTargetDayBars: true, statusTag: 'NO_2ND' };
  }

  // Condition 4: Second 1H candle (10:15–11:15) must be a SMALL candle relative to 1st 1H candle
  const secondRange = second1h.high - second1h.low;
  const secondBody = Math.abs(second1h.close - second1h.open);
  const secondToFirstRangePct = firstRange > 0 ? (secondRange / firstRange) * 100 : 999;
  if (secondToFirstRangePct > maxSecondCandlePct) {
    return { item: null, hasTargetDayBars: true, statusTag: 'LARGE_2ND' };
  }

  // Signal Direction:
  // Closed strictly below 1st 1H candle's lower wick (first1h.low) => BEARISH
  // Did NOT close below 1st 1H candle's lower wick => BULLISH (Momentum / Hold)
  const isBearishBreak = second1h.close < first1h.low;
  const bias: 'BULLISH' | 'BEARISH' = isBearishBreak ? 'BEARISH' : 'BULLISH';

  // Bullish Momentum scoring (for stocks holding above first1h.low)
  const isSecondGreen = second1h.close >= second1h.open;
  const closePosInSecond = secondRange > 0 ? (second1h.close - second1h.low) / secondRange : 0.5;
  const holdsAboveFirstClose = second1h.close >= first1h.close;
  const holdsMidWick = second1h.close >= first1h.low + firstLowerWick * 0.5;

  let momentumScore = 40;
  if (!isBearishBreak) {
    if (isSecondGreen) momentumScore += 25;
    if (closePosInSecond >= 0.6) momentumScore += 15;
    else if (closePosInSecond >= 0.45) momentumScore += 8;
    if (holdsAboveFirstClose) momentumScore += 12;
    else if (holdsMidWick) momentumScore += 7;
    if (lowerWickPctOfRange >= 45) momentumScore += 8;
  } else {
    momentumScore = Math.max(0, 30 - Math.round(((first1h.low - second1h.close) / first1h.low) * 1000));
  }
  momentumScore = Math.min(100, Math.max(0, momentumScore));

  const hasBullishMomentum = !isBearishBreak && (isSecondGreen || closePosInSecond >= 0.5 || holdsMidWick);

  const untouchedGapPts = round2(prevLast1h.low - first1h.high);
  const untouchedGapPct = prevLast1h.low > 0 ? round2((untouchedGapPts / prevLast1h.low) * 100) : 0;
  const gapDownPct = prevLast1h.close > 0 ? round2(((first1h.open - prevLast1h.close) / prevLast1h.close) * 100) : 0;
  const firstLowerWickToBodyRatio = firstBody > 0 ? round2(firstLowerWick / firstBody) : 0;

  const reason = isBearishBreak
    ? `Untouched gap down (${untouchedGapPct}% below prev last 1H low ₹${prevLast1h.low.toFixed(2)}), red 1H with ${lowerWickPctOfRange.toFixed(0)}% lower wick, small 2nd 1H (${secondToFirstRangePct.toFixed(0)}% of 1st) CLOSED BELOW lower wick ₹${first1h.low.toFixed(2)}.`
    : `Untouched gap down (${untouchedGapPct}% below prev last 1H low ₹${prevLast1h.low.toFixed(2)}), red 1H with ${lowerWickPctOfRange.toFixed(0)}% lower wick, small 2nd 1H (${secondToFirstRangePct.toFixed(0)}% of 1st) HELD ABOVE ₹${first1h.low.toFixed(2)}${isSecondGreen ? ' with green bullish momentum' : ' showing wick defense'}.`;

  return {
    hasTargetDayBars: true,
    item: {
      stock,
      bias,
      prevDateStr,
      prevLast1h,
      first1h,
      second1h,
      gapDownPct,
      untouchedGapPts,
      untouchedGapPct,
      firstRange: round2(firstRange),
      firstBody: round2(firstBody),
      firstLowerWick: round2(firstLowerWick),
      firstLowerWickPctOfRange: round2(lowerWickPctOfRange),
      firstLowerWickToBodyRatio,
      secondRange: round2(secondRange),
      secondBody: round2(secondBody),
      secondToFirstRangePct: round2(secondToFirstRangePct),
      isSecondGreen,
      isSecondComplete: second1h.barsCount >= 4,
      hasBullishMomentum,
      momentumScore,
      timingStr: '11:15 AM',
      reason
    }
  };
}

export function ElevenFifteenBuySellScanner({
  stocks,
  credentials,
  onSelectStockDetail,
  onOpenPositionSizer,
  onOpenSettings,
  onDateChange
}: ElevenFifteenBuySellScannerProps) {
  const [activeTab, setActiveTab] = useState<'BULLISH' | 'BEARISH'>('BULLISH');
  const [bullishMomentumOnly, setBullishMomentumOnly] = useState<boolean>(false);
  const [minLowerWickPct, setMinLowerWickPct] = useState<number>(35);
  const [maxSecondCandlePct, setMaxSecondCandlePct] = useState<number>(65);
  const [scanLimit, setScanLimit] = useState<number>(0); // 0 = All F&O stocks
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [scannedCount, setScannedCount] = useState<number>(0);
  const [totalToScan, setTotalToScan] = useState<number>(0);
  const [failedCount, setFailedCount] = useState<number>(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [hasScannedOnce, setHasScannedOnce] = useState<boolean>(false);
  const [lastScannedAt, setLastScannedAt] = useState<string | null>(null);
  const [latestAvailableDateHint, setLatestAvailableDateHint] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<Record<string, CachedMultiDayBars>>({});

  const abortRef = useRef<AbortController | null>(null);

  const activeDate = useMemo(() => {
    return credentials.date || getIstNowInfo().dateStr;
  }, [credentials.date]);

  const stockBySymbol = useMemo(() => {
    const map = new Map<string, StockCalculated>();
    for (const s of stocks) map.set(s.symbol, s);
    return map;
  }, [stocks]);

  const handleStopScan = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsScanning(false);
    setProgressText('Scan stopped.');
  }, []);

  const handleFetch1hCandles = useCallback(async () => {
    setErrorBanner(null);
    setLatestAvailableDateHint(null);

    if (!credentials.accessToken || !credentials.clientId) {
      setErrorBanner('Dhan API credentials are required to fetch 1-hour candle history. Open Settings to configure your Client ID and Access Token.');
      return;
    }

    if (stocks.length === 0) {
      setErrorBanner('No stocks loaded to scan.');
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const targetStocks = scanLimit <= 0 ? stocks : stocks.slice(0, scanLimit);
    setIsScanning(true);
    setHasScannedOnce(true);
    setScannedCount(0);
    setTotalToScan(targetStocks.length);
    setFailedCount(0);
    setProgressText(`Fetching 15m history for ${targetStocks.length} stocks (prev day last 1H + today's 1H candles)...`);

    const nextMap: Record<string, CachedMultiDayBars> = {};
    let completed = 0;
    let errors = 0;
    let authFailed = false;
    let authErrMsg = '';
    let latestDateSeen: string | null = null;
    let anyTargetDayBars = false;

    const concurrency = 4;
    let cursor = 0;

    const fetchOne = async (stock: StockCalculated, attempt = 0): Promise<void> => {
      if (controller.signal.aborted || authFailed) return;

      const res = await fetch('/api/dhan/intraday-15m-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
          symbol: stock.symbol,
          securityId: stock.securityId,
          date: activeDate,
          lookbackDays: 15
        })
      });

      const data = await res.json().catch(() => null);

      if (res.status === 401 || data?.authError) {
        authFailed = true;
        authErrMsg = data?.error || 'Dhan Client ID or Access Token is invalid or expired.';
        controller.abort();
        return;
      }

      if (res.status === 429 && attempt < 1) {
        await new Promise((r) => setTimeout(r, 900));
        return fetchOne(stock, attempt + 1);
      }

      if (!res.ok || !data?.success || !Array.isArray(data?.bars)) {
        errors += 1;
        return;
      }

      if (data.latestAvailableDate && (!latestDateSeen || data.latestAvailableDate > latestDateSeen)) {
        latestDateSeen = data.latestAvailableDate;
      }
      if ((data.targetDayBarsCount || 0) > 0) {
        anyTargetDayBars = true;
      }

      nextMap[stock.symbol] = {
        bars: data.bars as Intraday15mBar[],
        latestAvailableDate: data.latestAvailableDate || null
      };
    };

    const workers = Array.from({ length: Math.min(concurrency, targetStocks.length) }, async () => {
      while (!controller.signal.aborted && !authFailed) {
        const idx = cursor++;
        if (idx >= targetStocks.length) break;
        const stock = targetStocks[idx];
        try {
          await fetchOne(stock);
        } catch (err: any) {
          if (err?.name !== 'AbortError') errors += 1;
        } finally {
          completed += 1;
          setScannedCount(completed);
          setFailedCount(errors);
          if (!controller.signal.aborted && !authFailed) {
            setProgressText(`Scanning ${stock.symbol} (${completed}/${targetStocks.length})...`);
          }
        }
        await new Promise((r) => setTimeout(r, 80));
      }
    });

    await Promise.all(workers);

    abortRef.current = null;
    setIsScanning(false);

    if (authFailed) {
      setErrorBanner(authErrMsg);
      setProgressText('');
      return;
    }

    if (Object.keys(nextMap).length > 0) {
      setHistoryMap((prev) => ({ ...prev, ...nextMap }));
    }

    if (!anyTargetDayBars && latestDateSeen && latestDateSeen !== activeDate) {
      setLatestAvailableDateHint(latestDateSeen);
    }

    if (Object.keys(nextMap).length === 0 && errors > 0) {
      setErrorBanner('Could not load intraday 1H candle history from Dhan API. Please verify your token or trading date.');
    }

    try {
      const timeStr = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      }).format(new Date());
      setLastScannedAt(`${timeStr} IST`);
    } catch {
      setLastScannedAt(new Date().toLocaleTimeString());
    }

    setProgressText('');
  }, [activeDate, credentials.accessToken, credentials.clientId, scanLimit, stocks]);

  // Live re-evaluation whenever wick %, small candle %, or cached history changes
  const { analyzedItems, funnel } = useMemo(() => {
    const results: ElevenFifteenItem[] = [];
    const stats = {
      evaluated: 0,
      withDayBars: 0,
      untouchedGapDown: 0,
      redFirst: 0,
      longLowerWick: 0,
      smallSecond: 0
    };

    for (const [symbol, entry] of Object.entries(historyMap) as Array<[string, CachedMultiDayBars]>) {
      const stock = stockBySymbol.get(symbol);
      if (!stock) continue;
      stats.evaluated += 1;

      const evalRes = evaluateElevenFifteenSetup({
        stock,
        bars: entry.bars,
        targetDate: activeDate,
        minLowerWickPct,
        maxSecondCandlePct
      });

      if (evalRes.hasTargetDayBars) stats.withDayBars += 1;

      if (evalRes.statusTag === 'NOT_RED') {
        stats.untouchedGapDown += 1;
      } else if (evalRes.statusTag === 'SHORT_WICK') {
        stats.untouchedGapDown += 1;
        stats.redFirst += 1;
      } else if (evalRes.statusTag === 'NO_2ND' || evalRes.statusTag === 'LARGE_2ND') {
        stats.untouchedGapDown += 1;
        stats.redFirst += 1;
        stats.longLowerWick += 1;
      } else if (evalRes.item) {
        stats.untouchedGapDown += 1;
        stats.redFirst += 1;
        stats.longLowerWick += 1;
        stats.smallSecond += 1;
        results.push(evalRes.item);
      }
    }

    return { analyzedItems: results, funnel: stats };
  }, [historyMap, stockBySymbol, activeDate, minLowerWickPct, maxSecondCandlePct]);

  const bullishItems = useMemo(
    () =>
      analyzedItems
        .filter((i) => i.bias === 'BULLISH' && (!bullishMomentumOnly || i.hasBullishMomentum))
        .sort((a, b) => b.momentumScore - a.momentumScore),
    [analyzedItems, bullishMomentumOnly]
  );

  const bearishItems = useMemo(
    () =>
      analyzedItems
        .filter((i) => i.bias === 'BEARISH')
        .sort((a, b) => a.momentumScore - b.momentumScore),
    [analyzedItems]
  );

  const filteredItems = useMemo(() => {
    const base = activeTab === 'BULLISH' ? bullishItems : bearishItems;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.stock.symbol.toLowerCase().includes(q) ||
        (item.stock.companyName || '').toLowerCase().includes(q)
    );
  }, [activeTab, bullishItems, bearishItems, searchTerm]);

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl border border-indigo-500/30 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-indigo-600/30 rounded-xl border border-indigo-400/40">
                <Clock className="w-6 h-6 text-indigo-300" />
              </div>
              <div>
                <h1 className="text-2xl font-black tracking-tight">11.15 Buy or Sell (1-Hour Engine)</h1>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-indigo-300 border border-indigo-500/30">
                    Untouched Gap Down
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-rose-300 border border-rose-500/30">
                    1st 1H Red + Long Lower Wick
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-amber-300 border border-amber-500/30">
                    Small 2nd 1H (10:15–11:15)
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-cyan-300 border border-cyan-500/30">
                    Date: {activeDate}
                  </span>
                </div>
              </div>
            </div>
            <p className="text-slate-300 text-sm max-w-3xl">
              Requires a <strong className="text-yellow-300">gap down completely untouched</strong> by the previous day&apos;s last 1H candle (1st 1H high &lt; prev last 1H low), a <strong className="text-rose-300">red 09:15–10:15 candle with a long lower wick</strong>, and a <strong className="text-amber-200">small 10:15–11:15 candle</strong>. Closes below the lower wick trigger <strong className="text-rose-400">Bearish</strong>; holds above show <strong className="text-emerald-400">Bullish Momentum</strong>.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isScanning ? (
              <button
                type="button"
                onClick={handleStopScan}
                className="bg-rose-600 hover:bg-rose-500 text-white font-bold px-5 py-3 rounded-xl text-sm transition-all flex items-center space-x-2 cursor-pointer shadow-lg shadow-rose-600/30"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>Stop ({scannedCount}/{totalToScan})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFetch1hCandles}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-5 py-3 rounded-xl text-sm transition-all flex items-center space-x-2 cursor-pointer shadow-lg shadow-indigo-600/30"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Scan Untouched 1H (11:15)</span>
              </button>
            )}
          </div>
        </div>

        {/* Adjustable Rule Thresholds */}
        <div className="relative mt-5 pt-4 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1 flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3 text-rose-400" />
              Min Lower Wick (% of 1st 1H)
            </label>
            <select
              value={minLowerWickPct}
              onChange={(e) => setMinLowerWickPct(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-mono font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-indigo-400 cursor-pointer"
            >
              <option value={25}>25% (Moderate Wick)</option>
              <option value={35}>35% (Long Wick — Default)</option>
              <option value={45}>45% (Very Long Wick)</option>
              <option value={55}>55% (Pin-Bar Wick)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Max 2nd 1H Size (% of 1st 1H)
            </label>
            <select
              value={maxSecondCandlePct}
              onChange={(e) => setMaxSecondCandlePct(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-mono font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              <option value={50}>50% (Very Small / Tight)</option>
              <option value={65}>65% (Small Candle — Default)</option>
              <option value={80}>80% (Moderately Small)</option>
              <option value={100}>100% (Smaller than 1st)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Stocks to Scan
            </label>
            <select
              value={scanLimit}
              onChange={(e) => setScanLimit(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-indigo-400 cursor-pointer"
            >
              <option value={0}>All ({stocks.length}) F&amp;O Stocks</option>
              <option value={60}>Top 60 Stocks</option>
              <option value={120}>Top 120 Stocks</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setBullishMomentumOnly((v) => !v)}
            className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              bullishMomentumOnly
                ? 'bg-emerald-600/30 text-emerald-200 border-emerald-400/60'
                : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
          >
            <Zap className={`w-3.5 h-3.5 ${bullishMomentumOnly ? 'text-emerald-300' : 'text-slate-400'}`} />
            <span>{bullishMomentumOnly ? 'Strong Momentum Only: ON' : 'Strong Momentum Only: OFF'}</span>
          </button>
        </div>
      </div>

      {/* Inline Error Banner */}
      {errorBanner && (
        <div className="bg-rose-950/90 border border-rose-500/50 text-rose-100 px-5 py-3.5 rounded-2xl text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-lg">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorBanner}</span>
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold shrink-0 cursor-pointer"
            >
              Open Settings
            </button>
          )}
        </div>
      )}

      {/* Non-trading Date Hint */}
      {!isScanning && latestAvailableDateHint && (
        <div className="bg-amber-950/80 border border-amber-500/40 text-amber-100 px-5 py-3.5 rounded-2xl text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-md">
          <div className="flex items-start gap-2.5">
            <Calendar className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <span>
              No 1H candles were returned for <strong>{activeDate}</strong>. Latest available session from Dhan is <strong>{latestAvailableDateHint}</strong>.
            </span>
          </div>
          {onDateChange && (
            <button
              type="button"
              onClick={() => onDateChange(latestAvailableDateHint)}
              className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-black shrink-0 cursor-pointer"
            >
              Switch to {latestAvailableDateHint}
            </button>
          )}
        </div>
      )}

      {/* Progress Bar */}
      {isScanning && (
        <div className="bg-slate-900 border border-indigo-500/40 rounded-2xl p-4 space-y-2 shadow-lg">
          <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-indigo-200">
            <div className="flex items-center space-x-2.5">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
              <span>{progressText}</span>
            </div>
            <span className="font-mono text-indigo-300">
              {totalToScan > 0 ? Math.round((scannedCount / totalToScan) * 100) : 0}%
            </span>
          </div>
          <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-indigo-500 to-cyan-500 h-full transition-all duration-200"
              style={{
                width: `${totalToScan > 0 ? Math.min(100, (scannedCount / totalToScan) * 100) : 0}%`
              }}
            />
          </div>
        </div>
      )}

      {/* Condition Filter Funnel Strip */}
      {hasScannedOnce && !isScanning && funnel.evaluated > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Scanned: <strong className="text-white font-mono">{funnel.evaluated}</strong>
            </span>
            <span>
              Untouched Gap Down: <strong className="text-yellow-300 font-mono">{funnel.untouchedGapDown}</strong>
            </span>
            <span>
              Red 1st 1H: <strong className="text-rose-300 font-mono">{funnel.redFirst}</strong>
            </span>
            <span>
              Long Lower Wick (≥{minLowerWickPct}%): <strong className="text-cyan-300 font-mono">{funnel.longLowerWick}</strong>
            </span>
            <span>
              Small 2nd 1H (≤{maxSecondCandlePct}%): <strong className="text-emerald-300 font-mono">{funnel.smallSecond}</strong>
            </span>
            {failedCount > 0 && (
              <span>
                Errors: <strong className="text-rose-400 font-mono">{failedCount}</strong>
              </span>
            )}
          </div>
          {lastScannedAt && <span className="font-mono text-slate-500">Updated {lastScannedAt}</span>}
        </div>
      )}

      {/* Tabs & Search */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-slate-900 p-4 rounded-2xl border border-slate-800">
        <div className="flex space-x-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('BULLISH')}
            className={`flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center space-x-2 ${
              activeTab === 'BULLISH'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-emerald-300" />
            <span>Bullish Momentum ({bullishItems.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('BEARISH')}
            className={`flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center space-x-2 ${
              activeTab === 'BEARISH'
                ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <TrendingDown className="w-4 h-4 text-rose-300" />
            <span>Bearish Breakdown ({bearishItems.length})</span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search stock symbol..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 text-sm text-white rounded-xl pl-9 pr-4 py-2 focus:outline-none focus:border-indigo-500 placeholder:text-slate-600"
          />
        </div>
      </div>

      {/* Stock Cards Grid */}
      {filteredItems.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const stk = item.stock;
            const isBull = item.bias === 'BULLISH';
            return (
              <div
                key={`${stk.symbol}_${activeDate}`}
                onClick={() => onSelectStockDetail(stk)}
                className="bg-slate-900 rounded-2xl border border-slate-800 p-5 shadow-xl hover:border-indigo-500/50 transition-all cursor-pointer flex flex-col justify-between space-y-4 group"
              >
                {/* Symbol + Big Timing Display */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-lg font-black text-white group-hover:text-indigo-400 transition-colors truncate">
                      {stk.symbol}
                    </h3>
                    <p className="text-xs text-slate-400 truncate">{stk.companyName}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span
                        className={`px-2 py-0.5 rounded font-black text-[10px] border ${
                          isBull
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                            : 'bg-rose-950 text-rose-300 border-rose-700'
                        }`}
                      >
                        {isBull
                          ? item.hasBullishMomentum
                            ? 'BULLISH MOMENTUM'
                            : 'HOLD ABOVE WICK'
                          : 'BEARISH BREAKDOWN'}
                      </span>
                      <span className="text-[11px] text-amber-300 font-mono font-bold">
                        Gap: -{item.untouchedGapPct.toFixed(2)}%
                      </span>
                    </div>
                  </div>

                  {/* Big Timing Display */}
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Signal Time</div>
                    <div className="text-lg font-mono font-black text-yellow-300 bg-slate-950 px-3 py-1 rounded-xl border border-slate-800 shadow-inner whitespace-nowrap">
                      11:15 AM
                    </div>
                    {!item.isSecondComplete && (
                      <div className="text-[10px] font-mono text-amber-400 mt-1">
                        {item.second1h.barsCount}/4 bars
                      </div>
                    )}
                  </div>
                </div>

                {/* Rule Verification Badges */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-slate-950 text-yellow-300 border border-yellow-500/30 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    Untouched ₹{item.untouchedGapPts.toFixed(2)}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 text-cyan-300 border border-cyan-500/30">
                    Wick {item.firstLowerWickPctOfRange.toFixed(0)}%
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 text-indigo-300 border border-indigo-500/30">
                    2nd Size {item.secondToFirstRangePct.toFixed(0)}%
                  </span>
                  {isBull && (
                    <span className="px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-700/60">
                      Mom {item.momentumScore}/100
                    </span>
                  )}
                </div>

                {/* 3-Candle Comparison Matrix */}
                <div className="grid grid-cols-3 gap-2 bg-slate-950 p-3 rounded-xl border border-slate-800/80 font-mono text-[11px]">
                  <div>
                    <div className="text-[9px] uppercase font-sans font-bold text-slate-500">Prev Last 1H</div>
                    <div className="text-slate-300">L: ₹{item.prevLast1h.low.toFixed(2)}</div>
                    <div className="text-slate-400">C: ₹{item.prevLast1h.close.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase font-sans font-bold text-rose-400">1st 1H (Red)</div>
                    <div className="text-slate-200">H: ₹{item.first1h.high.toFixed(2)}</div>
                    <div className="text-rose-400 font-bold">L: ₹{item.first1h.low.toFixed(2)}</div>
                    <div className="text-slate-400">C: ₹{item.first1h.close.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase font-sans font-bold text-indigo-300">2nd 1H (Small)</div>
                    <div className="text-slate-200">O: ₹{item.second1h.open.toFixed(2)}</div>
                    <div className={isBull ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      C: ₹{item.second1h.close.toFixed(2)}
                    </div>
                    <div className="text-slate-400">L: ₹{item.second1h.low.toFixed(2)}</div>
                  </div>
                </div>

                {/* Reason */}
                <p className="text-xs text-slate-300 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/60 leading-relaxed">
                  {item.reason}
                </p>

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openDhanChart({ symbol: stk.symbol, securityId: stk.securityId });
                    }}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Dhan Chart</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPositionSizer(stk);
                    }}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition-all shadow-md shadow-indigo-600/30 cursor-pointer"
                  >
                    Position Sizer
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Empty State */}
      {filteredItems.length === 0 && !isScanning && (
        <div className="bg-slate-900 rounded-2xl border border-slate-800 p-12 text-center text-slate-400 space-y-2">
          <Clock className="w-12 h-12 mx-auto text-slate-600 mb-2" />
          <p className="text-lg font-bold text-white">
            {!hasScannedOnce
              ? 'Ready to scan 11:15 untouched gap-down 1H setups'
              : `No ${activeTab === 'BULLISH' ? 'bullish momentum' : 'bearish breakdown'} stocks match these exact 1H rules.`}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            {!hasScannedOnce
              ? 'Click "Scan Untouched 1H (11:15)" above to check every stock against the previous day’s last 1H candle, red 1st 1H lower wick, and small 2nd 1H candle.'
              : 'You can inspect the rule funnel above or slightly adjust the Min Lower Wick % / Max 2nd 1H Size % thresholds.'}
          </p>
        </div>
      )}
    </div>
  );
}
