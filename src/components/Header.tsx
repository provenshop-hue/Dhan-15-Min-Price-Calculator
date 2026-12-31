import React from 'react';
import { Key, Calculator, Download, Upload, RefreshCw, ShieldCheck, Calendar, Lock, Clock, PauseCircle, Zap, Moon, Target, Compass, Flame, Star, Sparkles, TrendingUp, Activity } from 'lucide-react';
import { DhanApiCredentials } from '../types';
import { getCurrentIstClock } from '../utils/superOrbBreak';

interface HeaderProps {
  credentials: DhanApiCredentials;
  onOpenSettings: () => void;
  onOpenManualCalc: () => void;
  onOpenPositionSizer: () => void;
  onOpenCsvImport: () => void;
  onOpenMarketfeedModal?: () => void;
  onExportCsv: () => void;
  totalStocks: number;
  calculatedCount: number;
  onSimulateAll: () => void;
  isBulkLoading: boolean;
  onFetchAll: () => void;
  onDateChange: (newDate: string) => void;
  onLock?: () => void;
  activeDashboardTab: 'gann' | 'gann_dashboard' | 'rsi_pullback' | 'btst' | 'parabolic_rally' | 'sector_strength' | 'open_high_low' | 'hundred_bearish' | 'timing_quality' | 'orb_breakout' | 'nifty_parabolic' | 'ema_dynamic_engine' | 'followed_stocks' | 'cpr_scanner' | 'super_trend_color_change' | 'heikin_ashi' | 'pdh_pdl' | 'killswitch' | 'ai_backtester' | 'fii_dii_prediction' | 'bullish_stocks' | 'eleven_fifteen' | 'rsi_50_crossover';
  onChangeDashboardTab: (tab: 'gann' | 'gann_dashboard' | 'rsi_pullback' | 'btst' | 'parabolic_rally' | 'sector_strength' | 'open_high_low' | 'hundred_bearish' | 'timing_quality' | 'orb_breakout' | 'nifty_parabolic' | 'ema_dynamic_engine' | 'followed_stocks' | 'cpr_scanner' | 'super_trend_color_change' | 'heikin_ashi' | 'pdh_pdl' | 'killswitch' | 'ai_backtester' | 'fii_dii_prediction' | 'bullish_stocks' | 'eleven_fifteen' | 'rsi_50_crossover') => void;
  // Auto-Fetch Props
  isAutoFetchEnabled?: boolean;
  onToggleAutoFetch?: () => void;
  nextFetchSeconds?: number;
  lastFetchTime?: string | null;
  autoFetchIntervalMinutes?: number;
  onChangeAutoFetchInterval?: (mins: number) => void;
  autoBoostPost930?: boolean;
  onToggleAutoBoostPost930?: () => void;
  activeAutoFetchMode?: 'BURST_930' | 'POST_930_1M' | 'POST_930_2M' | 'STANDARD';
}

export const Header: React.FC<HeaderProps> = ({
  credentials,
  onOpenSettings,
  onOpenManualCalc,
  onOpenPositionSizer,
  onOpenCsvImport,
  onExportCsv,
  totalStocks,
  calculatedCount,
  onSimulateAll,
  isBulkLoading,
  onFetchAll,
  onDateChange,
  onLock,
  activeDashboardTab,
  onChangeDashboardTab,
  isAutoFetchEnabled = true,
  onToggleAutoFetch,
  nextFetchSeconds = 300,
  lastFetchTime,
  autoFetchIntervalMinutes = 5,
  onChangeAutoFetchInterval,
  autoBoostPost930 = true,
  onToggleAutoBoostPost930,
  activeAutoFetchMode = 'STANDARD'
}) => {
  const [mobileToolsOpen, setMobileToolsOpen] = React.useState(false);

  const formatCountdown = (totalSeconds: number) => {
    const mins = Math.floor(Math.max(0, totalSeconds) / 60);
    const secs = Math.max(0, totalSeconds) % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <header className="bg-white border-b border-slate-200/80 text-slate-800 sticky top-0 z-30 shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2 sm:py-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
          
          {/* Logo & Title + Mobile Menu Toggle */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-sm shadow-blue-500/20 flex items-center justify-center font-black text-xs sm:text-sm tracking-tighter">
                ATM
              </div>
              <div>
                <div className="flex items-center space-x-1.5">
                  <h1 className="text-sm sm:text-xl font-bold tracking-tight text-slate-900">
                    StockMarket ATM
                  </h1>
                  <span className="hidden sm:inline-block bg-blue-50 text-blue-700 text-xs px-2 py-0.5 rounded-full font-semibold border border-blue-200/60">
                    Nifty Futures F&O
                  </span>
                </div>
                <p className="text-[10px] sm:text-xs text-slate-500">
                  15-Min Candle Analysis &amp; Dhan HQ Data
                </p>
              </div>
            </div>

            {/* Mobile Actions Toggle Button */}
            <div className="flex items-center space-x-2 md:hidden">
              <button
                onClick={onFetchAll}
                disabled={isBulkLoading}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white shadow-sm flex items-center space-x-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBulkLoading ? 'animate-spin' : ''}`} />
                <span>Fetch</span>
              </button>
              <button
                onClick={() => setMobileToolsOpen(!mobileToolsOpen)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 flex items-center space-x-1 cursor-pointer"
              >
                <span>{mobileToolsOpen ? '✕ Close' : '⚙️ Menu'}</span>
              </button>
            </div>
          </div>

          {/* Action Buttons & Status */}
          <div className={`flex-wrap items-center gap-2 ${mobileToolsOpen ? 'flex pt-2 pb-1 border-t border-slate-100 animate-fade-in' : 'hidden md:flex'}`}>
            <button
              onClick={onOpenSettings}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                credentials.isConfigured
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
              }`}
            >
              <Key className="w-3.5 h-3.5" />
              <span>Settings</span>
              {credentials.isConfigured && (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              )}
            </button>

            <button
              onClick={onOpenManualCalc}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-medium shadow-2xs transition-colors"
            >
              <Calculator className="w-3.5 h-3.5 text-blue-600" />
              <span>Manual Entry</span>
            </button>

            <button
              onClick={onOpenPositionSizer}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-300 rounded-lg text-xs font-bold shadow-2xs transition-colors"
            >
              <Calculator className="w-3.5 h-3.5 text-blue-700" />
              <span>Position Sizer</span>
            </button>

            <button
              onClick={onOpenCsvImport}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-medium shadow-2xs transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-indigo-600" />
              <span>Import CSV</span>
            </button>

            <button
              onClick={onFetchAll}
              disabled={isBulkLoading}
              className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all disabled:opacity-50 ${
                credentials.isConfigured
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBulkLoading ? 'animate-spin' : ''}`} />
              <span>{isBulkLoading ? 'Fetching Dhan Data...' : 'Fetch All 15m Candles'}</span>
            </button>

            {onToggleAutoFetch && (
              <div className="flex items-center space-x-1 bg-purple-50/90 border border-purple-200/90 rounded-lg p-0.5 shadow-2xs">
                <button
                  onClick={onToggleAutoFetch}
                  className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-md text-xs font-extrabold transition-all ${
                    isAutoFetchEnabled
                      ? activeAutoFetchMode === 'BURST_930'
                        ? 'bg-amber-600 text-white shadow-2xs'
                        : 'bg-purple-700 text-white shadow-2xs'
                      : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                  }`}
                >
                  {isAutoFetchEnabled ? (
                    <>
                      <Clock className="w-3.5 h-3.5 text-yellow-300 animate-pulse fill-current" />
                      <span>
                        {activeAutoFetchMode === 'BURST_930'
                          ? '9:30 Burst 45s:'
                          : activeAutoFetchMode === 'POST_930_1M'
                          ? 'Post-9:30 1m:'
                          : activeAutoFetchMode === 'POST_930_2M'
                          ? 'Post-9:30 2m:'
                          : `Auto ${autoFetchIntervalMinutes}m:`}
                      </span>
                      <span className="font-mono text-yellow-200 font-black">{formatCountdown(nextFetchSeconds)}</span>
                    </>
                  ) : (
                    <>
                      <PauseCircle className="w-3.5 h-3.5 text-slate-500" />
                      <span>Auto-Fetch: Off</span>
                    </>
                  )}
                </button>

                {isAutoFetchEnabled && onChangeAutoFetchInterval && (
                  <select
                    value={autoFetchIntervalMinutes}
                    onChange={(e) => onChangeAutoFetchInterval(Number(e.target.value))}
                    className="bg-purple-100 hover:bg-purple-200 text-purple-950 font-black text-[11px] rounded px-1 py-1 outline-none cursor-pointer border border-purple-300 transition-colors"
                  >
                    <option value={1}>1m</option>
                    <option value={2}>2m</option>
                    <option value={5}>5m</option>
                    <option value={10}>10m</option>
                    <option value={15}>15m</option>
                  </select>
                )}

                {isAutoFetchEnabled && onToggleAutoBoostPost930 && (
                  <button
                    type="button"
                    onClick={onToggleAutoBoostPost930}
                    title="Automatically fetch faster after 9:30 AM IST (45s burst 9:30-9:35, 1m-2m post-9:30)"
                    className={`px-1.5 py-1 rounded text-[10px] font-black transition-colors cursor-pointer ${
                      autoBoostPost930
                        ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                        : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                    }`}
                  >
                    ⚡9:30+
                  </button>
                )}
              </div>
            )}

            <button
              onClick={onExportCsv}
              title="Export CSV"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 text-xs shadow-2xs transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            {onLock && (
              <button
                onClick={onLock}
                title="Lock App"
                className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg border border-slate-200 text-xs shadow-2xs transition-colors"
              >
                <Lock className="w-3.5 h-3.5 text-slate-600" />
              </button>
            )}
          </div>
        </div>

        {/* Organized Navigation Tabs & Stats Strip */}
        <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 space-y-2">
          
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/90 p-2 rounded-xl border border-slate-200/80">
            <span className="text-[10px] font-black uppercase text-slate-400 px-1">Modules:</span>
            
            <button
              onClick={() => onChangeDashboardTab('gann')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'gann' ? 'bg-white text-slate-900 shadow-xs border border-slate-300' : 'text-slate-700 hover:bg-slate-200/60'
              }`}
            >
              <span>📊 15m Scanner</span>
            </button>

            <button
              onClick={() => {
                onChangeDashboardTab('gann');
                setTimeout(() => {
                  const el = document.getElementById('ten-fifteen-picks-hub');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }, 50);
              }}
              className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-black bg-emerald-700 hover:bg-emerald-600 text-white shadow-xs transition-all"
            >
              <Clock className="w-3 h-3 text-yellow-300 fill-current animate-pulse" />
              <span>⭐ 10:15 Picks</span>
            </button>

            <button
              onClick={() => {
                onChangeDashboardTab('gann');
                setTimeout(() => {
                  const el = document.getElementById('ideal-trade-radar-hub');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }, 50);
              }}
              className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-black bg-amber-600 hover:bg-amber-500 text-white shadow-xs transition-all"
            >
              <Zap className="w-3 h-3 text-yellow-200 fill-current" />
              <span>🔥 Ideal NOW</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('orb_breakout')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'orb_breakout' ? 'bg-purple-700 text-white shadow-xs' : 'text-slate-700 hover:bg-purple-50'
              }`}
            >
              <Target className="w-3.5 h-3.5 text-yellow-300" />
              <span>🎯 ORB Hub</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('parabolic_rally')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'parabolic_rally' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-700 hover:bg-orange-50'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-amber-200" />
              <span>⚡ Parabolic Rally</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('cpr_scanner')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'cpr_scanner' ? 'bg-violet-700 text-white shadow-xs' : 'text-slate-700 hover:bg-violet-50'
              }`}
            >
              <Target className="w-3.5 h-3.5 text-yellow-300" />
              <span>🎯 CPR Pro</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('sector_strength')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'sector_strength' ? 'bg-indigo-700 text-white shadow-xs' : 'text-slate-700 hover:bg-indigo-50'
              }`}
            >
              <Compass className="w-3.5 h-3.5 text-yellow-300" />
              <span>🏢 Sectors</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('rsi_pullback')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'rsi_pullback' ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-700 hover:bg-blue-50'
              }`}
            >
              <span>📈 RSI Dashboard</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('btst')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'btst' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Moon className="w-3.5 h-3.5 text-indigo-400" />
              <span>🌙 BTST Gap</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('gann_dashboard')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'gann_dashboard' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700 hover:bg-indigo-50'
              }`}
            >
              <span>🏛️ Monthly</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('open_high_low')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'open_high_low' ? 'bg-teal-700 text-white shadow-xs' : 'text-slate-700 hover:bg-teal-50'
              }`}
            >
              <span>🎯 Open = H/L</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('followed_stocks')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                activeDashboardTab === 'followed_stocks' ? 'bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-300' : 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100'
              }`}
            >
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-600 animate-pulse" />
              <span>⭐ Followed</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('nifty_parabolic')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'nifty_parabolic' ? 'bg-blue-800 text-white shadow-xs' : 'text-slate-700 hover:bg-blue-50'
              }`}
            >
              <span>🎯 Nifty Pro</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('ema_dynamic_engine')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'ema_dynamic_engine' ? 'bg-orange-700 text-white shadow-xs' : 'text-slate-700 hover:bg-orange-50'
              }`}
            >
              <span>⚡ 3 EMA</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('timing_quality')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'timing_quality' ? 'bg-indigo-800 text-white shadow-xs' : 'text-slate-700 hover:bg-indigo-50'
              }`}
            >
              <span>⏱️ Timing</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('super_trend_color_change')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'super_trend_color_change' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-700 hover:bg-amber-50'
              }`}
            >
              <span>🎨 Super Trend Flip</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('heikin_ashi')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'heikin_ashi' ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-300' : 'text-slate-700 hover:bg-emerald-50'
              }`}
            >
              <span>🕯️ Heikin Ashi</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('pdh_pdl')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'pdh_pdl' ? 'bg-slate-900 text-white shadow-xs ring-2 ring-slate-400' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>🛡️ PDH & PDL</span>
            </button>



            <button
              onClick={() => onChangeDashboardTab('killswitch')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                activeDashboardTab === 'killswitch' ? 'bg-rose-600 text-white shadow-md ring-2 ring-rose-400 animate-pulse' : 'bg-rose-50 text-rose-900 border border-rose-200 hover:bg-rose-100'
              }`}
            >
              <span>⚡ Killswitch</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('ai_backtester')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'ai_backtester'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'bg-blue-50 text-blue-900 border border-blue-200 hover:bg-blue-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Backtester</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('fii_dii_prediction')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeDashboardTab === 'fii_dii_prediction'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>FII DII prediction</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('bullish_stocks')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                activeDashboardTab === 'bullish_stocks'
                  ? 'bg-emerald-600 text-white shadow-md ring-2 ring-emerald-300'
                  : 'bg-emerald-50 text-emerald-900 border border-emerald-300 hover:bg-emerald-100'
              }`}
            >
              <span>🐂 Bullish Stocks</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('eleven_fifteen')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                activeDashboardTab === 'eleven_fifteen'
                  ? 'bg-indigo-600 text-white shadow-md ring-2 ring-indigo-300'
                  : 'bg-indigo-50 text-indigo-900 border border-indigo-300 hover:bg-indigo-100'
              }`}
            >
              <span>⏰ 11:15 Buy/Sell</span>
            </button>

            <button
              onClick={() => onChangeDashboardTab('rsi_50_crossover')}
              className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                activeDashboardTab === 'rsi_50_crossover'
                  ? 'bg-cyan-700 text-white shadow-md ring-2 ring-cyan-300'
                  : 'bg-cyan-50 text-cyan-900 border border-cyan-300 hover:bg-cyan-100'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>RSI 50 crossover</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onFetchAll}
              disabled={isBulkLoading}
              className="flex items-center space-x-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold px-3 py-1.5 rounded-xl shadow-md text-xs transition-all disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBulkLoading ? 'animate-spin' : ''}`} />
              <span>{isBulkLoading ? 'Refreshing All...' : '🔄 Refresh All Stocks'}</span>
            </button>

            <span>Total F&O Stocks: <strong className="text-slate-900">{totalStocks}</strong></span>
            <span>Calculated: <strong className="text-blue-600">{calculatedCount} / {totalStocks}</strong></span>
            
            <div className="flex items-center space-x-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-md px-2 py-0.5 transition-colors">
              <Calendar className="w-3 h-3 text-blue-600 shrink-0" />
              <span className="text-slate-600 font-medium">Trading Date:</span>
              <input
                type="date"
                value={credentials.date || getCurrentIstClock().dateStr}
                onChange={(e) => onDateChange(e.target.value)}
                className="bg-transparent text-slate-900 font-bold outline-none cursor-pointer text-[11px]"
              />
              <button
                type="button"
                onClick={() => onDateChange(getCurrentIstClock().dateStr)}
                className="text-[10px] font-bold text-blue-600 hover:text-blue-800 bg-blue-100/70 hover:bg-blue-100 px-1.5 py-0.2 rounded transition-colors"
              >
                Today
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
