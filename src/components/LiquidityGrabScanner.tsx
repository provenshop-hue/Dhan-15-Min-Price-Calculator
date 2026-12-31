import React, { useState, useMemo, useRef, useCallback } from 'react';
import { StockCalculated, DhanApiCredentials } from '../types';
import { openDhanChart } from '../utils/dhanChartHelper';
import { Intraday15mBar, getIstNowInfo } from '../utils/rsiFiftyCrossover';
import {
  LiquidityGrabEvent,
  LiquidityReversalType,
  detectLiquidityGrabCandles
} from '../utils/liquidityGrab';
import {
  Waves,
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
  Volume2,
  ShieldCheck,
  HelpCircle,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

interface LiquidityGrabScannerProps {
  stocks: StockCalculated[];
  credentials: DhanApiCredentials;
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
  onOpenSettings?: () => void;
  onDateChange?: (newDate: string) => void;
}

interface CachedHistoryEntry {
  bars: Intraday15mBar[];
  latestAvailableDate: string | null;
}

interface EnrichedLiquidityEvent extends LiquidityGrabEvent {
  stock: StockCalculated;
}

type DirectionFilter = 'ALL' | LiquidityReversalType;
type LevelFilter = 'ALL' | 'PDH_PDL_ONLY' | 'SWING_ONLY';
type EventMode = 'LATEST_PER_STOCK' | 'ALL_TODAY';
type SortMode = 'LATEST_TIME' | 'HIGHEST_CONVICTION' | 'SYMBOL';

export function LiquidityGrabScanner({
  stocks,
  credentials,
  onSelectStockDetail,
  onOpenPositionSizer,
  onOpenSettings,
  onDateChange
}: LiquidityGrabScannerProps) {
  const [swingLookback, setSwingLookback] = useState<number>(12);
  const [minWickPct, setMinWickPct] = useState<number>(40);
  const [minConviction, setMinConviction] = useState<number>(70);
  const [onlyNoReversal, setOnlyNoReversal] = useState<boolean>(true);
  const [showGuide, setShowGuide] = useState<boolean>(true);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('ALL');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('ALL');
  const [eventMode, setEventMode] = useState<EventMode>('LATEST_PER_STOCK');
  const [sortMode, setSortMode] = useState<SortMode>('HIGHEST_CONVICTION');
  const [selectedTimeChip, setSelectedTimeChip] = useState<string>('ALL');
  const [scanLimit, setScanLimit] = useState<number>(0); // 0 = All F&O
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
  const [historyMap, setHistoryMap] = useState<Record<string, CachedHistoryEntry>>({});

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

  const handleScanLiquidityGrabs = useCallback(async () => {
    setErrorBanner(null);
    setLatestAvailableDateHint(null);

    if (!credentials.accessToken || !credentials.clientId) {
      setErrorBanner('Dhan API credentials are required to scan 15-minute Liquidity Grab candles. Open Settings to configure your Client ID and Access Token.');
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
    setSelectedTimeChip('ALL');
    setProgressText(`Fetching 15m history for ${targetStocks.length} stocks...`);

    const nextHistory: Record<string, CachedHistoryEntry> = {};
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

      nextHistory[stock.symbol] = {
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

    if (Object.keys(nextHistory).length > 0) {
      setHistoryMap((prev) => ({ ...prev, ...nextHistory }));
    }

    if (!anyTargetDayBars && latestDateSeen && latestDateSeen !== activeDate) {
      setLatestAvailableDateHint(latestDateSeen);
    }

    if (Object.keys(nextHistory).length === 0 && errors > 0) {
      setErrorBanner('Could not load 15-minute candle history from Dhan API. Please verify your token or trading date.');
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

  // Live re-detection when swing lookback, wick %, level filter, conviction, or no-reversal filter changes
  const { allEvents, stocksEvaluated, stocksWithDayBars, filteredOutInvalidated, filteredOutLowConviction } = useMemo(() => {
    const nowIst = getIstNowInfo();
    const collected: EnrichedLiquidityEvent[] = [];
    let evaluated = 0;
    let withBars = 0;
    let invalidatedCount = 0;
    let lowConvCount = 0;

    for (const [symbol, entry] of Object.entries(historyMap) as Array<[string, CachedHistoryEntry]>) {
      const stock = stockBySymbol.get(symbol);
      if (!stock) continue;
      evaluated += 1;

      const res = detectLiquidityGrabCandles({
        symbol,
        bars: entry.bars,
        targetDate: activeDate,
        swingLookback,
        minWickPct,
        onlyClosedCandles: true,
        nowIst
      });

      if (res.targetDayBarsCount > 0) withBars += 1;

      for (const evt of res.events) {
        if (levelFilter === 'PDH_PDL_ONLY' && evt.levelType !== 'PDH' && evt.levelType !== 'PDL') {
          continue;
        }
        if (levelFilter === 'SWING_ONLY' && evt.levelType !== 'SWING_HIGH' && evt.levelType !== 'SWING_LOW') {
          continue;
        }
        if (onlyNoReversal && !evt.isStillValid) {
          invalidatedCount += 1;
          continue;
        }
        if (evt.convictionScore < minConviction) {
          lowConvCount += 1;
          continue;
        }
        collected.push({ ...evt, stock });
      }
    }

    return {
      allEvents: collected,
      stocksEvaluated: evaluated,
      stocksWithDayBars: withBars,
      filteredOutInvalidated: invalidatedCount,
      filteredOutLowConviction: lowConvCount
    };
  }, [historyMap, stockBySymbol, activeDate, swingLookback, minWickPct, levelFilter, onlyNoReversal, minConviction]);

  const scopedEvents = useMemo(() => {
    if (eventMode === 'ALL_TODAY') return allEvents;
    const latestBySym = new Map<string, EnrichedLiquidityEvent>();
    for (const evt of allEvents) {
      const prev = latestBySym.get(evt.symbol);
      if (!prev || evt.closeMinutesOfDay >= prev.closeMinutesOfDay) {
        latestBySym.set(evt.symbol, evt);
      }
    }
    return Array.from(latestBySym.values());
  }, [allEvents, eventMode]);

  const bullishCount = useMemo(
    () => scopedEvents.filter((e) => e.reversalType === 'BULLISH_REVERSAL').length,
    [scopedEvents]
  );
  const bearishCount = useMemo(
    () => scopedEvents.filter((e) => e.reversalType === 'BEARISH_REVERSAL').length,
    [scopedEvents]
  );

  const timingBuckets = useMemo(() => {
    const map = new Map<string, { label: string; minutes: number; bullish: number; bearish: number }>();
    for (const evt of scopedEvents) {
      const existing = map.get(evt.closeTimeStr);
      if (existing) {
        if (evt.reversalType === 'BULLISH_REVERSAL') existing.bullish += 1;
        else existing.bearish += 1;
      } else {
        map.set(evt.closeTimeStr, {
          label: evt.closeTimeStr,
          minutes: evt.closeMinutesOfDay,
          bullish: evt.reversalType === 'BULLISH_REVERSAL' ? 1 : 0,
          bearish: evt.reversalType === 'BEARISH_REVERSAL' ? 1 : 0
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes);
  }, [scopedEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = scopedEvents.filter((evt) => {
      if (directionFilter !== 'ALL' && evt.reversalType !== directionFilter) return false;
      if (selectedTimeChip !== 'ALL' && evt.closeTimeStr !== selectedTimeChip) return false;
      if (q) {
        const matchSymbol = evt.symbol.toLowerCase().includes(q);
        const matchName = (evt.stock.companyName || '').toLowerCase().includes(q);
        if (!matchSymbol && !matchName) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortMode === 'LATEST_TIME') {
        if (b.closeMinutesOfDay !== a.closeMinutesOfDay) return b.closeMinutesOfDay - a.closeMinutesOfDay;
        return b.convictionScore - a.convictionScore;
      }
      if (sortMode === 'HIGHEST_CONVICTION') {
        return b.convictionScore - a.convictionScore;
      }
      return a.symbol.localeCompare(b.symbol);
    });

    return list;
  }, [scopedEvents, directionFilter, selectedTimeChip, searchTerm, sortMode]);

  const formatLevelLabel = (type: LiquidityGrabEvent['levelType']) => {
    if (type === 'PDL') return 'PDL Sweep';
    if (type === 'PDH') return 'PDH Sweep';
    if (type === 'SWING_LOW') return 'Swing Low Sweep';
    return 'Swing High Sweep';
  };

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-950 via-purple-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl border border-purple-500/30 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-purple-500/20 rounded-xl border border-purple-400/40">
                <Waves className="w-6 h-6 text-purple-300" />
              </div>
              <div>
                <h1 className="text-2xl font-black tracking-tight">Liquidity Grab Scanner</h1>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-purple-300 border border-purple-500/30">
                    15-Min Closed Candles
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-emerald-300 border border-emerald-500/30">
                    PDL / Swing Low → Bullish Reversal
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-rose-300 border border-rose-500/30">
                    PDH / Swing High → Bearish Reversal
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-cyan-300 border border-cyan-500/30">
                    Date: {activeDate}
                  </span>
                </div>
              </div>
            </div>
            <p className="text-slate-300 text-sm max-w-3xl">
              Detects institutional stop-hunt candles that <strong className="text-white">sweep beyond prior liquidity levels</strong> (PDH/PDL or {swingLookback}-bar swing highs/lows), leave a strong rejection wick (≥{minWickPct}%), and <strong className="text-yellow-300">close back inside the range</strong> — publishing the exact candle timing and reversal direction.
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
                onClick={handleScanLiquidityGrabs}
                className="bg-purple-600 hover:bg-purple-500 text-white font-bold px-5 py-3 rounded-xl text-sm transition-all flex items-center space-x-2 cursor-pointer shadow-lg shadow-purple-600/30"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Scan Liquidity Grabs</span>
              </button>
            )}
          </div>
        </div>

        {/* Adjustable Detection Rules */}
        <div className="relative mt-5 pt-4 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1 flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3 text-purple-400" />
              Swing Lookback
            </label>
            <select
              value={swingLookback}
              onChange={(e) => setSwingLookback(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-mono font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-purple-400 cursor-pointer"
            >
              <option value={8}>8 bars (2 hrs)</option>
              <option value={12}>12 bars (3 hrs)</option>
              <option value={20}>20 bars (5 hrs)</option>
              <option value={25}>25 bars (1 day)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Min Wick %
            </label>
            <select
              value={minWickPct}
              onChange={(e) => setMinWickPct(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-mono font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-purple-400 cursor-pointer"
            >
              <option value={35}>35% (Standard)</option>
              <option value={40}>40% (Strong)</option>
              <option value={50}>50% (Sharp Wick)</option>
              <option value={60}>60% (Extreme Pin)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Min Conviction
            </label>
            <select
              value={minConviction}
              onChange={(e) => setMinConviction(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-mono font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-400 cursor-pointer"
            >
              <option value={0}>All Scores (0+)</option>
              <option value={60}>Good (60+)</option>
              <option value={70}>High Only (70+)</option>
              <option value={80}>Elite Only (80+)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Liquidity Level
            </label>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as LevelFilter)}
              className="w-full bg-slate-950 border border-slate-700 text-white font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-purple-400 cursor-pointer"
            >
              <option value="ALL">PDH/PDL + Swing</option>
              <option value="PDH_PDL_ONLY">PDH / PDL Only</option>
              <option value="SWING_ONLY">Swing Only</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Stocks to Scan
            </label>
            <select
              value={scanLimit}
              onChange={(e) => setScanLimit(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-purple-400 cursor-pointer"
            >
              <option value={0}>All ({stocks.length}) F&amp;O</option>
              <option value={60}>Top 60 Stocks</option>
              <option value={120}>Top 120 Stocks</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setOnlyNoReversal((v) => !v)}
            className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              onlyNoReversal
                ? 'bg-emerald-600/30 text-emerald-200 border-emerald-400/60'
                : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${onlyNoReversal ? 'text-emerald-300' : 'text-slate-400'}`} />
            <span>{onlyNoReversal ? 'No Reversal: ON' : 'No Reversal: OFF'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible How to Read Liquidity Grab Guide */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="w-full px-5 py-3 flex items-center justify-between text-left hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <HelpCircle className="w-4 h-4 text-purple-400" />
            <span>How to Read Liquidity Grab Signals (High Conviction Rules)</span>
          </div>
          {showGuide ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>
        {showGuide && (
          <div className="px-5 pb-4 pt-1 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-300">
            <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-xl p-3.5 space-y-1.5">
              <div className="font-black text-emerald-300 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4" />
                Bullish Reversal (Sell-Side Sweep)
              </div>
              <p>
                Price dips <strong className="text-white">below</strong> a key low (PDL or prior swing low) to trigger retail stop-losses, then buyers aggressively push it back up to <strong className="text-emerald-300">close above</strong> that level with a long lower wick.
              </p>
              <p className="text-emerald-200 font-semibold">
                Strict Validity Rule: After this candle forms, NO later 15m candle may break below the liquidity grab candle&apos;s <span className="underline">Low</span>. That low is your invalidation / stop-loss level.
              </p>
            </div>
            <div className="bg-rose-950/30 border border-rose-800/50 rounded-xl p-3.5 space-y-1.5">
              <div className="font-black text-rose-300 flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4" />
                Bearish Reversal (Buy-Side Sweep)
              </div>
              <p>
                Price spikes <strong className="text-white">above</strong> a key high (PDH or prior swing high) to trap breakout buyers, then sellers aggressively push it back down to <strong className="text-rose-300">close below</strong> that level with a long upper wick.
              </p>
              <p className="text-rose-200 font-semibold">
                Strict Validity Rule: After this candle forms, NO later 15m candle may cross above the liquidity grab candle&apos;s <span className="underline">Open</span>. That open is your invalidation / stop-loss level.
              </p>
            </div>
          </div>
        )}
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
              No 15-minute candles were returned for <strong>{activeDate}</strong>. Latest available session from Dhan is <strong>{latestAvailableDateHint}</strong>.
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

      {/* Scan Progress Bar */}
      {isScanning && (
        <div className="bg-slate-900 border border-purple-500/40 rounded-2xl p-4 space-y-2 shadow-lg">
          <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-purple-200">
            <div className="flex items-center space-x-2.5">
              <RefreshCw className="w-4 h-4 animate-spin text-purple-400 shrink-0" />
              <span>{progressText}</span>
            </div>
            <span className="font-mono text-purple-300">
              {totalToScan > 0 ? Math.round((scannedCount / totalToScan) * 100) : 0}%
            </span>
          </div>
          <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-purple-500 to-cyan-500 h-full transition-all duration-200"
              style={{
                width: `${totalToScan > 0 ? Math.min(100, (scannedCount / totalToScan) * 100) : 0}%`
              }}
            />
          </div>
        </div>
      )}

      {/* Timing Chips & Stats Strip */}
      {hasScannedOnce && !isScanning && stocksEvaluated > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Scanned: <strong className="text-white font-mono">{stocksEvaluated}</strong>
              </span>
              <span>
                With {activeDate} bars: <strong className="text-purple-300 font-mono">{stocksWithDayBars}</strong>
              </span>
              <span>
                High Conviction Intact: <strong className="text-yellow-300 font-mono">{scopedEvents.length}</strong>
              </span>
              {onlyNoReversal && filteredOutInvalidated > 0 && (
                <span className="text-rose-300">
                  Removed (Reversed): <strong className="font-mono">{filteredOutInvalidated}</strong>
                </span>
              )}
              {minConviction > 0 && filteredOutLowConviction > 0 && (
                <span className="text-slate-400">
                  Removed (Low Score): <strong className="font-mono">{filteredOutLowConviction}</strong>
                </span>
              )}
              {failedCount > 0 && (
                <span>
                  Errors: <strong className="text-rose-400 font-mono">{failedCount}</strong>
                </span>
              )}
            </div>
            {lastScannedAt && <span className="font-mono text-slate-500">Updated {lastScannedAt}</span>}
          </div>

          {timingBuckets.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80">
              <div className="text-[10px] uppercase font-bold text-slate-400 mb-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-yellow-300" />
                Liquidity Grab Candle Timings (IST)
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTimeChip('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                    selectedTimeChip === 'ALL'
                      ? 'bg-yellow-400 text-slate-950 border-yellow-300'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  All Times ({scopedEvents.length})
                </button>
                {timingBuckets.map((bucket) => (
                  <button
                    key={bucket.label}
                    type="button"
                    onClick={() => setSelectedTimeChip(bucket.label)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer border flex items-center gap-2 ${
                      selectedTimeChip === bucket.label
                        ? 'bg-purple-600 text-white border-purple-400 shadow-md'
                        : 'bg-slate-950 text-slate-200 border-slate-800 hover:border-purple-500/50'
                    }`}
                  >
                    <span>{bucket.label}</span>
                    {bucket.bullish > 0 && <span className="text-emerald-300">↑{bucket.bullish}</span>}
                    {bucket.bearish > 0 && <span className="text-rose-300">↓{bucket.bearish}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter Tabs, Sort & Search */}
      <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-4 bg-slate-900 p-4 rounded-2xl border border-slate-800">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDirectionFilter('ALL')}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center gap-2 ${
              directionFilter === 'ALL'
                ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/30 ring-2 ring-purple-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Waves className="w-4 h-4" />
            <span>All Grabs ({scopedEvents.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setDirectionFilter('BULLISH_REVERSAL')}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center gap-2 ${
              directionFilter === 'BULLISH_REVERSAL'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-emerald-300" />
            <span>Bullish Reversal ({bullishCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setDirectionFilter('BEARISH_REVERSAL')}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center gap-2 ${
              directionFilter === 'BEARISH_REVERSAL'
                ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <TrendingDown className="w-4 h-4 text-rose-300" />
            <span>Bearish Reversal ({bearishCount})</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={eventMode}
            onChange={(e) => setEventMode(e.target.value as EventMode)}
            className="bg-slate-950 border border-slate-800 text-xs text-slate-200 font-bold rounded-xl px-3 py-2.5 focus:outline-none focus:border-purple-500 cursor-pointer"
          >
            <option value="LATEST_PER_STOCK">Latest Grab / Stock</option>
            <option value="ALL_TODAY">All Grabs Today</option>
          </select>

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="bg-slate-950 border border-slate-800 text-xs text-slate-200 font-bold rounded-xl px-3 py-2.5 focus:outline-none focus:border-purple-500 cursor-pointer"
          >
            <option value="HIGHEST_CONVICTION">Sort: Conviction</option>
            <option value="LATEST_TIME">Sort: Latest Timing</option>
            <option value="SYMBOL">Sort: Symbol (A–Z)</option>
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search stock symbol..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 text-sm text-white rounded-xl pl-9 pr-4 py-2 focus:outline-none focus:border-purple-500 placeholder:text-slate-600"
            />
          </div>
        </div>
      </div>

      {/* Stock Cards Grid */}
      {filteredEvents.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredEvents.map((evt) => {
            const stk = evt.stock;
            const isBull = evt.reversalType === 'BULLISH_REVERSAL';
            const optionCode = isBull ? 'CE' : 'PE';
            const optionLabel = isBull ? 'BUY CE (Call)' : 'BUY PE (Put)';

            const entryTrigger = isBull ? evt.candleHigh : evt.candleLow;
            const stopLoss = evt.invalidationLevel; // Bullish: grab low, Bearish: grab open
            const rawRisk = isBull ? entryTrigger - stopLoss : stopLoss - entryTrigger;
            const safeRisk = rawRisk > 0 ? rawRisk : Math.max(evt.candleClose * 0.004, 0.05);
            const target1 = Math.round((isBull ? entryTrigger + safeRisk * 1.5 : entryTrigger - safeRisk * 1.5) * 100) / 100;
            const target2 = Math.round((isBull ? entryTrigger + safeRisk * 2.0 : entryTrigger - safeRisk * 2.0) * 100) / 100;

            const isTriggered = isBull ? evt.latestClose > entryTrigger : evt.latestClose < entryTrigger;
            const isExtended = isBull ? evt.latestClose >= target1 : evt.latestClose <= target1;
            const entryStateLabel = !evt.isStillValid
              ? 'INVALIDATED'
              : isExtended
              ? 'MOVED PAST T1 — DO NOT CHASE'
              : isTriggered
              ? 'TRIGGERED • ACTIVE ZONE'
              : 'WAIT FOR BREAKOUT CONFIRM';

            const entryTimingAdvice = isBull
              ? `Enter after ${evt.closeTimeStr} when next 15m candle breaks above ₹${entryTrigger.toFixed(2)}`
              : `Enter after ${evt.closeTimeStr} when next 15m candle breaks below ₹${entryTrigger.toFixed(2)}`;

            return (
              <div
                key={`${evt.symbol}_${evt.dateStr}_${evt.closeMinutesOfDay}_${evt.reversalType}`}
                onClick={() => onSelectStockDetail(stk)}
                className="bg-slate-900 rounded-2xl border border-slate-800 p-5 shadow-xl hover:border-purple-500/50 transition-all cursor-pointer flex flex-col justify-between space-y-4 group"
              >
                {/* Header + Big Candle Timing */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-lg font-black text-white group-hover:text-purple-300 transition-colors truncate">
                      {stk.symbol}
                    </h3>
                    <p className="text-xs text-slate-400 truncate">{stk.companyName}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span
                        className={`px-2.5 py-0.5 rounded font-black text-[10px] border ${
                          isBull
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                            : 'bg-rose-950 text-rose-300 border-rose-700'
                        }`}
                      >
                        {isBull ? 'BULLISH REVERSAL' : 'BEARISH REVERSAL'}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded font-black text-[11px] border shadow-sm ${
                          isBull
                            ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                            : 'bg-rose-500 text-white border-rose-300'
                        }`}
                      >
                        BUY {optionCode}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-950 text-purple-300 border border-purple-500/30 text-[10px] font-bold">
                        {formatLevelLabel(evt.levelType)}
                      </span>
                    </div>
                  </div>

                  {/* Big Timing Display */}
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Grab Time</div>
                    <div className="text-lg font-mono font-black text-yellow-300 bg-slate-950 px-3 py-1 rounded-xl border border-slate-800 shadow-inner whitespace-nowrap">
                      {evt.closeTimeStr}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 mt-1">
                      {evt.intervalStr}
                    </div>
                  </div>
                </div>

                {/* Recommended Option & Entry Timing Plan */}
                <div
                  className={`rounded-xl border p-3 space-y-2.5 ${
                    isBull
                      ? 'bg-emerald-950/35 border-emerald-600/50'
                      : 'bg-rose-950/35 border-rose-600/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className={`text-xs font-black tracking-wide ${isBull ? 'text-emerald-300' : 'text-rose-300'}`}>
                      Option Signal: {optionLabel}
                    </div>
                    <span
                      className={`text-[9px] font-mono font-black px-2 py-0.5 rounded border ${
                        !evt.isStillValid
                          ? 'bg-slate-900 text-slate-400 border-slate-700'
                          : isExtended
                          ? 'bg-amber-950 text-amber-300 border-amber-600/60'
                          : isTriggered
                          ? isBull
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                            : 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                          : 'bg-indigo-950 text-indigo-200 border-indigo-500/50'
                      }`}
                    >
                      {entryStateLabel}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-200 leading-snug">
                    <strong className="text-yellow-300">When to enter:</strong> {entryTimingAdvice}
                  </p>

                  <div className="grid grid-cols-4 gap-1.5 font-mono text-[10px] text-center">
                    <div className="bg-slate-950/90 rounded-lg p-1.5 border border-slate-800">
                      <div className="text-[9px] text-slate-500 font-sans font-bold">ENTRY</div>
                      <div className="text-white font-bold">₹{entryTrigger.toFixed(1)}</div>
                    </div>
                    <div className="bg-slate-950/90 rounded-lg p-1.5 border border-slate-800">
                      <div className="text-[9px] text-rose-400 font-sans font-bold">SL</div>
                      <div className="text-rose-300 font-bold">₹{stopLoss.toFixed(1)}</div>
                    </div>
                    <div className="bg-slate-950/90 rounded-lg p-1.5 border border-slate-800">
                      <div className="text-[9px] text-emerald-400 font-sans font-bold">T1 (1.5R)</div>
                      <div className="text-emerald-300 font-bold">₹{target1.toFixed(1)}</div>
                    </div>
                    <div className="bg-slate-950/90 rounded-lg p-1.5 border border-slate-800">
                      <div className="text-[9px] text-cyan-400 font-sans font-bold">T2 (2R)</div>
                      <div className="text-cyan-300 font-bold">₹{target2.toFixed(1)}</div>
                    </div>
                  </div>
                </div>

                {/* Key Sweep Metrics */}
                <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3 rounded-xl border border-slate-800/80 font-mono text-xs">
                  <div className="space-y-0.5">
                    <div className="text-[10px] uppercase text-slate-500 font-sans font-bold">Swept Level</div>
                    <div className="text-white font-bold">₹{evt.sweptLevel.toFixed(2)}</div>
                    <div className={isBull ? 'text-emerald-400' : 'text-rose-400'}>
                      Extreme: ₹{evt.sweepExtreme.toFixed(2)}
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-[10px] uppercase text-slate-500 font-sans font-bold">Rejection Power</div>
                    <div className="text-yellow-300 font-bold">Wick: {evt.rejectionWickPct.toFixed(0)}%</div>
                    <div className="text-slate-300">
                      Depth: {evt.sweepDepthPct.toFixed(2)}%
                    </div>
                  </div>
                </div>

                {/* Strict Post-Grab Validity / Invalidation Level */}
                <div
                  className={`flex items-center justify-between text-[11px] px-3 py-2 rounded-xl border font-semibold ${
                    evt.isStillValid
                      ? isBull
                        ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
                        : 'bg-rose-950/40 border-rose-700/60 text-rose-200'
                      : 'bg-amber-950/40 border-amber-700/60 text-amber-200'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    {evt.isStillValid
                      ? `${evt.invalidationLabel}: ₹${evt.invalidationLevel.toFixed(2)}`
                      : evt.invalidatedReason || 'Level broken'}
                  </span>
                  {evt.isStillValid && (
                    <span className="font-mono text-[10px] opacity-90 shrink-0">
                      {evt.barsSinceGrab === 0 ? 'FRESH' : `${evt.barsSinceGrab}b held`}
                    </span>
                  )}
                </div>

                {/* Candle OHLC + Volume & Score */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-slate-950/70 px-3 py-2 rounded-xl border border-slate-800/60 text-slate-300">
                  <span>O: ₹{evt.candleOpen.toFixed(2)}</span>
                  <span>H: ₹{evt.candleHigh.toFixed(2)}</span>
                  <span>L: ₹{evt.candleLow.toFixed(2)}</span>
                  <span className={evt.isGreenCandle ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    C: ₹{evt.candleClose.toFixed(2)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                  <span className="flex items-center gap-1 font-mono">
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    {evt.volumeRatio.toFixed(2)}x Avg Vol
                  </span>
                  <span className="font-mono font-bold text-purple-300">
                    Conviction: {evt.convictionScore}/100
                  </span>
                </div>

                {/* Reason */}
                <p className="text-xs text-slate-300 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/60 leading-relaxed">
                  {evt.reason}
                </p>

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openDhanChart({ symbol: stk.symbol, securityId: stk.securityId });
                    }}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-purple-400" />
                    <span>Dhan Chart</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPositionSizer(stk);
                    }}
                    className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-bold transition-all shadow-md shadow-purple-600/30 cursor-pointer"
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
      {filteredEvents.length === 0 && !isScanning && (
        <div className="bg-slate-900 rounded-2xl border border-slate-800 p-12 text-center text-slate-400 space-y-2">
          <Waves className="w-12 h-12 mx-auto text-slate-600 mb-2" />
          <p className="text-lg font-bold text-white">
            {!hasScannedOnce
              ? 'Ready to scan 15-minute Liquidity Grab reversal candles'
              : 'No liquidity grab candles match the current filters.'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {!hasScannedOnce
              ? 'Click "Scan Liquidity Grabs" above to detect institutional stop-hunts below PDL/Swing Lows (Bullish Reversal) and above PDH/Swing Highs (Bearish Reversal).'
              : 'Try broadening the timing filter, lowering the rejection wick %, or switching liquidity level scope.'}
          </p>
        </div>
      )}
    </div>
  );
}
