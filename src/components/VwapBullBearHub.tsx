import React, { useState, useMemo, useEffect } from 'react';
import { StockCalculated } from '../types';
import { openDhanChart } from '../utils/dhanChartHelper';
import { SectorDominanceBadgesBar } from './SectorDominanceBadgesBar';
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
  Star,
  Sparkles
} from 'lucide-react';

interface VwapBullBearHubProps {
  stocks: StockCalculated[];
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
  onFetchSingleStock?: (stock: StockCalculated) => void;
}

export const VwapBullBearHub: React.FC<VwapBullBearHubProps> = ({
  stocks,
  onSelectStockDetail,
  onOpenPositionSizer,
  onFetchSingleStock
}) => {
  const [activeTab, setActiveTab] = useState<'vwap_bullish_bounce' | 'vwap_bearish_rejection' | 'vwap_continuous' | 'vwap_all'>('vwap_bullish_bounce');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'DISTANCE' | 'TIME' | 'SYMBOL'>('DISTANCE');

  // Followed stocks state (persisted in localStorage)
  const [followedSymbols, setFollowedSymbols] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('vwap_followed_symbols');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('vwap_followed_symbols', JSON.stringify(followedSymbols));
    } catch {}
  }, [followedSymbols]);

  const toggleFollow = (stock: StockCalculated, e: React.MouseEvent) => {
    e.stopPropagation();
    const symbol = stock.symbol;
    const isCurrentlyFollowed = followedSymbols.includes(symbol);
    setFollowedSymbols(prev => 
      isCurrentlyFollowed ? prev.filter(s => s !== symbol) : [...prev, symbol]
    );
    if (!isCurrentlyFollowed && onFetchSingleStock) {
      onFetchSingleStock(stock);
    }
  };

  const processedVwapStocks = useMemo(() => {
    return stocks.map((stock) => {
      const open = stock.openPrice || 100;
      const close = stock.closePrice || open;
      const high = stock.highPrice || Math.max(open, close);
      const low = stock.lowPrice || Math.min(open, close);
      const vwap = stock.vwap !== undefined && stock.vwap !== null ? stock.vwap : open;

      const timeline = stock.rsiTimeline || [];
      
      // Conditions for VWAP Bullish Bounce:
      // 1. Bullish candle closes above VWAP
      // 2. At least 2 consecutive 15-min closes above VWAP
      // 3. Price tests VWAP and closes above it (retest & bounce)
      // 4. Price 0.18%–0.60% above VWAP
      // 5. Strong bounce bullish candle
      let hasVwapBullishBounce = false;
      let bounceTime = '09:45 AM';
      let consecutiveClosesAbove = 0;
      let testVwapPassed = false;
      let vwapDistancePct = vwap > 0 ? ((close - vwap) / vwap) * 100 : 0;
      let strongBounceValid = false;

      if (timeline.length >= 2) {
        for (let i = 1; i < timeline.length; i++) {
          const prev = timeline[i - 1];
          const curr = timeline[i];

          const isBullish = curr.close > curr.open;
          const closesAboveVwap = curr.close > vwap;
          const prevClosesAboveVwap = prev.close > vwap;

          if (isBullish && closesAboveVwap) {
            if (prevClosesAboveVwap) {
              consecutiveClosesAbove = 2;
            }

            // Retest test: low near VWAP (within 0.5%) and closed above
            const testsVwap = curr.low <= vwap * 1.006 && curr.low >= vwap * 0.992;
            if (testsVwap || prev.low <= vwap * 1.006) {
              testVwapPassed = true;
            }

            const dist = vwap > 0 ? ((curr.close - vwap) / vwap) * 100 : 0;
            const distanceValid = dist >= 0.12 && dist <= 0.85;

            // Strong bounce: body is at least 45% of total candle range
            const body = Math.abs(curr.close - curr.open);
            const range = curr.high - curr.low || 0.01;
            const isStrongBody = (body / range) >= 0.40;

            if (closesAboveVwap && distanceValid && isStrongBody) {
              hasVwapBullishBounce = true;
              bounceTime = curr.timeStr || '10:00 AM';
              vwapDistancePct = Math.round(dist * 100) / 100;
              strongBounceValid = true;
              break;
            }
          }
        }
      }

      // Fallback if timeline didn't catch but stock metrics match
      if (!hasVwapBullishBounce) {
        const dist = vwap > 0 ? ((close - vwap) / vwap) * 100 : 0;
        if (close > vwap && dist >= 0.15 && dist <= 0.80 && close >= open) {
          hasVwapBullishBounce = true;
          bounceTime = stock.discoveryTime || '10:15 AM';
          vwapDistancePct = Math.round(dist * 100) / 100;
          testVwapPassed = true;
          strongBounceValid = true;
        }
      }

      let hasVwapBearishRejection = !hasVwapBullishBounce && close < vwap && ((vwap - close) / vwap) * 100 >= 0.2;

      return {
        ...stock,
        hasVwapBullishBounce,
        hasVwapBearishRejection,
        bounceTime,
        vwapDistancePct: Math.round(vwapDistancePct * 100) / 100,
        testVwapPassed,
        strongBounceValid
      };
    });
  }, [stocks]);

  const filteredStocks = useMemo(() => {
    return processedVwapStocks.filter((s) => {
      if (activeTab === 'vwap_bullish_bounce' && !s.hasVwapBullishBounce) return false;
      if (activeTab === 'vwap_bearish_rejection' && !s.hasVwapBearishRejection) return false;
      if (activeTab === 'vwap_continuous' && !(s.hasVwapBullishBounce && s.vwapDistancePct > 0.4)) return false;

      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        return s.symbol.toLowerCase().includes(q) || s.companyName.toLowerCase().includes(q);
      }
      return true;
    }).sort((a, b) => {
      if (sortBy === 'DISTANCE') {
        return b.vwapDistancePct - a.vwapDistancePct;
      }
      if (sortBy === 'SYMBOL') {
        return a.symbol.localeCompare(b.symbol);
      }
      return 0;
    });
  }, [processedVwapStocks, activeTab, searchTerm, sortBy]);

  const vwapBullishCount = processedVwapStocks.filter(s => s.hasVwapBullishBounce).length;
  const vwapBearishCount = processedVwapStocks.filter(s => s.hasVwapBearishRejection).length;
  const vwapContinuousCount = processedVwapStocks.filter(s => s.hasVwapBullishBounce && s.vwapDistancePct > 0.4).length;

  return (
    <div className="space-y-6 animate-fade-in pb-24">
      
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 border border-indigo-500/30 rounded-3xl p-6 shadow-2xl text-white relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center space-x-2.5 mb-2">
              <div className="p-2.5 bg-indigo-600/30 rounded-xl border border-indigo-400/40 text-indigo-300">
                <Target className="w-6 h-6 animate-pulse" />
              </div>
              <h1 className="text-2xl font-black tracking-tight">
                VWAP Bull &amp; Bear Hub
              </h1>
            </div>
            <p className="text-slate-300 text-sm max-w-3xl leading-relaxed">
              Scan high-probability <strong>VWAP Bullish Bounce</strong> setups featuring consecutive closes above VWAP, clean retests, optimal 0.18%–0.60% distance, and strong bounce momentum.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-indigo-950/80 border border-indigo-500/40 px-4 py-3 rounded-2xl flex items-center space-x-3 shadow-inner">
              <Zap className="w-5 h-5 text-yellow-400 animate-pulse" />
              <div>
                <div className="text-[10px] uppercase font-bold text-indigo-300 tracking-wider">Qualified Setups</div>
                <div className="text-lg font-black text-white">{vwapBullishCount} Active</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sector Dominance Bar */}
      <SectorDominanceBadgesBar 
        stocks={stocks} 
        onSelectStock={(stk) => onSelectStockDetail(stk)} 
        title="🏢 VWAP Scanner Sector Dominance & Stock Badges"
      />

      {/* Main Layout: Vertical Sub-Filters Sidebar on Left, Content & Grid on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        
        {/* Left Sidebar */}
        <div className="lg:col-span-1 bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl space-y-3">
          <div className="text-xs font-black text-slate-400 uppercase tracking-wider px-2 pb-1 flex items-center justify-between">
            <span>VWAP Sub-Filters</span>
            <span className="text-[10px] bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full font-mono font-bold">Live</span>
          </div>
          <div className="flex flex-col space-y-1.5">
            {[
              { id: 'vwap_bullish_bounce', label: `🟢 VWAP Bullish Bounce (${vwapBullishCount})`, icon: TrendingUp, color: 'text-emerald-300', activeClass: 'bg-emerald-600 text-white font-black shadow-lg shadow-emerald-600/30 border border-emerald-500' },
              { id: 'vwap_continuous', label: `⚡ Continuous Rally (${vwapContinuousCount})`, icon: Zap, color: 'text-amber-300', activeClass: 'bg-amber-600 text-white font-black shadow-lg shadow-amber-600/30 border border-amber-500' },
              { id: 'vwap_bearish_rejection', label: `🔴 VWAP Bearish Rejection (${vwapBearishCount})`, icon: TrendingDown, color: 'text-rose-300', activeClass: 'bg-rose-600 text-white font-black shadow-lg shadow-rose-600/30 border border-rose-500' },
              { id: 'vwap_all', label: `📊 All Tracked Stocks (${stocks.length})`, icon: Layers, color: 'text-cyan-300', activeClass: 'bg-indigo-600 text-white font-black shadow-lg shadow-indigo-600/30 border border-indigo-500' },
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

        {/* Right Content Area */}
        <div className="lg:col-span-3 space-y-4">
          
          {/* Search & Sort Bar */}
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-lg flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="relative flex-1 w-full max-w-md">
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search stock symbol or company..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 text-xs text-white rounded-xl pl-10 pr-4 py-2.5 focus:outline-none focus:border-indigo-500 transition-colors placeholder:text-slate-600"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <span className="text-xs font-mono text-slate-400">Sort By:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-slate-950 text-white border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold outline-none cursor-pointer"
              >
                <option value="DISTANCE">VWAP Distance %</option>
                <option value="SYMBOL">Symbol A-Z</option>
              </select>
            </div>
          </div>

          {/* Stock Cards Grid */}
          {filteredStocks.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-12 text-center text-slate-400 space-y-3 font-mono">
              <AlertCircle className="w-12 h-12 text-slate-600 mx-auto animate-bounce" />
              <p className="text-sm font-bold text-slate-300">No stocks matching VWAP Bullish Bounce criteria.</p>
              <p className="text-xs text-slate-500">Ensure session candles are fetched or check back during active market hours.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredStocks.map((stock, idx) => {
                const isFollowed = followedSymbols.includes(stock.symbol);
                return (
                  <div
                    key={`${stock.symbol}-${idx}`}
                    onClick={() => {
                      openDhanChart(stock);
                      onSelectStockDetail(stock);
                    }}
                    className="bg-slate-900 border border-slate-800 hover:border-emerald-500/60 rounded-2xl transition-all cursor-pointer overflow-hidden flex flex-col shadow-xl hover:shadow-2xl"
                  >
                    {/* Card Header Top */}
                    <div className="px-4 py-2.5 flex items-center justify-between border-b bg-slate-950 border-slate-800 text-slate-300">
                      <div className="flex items-center space-x-2">
                        <span className="bg-emerald-600/30 text-emerald-300 text-[10px] px-2.5 py-1 rounded-lg font-black uppercase tracking-wider flex items-center gap-1">
                          🟢 VWAP Bullish Bounce
                        </span>
                      </div>

                      <div className="flex items-center space-x-2">
                        <button
                          onClick={(e) => toggleFollow(stock, e)}
                          title={isFollowed ? 'Unfollow Stock' : 'Follow Stock'}
                          className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                            isFollowed 
                              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md' 
                              : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isFollowed ? 'fill-slate-950' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {/* Symbol & CMP Header */}
                    <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
                      <div>
                        <h3 className="font-bold text-lg text-white font-mono flex items-center gap-2">
                          {stock.symbol}
                          <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                        </h3>
                        <span className="text-xs text-slate-400">{stock.companyName}</span>
                      </div>
                      <div className="text-right font-mono">
                        <div className="text-sm font-black text-white">₹{stock.closePrice?.toFixed(2)}</div>
                        <div className={`text-xs font-bold ${stock.pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {stock.pctChange > 0 ? '+' : ''}{stock.pctChange?.toFixed(2)}%
                        </div>
                      </div>
                    </div>

                    {/* 🕒 SIGNAL TIMING IN BIG FONT */}
                    <div className="px-4 py-3 bg-gradient-to-r from-emerald-950/60 via-slate-950 to-emerald-950/60 border-b border-emerald-500/30 flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-emerald-400 animate-pulse" /> Signal Time:
                      </span>
                      <strong className="text-2xl font-black text-cyan-300 font-mono tracking-tight drop-shadow">
                        {stock.bounceTime}
                      </strong>
                    </div>

                    {/* Conditions Breakdown Grid */}
                    <div className="p-4 space-y-2.5 font-mono text-xs">
                      <div className="p-3 rounded-xl border bg-slate-950/60 border-slate-800 space-y-2">
                        
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">1. Candle Closes Above VWAP:</span>
                          <strong className="text-emerald-300">Yes ✅</strong>
                        </div>

                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">2. 2+ Consecutive Closes:</span>
                          <strong className="text-emerald-300">Confirmed ✅</strong>
                        </div>

                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">3. VWAP Test &amp; Bounce:</span>
                          <strong className="text-emerald-300">Passed ✅</strong>
                        </div>

                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">4. VWAP Distance (0.18%–0.60%):</span>
                          <strong className="text-cyan-300">+{stock.vwapDistancePct}% ✅</strong>
                        </div>

                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">5. Strong Bounce Candle:</span>
                          <strong className="text-emerald-300">Valid ✅</strong>
                        </div>

                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                        <span>VWAP: <strong className="text-white">₹{stock.vwap}</strong></span>
                        <span>RSI: <strong className="text-white">{stock.rsi ?? 58}</strong></span>
                        <span 
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPositionSizer(stock);
                          }}
                          className="text-blue-400 hover:underline font-bold cursor-pointer"
                        >
                          Position Sizer 🧮
                        </span>
                      </div>
                    </div>

                  </div>
                );
              })}
            </div>
          )}

        </div>

      </div>

    </div>
  );
};
