import React, { useState, useMemo, useEffect } from 'react';
import { StockCalculated, DhanApiCredentials } from '../types';
import { openDhanChart } from '../utils/dhanChartHelper';
import {
  TrendingUp,
  Search,
  RefreshCw,
  ExternalLink,
  Zap,
  CheckCircle2,
  Flame,
  Activity,
  BarChart2,
  ArrowUpRight
} from 'lucide-react';

import { INITIAL_STOCKS } from '../data/stocks';

interface BullishStocksScannerModuleProps {
  stocks: StockCalculated[];
  credentials: DhanApiCredentials;
  onSelectStockDetail: (stock: StockCalculated) => void;
  onOpenPositionSizer: (stock: StockCalculated) => void;
  onFetchSingleStock?: (stock: StockCalculated) => void;
  onRefreshAll?: () => void;
  onOpenSettings?: () => void;
  isLoading?: boolean;
}

interface BullishStockScanResult {
  symbol: string;
  name: string;
  ltp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  haOpen: number;
  haClose: number;
  prevHaHigh: number;
  sma10Volume: number;
  relativeVolume: number;
  dailyCandlesCount: number;
  dateStr: string;
}

export const BullishStocksScannerModule: React.FC<BullishStocksScannerModuleProps> = ({
  stocks,
  credentials,
  onSelectStockDetail,
  onOpenPositionSizer,
  onOpenSettings
}) => {
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ current: 0, total: 0, statusText: 'Ready' });
  const [scannedResults, setScannedResults] = useState<BullishStockScanResult[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [hasScannedOnce, setHasScannedOnce] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const runBullishStocksScan = async () => {
    if (!credentials.isConfigured || !credentials.clientId || !credentials.accessToken) {
      setScanError('Dhan HQ API credentials not configured. Please configure Client ID and Access Token in Settings.');
      if (onOpenSettings) onOpenSettings();
      return;
    }

    const stockMap = new Map<string, StockCalculated>();
    stocks.forEach((s) => stockMap.set(s.symbol.toUpperCase(), s));
    INITIAL_STOCKS.forEach((item) => {
      const sym = item.symbol.toUpperCase();
      if (!stockMap.has(sym)) {
        stockMap.set(sym, {
          ...item,
          isFetched: false,
          isLoading: false
        } as StockCalculated);
      }
    });
    const allStocksToScan = Array.from(stockMap.values());

    setIsScanning(true);
    setScanError(null);
    setScanProgress({ current: 0, total: allStocksToScan.length, statusText: 'Initializing Daily Heikin Ashi & Volume scan across all F&O stocks...' });

    const results: BullishStockScanResult[] = [];
    const batchSize = 5;

    for (let i = 0; i < allStocksToScan.length; i += batchSize) {
      const batch = allStocksToScan.slice(i, i + batchSize);
      setScanProgress({
        current: i,
        total: allStocksToScan.length,
        statusText: `Scanning batch ${Math.floor(i / batchSize) + 1} of ${Math.ceil(allStocksToScan.length / batchSize)} (${allStocksToScan.length} stocks total)...`
      });

      await Promise.all(
        batch.map(async (stk) => {
          try {
            const resp = await fetch('/api/dhan/heikin-ashi-candles', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientId: credentials.clientId,
                accessToken: credentials.accessToken,
                symbol: stk.symbol,
                securityId: stk.securityId,
                exchangeSegment: stk.exchangeSegment || 'NSE_EQ',
                timeframe: 'D'
              }),
              signal: AbortSignal.timeout(12000)
            });

            if (!resp.ok) return;
            const data = await resp.json();
            if (!data.success || !Array.isArray(data.candles) || data.candles.length < 12) {
              return;
            }

            const rawCandles = data.candles as Array<{
              timeStr?: string;
              dateStr?: string;
              open: number;
              high: number;
              low: number;
              close: number;
              volume?: number;
              haOpen: number;
              haHigh: number;
              haLow: number;
              haClose: number;
            }>;

            if (rawCandles.length < 11) return;

            // Latest Daily candle
            const last = rawCandles[rawCandles.length - 1];
            // Previous Daily candle
            const prev = rawCandles[rawCandles.length - 2];

            const haClose = last.haClose;
            const haOpen = last.haOpen;
            const prevHaHigh = prev.haHigh;
            const currentVol = last.volume || 0;

            // 10-day Simple Moving Average of Volume (previous 10 trading days excluding or including last)
            const prior10 = rawCandles.slice(-11, -1);
            const sumVol = prior10.reduce((acc, c) => acc + (c.volume || 0), 0);
            const sma10Volume = prior10.length > 0 ? sumVol / prior10.length : 1;

            // Condition 1: Daily Heikin Ashi Close > Daily Heikin Ashi Open
            const cond1 = haClose > haOpen;

            // Condition 2: Daily Heikin Ashi Close > Previous Trading Day's Heikin Ashi High
            const cond2 = haClose > prevHaHigh;

            // Condition 3: Current Daily Volume > (2 × 10-day Simple Moving Average of Daily Volume)
            const cond3 = currentVol > 2 * sma10Volume;

            if (cond1 && cond2 && cond3) {
              const relativeVolume = sma10Volume > 0 ? Math.round((currentVol / sma10Volume) * 100) / 100 : 0;
              results.push({
                symbol: stk.symbol,
                name: stk.companyName || stk.symbol,
                ltp: last.close,
                open: last.open,
                high: last.high,
                low: last.low,
                close: last.close,
                volume: currentVol,
                haOpen: Math.round(haOpen * 100) / 100,
                haClose: Math.round(haClose * 100) / 100,
                prevHaHigh: Math.round(prevHaHigh * 100) / 100,
                sma10Volume: Math.round(sma10Volume),
                relativeVolume,
                dailyCandlesCount: rawCandles.length,
                dateStr: last.dateStr || last.timeStr || 'Latest'
              });
            }
          } catch {
            // skip failed symbols
          }
        })
      );
    }

    // Sort results by highest relative volume first
    results.sort((a, b) => b.relativeVolume - a.relativeVolume);

    setScannedResults(results);
    setIsScanning(false);
    setHasScannedOnce(true);
    setScanProgress({ current: stocks.length, total: stocks.length, statusText: `Scan complete. Found ${results.length} qualifying bullish stocks.` });
  };

  useEffect(() => {
    if (credentials.isConfigured && !hasScannedOnce && !isScanning) {
      runBullishStocksScan();
    }
  }, [credentials.isConfigured]);

  const filteredResults = useMemo(() => {
    if (!searchTerm.trim()) return scannedResults;
    const term = searchTerm.toLowerCase();
    return scannedResults.filter(
      (s) => s.symbol.toLowerCase().includes(term) || s.name.toLowerCase().includes(term)
    );
  }, [scannedResults, searchTerm]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6 animate-fadeIn">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 rounded-2xl p-6 text-white shadow-xl border border-emerald-500/30 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="space-y-2 text-center md:text-left">
          <div className="inline-flex items-center gap-2 bg-emerald-500/20 text-emerald-300 px-3 py-1 rounded-full text-xs font-bold border border-emerald-500/40">
            <Flame className="w-3.5 h-3.5" /> Daily Momentum & Volume Breakout Screener
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight flex items-center justify-center md:justify-start gap-2">
            <span>🐂 Bullish Stocks (Daily Heikin Ashi & Volume)</span>
          </h1>
          <p className="text-slate-300 text-xs md:text-sm max-w-2xl leading-relaxed">
            Scans all watchlist stocks using Daily Dhan API historical candles. Filters stocks where Daily HA Close &gt; HA Open, Daily HA Close &gt; Previous Daily HA High, and Volume &gt; 2× 10-Day Volume SMA. Sorted by highest relative volume.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3">
          <button
            onClick={runBullishStocksScan}
            disabled={isScanning}
            className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-5 py-3 rounded-xl font-black text-xs transition-all shadow-lg shadow-emerald-500/30 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Scanning Daily Data...' : 'Run Bullish Scan'}</span>
          </button>
        </div>
      </div>

      {scanError && (
        <div className="bg-rose-950/80 border border-rose-500/50 rounded-xl p-4 text-rose-200 text-xs flex items-center justify-between">
          <span>{scanError}</span>
          {onOpenSettings && (
            <button
              onClick={onOpenSettings}
              className="bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 rounded-lg font-bold transition-all"
            >
              Open Settings
            </button>
          )}
        </div>
      )}

      {/* Progress & Stats Bar */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-black">
            🐂
          </div>
          <div>
            <div className="text-xs font-bold text-slate-500">Qualifying Bullish Breakouts</div>
            <div className="text-xl font-black text-slate-900">{scannedResults.length} Stocks</div>
          </div>
        </div>

        {isScanning && (
          <div className="flex-1 max-w-md w-full bg-slate-100 rounded-full h-3 overflow-hidden border border-slate-200">
            <div
              className="bg-emerald-500 h-full transition-all duration-300"
              style={{ width: `${Math.round((scanProgress.current / (scanProgress.total || 1)) * 100)}%` }}
            />
          </div>
        )}

        <div className="text-xs font-mono text-slate-500">
          {scanProgress.statusText}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search symbol or name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <BarChart2 className="w-4 h-4 text-emerald-600" />
            <span>Sorted by Highest Relative Volume (Vol ÷ 10D SMA Vol)</span>
          </div>
          <div className="text-xs font-mono text-slate-400">
            Showing {filteredResults.length} of {scannedResults.length} matches
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4">LTP (₹)</th>
                <th className="py-3 px-4">Daily HA Open</th>
                <th className="py-3 px-4">Daily HA Close</th>
                <th className="py-3 px-4">Prev HA High</th>
                <th className="py-3 px-4">Current Volume</th>
                <th className="py-3 px-4">10D Vol SMA</th>
                <th className="py-3 px-4 text-center">Rel. Volume</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {filteredResults.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    {isScanning
                      ? 'Scanning daily candles from Dhan API...'
                      : hasScannedOnce
                      ? 'No stocks matched all 3 strict daily bullish conditions.'
                      : 'Click "Run Bullish Scan" to begin scanning watchlist.'}
                  </td>
                </tr>
              ) : (
                filteredResults.map((stk) => {
                  const fullStockObj = stocks.find((s) => s.symbol.toUpperCase() === stk.symbol.toUpperCase());
                  return (
                    <tr key={stk.symbol} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-bold">
                        <div className="flex items-center gap-2">
                          <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-black text-xs">
                            {stk.symbol}
                          </span>
                          <span className="text-[11px] text-slate-500 font-sans truncate max-w-[140px]">
                            {stk.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        ₹{stk.ltp.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        ₹{stk.haOpen.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 font-black text-emerald-700">
                        ₹{stk.haClose.toLocaleString('en-IN')} 🟢
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        ₹{stk.prevHaHigh.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-800">
                        {stk.volume.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {stk.sma10Volume.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="bg-emerald-600 text-white px-2.5 py-1 rounded-full text-[11px] font-black shadow-xs">
                          {stk.relativeVolume}×
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openDhanChart({ symbol: stk.symbol, securityId: fullStockObj?.securityId })}
                            title="Open Dhan Chart"
                            className="p-1.5 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-800 rounded-lg transition-all cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          {fullStockObj && (
                            <>
                              <button
                                onClick={() => onSelectStockDetail(fullStockObj)}
                                title="View Details"
                                className="p-1.5 bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-800 rounded-lg transition-all cursor-pointer"
                              >
                                <Activity className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => onOpenPositionSizer(fullStockObj)}
                                title="Position Sizer"
                                className="p-1.5 bg-slate-100 hover:bg-purple-100 text-slate-700 hover:text-purple-800 rounded-lg transition-all cursor-pointer"
                              >
                                <Zap className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
