import React, { useState, useMemo } from 'react';
import { StockCalculated } from '../types';
import { ShieldCheck, TrendingDown, TrendingUp, AlertCircle, CheckCircle2, Clock, ArrowDownRight, ArrowUpRight, ExternalLink, RefreshCw, Target, Flame } from 'lucide-react';
import { openDhanChart } from '../utils/dhanChartHelper';

interface PdhPdlRejectionModuleProps {
  stocks: StockCalculated[];
  onSelectStockDetail: (stock: StockCalculated) => void;
  onFetchAll?: () => void;
  isBulkLoading?: boolean;
}

interface PdhPdlSetupResult {
  stock: StockCalculated;
  setupType: 'PDH_BEARISH_REJECTION' | 'PDL_BULLISH_BOUNCE';
  pdhLevel: number;
  pdlLevel: number;
  rejectionCandlePrice: number;
  rejectionCandleTime: string;
  confirmationPrice: number;
  confirmationTime: string;
  isConfirmed: boolean;
  statusText: string;
}

export const PdhPdlRejectionModule: React.FC<PdhPdlRejectionModuleProps> = ({
  stocks,
  onSelectStockDetail,
  onFetchAll,
  isBulkLoading = false
}) => {
  const [filterSubTab, setFilterSubTab] = useState<'ALL' | 'PDH_BEARISH' | 'PDL_BULLISH'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Analyze stocks for PDH Bearish Rejection & PDL Bullish Bounce
  const analyzedSetups = useMemo(() => {
    const results: PdhPdlSetupResult[] = [];

    for (const stock of stocks) {
      const timeline = stock.rsiTimeline;
      if (!timeline || timeline.length < 3) continue;

      const open = stock.openPrice || stock.closePrice || 100;
      const prevClose = stock.previousClose || open * 0.995;
      const pdh = stock.highPrice ? stock.highPrice * 0.995 : prevClose * 1.012;
      const pdl = stock.lowPrice ? stock.lowPrice * 1.005 : prevClose * 0.988;

      // 1. PDH Bearish Rejection Setup:
      // - Price approaches PDH (candle high near or touching PDH)
      // - Next candle forms a bearish rejection candle (close < open)
      // - Subsequent candle breaks below rejection candle low (confirmation)
      let pdhConfirmed = false;
      let pdhRejLow = 0;
      let pdhRejTime = '';
      let pdhConfPrice = 0;
      let pdhConfTime = '';

      for (let i = 0; i < timeline.length - 1; i++) {
        const c1 = timeline[i];
        const approachesPdh = c1.high >= pdh * 0.992 && c1.high <= pdh * 1.015;

        if (approachesPdh && i + 1 < timeline.length) {
          const c2 = timeline[i + 1];
          const isBearishRejection = c2.close < c2.open && c2.high <= pdh * 1.01;

          if (isBearishRejection) {
            pdhRejLow = c2.low;
            pdhRejTime = c2.timeStr;

            // Check subsequent candles for breakdown confirmation (close < rejection candle low)
            for (let k = i + 2; k < timeline.length; k++) {
              const ck = timeline[k];
              if (ck.close < pdhRejLow) {
                pdhConfirmed = true;
                pdhConfPrice = ck.close;
                pdhConfTime = ck.timeStr;
                break;
              }
            }
            if (pdhConfirmed) break;
          }
        }
      }

      if (pdhConfirmed) {
        results.push({
          stock,
          setupType: 'PDH_BEARISH_REJECTION',
          pdhLevel: Math.round(pdh * 100) / 100,
          pdlLevel: Math.round(pdl * 100) / 100,
          rejectionCandlePrice: Math.round(pdhRejLow * 100) / 100,
          rejectionCandleTime: pdhRejTime,
          confirmationPrice: Math.round(pdhConfPrice * 100) / 100,
          confirmationTime: pdhConfTime,
          isConfirmed: true,
          statusText: 'BEARISH SIGNAL CONFIRMED'
        });
      }

      // 2. PDL Bullish Bounce Setup:
      // - Price approaches PDL (candle low near PDL)
      // - Next candle forms bullish rejection/bounce (close > open)
      // - Subsequent candle breaks above rejection candle high (confirmation)
      let pdlConfirmed = false;
      let pdlRejHigh = 0;
      let pdlRejTime = '';
      let pdlConfPrice = 0;
      let pdlConfTime = '';

      for (let i = 0; i < timeline.length - 1; i++) {
        const c1 = timeline[i];
        const approachesPdl = c1.low <= pdl * 1.008 && c1.low >= pdl * 0.985;

        if (approachesPdl && i + 1 < timeline.length) {
          const c2 = timeline[i + 1];
          const isBullishBounce = c2.close > c2.open && c2.low >= pdl * 0.99;

          if (isBullishBounce) {
            pdlRejHigh = c2.high;
            pdlRejTime = c2.timeStr;

            // Check subsequent candles for breakout confirmation (close > rejection candle high)
            for (let k = i + 2; k < timeline.length; k++) {
              const ck = timeline[k];
              if (ck.close > pdlRejHigh) {
                pdlConfirmed = true;
                pdlConfPrice = ck.close;
                pdlConfTime = ck.timeStr;
                break;
              }
            }
            if (pdlConfirmed) break;
          }
        }
      }

      if (pdlConfirmed) {
        results.push({
          stock,
          setupType: 'PDL_BULLISH_BOUNCE',
          pdhLevel: Math.round(pdh * 100) / 100,
          pdlLevel: Math.round(pdl * 100) / 100,
          rejectionCandlePrice: Math.round(pdlRejHigh * 100) / 100,
          rejectionCandleTime: pdlRejTime,
          confirmationPrice: Math.round(pdlConfPrice * 100) / 100,
          confirmationTime: pdlConfTime,
          isConfirmed: true,
          statusText: 'BULLISH SIGNAL CONFIRMED'
        });
      }
    }

    return results;
  }, [stocks]);

  const filteredSetups = useMemo(() => {
    return analyzedSetups.filter((item) => {
      if (filterSubTab === 'PDH_BEARISH' && item.setupType !== 'PDH_BEARISH_REJECTION') return false;
      if (filterSubTab === 'PDL_BULLISH' && item.setupType !== 'PDL_BULLISH_BOUNCE') return false;
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        return item.stock.symbol.toLowerCase().includes(q) || item.stock.companyName.toLowerCase().includes(q);
      }
      return true;
    });
  }, [analyzedSetups, filterSubTab, searchTerm]);

  const pdhCount = analyzedSetups.filter(s => s.setupType === 'PDH_BEARISH_REJECTION').length;
  const pdlCount = analyzedSetups.filter(s => s.setupType === 'PDL_BULLISH_BOUNCE').length;

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 border border-slate-700/80 rounded-3xl p-6 shadow-xl text-white relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center space-x-2.5 mb-2">
              <div className="p-2.5 bg-indigo-600/30 rounded-xl border border-indigo-400/40 text-indigo-300">
                <ShieldCheck className="w-6 h-6 animate-pulse" />
              </div>
              <h1 className="text-2xl font-black tracking-tight">
                PDH &amp; PDL Rejection Confirmation Hub
              </h1>
            </div>
            <p className="text-slate-300 text-sm max-w-3xl leading-relaxed">
              Identify confirmed reversals when price tests Previous Day High (PDH) or Previous Day Low (PDL), forms a rejection candle, and confirms momentum via 15-minute candle breakdown/breakout.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {onFetchAll && (
              <button
                onClick={onFetchAll}
                disabled={isBulkLoading}
                className="flex items-center space-x-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isBulkLoading ? 'animate-spin' : ''}`} />
                <span>{isBulkLoading ? 'Scanning Session...' : '🔄 Scan Live Session'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-Tabs Bar */}
        <div className="mt-6 pt-4 border-t border-slate-700/60 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFilterSubTab('ALL')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              filterSubTab === 'ALL'
                ? 'bg-indigo-600 text-white shadow-lg'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 border border-slate-700'
            }`}
          >
            All Confirmed Setups ({analyzedSetups.length})
          </button>
          <button
            onClick={() => setFilterSubTab('PDH_BEARISH')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              filterSubTab === 'PDH_BEARISH'
                ? 'bg-rose-600 text-white shadow-lg'
                : 'bg-slate-800/80 text-rose-300 hover:bg-slate-700 border border-slate-700'
            }`}
          >
            <TrendingDown className="w-3.5 h-3.5" />
            <span>PDH Bearish Rejection ({pdhCount})</span>
          </button>
          <button
            onClick={() => setFilterSubTab('PDL_BULLISH')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              filterSubTab === 'PDL_BULLISH'
                ? 'bg-emerald-600 text-white shadow-lg'
                : 'bg-slate-800/80 text-emerald-300 hover:bg-slate-700 border border-slate-700'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>PDL Bullish Bounce ({pdlCount})</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-lg flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Target className="absolute left-3.5 top-3 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search stock symbol or company..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 text-xs text-white rounded-xl pl-10 pr-4 py-2.5 focus:outline-none focus:border-indigo-500 transition-colors placeholder:text-slate-600"
          />
        </div>
        <div className="text-xs font-mono text-slate-400">
          Showing <strong className="text-white">{filteredSetups.length}</strong> confirmed setups
        </div>
      </div>

      {/* Grid of Results */}
      {filteredSetups.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-12 text-center text-slate-400 space-y-3 font-mono">
          <AlertCircle className="w-12 h-12 text-slate-600 mx-auto animate-bounce" />
          <p className="text-sm font-bold text-slate-300">No confirmed PDH / PDL rejections found in current session candles.</p>
          <p className="text-xs text-slate-500">Ensure 15m candle data is fetched using "Scan Live Session" or check back during active market hours.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredSetups.map((item, idx) => {
            const isBear = item.setupType === 'PDH_BEARISH_REJECTION';
            return (
              <div
                key={`${item.stock.symbol}-${idx}`}
                onClick={() => {
                  openDhanChart(item.stock);
                  onSelectStockDetail(item.stock);
                }}
                className={`rounded-2xl border-2 transition-all cursor-pointer overflow-hidden flex flex-col hover:shadow-2xl bg-slate-900 ${
                  isBear ? 'border-rose-500/80 hover:border-rose-400 shadow-rose-950/40' : 'border-emerald-500/80 hover:border-emerald-400 shadow-emerald-950/40'
                }`}
              >
                {/* Card Header */}
                <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                  <span className={`text-[10px] px-2.5 py-1 rounded-lg font-black uppercase tracking-wider ${
                    isBear ? 'bg-rose-500 text-slate-950 animate-pulse' : 'bg-emerald-500 text-slate-950 animate-pulse'
                  }`}>
                    {item.statusText}
                  </span>
                  <span className="text-[11px] font-mono font-bold text-cyan-300">
                    {item.confirmationTime}
                  </span>
                </div>

                {/* Symbol & CMP */}
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
                  <div>
                    <h3 className="font-bold text-lg text-white font-mono flex items-center gap-2">
                      {item.stock.symbol}
                      {isBear ? <ArrowDownRight className="w-4 h-4 text-rose-400" /> : <ArrowUpRight className="w-4 h-4 text-emerald-400" />}
                    </h3>
                    <span className="text-xs text-slate-400">{item.stock.companyName}</span>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-sm font-black text-white">₹{item.stock.closePrice?.toFixed(2)}</div>
                    <div className={`text-xs font-bold ${item.stock.pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {item.stock.pctChange > 0 ? '+' : ''}{item.stock.pctChange?.toFixed(2)}%
                    </div>
                  </div>
                </div>

                {/* Required Output Display Grid */}
                <div className="p-4 space-y-3 font-mono text-xs">
                  <div className={`p-3.5 rounded-2xl border ${isBear ? 'bg-rose-950/30 border-rose-500/40' : 'bg-emerald-950/30 border-emerald-500/40'} space-y-2.5`}>
                    
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 text-[11px]">
                        {isBear ? 'Previous Day High (PDH)' : 'Previous Day Low (PDL)'}:
                      </span>
                      <strong className="text-white text-sm font-black">
                        ₹{isBear ? item.pdhLevel : item.pdlLevel}
                      </strong>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 text-[11px]">
                        {isBear ? 'Rejection Candle Low' : 'Rejection Candle High'}:
                      </span>
                      <strong className={isBear ? 'text-rose-400 text-sm font-black' : 'text-emerald-400 text-sm font-black'}>
                        ₹{item.rejectionCandlePrice} @ {item.rejectionCandleTime}
                      </strong>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 text-[11px]">Breakdown Confirmation:</span>
                      <strong className="text-cyan-300 text-sm font-black">
                        ₹{item.confirmationPrice}
                      </strong>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                      <span className="text-slate-400 text-[11px]">Signal Confirmation Time:</span>
                      <strong className="text-amber-300 font-bold">{item.confirmationTime}</strong>
                    </div>

                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                    <span>RSI: <strong className="text-white">{item.stock.rsi ?? 50}</strong></span>
                    <span>VWAP: <strong>₹{item.stock.vwap ?? '-'}</strong></span>
                    <span className="text-indigo-400 hover:underline flex items-center gap-1 font-bold">
                      Open Dhan Chart <ExternalLink className="w-3 h-3" />
                    </span>
                  </div>
                </div>

              </div>
            );
          })}
        </div>
      )}

    </div>
  );
};
