import React, { useState, useMemo, useEffect } from 'react';
import { StockCalculated, DhanApiCredentials } from '../types';
import {
  analyzeHeikinAshiTrend,
  HeikinAshiAnalysis,
  HeikinAshiCandle,
  HeikinAshiInputBar
} from '../utils/heikinAshi';
import { openDhanChart } from '../utils/dhanChartHelper';
import {
  TrendingUp,
  TrendingDown,
  Search,
  Clock,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Zap,
  AlertCircle,
  ExternalLink,
  Activity,
  X,
  CheckCircle2,
  Flame,
  Target,
  Sparkles
} from 'lucide-react';

interface HeikinAshiScannerModuleProps {
  stocks: StockCalculated[];
  credentials: DhanApiCredentials;
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
  onFetchSingleStock?: (stock: StockCalculated) => void;
  onRefreshAll?: () => void;
  onOpenSettings?: () => void;
  isLoading?: boolean;
}

type HaFilterTab = 'ALL_FLIPS' | 'BULLISH_FLIP' | 'BEARISH_FLIP' | 'STRONG_MOMENTUM' | 'CHANGEOVER_SIGNAL' | 'HA_LOW_BREAKOUT' | 'ALL_FETCHED';
type HaSortBy = 'BREAKOUT_DISTANCE' | 'LATEST_TIME' | 'JUST_FLIPPED' | 'STREAK' | 'SYMBOL';
type HaTimeframe = '5' | '15' | '60' | 'D';

const parseTimeMins = (timeStr?: string): number => {
  if (!timeStr || timeStr === '-') return -1;
  const match = String(timeStr).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
  if (!match) return -1;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (isNaN(h) || isNaN(m)) return -1;
  const ampm = (match[3] || '').toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return h * 60 + m;
};

const HaMiniStrip: React.FC<{
  candles: HeikinAshiCandle[];
  title?: string;
  changeoverTime?: string;
  confirmationTime?: string;
}> = ({ candles, title, changeoverTime, confirmationTime }) => {
  const recent = candles.slice(-14);
  if (recent.length === 0) return null;

  const minPrice = Math.min(...recent.map((c) => c.haLow));
  const maxPrice = Math.max(...recent.map((c) => c.haHigh));
  const span = Math.max(0.01, maxPrice - minPrice);

  return (
    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
      {title && (
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>{title}</span>
          <span>Last {recent.length} HA Bars</span>
        </div>
      )}
      <div className="h-16 flex items-end gap-1 pt-2 px-1">
        {recent.map((c, idx) => {
          const isBull = c.polarity === 'BULLISH';
          const wickBottomPct = ((c.haLow - minPrice) / span) * 100;
          const wickTopPct = ((c.haHigh - minPrice) / span) * 100;
          const bodyLow = Math.min(c.haOpen, c.haClose);
          const bodyHigh = Math.max(c.haOpen, c.haClose);
          const bodyBottomPct = ((bodyLow - minPrice) / span) * 100;
          const bodyHeightPct = Math.max(6, ((bodyHigh - bodyLow) / span) * 100);
          const wickHeightPct = Math.max(8, wickTopPct - wickBottomPct);
          const isFlip = c.flipType !== 'NONE';
          const isChangeover = c.timeStr === changeoverTime;
          const isConfirm = c.timeStr === confirmationTime;

          return (
            <div
              key={`${c.timeStr}_${idx}`}
              title={`${c.timeStr} | HA O:${c.haOpen} H:${c.haHigh} L:${c.haLow} C:${c.haClose}${isFlip ? ` • ${c.flipType === 'BULLISH_FLIP' ? 'CHANGE-OVER BULLISH' : 'CHANGE-OVER BEARISH'}` : ''}${isConfirm ? ' • CONFIRMATION BREAKOUT' : ''}`}
              className="flex-1 h-full relative flex flex-col justify-end items-center group"
            >
              {isChangeover && (
                <span className="absolute -top-3 text-[9px] bg-amber-400 text-slate-950 px-1 rounded font-black tracking-tighter shadow z-10">
                  CO
                </span>
              )}
              {isConfirm && !isChangeover && (
                <span className="absolute -top-3 text-[9px] bg-cyan-400 text-slate-950 px-1 rounded font-black tracking-tighter shadow z-10">
                  CF
                </span>
              )}
              <div
                className={`w-[2px] rounded-full ${isBull ? 'bg-emerald-400/70' : 'bg-rose-400/70'} absolute`}
                style={{
                  bottom: `${Math.max(0, Math.min(92, wickBottomPct))}%`,
                  height: `${Math.min(100 - wickBottomPct, wickHeightPct)}%`
                }}
              />
              <div
                className={`w-full max-w-[12px] rounded-sm absolute transition-transform group-hover:scale-110 ${
                  isChangeover
                    ? 'bg-amber-400 ring-2 ring-white shadow-lg'
                    : isConfirm
                    ? 'bg-cyan-400 ring-2 ring-white shadow-lg'
                    : isFlip
                    ? isBull
                      ? 'bg-emerald-400 ring-1 ring-amber-300'
                      : 'bg-rose-500 ring-1 ring-amber-300'
                    : isBull
                    ? 'bg-emerald-500/85'
                    : 'bg-rose-500/85'
                }`}
                style={{
                  bottom: `${Math.max(0, Math.min(94, bodyBottomPct))}%`,
                  height: `${Math.min(100 - bodyBottomPct, bodyHeightPct)}%`
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-[9px] font-mono text-slate-500 px-0.5">
        <span>{recent[0]?.timeStr}</span>
        <span>{recent[recent.length - 1]?.timeStr}</span>
      </div>
    </div>
  );
};

export const HeikinAshiScannerModule: React.FC<HeikinAshiScannerModuleProps> = ({
  stocks,
  credentials,
  onSelectStockDetail,
  onOpenPositionSizer,
  onFetchSingleStock,
  onRefreshAll,
  onOpenSettings,
  isLoading = false
}) => {
  const [subTab, setSubTab] = useState<HaFilterTab>('CHANGEOVER_SIGNAL');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<HaSortBy>('BREAKOUT_DISTANCE');
  const [inspectedItem, setInspectedItem] = useState<{
    symbol: string;
    companyName: string;
    timeframeLabel: string;
    analysis: HeikinAshiAnalysis;
    stock?: StockCalculated;
  } | null>(null);

  // Direct Multi-Timeframe Dhan API Query State
  const [directSymbol, setDirectSymbol] = useState('NIFTY');
  const [directTimeframe, setDirectTimeframe] = useState<HaTimeframe>('15');
  const [directLoading, setDirectLoading] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);
  const [directResult, setDirectResult] = useState<{
    symbol: string;
    timeframe: HaTimeframe;
    date: string;
    analysis: HeikinAshiAnalysis;
  } | null>(null);

  const [istTimeStr, setIstTimeStr] = useState('');
  useEffect(() => {
    const update = () => {
      setIstTimeStr(
        new Date().toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true
        })
      );
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);

  const handleDirectDhanScan = async () => {
    const cleanSym = directSymbol.trim().toUpperCase();
    if (!cleanSym) return;
    setDirectLoading(true);
    setDirectError(null);

    try {
      const matchedStock = stocks.find((s) => s.symbol.toUpperCase() === cleanSym);
      const res = await fetch('/api/dhan/heikin-ashi-candles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
          symbol: cleanSym,
          securityId: matchedStock?.securityId,
          exchangeSegment: matchedStock?.exchangeSegment,
          date: credentials.date,
          timeframe: directTimeframe
        })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.authError && onOpenSettings) {
          setDirectError(json.error || 'Dhan token expired. Please refresh credentials in Dhan Settings.');
        } else {
          setDirectError(json.error || 'Failed to fetch Heikin Ashi candles from Dhan API.');
        }
        setDirectResult(null);
      } else {
        setDirectResult({
          symbol: json.symbol || cleanSym,
          timeframe: directTimeframe,
          date: json.date,
          analysis: json.analysis
        });
      }
    } catch (err: any) {
      setDirectError(err?.message || 'Network error while fetching Dhan Heikin Ashi data.');
      setDirectResult(null);
    } finally {
      setDirectLoading(false);
    }
  };

  const processedStocks = useMemo(() => {
    return stocks
      .filter((s) => s.isFetched && s.rsiTimeline && s.rsiTimeline.length > 0)
      .map((stock) => {
        const priorBars: HeikinAshiInputBar[] = (stock.priorRsiTail || [])
          .filter((p) => (p.open ?? p.close) > 0 && p.close > 0)
          .map((p) => {
            const o = p.open ?? p.close;
            const c = p.close;
            return {
              timeStr: p.timeStr,
              open: o,
              high: p.high ?? Math.max(o, c),
              low: p.low ?? Math.min(o, c),
              close: c
            };
          });

        const sessionBars: HeikinAshiInputBar[] = (stock.rsiTimeline || [])
          .filter((pt) => (pt.open ?? pt.close) > 0 && pt.close > 0)
          .map((pt) => {
            const o = pt.open ?? pt.close;
            const c = pt.close;
            return {
              timeStr: pt.timeStr,
              open: o,
              high: pt.high ?? Math.max(o, c),
              low: pt.low ?? Math.min(o, c),
              close: c,
              volume: pt.volume || 0
            };
          });

        const analysis = analyzeHeikinAshiTrend(sessionBars, priorBars);
        const ltp = stock.closePrice || analysis.latestCandle?.rawClose || 0;
        const pctChange = stock.pctChange || 0;

        return {
          stock,
          analysis,
          ltp,
          pctChange
        };
      })
      .filter((item) => item.analysis.hasData);
  }, [stocks]);

  const counts = useMemo(() => {
    const allFlips = processedStocks.filter((x) => x.analysis.hasTrendChange).length;
    const bullFlips = processedStocks.filter((x) => x.analysis.latestFlipType === 'BULLISH_FLIP').length;
    const bearFlips = processedStocks.filter((x) => x.analysis.latestFlipType === 'BEARISH_FLIP').length;
    const strongMomentum = processedStocks.filter((x) => x.analysis.currentIsStrong).length;
    const changeoverSignals = processedStocks.filter((x) => x.analysis.hasChangeoverSignal).length;
    const haLowBreakouts = processedStocks.filter((x) => x.analysis.hasHaLowBreakout).length;
    const allFetched = processedStocks.length;
    return { allFlips, bullFlips, bearFlips, strongMomentum, changeoverSignals, haLowBreakouts, allFetched };
  }, [processedStocks]);

  const filteredItems = useMemo(() => {
    return processedStocks
      .filter((item) => {
        if (subTab === 'ALL_FLIPS' && !item.analysis.hasTrendChange) return false;
        if (subTab === 'BULLISH_FLIP' && item.analysis.latestFlipType !== 'BULLISH_FLIP') return false;
        if (subTab === 'BEARISH_FLIP' && item.analysis.latestFlipType !== 'BEARISH_FLIP') return false;
        if (subTab === 'STRONG_MOMENTUM' && !item.analysis.currentIsStrong) return false;
        if (subTab === 'CHANGEOVER_SIGNAL' && !item.analysis.hasChangeoverSignal) return false;
        if (subTab === 'HA_LOW_BREAKOUT' && !item.analysis.hasHaLowBreakout) return false;

        if (searchTerm.trim()) {
          const q = searchTerm.trim().toLowerCase();
          return (
            item.stock.symbol.toLowerCase().includes(q) ||
            item.stock.companyName.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'BREAKOUT_DISTANCE') {
          // High priority to high breakout distance percentage
          if (Math.abs(b.analysis.breakoutDistancePct - a.analysis.breakoutDistancePct) > 0.001) {
            return b.analysis.breakoutDistancePct - a.analysis.breakoutDistancePct;
          }
        }
        if (sortBy === 'SYMBOL') {
          return a.stock.symbol.localeCompare(b.stock.symbol);
        }
        if (sortBy === 'STREAK') {
          return b.analysis.currentStreak - a.analysis.currentStreak;
        }
        if (sortBy === 'JUST_FLIPPED') {
          const aFlipped = a.analysis.hasTrendChange ? a.analysis.barsSinceFlip : 999;
          const bFlipped = b.analysis.hasTrendChange ? b.analysis.barsSinceFlip : 999;
          if (aFlipped !== bFlipped) return aFlipped - bFlipped;
        }
        const tA = parseTimeMins(a.analysis.confirmationTime !== '-' ? a.analysis.confirmationTime : a.analysis.latestFlipTime);
        const tB = parseTimeMins(b.analysis.confirmationTime !== '-' ? b.analysis.confirmationTime : b.analysis.latestFlipTime);
        if (tA !== tB) return tB - tA;
        return Math.abs(b.pctChange) - Math.abs(a.pctChange);
      });
  }, [processedStocks, subTab, searchTerm, sortBy]);

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950/60 to-slate-900 p-6 rounded-3xl border border-emerald-500/30 shadow-2xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-gradient-to-tr from-amber-500 to-emerald-500 rounded-2xl flex items-center justify-center shadow-lg shadow-amber-500/20 text-white shrink-0">
            <Target className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black text-white tracking-wide">Heikin Ashi Changeover Candle Strategy</h1>
              <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2.5 py-0.5 rounded-full font-mono font-bold border border-amber-500/40">
                High Breakout Priority
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl">
              Identifies changeover candles (Red ⇄ Green), marks High &amp; Low, confirms breakout distance, and gives <strong className="text-amber-300">highest priority to high breakout distance</strong>.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="bg-slate-950/70 border border-slate-800 px-3.5 py-2 rounded-xl flex items-center gap-2 text-xs font-mono text-slate-300">
            <Clock className="w-4 h-4 text-emerald-400 animate-pulse" />
            <span>IST: {istTimeStr || '09:30:00 AM'}</span>
          </div>
          {onRefreshAll && (
            <button
              onClick={onRefreshAll}
              disabled={isLoading}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-all shadow-lg shadow-emerald-600/30 flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{isLoading ? 'Fetching Dhan Data...' : 'Fetch All 15m from Dhan'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Direct Multi-Timeframe Dhan API Analyzer */}
      <div className="bg-slate-900/95 border border-indigo-500/30 rounded-2xl p-4 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-indigo-300 uppercase tracking-wider flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <span>Direct Multi-Timeframe Dhan HA Lookup</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              Query live Dhan Data API on 5m, 15m, 60m, or Daily candles for any symbol (e.g. NIFTY, BANKNIFTY, RELIANCE).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={directSymbol}
              onChange={(e) => setDirectSymbol(e.target.value.toUpperCase())}
              list="ha-symbol-suggestions"
              placeholder="Symbol (e.g. NIFTY)"
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-white w-36 focus:outline-none focus:border-indigo-400"
            />
            <datalist id="ha-symbol-suggestions">
              {stocks.map((s) => (
                <option key={s.id} value={s.symbol}>
                  {s.companyName}
                </option>
              ))}
            </datalist>

            <div className="flex bg-slate-950 rounded-xl p-1 border border-slate-800">
              {([
                { id: '5', label: '5m' },
                { id: '15', label: '15m' },
                { id: '60', label: '60m' },
                { id: 'D', label: 'Daily' }
              ] as Array<{ id: HaTimeframe; label: string }>).map((tf) => (
                <button
                  key={tf.id}
                  onClick={() => setDirectTimeframe(tf.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    directTimeframe === tf.id
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            <button
              onClick={handleDirectDhanScan}
              disabled={directLoading}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${directLoading ? 'animate-spin' : ''}`} />
              <span>{directLoading ? 'Scanning...' : 'Scan Dhan HA'}</span>
            </button>
          </div>
        </div>

        {directError && (
          <div className="bg-rose-950/60 border border-rose-500/40 rounded-xl px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{directError}</span>
            </div>
            {onOpenSettings && (
              <button
                onClick={onOpenSettings}
                className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Dhan Settings
              </button>
            )}
          </div>
        )}

        {directResult && directResult.analysis.hasData && (
          <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-lg font-black text-white font-mono">{directResult.symbol}</span>
                <span className="text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 px-2 py-0.5 rounded-full font-mono font-bold">
                  {directResult.timeframe === 'D' ? 'Daily' : `${directResult.timeframe}m`} • {directResult.date}
                </span>
                {directResult.analysis.hasChangeoverSignal && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded font-black ${
                      directResult.analysis.changeoverSignalType === 'BULLISH_BREAKOUT'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-rose-500 text-white'
                    }`}
                  >
                    +{directResult.analysis.breakoutDistancePct}% Breakout Distance
                  </span>
                )}
              </div>
              <div className="text-xs font-mono text-slate-300 space-y-0.5">
                <div>
                  Changeover Time: <strong className="text-amber-300">{directResult.analysis.changeoverTime}</strong> (High: ₹{directResult.analysis.changeoverHigh}, Low: ₹{directResult.analysis.changeoverLow})
                </div>
                {directResult.analysis.hasChangeoverSignal ? (
                  <div className="text-cyan-300">
                    Confirmed @ <strong className="text-white">{directResult.analysis.confirmationTime}</strong> • Distance: <strong className="text-amber-300">+{directResult.analysis.breakoutDistancePct}% (+₹{directResult.analysis.breakoutDistancePoints})</strong>
                  </div>
                ) : (
                  <div className="text-slate-500">No subsequent cross-and-close confirmation yet.</div>
                )}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() =>
                    setInspectedItem({
                      symbol: directResult.symbol,
                      companyName: `${directResult.symbol} (${directResult.timeframe === 'D' ? 'Daily' : `${directResult.timeframe}m`})`,
                      timeframeLabel: directResult.timeframe === 'D' ? 'Daily' : `${directResult.timeframe}m`,
                      analysis: directResult.analysis,
                      stock: stocks.find((s) => s.symbol.toUpperCase() === directResult.symbol.toUpperCase())
                    })
                  }
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold rounded-lg cursor-pointer"
                >
                  View All {directResult.analysis.candles.length} HA Candles
                </button>
              </div>
            </div>

            <div className="lg:col-span-2">
              <HaMiniStrip
                candles={directResult.analysis.candles}
                title={`${directResult.symbol} (${directResult.timeframe === 'D' ? 'Daily' : `${directResult.timeframe}m`}) Changeover Setup`}
                changeoverTime={directResult.analysis.changeoverTime}
                confirmationTime={directResult.analysis.confirmationTime}
              />
            </div>
          </div>
        )}
      </div>

      {/* Filter Tabs & Sort Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900/90 p-4 rounded-2xl border border-slate-800 shadow-xl">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSubTab('CHANGEOVER_SIGNAL')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              subTab === 'CHANGEOVER_SIGNAL'
                ? 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/30 border border-amber-300'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            <span>🎯 Changeover Signal ({counts.changeoverSignals})</span>
          </button>

          <button
            onClick={() => setSubTab('HA_LOW_BREAKOUT')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              subTab === 'HA_LOW_BREAKOUT'
                ? 'bg-emerald-500 text-slate-950 font-black shadow-lg shadow-emerald-500/30 border border-emerald-300'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>✨ HA Low Breakout ({counts.haLowBreakouts})</span>
          </button>

          <button
            onClick={() => setSubTab('ALL_FLIPS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              subTab === 'ALL_FLIPS'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 border border-indigo-400'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>All Trend Flips ({counts.allFlips})</span>
          </button>

          <button
            onClick={() => setSubTab('BULLISH_FLIP')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              subTab === 'BULLISH_FLIP'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 border border-emerald-400'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-300" />
            <span>Bullish Flip ({counts.bullFlips})</span>
          </button>

          <button
            onClick={() => setSubTab('BEARISH_FLIP')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              subTab === 'BEARISH_FLIP'
                ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 border border-rose-400'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <ArrowDownRight className="w-3.5 h-3.5 text-rose-300" />
            <span>Bearish Flip ({counts.bearFlips})</span>
          </button>

          <button
            onClick={() => setSubTab('STRONG_MOMENTUM')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              subTab === 'STRONG_MOMENTUM'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 border border-indigo-400'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-300" />
            <span>No-Wick Strong ({counts.strongMomentum})</span>
          </button>

          <button
            onClick={() => setSubTab('ALL_FETCHED')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              subTab === 'ALL_FETCHED'
                ? 'bg-slate-200 text-slate-950 font-black shadow'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <span>All Fetched ({counts.allFetched})</span>
          </button>
        </div>

        <div className="flex items-center gap-3 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search symbol..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as HaSortBy)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            <option value="BREAKOUT_DISTANCE">🚀 Highest Breakout Distance (Priority)</option>
            <option value="LATEST_TIME">Latest Signal Time</option>
            <option value="JUST_FLIPPED">Just Flipped (Newest)</option>
            <option value="STREAK">Longest HA Streak</option>
            <option value="SYMBOL">Symbol A-Z</option>
          </select>
        </div>
      </div>

      {/* Results Grid */}
      {processedStocks.length === 0 ? (
        <div className="bg-slate-900/70 border border-slate-800 rounded-3xl p-12 text-center space-y-4">
          <Activity className="w-12 h-12 text-slate-500 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-white">No Live Dhan 15m Candles Loaded Yet</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Click <strong>Fetch All 15m from Dhan</strong> above to scan all F&amp;O stocks &amp; NIFTY for Heikin-Ashi changeover candle breakout signals.
            </p>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-slate-900/70 border border-slate-800 rounded-3xl p-12 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-slate-500 mx-auto" />
          <h3 className="text-base font-bold text-white">No Matching Heikin Ashi Signals</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {processedStocks.length} fetched stocks were analyzed, but none match the selected filter ({subTab.replace('_', ' ')}). Try switching to <strong>All Trend Flips</strong> or <strong>All Fetched</strong>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map(({ stock, analysis, ltp, pctChange }, cardIdx) => {
            const hasSignal = analysis.hasChangeoverSignal;
            const isBullSignal = analysis.changeoverSignalType === 'BULLISH_BREAKOUT';
            const isBearSignal = analysis.changeoverSignalType === 'BEARISH_BREAKDOWN';
            const latest = analysis.latestCandle;

            return (
              <div
                key={stock.symbol}
                className={`bg-slate-900 rounded-2xl border shadow-xl overflow-hidden flex flex-col justify-between transition-all ${
                  cardIdx === 0 && sortBy === 'BREAKOUT_DISTANCE' && hasSignal
                    ? 'border-amber-400 ring-2 ring-amber-500/40 bg-gradient-to-b from-slate-900 via-amber-950/20 to-slate-900'
                    : hasSignal
                    ? isBullSignal
                      ? 'border-emerald-500/70 hover:border-emerald-400 ring-1 ring-emerald-500/30'
                      : 'border-rose-500/70 hover:border-rose-400 ring-1 ring-rose-500/30'
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Top Banner */}
                <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {cardIdx === 0 && sortBy === 'BREAKOUT_DISTANCE' && hasSignal && (
                      <span className="bg-amber-400 text-slate-950 text-[10px] px-2 py-0.5 rounded font-black uppercase tracking-wider shadow">
                        👑 #1 Highest Breakout
                      </span>
                    )}
                    {hasSignal ? (
                      <span
                        className={`text-[10px] px-2.5 py-1 rounded font-black uppercase tracking-wider flex items-center gap-1 shadow animate-pulse ${
                          isBullSignal ? 'bg-emerald-500 text-slate-950' : 'bg-rose-500 text-white'
                        }`}
                      >
                        <Target className="w-3.5 h-3.5" />
                        <span>{isBullSignal ? '▲ Bullish Breakout' : '▼ Bearish Breakdown'}</span>
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 font-mono">HA Trend Setup</span>
                    )}
                  </div>

                  <span className="text-[10px] font-mono text-cyan-300 font-bold">
                    {hasSignal ? `+${analysis.breakoutDistancePct}% Dist` : `${analysis.currentStreak} Bars`}
                  </span>
                </div>

                <div className="p-4 space-y-3.5">
                  {/* Symbol + Price */}
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-lg font-black text-white font-mono flex items-center gap-1.5">
                        <span>{stock.symbol}</span>
                        {analysis.currentPolarity === 'BULLISH' ? (
                          <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <ArrowDownRight className="w-4 h-4 text-rose-400" />
                        )}
                      </h3>
                      <p className="text-xs text-slate-400 truncate max-w-[180px]">{stock.companyName}</p>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-sm font-black text-white">₹{ltp.toFixed(2)}</div>
                      <div className={`text-xs font-bold ${pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {pctChange >= 0 ? '+' : ''}
                        {pctChange.toFixed(2)}%
                      </div>
                    </div>
                  </div>

                  {/* Changeover Candle High/Low & Breakout Distance Banner */}
                  <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-2 font-mono text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Changeover Time:</span>
                      <strong className="text-amber-300">{analysis.changeoverTime}</strong>
                    </div>
                    <div className="grid grid-cols-2 gap-2 bg-slate-900 p-2 rounded-lg text-center">
                      <div>
                        <span className="text-[9px] text-slate-400 block uppercase font-sans">Changeover High</span>
                        <strong className="text-emerald-300 text-sm">₹{analysis.changeoverHigh || '-'}</strong>
                      </div>
                      <div>
                        <span className="text-[9px] text-slate-400 block uppercase font-sans">Changeover Low</span>
                        <strong className="text-rose-300 text-sm">₹{analysis.changeoverLow || '-'}</strong>
                      </div>
                    </div>
                    {hasSignal ? (
                      <div className="bg-gradient-to-r from-amber-950/80 via-cyan-950/80 to-amber-950/80 border border-amber-500/50 text-white px-3 py-2 rounded-lg space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-amber-300">Breakout Distance:</span>
                          <strong className="text-amber-300 text-sm font-black">
                            +{analysis.breakoutDistancePct}% (+₹{analysis.breakoutDistancePoints})
                          </strong>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-300">
                          <span>Confirmed Signal Time:</span>
                          <strong className="text-cyan-300">{analysis.confirmationTime} (@ ₹{analysis.confirmationPrice})</strong>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500 text-center">
                        Waiting for same-color cross &amp; close beyond changeover high/low...
                      </div>
                    )}
                  </div>

                  {/* Visual 12-Bar HA Strip */}
                  <HaMiniStrip
                    candles={analysis.candles}
                    changeoverTime={analysis.changeoverTime}
                    confirmationTime={analysis.confirmationTime}
                  />
                </div>

                {/* Card Footer Buttons */}
                <div className="px-4 py-3 bg-slate-950/80 border-t border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() =>
                      setInspectedItem({
                        symbol: stock.symbol,
                        companyName: stock.companyName,
                        timeframeLabel: '15m',
                        analysis,
                        stock
                      })
                    }
                    className="flex-1 px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition-all cursor-pointer text-center"
                  >
                    HA Candle Log
                  </button>
                  <button
                    onClick={() => onOpenPositionSizer(stock)}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    Size
                  </button>
                  <button
                    onClick={() => openDhanChart(stock)}
                    title="Open Dhan Chart"
                    className="p-2 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded-xl transition-all cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Heikin Ashi Candle-by-Candle Inspector Modal */}
      {inspectedItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInspectedItem(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-white font-mono flex items-center gap-2">
                  <span>{inspectedItem.symbol}</span>
                  <span className="text-xs bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/40">
                    {inspectedItem.timeframeLabel} Heikin Ashi Changeover
                  </span>
                </h3>
                <p className="text-xs text-slate-400">{inspectedItem.companyName}</p>
              </div>
              <div className="flex items-center gap-2">
                {inspectedItem.stock && (
                  <button
                    onClick={() => {
                      const target = inspectedItem.stock!;
                      setInspectedItem(null);
                      onSelectStockDetail(target);
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Full Stock Analysis
                  </button>
                )}
                <button
                  onClick={() => setInspectedItem(null)}
                  className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              <HaMiniStrip
                candles={inspectedItem.analysis.candles}
                title="Session Heikin Ashi Structure"
                changeoverTime={inspectedItem.analysis.changeoverTime}
                confirmationTime={inspectedItem.analysis.confirmationTime}
              />

              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-xs font-mono text-left">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2.5">Time</th>
                      <th className="px-3 py-2.5">HA Trend</th>
                      <th className="px-3 py-2.5">Signal / Pattern</th>
                      <th className="px-3 py-2.5 text-right">Real Close</th>
                      <th className="px-3 py-2.5 text-right">HA Open</th>
                      <th className="px-3 py-2.5 text-right">HA High</th>
                      <th className="px-3 py-2.5 text-right">HA Low</th>
                      <th className="px-3 py-2.5 text-right">HA Close</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {[...inspectedItem.analysis.candles].reverse().map((bar, idx) => {
                      const isBull = bar.polarity === 'BULLISH';
                      const isFlip = bar.flipType !== 'NONE';
                      const isCO = bar.timeStr === inspectedItem.analysis.changeoverTime;
                      const isCF = bar.timeStr === inspectedItem.analysis.confirmationTime;

                      return (
                        <tr
                          key={`${bar.timeStr}_${idx}`}
                          className={
                            isCO
                              ? 'bg-amber-950/50 border-l-2 border-amber-400'
                              : isCF
                              ? 'bg-cyan-950/50 border-l-2 border-cyan-400'
                              : isFlip
                              ? isBull
                                ? 'bg-emerald-950/40'
                                : 'bg-rose-950/40'
                              : 'hover:bg-slate-800/40'
                          }
                        >
                          <td className="px-3 py-2 font-bold text-slate-200">{bar.timeStr}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                isBull
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {isBull ? 'GREEN' : 'RED'} (#{bar.streakCount})
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {isCO ? (
                              <span className="text-amber-300 font-black">⭐ CHANGEOVER CANDLE (High: ₹{bar.haHigh}, Low: ₹{bar.haLow})</span>
                            ) : isCF ? (
                              <span className="text-cyan-300 font-black">🎯 CONFIRMATION CROSS &amp; CLOSE (+{inspectedItem.analysis.breakoutDistancePct}%)</span>
                            ) : bar.flipType === 'BULLISH_FLIP' ? (
                              <span className="text-emerald-300 font-bold">BULLISH FLIP</span>
                            ) : bar.flipType === 'BEARISH_FLIP' ? (
                              <span className="text-rose-300 font-bold">BEARISH FLIP</span>
                            ) : bar.isStrongBullish ? (
                              <span className="text-amber-300">Flat-Bottom Strong</span>
                            ) : bar.isStrongBearish ? (
                              <span className="text-amber-300">Flat-Top Strong</span>
                            ) : (
                              <span className="text-slate-500">Continuation</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right text-white font-bold">{bar.rawClose.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right text-slate-300">{bar.haOpen.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right text-emerald-300">{bar.haHigh.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right text-rose-300">{bar.haLow.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right text-cyan-300 font-bold">{bar.haClose.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
