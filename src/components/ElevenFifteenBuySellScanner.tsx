import React, { useState, useEffect, useMemo } from 'react';
import { StockCalculated, DhanApiCredentials } from '../types';
import { openDhanChart } from '../utils/dhanChartHelper';
import { Target, TrendingUp, TrendingDown, RefreshCw, Search, Clock, ShieldCheck, Zap, Layers, ExternalLink, Activity } from 'lucide-react';

interface ElevenFifteenBuySellScannerProps {
  stocks: StockCalculated[];
  credentials: DhanApiCredentials;
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
}

interface ElevenFifteenItem {
  stock: StockCalculated;
  bias: 'BULLISH' | 'BEARISH';
  first1hOpen: number;
  first1hHigh: number;
  first1hLow: number;
  first1hClose: number;
  second1hOpen: number;
  second1hHigh: number;
  second1hLow: number;
  second1hClose: number;
  gapDownPct: number;
  timingStr: string;
  reason: string;
}

export function ElevenFifteenBuySellScanner({ stocks, credentials, onSelectStockDetail, onOpenPositionSizer }: ElevenFifteenBuySellScannerProps) {
  const [activeTab, setActiveTab] = useState<'BULLISH' | 'BEARISH'>('BULLISH');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isFetching1h, setIsFetching1h] = useState<boolean>(false);
  const [fetchProgress, setFetchProgress] = useState<string>('');
  const [analyzedItems, setAnalyzedItems] = useState<ElevenFifteenItem[]>([]);

  const handleFetch1hCandles = async () => {
    if (!credentials.accessToken) {
      alert('Please configure your Dhan Access Token in Settings first.');
      return;
    }

    setIsFetching1h(true);
    setFetchProgress('Scanning 1H candles for gap-down stocks (11:15 analysis)...');

    const results: ElevenFifteenItem[] = [];
    const targetStocks = stocks.slice(0, 35); // scan up to 35 stocks

    for (let i = 0; i < targetStocks.length; i++) {
      const stock = targetStocks[i];
      setFetchProgress(`Scanning ${stock.symbol} (${i + 1}/${targetStocks.length})...`);

      try {
        // Fetch 15m candles to robustly aggregate into 1H candles (09:15-10:15 and 10:15-11:15)
        const res = await fetch('/api/dhan/heikin-ashi-candles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: credentials.clientId,
            accessToken: credentials.accessToken,
            symbol: stock.symbol,
            date: credentials.date,
            timeframe: '15'
          })
        });

        const data = await res.json().catch(() => null);
        let opens: number[] = [];
        let highs: number[] = [];
        let lows: number[] = [];
        let closes: number[] = [];

        if (res.ok && data && Array.isArray(data.open) && data.open.length >= 4) {
          opens = data.open.map(Number);
          highs = data.high.map(Number);
          lows = data.low.map(Number);
          closes = data.close.map(Number);
        } else if (stock.rsiTimeline && stock.rsiTimeline.length >= 4) {
          opens = stock.rsiTimeline.map((p: any) => p.open || p.close);
          highs = stock.rsiTimeline.map((p: any) => p.high || p.close);
          lows = stock.rsiTimeline.map((p: any) => p.low || p.close);
          closes = stock.rsiTimeline.map((p: any) => p.close);
        }

        if (opens.length >= 4) {
          const prevClose = stock.previousClose || stock.openPrice || opens[0];

          // Aggregate 15m candles into 1H candles
          // First 1H candle (09:15 - 10:15) -> first 4 bars (indices 0, 1, 2, 3)
          const firstOpen = opens[0];
          const firstHigh = Math.max(...highs.slice(0, 4));
          const firstLow = Math.min(...lows.slice(0, 4));
          const firstClose = closes[Math.min(3, closes.length - 1)];

          // Second 1H candle (10:15 - 11:15) -> next 4 bars (indices 4, 5, 6, 7)
          const secondBarsCount = Math.min(8, opens.length);
          const secondSliceOpens = opens.slice(4, secondBarsCount);
          const secondSliceHighs = highs.slice(4, secondBarsCount);
          const secondSliceLows = lows.slice(4, secondBarsCount);
          const secondSliceCloses = closes.slice(4, secondBarsCount);

          if (secondSliceOpens.length > 0) {
            const secondOpen = secondSliceOpens[0];
            const secondHigh = Math.max(...secondSliceHighs);
            const secondLow = Math.min(...secondSliceLows);
            const secondClose = secondSliceCloses[secondSliceCloses.length - 1];

            // Condition 1: Must be gap down today (First 1H open or stock open < previous close)
            const isGapDown = firstOpen < prevClose || (stock.openPrice && stock.previousClose && stock.openPrice < stock.previousClose);

            // Condition 2: First 1-hr candle must be red (Close < Open)
            const isFirstRed = firstClose < firstOpen;

            if (isGapDown && isFirstRed) {
              // Condition 3: Second 1-hr candle vs lower wick of first candle (firstLow)
              // If second close < firstLow -> Bearish
              // If second close >= firstLow -> Bullish (Reversal/Hold)
              const isBearishBreak = secondClose < firstLow;
              const bias = isBearishBreak ? 'BEARISH' : 'BULLISH';
              const reason = isBearishBreak
                ? `Gap down today & red 1H 1st candle; 2nd 1H candle closed below 1st candle lower wick (${firstLow.toFixed(2)})`
                : `Gap down today & red 1H 1st candle; 2nd 1H candle held above 1st candle lower wick (${firstLow.toFixed(2)}) — Buy Reversal`;

              results.push({
                stock,
                bias,
                first1hOpen: Math.round(firstOpen * 100) / 100,
                first1hHigh: Math.round(firstHigh * 100) / 100,
                first1hLow: Math.round(firstLow * 100) / 100,
                first1hClose: Math.round(firstClose * 100) / 100,
                second1hOpen: Math.round(secondOpen * 100) / 100,
                second1hHigh: Math.round(secondHigh * 100) / 100,
                second1hLow: Math.round(secondLow * 100) / 100,
                second1hClose: Math.round(secondClose * 100) / 100,
                gapDownPct: Math.round(((firstOpen - prevClose) / prevClose) * 100 * 100) / 100,
                timingStr: '11:15 AM',
                reason
              });
            }
          }
        }
      } catch (e) {
        // Skip stock on error
      }
    }

    setAnalyzedItems(results);
    setIsFetching1h(false);
    setFetchProgress('');
  };

  useEffect(() => {
    if (stocks.length > 0 && analyzedItems.length === 0) {
      handleFetch1hCandles();
    }
  }, [stocks]);

  const filteredItems = useMemo(() => {
    return analyzedItems.filter(item => {
      if (item.bias !== activeTab) return false;
      if (!searchTerm) return true;
      const q = searchTerm.toLowerCase();
      return item.stock.symbol.toLowerCase().includes(q) || item.stock.companyName.toLowerCase().includes(q);
    });
  }, [analyzedItems, activeTab, searchTerm]);

  const bullishCount = useMemo(() => analyzedItems.filter(i => i.bias === 'BULLISH').length, [analyzedItems]);
  const bearishCount = useMemo(() => analyzedItems.filter(i => i.bias === 'BEARISH').length, [analyzedItems]);

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl border border-indigo-500/30 relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
        <div className="space-y-1">
          <div className="flex items-center space-x-2.5">
            <div className="p-2.5 bg-indigo-600/30 rounded-xl border border-indigo-400/40">
              <Clock className="w-6 h-6 text-indigo-400 animate-pulse" />
            </div>
            <h1 className="text-2xl font-black tracking-tight">11.15 Buy or Sell (1-Hour Timeframe Engine)</h1>
          </div>
          <p className="text-slate-300 text-sm max-w-2xl">
            Scans stocks that are <strong className="text-yellow-300">gap down today</strong>. Evaluates the first 1-hour red candle and checks if the second 1H candle closes below or above the lower wick for <strong className="text-emerald-400">Buy</strong> vs <strong className="text-rose-400">Sell</strong> signals.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={handleFetch1hCandles}
            disabled={isFetching1h}
            className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-5 py-3 rounded-xl text-sm transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50 shadow-lg shadow-indigo-600/30"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching1h ? 'animate-spin' : ''}`} />
            <span>{isFetching1h ? 'Scanning Gap Downs...' : '⚡ Scan Gap Down 1H (11:15)'}</span>
          </button>
        </div>
      </div>

      {isFetching1h && (
        <div className="bg-indigo-950/80 border border-indigo-500/40 text-indigo-200 px-5 py-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center space-x-3 shadow-md animate-pulse">
          <RefreshCw className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
          <span>{fetchProgress}</span>
        </div>
      )}

      {/* Tabs & Search */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-slate-900 p-4 rounded-2xl border border-slate-800">
        <div className="flex space-x-2 w-full sm:w-auto">
          <button
            onClick={() => setActiveTab('BULLISH')}
            className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center space-x-2 ${
              activeTab === 'BULLISH'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-emerald-300" />
            <span>🟢 11:15 Buy Reversal ({bullishCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('BEARISH')}
            className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center space-x-2 ${
              activeTab === 'BEARISH'
                ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <TrendingDown className="w-4 h-4 text-rose-300" />
            <span>🔴 11:15 Sell Breakdown ({bearishCount})</span>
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

      {/* Stock Cards Grid (Matching ORB Module Design & Big Timing Display) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredItems.map((item, idx) => {
          const stk = item.stock;
          const isBull = item.bias === 'BULLISH';
          return (
            <div
              key={idx}
              onClick={() => onSelectStockDetail(stk)}
              className="bg-slate-900 rounded-2xl border border-slate-800 p-5 shadow-xl hover:border-indigo-500/50 transition-all cursor-pointer flex flex-col justify-between space-y-4 group"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-lg font-black text-white group-hover:text-indigo-400 transition-colors">{stk.symbol}</h3>
                    <span className="text-xs text-slate-400 font-sans">{stk.companyName}</span>
                  </div>
                  <div className="flex items-center space-x-2 mt-1">
                    <span className={`px-2 py-0.5 rounded font-black text-[10px] ${isBull ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 'bg-rose-950 text-rose-300 border border-rose-800'}`}>
                      {isBull ? '11:15 BUY (HOLD)' : '11:15 SELL (BREAK)'}
                    </span>
                    <span className="text-xs text-rose-400 font-mono">Gap Down: {item.gapDownPct}%</span>
                  </div>
                </div>

                {/* Big Timing Display */}
                <div className="text-right">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Signal Time</div>
                  <div className="text-lg font-mono font-black text-yellow-300 bg-slate-950 px-3 py-1 rounded-xl border border-slate-800 shadow-inner">
                    11:15 AM
                  </div>
                </div>
              </div>

              {/* 1H Candle Metrics */}
              <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3 rounded-xl border border-slate-800/80 font-mono text-xs">
                <div>
                  <div className="text-[10px] text-slate-500">1st 1H Candle (Red)</div>
                  <div className="text-slate-200 font-bold">O: ₹{item.first1hOpen}</div>
                  <div className="text-rose-400">C: ₹{item.first1hClose} (L: ₹{item.first1hLow})</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">2nd 1H Candle</div>
                  <div className="text-slate-200 font-bold">O: ₹{item.second1hOpen}</div>
                  <div className={isBull ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    C: ₹{item.second1hClose}
                  </div>
                </div>
              </div>

              {/* Reason / Thesis */}
              <p className="text-xs text-slate-300 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/60 leading-relaxed">
                {item.reason}
              </p>

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openDhanChart(stk.symbol);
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

      {filteredItems.length === 0 && !isFetching1h && (
        <div className="bg-slate-900 rounded-2xl border border-slate-800 p-12 text-center text-slate-400">
          <Clock className="w-12 h-12 mx-auto text-slate-600 mb-3 animate-pulse" />
          <p className="text-lg font-bold text-white">No gap-down stocks found matching the 11:15 1H criteria.</p>
          <p className="text-xs text-slate-500 mt-1">Click "⚡ Scan Gap Down 1H (11:15)" above to scan stocks.</p>
        </div>
      )}
    </div>
  );
}
