import React, { useState, useMemo, useRef, useCallback } from 'react';
import { StockCalculated, DhanApiCredentials } from '../types';
import { openDhanChart } from '../utils/dhanChartHelper';
import {
  Intraday15mBar,
  RsiCrossoverEvent,
  detectRsiEmaCrossovers,
  getIstNowInfo
} from '../utils/rsiFiftyCrossover';
import {
  Activity,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Search,
  Clock,
  ExternalLink,
  AlertTriangle,
  SlidersHorizontal,
  Square,
  RotateCcw,
  Calendar
} from 'lucide-react';

interface RsiFiftyCrossoverScannerProps {
  stocks: StockCalculated[];
  credentials: DhanApiCredentials;
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
  onOpenSettings?: () => void;
  onDateChange?: (newDate: string) => void;
}

interface CachedHistoryEntry {
  bars: Intraday15mBar[];
  fetchedDate: string;
  lookbackDays: number;
  latestAvailableDate: string | null;
}

interface EnrichedCrossoverEvent extends RsiCrossoverEvent {
  stock: StockCalculated;
}

type DirectionFilter = 'ALL' | 'BULLISH' | 'BEARISH';
type EventMode = 'LATEST_PER_STOCK' | 'ALL_TODAY';
type SortMode = 'LATEST_TIME' | 'STRONGEST_SPREAD' | 'SYMBOL';

export function RsiFiftyCrossoverScanner({
  stocks,
  credentials,
  onSelectStockDetail,
  onOpenPositionSizer,
  onOpenSettings,
  onDateChange
}: RsiFiftyCrossoverScannerProps) {
  const [rsiLength, setRsiLength] = useState<number>(50);
  const [emaLength, setEmaLength] = useState<number>(50);
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('ALL');
  const [eventMode, setEventMode] = useState<EventMode>('LATEST_PER_STOCK');
  const [sortMode, setSortMode] = useState<SortMode>('LATEST_TIME');
  const [selectedTimeChip, setSelectedTimeChip] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [scanLimit, setScanLimit] = useState<number>(60);

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [scannedCount, setScannedCount] = useState<number>(0);
  const [totalToScan, setTotalToScan] = useState<number>(0);
  const [failedCount, setFailedCount] = useState<number>(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastScannedAt, setLastScannedAt] = useState<string | null>(null);
  const [hasScannedOnce, setHasScannedOnce] = useState<boolean>(false);
  const [latestAvailableDateHint, setLatestAvailableDateHint] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<Record<string, CachedHistoryEntry>>({});

  const abortRef = useRef<AbortController | null>(null);

  const activeDate = useMemo(() => {
    return credentials.date || getIstNowInfo().dateStr;
  }, [credentials.date]);

  const safeRsiLen = useMemo(() => {
    const n = Math.floor(Number(rsiLength));
    return Number.isFinite(n) ? Math.max(2, Math.min(200, n)) : 50;
  }, [rsiLength]);

  const safeEmaLen = useMemo(() => {
    const n = Math.floor(Number(emaLength));
    return Number.isFinite(n) ? Math.max(2, Math.min(200, n)) : 50;
  }, [emaLength]);

  const requiredLookbackDays = useMemo(() => {
    // 1 trading day = 25 fifteen-minute candles; allow generous warmup buffer for Wilder RSI + EMA convergence
    return Math.min(75, Math.max(30, Math.ceil((safeRsiLen + safeEmaLen + 60) * 0.12)));
  }, [safeRsiLen, safeEmaLen]);

  const stockBySymbol = useMemo(() => {
    const map = new Map<string, StockCalculated>();
    for (const s of stocks) {
      map.set(s.symbol, s);
    }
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

  const handleScanCrossovers = useCallback(async () => {
    setErrorBanner(null);
    setLatestAvailableDateHint(null);

    if (!credentials.accessToken || !credentials.clientId) {
      setErrorBanner('Dhan API credentials are required to fetch 15-minute candle history. Open Settings to configure your Client ID and Access Token.');
      return;
    }

    if (stocks.length === 0) {
      setErrorBanner('No stocks loaded to scan.');
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    const targetStocks = scanLimit <= 0 ? stocks : stocks.slice(0, scanLimit);
    setIsScanning(true);
    setHasScannedOnce(true);
    setScannedCount(0);
    setTotalToScan(targetStocks.length);
    setFailedCount(0);
    setSelectedTimeChip('ALL');
    setProgressText(`Fetching ${requiredLookbackDays}d of 15m history for ${targetStocks.length} stocks...`);

    const nextHistory: Record<string, CachedHistoryEntry> = {};
    let completed = 0;
    let errors = 0;
    let authFailed = false;
    let authErrMessage = '';
    let latestDateSeen: string | null = null;
    let anyTargetDayBars = false;

    const concurrency = 4;
    let cursor = 0;

    const fetchStockHistory = async (stock: StockCalculated, attempt = 0): Promise<void> => {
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
          lookbackDays: requiredLookbackDays
        })
      });

      const data = await res.json().catch(() => null);

      if (res.status === 401 || data?.authError) {
        authFailed = true;
        authErrMessage = data?.error || 'Dhan Client ID or Access Token is invalid or expired.';
        controller.abort();
        return;
      }

      if (res.status === 429 && attempt < 1) {
        await new Promise((r) => setTimeout(r, 900));
        return fetchStockHistory(stock, attempt + 1);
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
        fetchedDate: activeDate,
        lookbackDays: requiredLookbackDays,
        latestAvailableDate: data.latestAvailableDate || null
      };
    };

    const workers = Array.from({ length: Math.min(concurrency, targetStocks.length) }, async () => {
      while (!controller.signal.aborted && !authFailed) {
        const idx = cursor++;
        if (idx >= targetStocks.length) break;
        const stock = targetStocks[idx];
        try {
          await fetchStockHistory(stock);
        } catch (err: any) {
          if (err?.name !== 'AbortError') {
            errors += 1;
          }
        } finally {
          completed += 1;
          setScannedCount(completed);
          setFailedCount(errors);
          if (!controller.signal.aborted && !authFailed) {
            setProgressText(`Scanned ${stock.symbol} (${completed}/${targetStocks.length})...`);
          }
        }

        // Gentle pacing to avoid Dhan 429 rate-limit bursts
        await new Promise((r) => setTimeout(r, 85));
      }
    });

    await Promise.all(workers);

    abortRef.current = null;
    setIsScanning(false);

    if (authFailed) {
      setErrorBanner(authErrMessage);
      setProgressText('');
      return;
    }

    if (Object.keys(nextHistory).length > 0) {
      setHistoryMap((prev) => ({
        ...prev,
        ...nextHistory
      }));
    }

    if (!anyTargetDayBars && latestDateSeen && latestDateSeen !== activeDate) {
      setLatestAvailableDateHint(latestDateSeen);
    }

    if (Object.keys(nextHistory).length === 0 && errors > 0) {
      setErrorBanner('Could not load 15-minute candle history from Dhan API. Please verify your token, network connection, or selected trading date.');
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
  }, [activeDate, credentials.accessToken, credentials.clientId, requiredLookbackDays, scanLimit, stocks]);

  // Recompute crossovers live whenever RSI length, EMA length, historyMap, or activeDate changes
  const { allEvents, stocksEvaluated, stocksWithTargetDayBars, insufficientWarmupCount } = useMemo(() => {
    const nowIst = getIstNowInfo();
    const collected: EnrichedCrossoverEvent[] = [];
    let evaluated = 0;
    let withDayBars = 0;
    let lowWarmup = 0;

    for (const [symbol, entry] of Object.entries(historyMap) as Array<[string, CachedHistoryEntry]>) {
      const stock = stockBySymbol.get(symbol);
      if (!stock) continue;
      evaluated += 1;

      const result = detectRsiEmaCrossovers({
        symbol,
        bars: entry.bars,
        targetDate: activeDate,
        rsiLength: safeRsiLen,
        emaLength: safeEmaLen,
        onlyClosedCandles: true,
        nowIst
      });

      if (result.targetDayBarsCount > 0) withDayBars += 1;
      if (!result.sufficientWarmup) lowWarmup += 1;

      for (const evt of result.events) {
        collected.push({ ...evt, stock });
      }
    }

    return {
      allEvents: collected,
      stocksEvaluated: evaluated,
      stocksWithTargetDayBars: withDayBars,
      insufficientWarmupCount: lowWarmup
    };
  }, [historyMap, stockBySymbol, activeDate, safeRsiLen, safeEmaLen]);

  // Collapse to latest crossover per stock or keep all crossover events today
  const scopedEvents = useMemo(() => {
    if (eventMode === 'ALL_TODAY') return allEvents;
    const latestBySym = new Map<string, EnrichedCrossoverEvent>();
    for (const evt of allEvents) {
      const prev = latestBySym.get(evt.symbol);
      if (!prev || evt.closeMinutesOfDay >= prev.closeMinutesOfDay) {
        latestBySym.set(evt.symbol, evt);
      }
    }
    return Array.from(latestBySym.values());
  }, [allEvents, eventMode]);

  const bullishCount = useMemo(
    () => scopedEvents.filter((e) => e.direction === 'BULLISH').length,
    [scopedEvents]
  );
  const bearishCount = useMemo(
    () => scopedEvents.filter((e) => e.direction === 'BEARISH').length,
    [scopedEvents]
  );

  // Published 15m candle timing chips (latest first)
  const timingBuckets = useMemo(() => {
    const map = new Map<string, { label: string; minutes: number; bullish: number; bearish: number }>();
    for (const evt of scopedEvents) {
      const existing = map.get(evt.closeTimeStr);
      if (existing) {
        if (evt.direction === 'BULLISH') existing.bullish += 1;
        else existing.bearish += 1;
      } else {
        map.set(evt.closeTimeStr, {
          label: evt.closeTimeStr,
          minutes: evt.closeMinutesOfDay,
          bullish: evt.direction === 'BULLISH' ? 1 : 0,
          bearish: evt.direction === 'BEARISH' ? 1 : 0
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes);
  }, [scopedEvents]);

  const latestCrossoverTiming = useMemo(() => {
    if (timingBuckets.length === 0) return null;
    return timingBuckets[0].label;
  }, [timingBuckets]);

  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = scopedEvents.filter((evt) => {
      if (directionFilter !== 'ALL' && evt.direction !== directionFilter) return false;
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
        return Math.abs(b.spread) - Math.abs(a.spread);
      }
      if (sortMode === 'STRONGEST_SPREAD') {
        return Math.abs(b.spread) - Math.abs(a.spread);
      }
      return a.symbol.localeCompare(b.symbol);
    });

    return list;
  }, [scopedEvents, directionFilter, selectedTimeChip, searchTerm, sortMode]);

  const isDefaultParams = safeRsiLen === 50 && safeEmaLen === 50;

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl border border-indigo-500/30 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-cyan-500/20 rounded-xl border border-cyan-400/40">
                <Activity className="w-6 h-6 text-cyan-300" />
              </div>
              <div>
                <h1 className="text-2xl font-black tracking-tight">RSI {safeRsiLen} Crossover Scanner</h1>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-cyan-300 border border-cyan-500/30">
                    15-Min Closed Candles
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-indigo-300 border border-indigo-500/30">
                    Source: Close
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800/90 text-amber-300 border border-amber-500/30">
                    Date: {activeDate}
                  </span>
                  {latestCrossoverTiming && (
                    <span className="px-2 py-0.5 rounded bg-yellow-400/20 text-yellow-200 border border-yellow-400/40">
                      Latest Cross: {latestCrossoverTiming} IST
                    </span>
                  )}
                </div>
              </div>
            </div>
            <p className="text-slate-300 text-sm max-w-2xl">
              Detects every <strong className="text-white">closed 15-minute candle</strong> where{' '}
              <strong className="text-cyan-300">RSI({safeRsiLen})</strong> on Close crosses and closes above or below its{' '}
              <strong className="text-amber-300">EMA({safeEmaLen})</strong>, publishing the exact crossover candle timing in IST.
            </p>
          </div>

          {/* Primary Scan Action */}
          <div className="flex flex-wrap items-center gap-2.5">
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
                onClick={handleScanCrossovers}
                className="bg-cyan-600 hover:bg-cyan-500 text-white font-bold px-5 py-3 rounded-xl text-sm transition-all flex items-center space-x-2 cursor-pointer shadow-lg shadow-cyan-600/30"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Scan 15m Crossovers</span>
              </button>
            )}
          </div>
        </div>

        {/* Indicator Settings Strip */}
        <div className="relative mt-5 pt-4 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1 flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3 text-cyan-400" />
              RSI Length (Close)
            </label>
            <input
              type="number"
              min={2}
              max={200}
              value={rsiLength}
              onChange={(e) => setRsiLength(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-mono font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              EMA Length (of RSI)
            </label>
            <input
              type="number"
              min={2}
              max={200}
              value={emaLength}
              onChange={(e) => setEmaLength(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 text-white font-mono font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-amber-400"
            />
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
              <option value={30}>Top 30 Stocks</option>
              <option value={60}>Top 60 Stocks</option>
              <option value={120}>Top 120 Stocks</option>
              <option value={0}>All ({stocks.length}) Stocks</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Display Mode
            </label>
            <select
              value={eventMode}
              onChange={(e) => setEventMode(e.target.value as EventMode)}
              className="w-full bg-slate-950 border border-slate-700 text-white font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-indigo-400 cursor-pointer"
            >
              <option value="LATEST_PER_STOCK">Latest Cross / Stock</option>
              <option value="ALL_TODAY">All Crosses Today</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
              Sort Order
            </label>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full bg-slate-950 border border-slate-700 text-white font-bold text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-indigo-400 cursor-pointer"
            >
              <option value="LATEST_TIME">Latest Timing</option>
              <option value="STRONGEST_SPREAD">Strongest Spread</option>
              <option value="SYMBOL">Symbol (A–Z)</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRsiLength(50);
                setEmaLength(50);
              }}
              disabled={isDefaultParams}
              className="w-full bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 font-bold text-xs rounded-xl px-3 py-2.5 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset 50/50</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Error / Auth Banner */}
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

      {/* Non-trading date / holiday hint */}
      {!isScanning && latestAvailableDateHint && (
        <div className="bg-amber-950/80 border border-amber-500/40 text-amber-100 px-5 py-3.5 rounded-2xl text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-md">
          <div className="flex items-start gap-2.5">
            <Calendar className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <span>
              No 15-minute candles were returned for <strong>{activeDate}</strong> (holiday, weekend, or market closed). Latest available session from Dhan is <strong>{latestAvailableDateHint}</strong>.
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

      {/* Live Scan Progress Bar */}
      {isScanning && (
        <div className="bg-slate-900 border border-cyan-500/40 rounded-2xl p-4 space-y-2 shadow-lg">
          <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-cyan-200">
            <div className="flex items-center space-x-2.5">
              <RefreshCw className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
              <span>{progressText}</span>
            </div>
            <span className="font-mono text-cyan-300">
              {totalToScan > 0 ? Math.round((scannedCount / totalToScan) * 100) : 0}%
            </span>
          </div>
          <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-cyan-500 to-indigo-500 h-full transition-all duration-200"
              style={{
                width: `${totalToScan > 0 ? Math.min(100, (scannedCount / totalToScan) * 100) : 0}%`
              }}
            />
          </div>
        </div>
      )}

      {/* Published Crossover Summary Strip */}
      {hasScannedOnce && !isScanning && stocksEvaluated > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Evaluated: <strong className="text-white font-mono">{stocksEvaluated}</strong>
              </span>
              <span>
                With {activeDate} bars: <strong className="text-cyan-300 font-mono">{stocksWithTargetDayBars}</strong>
              </span>
              <span>
                Total Crossovers: <strong className="text-yellow-300 font-mono">{scopedEvents.length}</strong>
              </span>
              {failedCount > 0 && (
                <span>
                  Skipped/Errors: <strong className="text-rose-400 font-mono">{failedCount}</strong>
                </span>
              )}
              {insufficientWarmupCount > 0 && (
                <span className="text-amber-300">
                  Low warm-up bars: <strong className="font-mono">{insufficientWarmupCount}</strong>
                </span>
              )}
            </div>
            {lastScannedAt && (
              <span className="font-mono text-slate-500">Updated {lastScannedAt}</span>
            )}
          </div>

          {timingBuckets.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80">
              <div className="text-[10px] uppercase font-bold text-slate-400 mb-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-yellow-300" />
                Published Crossover Candle Timings (IST)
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
                        ? 'bg-indigo-600 text-white border-indigo-400 shadow-md'
                        : 'bg-slate-950 text-slate-200 border-slate-800 hover:border-cyan-500/50'
                    }`}
                  >
                    <span>{bucket.label}</span>
                    {bucket.bullish > 0 && (
                      <span className="text-emerald-300">↑{bucket.bullish}</span>
                    )}
                    {bucket.bearish > 0 && (
                      <span className="text-rose-300">↓{bucket.bearish}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter Tabs & Search */}
      <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4 bg-slate-900 p-4 rounded-2xl border border-slate-800">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDirectionFilter('ALL')}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center gap-2 ${
              directionFilter === 'ALL'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 ring-2 ring-indigo-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>All Crossovers ({scopedEvents.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setDirectionFilter('BULLISH')}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center gap-2 ${
              directionFilter === 'BULLISH'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-emerald-300" />
            <span>Bullish Cross ({bullishCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setDirectionFilter('BEARISH')}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center gap-2 ${
              directionFilter === 'BEARISH'
                ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <TrendingDown className="w-4 h-4 text-rose-300" />
            <span>Bearish Cross ({bearishCount})</span>
          </button>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search stock symbol..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 text-sm text-white rounded-xl pl-9 pr-4 py-2.5 focus:outline-none focus:border-cyan-500 placeholder:text-slate-600"
          />
        </div>
      </div>

      {/* Crossover Stock Cards Grid */}
      {filteredEvents.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredEvents.map((evt) => {
            const stk = evt.stock;
            const isBull = evt.direction === 'BULLISH';
            const cardKey = `${evt.symbol}_${evt.dateStr}_${evt.closeMinutesOfDay}_${evt.direction}`;
            return (
              <div
                key={cardKey}
                onClick={() => onSelectStockDetail(stk)}
                className="bg-slate-900 rounded-2xl border border-slate-800 p-5 shadow-xl hover:border-cyan-500/50 transition-all cursor-pointer flex flex-col justify-between space-y-4 group"
              >
                {/* Header Row + Big Timing Badge */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-lg font-black text-white group-hover:text-cyan-300 transition-colors truncate">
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
                        {isBull ? 'RSI CROSS ABOVE EMA' : 'RSI CROSS BELOW EMA'}
                      </span>
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          evt.spread >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {evt.spread >= 0 ? '+' : ''}
                        {evt.spread.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Big Timing Display */}
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Cross Close</div>
                    <div className="text-lg font-mono font-black text-yellow-300 bg-slate-950 px-3 py-1 rounded-xl border border-slate-800 shadow-inner whitespace-nowrap">
                      {evt.closeTimeStr}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 mt-1">
                      {evt.intervalStr}
                    </div>
                  </div>
                </div>

                {/* Previous vs Trigger Candle RSI / EMA Comparison */}
                <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3 rounded-xl border border-slate-800/80 font-mono text-xs">
                  <div className="space-y-0.5">
                    <div className="text-[10px] uppercase text-slate-500 font-sans font-bold">Prev 15m Close</div>
                    <div className="text-slate-300">
                      RSI({evt.rsiLength}): <span className="font-bold text-white">{evt.prevRsi.toFixed(2)}</span>
                    </div>
                    <div className="text-slate-300">
                      EMA({evt.emaLength}): <span className="font-bold text-amber-300">{evt.prevEma.toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-[10px] uppercase text-slate-500 font-sans font-bold">Cross 15m Close</div>
                    <div className={isBull ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      RSI({evt.rsiLength}): {evt.rsiValue.toFixed(2)}
                    </div>
                    <div className="text-amber-300 font-bold">
                      EMA({evt.emaLength}): {evt.emaValue.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Crossover Candle OHLC */}
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800/60 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2 text-slate-300">
                  <span>O: ₹{evt.candleOpen.toFixed(2)}</span>
                  <span>H: ₹{evt.candleHigh.toFixed(2)}</span>
                  <span>L: ₹{evt.candleLow.toFixed(2)}</span>
                  <span className={evt.isBullishCandle ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    C: ₹{evt.candleClose.toFixed(2)}
                  </span>
                </div>

                {/* Current Status After Cross */}
                <div className="flex items-center justify-between text-[11px] text-slate-400 bg-slate-950/40 px-3 py-2 rounded-lg border border-slate-800/50">
                  <span>
                    {evt.barsSinceCross === 0
                      ? 'Triggered on latest closed candle'
                      : `${evt.barsSinceCross} bar${evt.barsSinceCross > 1 ? 's' : ''} ago • Latest (${evt.latestCandleTimeStr}):`}
                  </span>
                  {evt.barsSinceCross > 0 && (
                    <span className="font-mono font-bold text-slate-200">
                      RSI {evt.latestRsi.toFixed(1)} / EMA {evt.latestEma.toFixed(1)}
                    </span>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openDhanChart({ symbol: stk.symbol, securityId: stk.securityId });
                    }}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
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
      {filteredEvents.length === 0 && !isScanning && (
        <div className="bg-slate-900 rounded-2xl border border-slate-800 p-12 text-center text-slate-400 space-y-2">
          <Clock className="w-12 h-12 mx-auto text-slate-600 mb-2" />
          <p className="text-lg font-bold text-white">
            {!hasScannedOnce
              ? `Ready to scan RSI(${safeRsiLen}) / EMA(${safeEmaLen}) 15-minute crossovers`
              : `No stocks crossed and closed RSI(${safeRsiLen}) vs EMA(${safeEmaLen}) for the current filters.`}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {!hasScannedOnce
              ? `Click "Scan 15m Crossovers" above to fetch ${requiredLookbackDays} days of real 15-minute Dhan candles per stock for accurate Wilder RSI(${safeRsiLen}) and EMA(${safeEmaLen}) warm-up.`
              : 'Try broadening the timing filter, switching to "All Crossovers", or scanning more stocks.'}
          </p>
        </div>
      )}
    </div>
  );
}
