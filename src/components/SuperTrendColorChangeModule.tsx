import React, { useState, useMemo, useEffect } from 'react';
import { StockCalculated } from '../types';
import { calculateSupertrend } from '../utils/supertrend';
import { 
  Sparkles, 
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
  Activity,
  Flame,
  RefreshCw,
  Star,
  Target
} from 'lucide-react';

interface SuperTrendColorChangeModuleProps {
  stocks: StockCalculated[];
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
  onFetchSingleStock?: (stock: StockCalculated) => void;
  onRefreshAll?: () => void;
  isLoading?: boolean;
}

export const SuperTrendColorChangeModule: React.FC<SuperTrendColorChangeModuleProps> = ({
  stocks,
  onSelectStockDetail,
  onOpenPositionSizer,
  onFetchSingleStock,
  onRefreshAll,
  isLoading = false
}) => {
  const [subTab, setSubTab] = useState<'ALL' | 'BULLISH_FLIP' | 'BEARISH_FLIP'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'TIME' | 'SYMBOL' | 'LTP'>('TIME');

  // IST Clock state
  const [istTimeStr, setIstTimeStr] = useState<string>('');
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setIstTimeStr(now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }));
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  // Process stocks for Super Trend Color Change
  const processedStocks = useMemo(() => {
    return stocks.map((stock) => {
      const timeline = stock.rsiTimeline || [];
      let hasSuperTrendFlip = false;
      let flipType: 'BULLISH_FLIP' | 'BEARISH_FLIP' | 'NONE' = 'NONE';
      let flipTime = '-';

      if (timeline.length >= 2) {
        const candles = timeline.map(pt => ({ high: pt.high, low: pt.low, close: pt.close }));
        const st0 = calculateSupertrend(candles.slice(0, 1));
        const st1 = calculateSupertrend(candles.slice(0, 2));

        if (st0.trend !== st1.trend) {
          hasSuperTrendFlip = true;
          flipType = st1.trend === 'BULLISH' ? 'BULLISH_FLIP' : 'BEARISH_FLIP';
          flipTime = timeline[1].timeStr || '09:30 AM';
        }
      }

      const ltp = stock.closePrice || stock.close || 0;
      const pctChange = stock.pctChange || 0;

      return {
        ...stock,
        hasSuperTrendFlip,
        flipType,
        flipTime,
        ltp,
        pctChange
      };
    });
  }, [stocks]);

  const filteredStocks = useMemo(() => {
    return processedStocks.filter((s) => {
      if (!s.hasSuperTrendFlip) return false;
      if (subTab === 'BULLISH_FLIP' && s.flipType !== 'BULLISH_FLIP') return false;
      if (subTab === 'BEARISH_FLIP' && s.flipType !== 'BEARISH_FLIP') return false;

      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        return s.symbol.toLowerCase().includes(q) || s.companyName.toLowerCase().includes(q);
      }
      return true;
    }).sort((a, b) => {
      if (sortBy === 'SYMBOL') {
        return a.symbol.localeCompare(b.symbol);
      }
      if (sortBy === 'LTP') {
        return b.ltp - a.ltp;
      }
      return a.flipTime.localeCompare(b.flipTime);
    });
  }, [processedStocks, subTab, searchTerm, sortBy]);

  const bullishFlipCount = processedStocks.filter(s => s.hasSuperTrendFlip && s.flipType === 'BULLISH_FLIP').length;
  const bearishFlipCount = processedStocks.filter(s => s.hasSuperTrendFlip && s.flipType === 'BEARISH_FLIP').length;
  const totalFlipCount = processedStocks.filter(s => s.hasSuperTrendFlip).length;

  return (
    <div className="space-y-6 animate-fade-in pb-20 relative">
      {/* Module Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 rounded-3xl border border-indigo-500/30 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-gradient-to-tr from-amber-500 to-yellow-400 rounded-2xl flex items-center justify-center shadow-lg shadow-amber-500/30 text-slate-950">
            <Sparkles className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black text-white tracking-wide">Super Trend Color Change</h1>
              <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-mono font-bold border border-amber-500/40">Dedicated Module</span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Scans stocks where the opening 15-minute candle transition triggers a Super Trend direction flip (Bearish to Bullish or Bullish to Bearish).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-slate-950/60 border border-slate-800 px-4 py-2 rounded-xl flex items-center gap-2 text-xs font-mono text-slate-300">
            <Clock className="w-4 h-4 text-amber-400 animate-pulse" />
            <span>IST: {istTimeStr || '09:30:00 AM'}</span>
          </div>
          {onRefreshAll && (
            <button
              onClick={onRefreshAll}
              disabled={isLoading}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition-all shadow-lg shadow-indigo-600/30 flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh All</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-tabs & Filters Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-slate-900/90 p-4 rounded-2xl border border-slate-800 shadow-xl">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSubTab('ALL')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              subTab === 'ALL'
                ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-300'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <span>All Flips ({totalFlipCount})</span>
          </button>
          <button
            onClick={() => setSubTab('BULLISH_FLIP')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              subTab === 'BULLISH_FLIP'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 border border-emerald-400'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-300" />
            <span>Bullish Flip ({bullishFlipCount})</span>
          </button>
          <button
            onClick={() => setSubTab('BEARISH_FLIP')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              subTab === 'BEARISH_FLIP'
                ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 border border-rose-400'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 border border-slate-700'
            }`}
          >
            <ArrowDownRight className="w-3.5 h-3.5 text-rose-300" />
            <span>Bearish Flip ({bearishFlipCount})</span>
          </button>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search symbol..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="TIME">Sort by Time</option>
            <option value="SYMBOL">Sort by Symbol</option>
            <option value="LTP">Sort by LTP</option>
          </select>
        </div>
      </div>

      {/* Stock Cards Grid */}
      {filteredStocks.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-12 text-center space-y-4">
          <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center mx-auto text-slate-500">
            <Sparkles className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white">No Super Trend Color Change Stocks Found</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              No stocks currently match the opening 15-minute Super Trend color flip criteria or current search filters. Fetch live data or refresh to scan.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredStocks.map((stock) => {
            const isBullish = stock.flipType === 'BULLISH_FLIP';
            return (
              <div 
                key={stock.symbol}
                onClick={() => onSelectStockDetail(stock)}
                className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl hover:border-amber-500/50 transition-all cursor-pointer relative overflow-hidden group flex flex-col justify-between space-y-4"
              >
                <div className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-2xl pointer-events-none opacity-20 ${isBullish ? 'bg-emerald-500' : 'bg-rose-500'}`}></div>

                {/* Card Top: Symbol & Flip Badge */}
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-black text-white group-hover:text-amber-400 transition-colors">{stock.symbol}</h3>
                      <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full font-mono">{stock.sector || 'NIFTY'}</span>
                    </div>
                    <p className="text-xs text-slate-400 truncate max-w-[180px]">{stock.companyName}</p>
                  </div>

                  <div className={`px-3 py-1 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md ${
                    isBullish 
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' 
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  }`}>
                    {isBullish ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                    <span>{isBullish ? 'BULLISH FLIP' : 'BEARISH FLIP'}</span>
                  </div>
                </div>

                {/* Card Middle: LTP & Metrics */}
                <div className="grid grid-cols-3 gap-2 bg-slate-950/70 p-3 rounded-2xl border border-slate-800/80 text-center">
                  <div>
                    <div className="text-[10px] text-slate-400 uppercase font-bold">LTP</div>
                    <div className="text-sm font-black text-white font-mono mt-0.5">₹{stock.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Change</div>
                    <div className={`text-sm font-black font-mono mt-0.5 ${stock.pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {stock.pctChange >= 0 ? '+' : ''}{stock.pctChange.toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Flip Time</div>
                    <div className="text-xs font-black text-amber-300 font-mono mt-0.5">{stock.flipTime}</div>
                  </div>
                </div>

                {/* Card Bottom Actions */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPositionSizer(stock);
                    }}
                    className="flex-1 py-2 bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-xs font-bold rounded-xl transition-all border border-indigo-500/40 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Target className="w-3.5 h-3.5" />
                    <span>Position Sizer</span>
                  </button>

                  {onFetchSingleStock && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onFetchSingleStock(stock);
                      }}
                      disabled={stock.isLoading}
                      className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl transition-all border border-slate-700 cursor-pointer"
                      title="Fetch Live Data"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${stock.isLoading ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
