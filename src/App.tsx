import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Header } from './components/Header';
import { AccessCodeGate } from './components/AccessCodeGate';
import { DhanApiGateModal } from './components/DhanApiGateModal';
import { StockTable } from './components/StockTable';
import { GannHighlights } from './components/GannHighlights';
import { RsiPullbackDashboard } from './components/RsiPullbackDashboard';
import { GannDashboard } from './components/GannDashboard';
import { BtstPredictionHub } from './components/BtstPredictionHub';
import { DhanSettingsModal } from './components/DhanSettingsModal';
import { ManualCalculatorModal } from './components/ManualCalculatorModal';
import { StockDetailModal } from './components/StockDetailModal';
import { CsvImportModal } from './components/CsvImportModal';
import { PositionSizingModal } from './components/PositionSizingModal';
import { RsiAnalystModal } from './components/RsiAnalystModal';
import { StockTimingModal } from './components/StockTimingModal';
import { NotificationScroller } from './components/NotificationScroller';
import { TradeProfitTracker } from './components/TradeProfitTracker';
import { IdealTradeRadar } from './components/IdealTradeRadar';
import { TenFifteenPicksHub } from './components/TenFifteenPicksHub';
import { ParabolicRallyDashboard } from './components/ParabolicRallyDashboard';
import { UserTradeTracker } from './components/UserTradeTracker';
import { SectorStrengthDashboard } from './components/SectorStrengthDashboard';
import { OpenHighLowScanner } from './components/OpenHighLowScanner';
import { HundredPercentBearishScanner } from './components/HundredPercentBearishScanner';
import { OrbBullishBearishScanner } from './components/OrbBullishBearishScanner';
import { DhanTimingQualityScanner } from './components/DhanTimingQualityScanner';
import { BullishRallyPopup } from './components/BullishRallyPopup';
import { DhanMarketfeedModal } from './components/DhanMarketfeedModal';
import { CprScannerModule } from './components/CprScannerModule';
import { Nifty50ParabolicTracker } from './components/Nifty50ParabolicTracker';
import { EmaDynamicEngineDashboard } from './components/EmaDynamicEngineDashboard';
import { FollowedStocksDashboard } from './components/FollowedStocksDashboard';
import { SuperTrendColorChangeModule } from './components/SuperTrendColorChangeModule';
import { HeikinAshiScannerModule } from './components/HeikinAshiScannerModule';
import { PdhPdlRejectionModule } from './components/PdhPdlRejectionModule';
import { KillswitchModule } from './components/KillswitchModule';
import { AiChatBacktester } from './components/AiChatBacktester';
import { FiiDiiPredictorHub } from './components/FiiDiiPredictorHub';
import { BullishStocksScannerModule } from './components/BullishStocksScannerModule';
import { ModulePasswordGate } from './components/ModulePasswordGate';
import { ElevenFifteenBuySellScanner } from './components/ElevenFifteenBuySellScanner';
import { RsiFiftyCrossoverScanner } from './components/RsiFiftyCrossoverScanner';
import { getDhanSecurityId, isIndexSymbol } from './data/dhanSecurityMap';
import { INITIAL_STOCKS, StockItem } from './data/stocks';
import { StockCalculated, DhanApiCredentials, TrendFilterType, FadedStockRecord, StockTradeJourney, IdealOptionTrade } from './types';
import { calculateGann15Min } from './utils/gann';
import { getCurrentIstClock } from './utils/superOrbBreak';
import { is100PercentBullishMove, is100PercentBearishMove, get100PercentBullishFadeReason, get100PercentBearishFadeReason, detectHistorical100Fades } from './utils/rsiPullback';
import { getStoredTradeJourneys, updateAllTradeJourneys, clearTradeJourneys } from './utils/tradeTracker';
import { analyzeIdealOptionsAndStocks } from './utils/idealTradeAnalyzer';
import { getStockSector } from './utils/sectorMaster';

import { Download, RefreshCw, Sparkles, CheckCircle, AlertCircle, Star } from 'lucide-react';

export default function App() {
  // Dhan API Credentials State (Client ID hardcoded to 1108346384)
  const [credentials, setCredentials] = useState<DhanApiCredentials>(() => {
    const today = getCurrentIstClock().dateStr;
    const saved = localStorage.getItem('dhan_gann_creds');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...parsed,
          clientId: '1108346384',
          date: today // Always default to today's IST date on startup
        };
      } catch (e) {
        console.error('Failed to parse saved credentials', e);
      }
    }
    return {
      clientId: '1108346384',
      accessToken: '',
      date: today,
      segment: 'NSE_EQ',
      isConfigured: false
    };
  });

  const [dhanConnectionStatus, setDhanConnectionStatus] = useState<{
    checked: boolean;
    checking: boolean;
    connected: boolean;
    fundLimitOk: boolean;
    dataApiConnected: boolean;
    intraday15mConnected: boolean;
    errorCode?: string | null;
    message?: string;
    sampleOhlc?: any;
    checkedAt?: string | null;
  }>({
    checked: false,
    checking: false,
    connected: false,
    fundLimitOk: false,
    dataApiConnected: false,
    intraday15mConnected: false,
    errorCode: null,
    message: '',
    sampleOhlc: null,
    checkedAt: null
  });

  // Stocks State
  const [stocks, setStocks] = useState<StockCalculated[]>(() => {
    // Convert INITIAL_STOCKS to StockCalculated
    return INITIAL_STOCKS.map((item) => ({
      ...item,
      isFetched: false,
      isLoading: false
    }));
  });

  // Faded 100% Moves Disappearance Log State
  const [faded100Log, setFaded100Log] = useState<FadedStockRecord[]>(() => {
    const saved = localStorage.getItem('dhan_faded_100_moves_log');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse faded 100 moves log', e);
      }
    }
    return [];
  });

  const prevActive100MapRef = useRef<Record<string, '100% Bullish Move' | '100% Bearish Move'>>({});

  // Persist faded100Log to localStorage
  useEffect(() => {
    localStorage.setItem('dhan_faded_100_moves_log', JSON.stringify(faded100Log));
  }, [faded100Log]);

  const handleClearFadedLog = () => {
    setFaded100Log([]);
    localStorage.removeItem('dhan_faded_100_moves_log');
  };

  // Monitor stock state transitions to capture 100% Bullish / Bearish disappearances
  useEffect(() => {
    if (!stocks || stocks.length === 0) return;

    const newFades: FadedStockRecord[] = [];
    const currentActiveMap: Record<string, '100% Bullish Move' | '100% Bearish Move'> = {};

    stocks.forEach((stock) => {
      if (!stock.isFetched) return;

      const isBull = is100PercentBullishMove(stock);
      const isBear = is100PercentBearishMove(stock);
      const prevStatus = prevActive100MapRef.current[stock.symbol];

      if (isBull) {
        currentActiveMap[stock.symbol] = '100% Bullish Move';
      } else if (isBear) {
        currentActiveMap[stock.symbol] = '100% Bearish Move';
      } else {
        if (prevStatus === '100% Bullish Move') {
          const now = new Date();
          const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
          const reason = get100PercentBullishFadeReason(stock);

          newFades.push({
            id: `${stock.symbol}-bullish-${Date.now()}`,
            symbol: stock.symbol,
            companyName: stock.companyName,
            fadeType: '100% Bullish Move',
            fadedAtTime: timeStr,
            fadedAtIso: now.toISOString(),
            reason,
            lastLtp: stock.closePrice || 0,
            openPrice: stock.openPrice || 0,
            highPrice: stock.highPrice || 0,
            lowPrice: stock.lowPrice || 0,
            pctChange: stock.pctChange || 0,
            vwap: stock.vwap,
            rsi: stock.rsi
          });
        } else if (prevStatus === '100% Bearish Move') {
          const now = new Date();
          const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
          const reason = get100PercentBearishFadeReason(stock);

          newFades.push({
            id: `${stock.symbol}-bearish-${Date.now()}`,
            symbol: stock.symbol,
            companyName: stock.companyName,
            fadeType: '100% Bearish Move',
            fadedAtTime: timeStr,
            fadedAtIso: now.toISOString(),
            reason,
            lastLtp: stock.closePrice || 0,
            openPrice: stock.openPrice || 0,
            highPrice: stock.highPrice || 0,
            lowPrice: stock.lowPrice || 0,
            pctChange: stock.pctChange || 0,
            vwap: stock.vwap,
            rsi: stock.rsi
          });
        } else {
          const histFades = detectHistorical100Fades(stock);
          histFades.forEach((hf) => {
            if (!faded100Log.some((item) => item.symbol === hf.symbol && item.fadeType === hf.fadeType)) {
              newFades.push(hf);
            }
          });
        }
      }
    });

    prevActive100MapRef.current = currentActiveMap;

    if (newFades.length > 0) {
      setFaded100Log((prev) => {
        const combined = [...newFades, ...prev];
        const uniqueMap = new Map<string, FadedStockRecord>();
        combined.forEach((item) => {
          const key = `${item.symbol}-${item.fadeType}`;
          if (!uniqueMap.has(key)) {
            uniqueMap.set(key, item);
          }
        });
        return Array.from(uniqueMap.values()).slice(0, 100);
      });
    }
  }, [stocks]);

  // 🚀 Trade Confidence & Profit Trajectory Journey State (persisted across fetches)
  const [tradeJourneys, setTradeJourneys] = useState<Record<string, StockTradeJourney>>(() => {
    return getStoredTradeJourneys();
  });

  // 🎯 Top Ideal Options & Stock Trades to Trade NOW (recalculated across historical records on every fetch)
  const idealTrades = useMemo(() => {
    return analyzeIdealOptionsAndStocks(stocks, tradeJourneys);
  }, [stocks, tradeJourneys]);

  const handleClearTradeJourneys = () => {
    clearTradeJourneys();
    setTradeJourneys({});
    setNotification({ type: 'info', message: 'Trade journey history reset for active session.' });
  };

  // Active filter state
  const [activeTrendFilter, setActiveTrendFilter] = useState<TrendFilterType>('ALL');


  // Active Dashboard View Tab
  const [activeDashboardTab, setActiveDashboardTab] = useState<'cpr_scanner' | 'gann' | 'gann_dashboard' | 'rsi_pullback' | 'btst' | 'parabolic_rally' | 'sector_strength' | 'open_high_low' | 'hundred_bearish' | 'timing_quality' | 'orb_breakout' | 'nifty_parabolic' | 'ema_dynamic_engine' | 'followed_stocks' | 'bb_mean_reversal' | 'super_trend_color_change' | 'heikin_ashi' | 'pdh_pdl' | 'killswitch' | 'ai_backtester' | 'fii_dii_prediction' | 'bullish_stocks' | 'eleven_fifteen' | 'rsi_50_crossover'>('gann');

  const [isAiBacktesterUnlocked, setIsAiBacktesterUnlocked] = useState<boolean>(() => {
    return sessionStorage.getItem('ai_backtester_module_unlocked') === 'true';
  });
  const [isFiiDiiUnlocked, setIsFiiDiiUnlocked] = useState<boolean>(() => {
    return sessionStorage.getItem('fii_dii_module_unlocked') === 'true';
  });

  // Followed Stocks State & 2-min Polling with Alarms
  const [followedSymbols, setFollowedSymbols] = useState<string[]>(() => {
    const saved = localStorage.getItem('dhan_followed_symbols');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return [];
  });

  const [followedAlerts, setFollowedAlerts] = useState<Array<{ id: string; symbol: string; timestamp: string; oldStatus: string; newStatus: string; reason: string }>>(() => {
    const saved = localStorage.getItem('dhan_followed_alerts');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem('dhan_followed_symbols', JSON.stringify(followedSymbols));
  }, [followedSymbols]);

  useEffect(() => {
    localStorage.setItem('dhan_followed_alerts', JSON.stringify(followedAlerts));
  }, [followedAlerts]);

  const handleToggleFollow = (symbol: string) => {
    const clean = symbol.toUpperCase();
    setFollowedSymbols(prev => {
      const exists = prev.includes(clean);
      const next = exists ? prev.filter(s => s !== clean) : [...prev, clean];
      setNotification({
        type: 'success',
        message: exists ? `Unfollowed ${clean}` : `⭐ Added ${clean} to Followed Live Monitor (Auto-polls every 2m)`
      });
      return next;
    });
  };

  // 2-Minute Auto-Polling Effect for Followed Stocks with Direction Reversal Alarm
  useEffect(() => {
    if (followedSymbols.length === 0) return;

    const pollFollowed = async () => {
      if (!credentials.isConfigured) return;

      for (const sym of followedSymbols) {
        const stk = stocks.find(s => s.symbol.toUpperCase() === sym);
        if (!stk) continue;

        const wasBullish = is100PercentBullishMove(stk) || (stk.closePrice !== undefined && stk.vwap !== undefined && stk.closePrice >= stk.vwap);

        const result = await fetchSingleStockCandle(stk);
        if (result.success && result.data) {
          const data = result.data;
          const openPrice = data.open;
          const closePrice = data.close;
          const highPrice = data.high;
          const lowPrice = data.low;
          const rsi = data.rsi;
          const adx = data.adx;
          const vwap = data.vwap !== undefined ? data.vwap : (highPrice && lowPrice ? Math.round(((highPrice + lowPrice + closePrice) / 3) * 100) / 100 : null);
          const calc = calculateGann15Min(openPrice, closePrice, rsi, vwap, highPrice, lowPrice, 0.001, adx, data.first15mHigh, data.first15mLow, stk.symbol, data.candleTimestamp);

          const updatedObj: StockCalculated = {
            ...stk,
            securityId: data.securityId || result.secId,
            openPrice,
            closePrice,
            highPrice,
            lowPrice,
            previousClose: data.previousClose !== undefined ? data.previousClose : stk.previousClose,
            previousDayHigh: data.previousDayHigh !== undefined ? data.previousDayHigh : stk.previousDayHigh,
            previousDayLow: data.previousDayLow !== undefined ? data.previousDayLow : stk.previousDayLow,
            first15mOpen: data.first15mOpen ?? stk.first15mOpen,
            first15mClose: data.first15mClose ?? stk.first15mClose,
            first15mHigh: data.first15mHigh,
            first15mLow: data.first15mLow,
            first1mOpen: data.first1mOpen ?? stk.first1mOpen,
            first1mHigh: data.first1mHigh ?? stk.first1mHigh,
            first1mLow: data.first1mLow ?? stk.first1mLow,
            first1mClose: data.first1mClose ?? stk.first1mClose,
            volume: data.volume,
            rsi: rsi !== undefined && rsi !== null ? rsi : (stk.rsi ?? null),
            adx: calc.adx ?? adx ?? stk.adx ?? null,
            stochasticK: data.stochasticK !== undefined && data.stochasticK !== null ? data.stochasticK : (stk.stochasticK ?? null),
            bollingerUpper: data.bollingerUpper !== undefined ? data.bollingerUpper : (stk.bollingerUpper ?? null),
            bollingerMiddle: data.bollingerMiddle !== undefined ? data.bollingerMiddle : (stk.bollingerMiddle ?? null),
            bollingerLower: data.bollingerLower !== undefined ? data.bollingerLower : (stk.bollingerLower ?? null),
            rsiTimeline: data.rsiTimeline || stk.rsiTimeline,
            priorRsiTail: data.priorRsiTail || stk.priorRsiTail,
            post930OneMinCandles: data.post930OneMinCandles || stk.post930OneMinCandles,
            vwap: calc.vwap,
            candleTimestamp: data.candleTimestamp,
            fetchedDate: data.fetchedDate || stk.fetchedDate,
            openCalc: calc.openCalc,
            closeCalc: calc.closeCalc,
            totalCalc: calc.totalCalc,
            buyAbove: calc.buyAbove,
            sellBelow: calc.sellBelow,
            trend: calc.trend,
            pctChange: calc.pctChange,
            gannScore: calc.gannScore,
            isOpenEqualLow: calc.isOpenEqualLow,
            isOpenEqualHigh: calc.isOpenEqualHigh,
            isFetched: true,
            isLoading: false,
            error: null
          };

          setStocks(prev => prev.map(s => s.symbol.toUpperCase() === sym ? updatedObj : s));

          const isNowBullish = is100PercentBullishMove(updatedObj) || (updatedObj.closePrice !== undefined && updatedObj.vwap !== undefined && updatedObj.closePrice >= updatedObj.vwap);
          if (wasBullish && !isNowBullish) {
            const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
            const alertItem = {
              id: `${sym}-alarm-${Date.now()}`,
              symbol: sym,
              timestamp: timeStr,
              oldStatus: 'Committed Bullish',
              newStatus: 'Direction Reversal / Faded',
              reason: `⚠️ ALARM: Followed stock ${sym} changed direction unexpectedly! Price (₹${closePrice}) dropped below VWAP/Formula.`
            };
            setFollowedAlerts(prev => [alertItem, ...prev].slice(0, 50));
            setNotification({
              type: 'error',
              message: `🚨 DIRECTION ALARM: Followed stock ${sym} reversed direction unexpectedly!`
            });
          }
        }
      }
    };

    const intervalId = setInterval(pollFollowed, 120000); // every 2 minutes
    return () => clearInterval(intervalId);
  }, [followedSymbols, credentials.isConfigured, stocks]);

  // Precision Timing Filter State
  const [activeTimingFilter, setActiveTimingFilter] = useState({
    active: false,
    date: '',
    timeSlot: '',
    qualifyingSymbols: [] as string[]
  });

  // Failed fetches tracking during bulk fetch
  const [failedFetches, setFailedFetches] = useState<Array<{ symbol: string; error: string }>>([]);

  // Access Code State (7774)
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    return localStorage.getItem('gann_app_access_code_unlocked') === 'true' ||
           sessionStorage.getItem('gann_app_access_code_unlocked') === 'true';
  });

  // Modal visibility states
  const [isDhanGateOpen, setIsDhanGateOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isManualCalcOpen, setIsManualCalcOpen] = useState(false);
  const [isCsvImportOpen, setIsCsvImportOpen] = useState(false);
  const [isPositionSizerOpen, setIsPositionSizerOpen] = useState(false);
  const [isMarketfeedModalOpen, setIsMarketfeedModalOpen] = useState(false);
  const [positionSizerStock, setPositionSizerStock] = useState<StockCalculated | null>(null);
  const [selectedDetailStock, setSelectedDetailStock] = useState<StockCalculated | null>(null);
  const [editingStockManual, setEditingStockManual] = useState<StockCalculated | null>(null);
  const [rsiAnalystStock, setRsiAnalystStock] = useState<StockCalculated | null>(null);
  const [timingModalStock, setTimingModalStock] = useState<StockCalculated | null>(null);

  const handleOpenPositionSizer = (stock?: StockCalculated | null) => {
    setPositionSizerStock(stock || null);
    setIsPositionSizerOpen(true);
  };

  // Bulk Loading State
  const [isBulkLoading, setIsBulkLoading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0 });
  const [notification, setNotification] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);

  // Auto-Fetch State (Default: 5 minutes, with automatic 9:30-9:35 IST burst & post-9:30 faster cadence)
  const [autoFetchIntervalMinutes, setAutoFetchIntervalMinutes] = useState<number>(() => {
    const saved = localStorage.getItem('dhan_auto_fetch_interval_mins');
    return saved ? Number(saved) : 5;
  });
  const [isAutoFetchEnabled, setIsAutoFetchEnabled] = useState<boolean>(() => {
    return localStorage.getItem('dhan_auto_fetch_enabled') !== 'false';
  });
  const [autoBoostPost930, setAutoBoostPost930] = useState<boolean>(() => {
    return localStorage.getItem('dhan_auto_boost_post930') !== 'false';
  });
  const [nextFetchSeconds, setNextFetchSeconds] = useState<number>(() => {
    const savedMins = localStorage.getItem('dhan_auto_fetch_interval_mins');
    return (savedMins ? Number(savedMins) : 5) * 60;
  });
  const [lastFetchTime, setLastFetchTime] = useState<string | null>(null);
  const [activeAutoFetchMode, setActiveAutoFetchMode] = useState<'BURST_930' | 'POST_930_1M' | 'POST_930_2M' | 'STANDARD'>('STANDARD');

  const isBulkLoadingRef = useRef(isBulkLoading);
  isBulkLoadingRef.current = isBulkLoading;

  const credentialsRef = useRef(credentials);
  credentialsRef.current = credentials;

  const autoFetchIntervalMinutesRef = useRef(autoFetchIntervalMinutes);
  autoFetchIntervalMinutesRef.current = autoFetchIntervalMinutes;

  const autoBoostPost930Ref = useRef(autoBoostPost930);
  autoBoostPost930Ref.current = autoBoostPost930;

  const stocksRef = useRef(stocks);
  stocksRef.current = stocks;

  const triggered930BurstDateRef = useRef<string>('');
  const handleFetchAllRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const handleFastLiveSyncRef = useRef<() => Promise<void>>(() => Promise.resolve());

  const getEffectiveAutoFetchConfig = () => {
    const ist = getCurrentIstClock();
    const isToday = !credentialsRef.current.date || credentialsRef.current.date === ist.dateStr;
    const istMins = ist.totalMinutes;
    const isSuperOrbBurst = isToday && istMins >= 570 && istMins <= 575;
    const isMorningPost930 = isToday && autoBoostPost930Ref.current && istMins >= 576 && istMins <= 615;
    const isIntradayPost930 = isToday && autoBoostPost930Ref.current && istMins > 615 && istMins <= 930;

    let intervalSeconds = autoFetchIntervalMinutesRef.current * 60;
    let modeLabel: 'BURST_930' | 'POST_930_1M' | 'POST_930_2M' | 'STANDARD' = 'STANDARD';

    if (isSuperOrbBurst) {
      intervalSeconds = Math.min(intervalSeconds, 45);
      modeLabel = 'BURST_930';
    } else if (isMorningPost930) {
      intervalSeconds = Math.min(intervalSeconds, 60);
      modeLabel = 'POST_930_1M';
    } else if (isIntradayPost930) {
      intervalSeconds = Math.min(intervalSeconds, 120);
      modeLabel = 'POST_930_2M';
    }

    return { ist, isToday, intervalSeconds, modeLabel };
  };

  // Auto-hide notification
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  // Helper to sync global settings to server
  const syncGlobalSettings = async (partialSettings: {
    dhanCredentials?: DhanApiCredentials;
    isUnlocked?: boolean;
    accountCapital?: string;
    pinnedStockIds?: string[];
  }) => {
    try {
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partialSettings)
      });
    } catch (e) {
      console.error('Failed to sync global settings to server:', e);
    }
  };

  const verifyDhanConnection = async (credsToCheck?: DhanApiCredentials) => {
    const targetCreds = credsToCheck || credentialsRef.current;
    if (!targetCreds?.accessToken?.trim()) {
      setDhanConnectionStatus({
        checked: true,
        checking: false,
        connected: false,
        fundLimitOk: false,
        dataApiConnected: false,
        intraday15mConnected: false,
        errorCode: 'MISSING_TOKEN',
        message: 'Dhan Access Token is missing. Please configure credentials in Settings.',
        sampleOhlc: null,
        checkedAt: getCurrentIstClock().timeStr
      });
      return false;
    }

    setDhanConnectionStatus((prev) => ({ ...prev, checking: true }));
    try {
      const res = await fetch('/api/dhan/verify-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: targetCreds.clientId || '1108346384',
          accessToken: targetCreds.accessToken.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      const connected = Boolean(res.ok && data.success);
      setDhanConnectionStatus({
        checked: true,
        checking: false,
        connected,
        fundLimitOk: Boolean(data.fundLimitOk),
        dataApiConnected: Boolean(data.dataApiConnected),
        intraday15mConnected: Boolean(data.intraday15mConnected),
        errorCode: data.errorCode || null,
        message: connected
          ? (data.message || 'Dhan HQ API & Data OHLC endpoints verified.')
          : (data.error || 'Dhan HQ API authentication or OHLC feed failed.'),
        sampleOhlc: data.sampleOhlc || null,
        checkedAt: getCurrentIstClock().timeStr
      });
      return connected;
    } catch (err: any) {
      setDhanConnectionStatus({
        checked: true,
        checking: false,
        connected: false,
        fundLimitOk: false,
        dataApiConnected: false,
        intraday15mConnected: false,
        errorCode: 'NETWORK_ERROR',
        message: err?.message || 'Unable to reach Dhan verification proxy.',
        sampleOhlc: null,
        checkedAt: getCurrentIstClock().timeStr
      });
      return false;
    }
  };

  // Load global settings from server on initial mount
  useEffect(() => {
    fetch('/api/settings')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.settings) {
          const { dhanCredentials, isUnlocked: serverUnlocked, accountCapital, pinnedStockIds } = data.settings;
          
          if (dhanCredentials && (dhanCredentials.clientId || dhanCredentials.accessToken)) {
            const istToday = getCurrentIstClock().dateStr;
            const mergedCreds: DhanApiCredentials = {
              clientId: '1108346384',
              accessToken: dhanCredentials.accessToken || '',
              segment: dhanCredentials.segment || 'NSE_EQ',
              date: dhanCredentials.date || istToday,
              isConfigured: Boolean((dhanCredentials.clientId || '1108346384') && dhanCredentials.accessToken)
            };
            setCredentials(mergedCreds);
            localStorage.setItem('dhan_gann_creds', JSON.stringify(mergedCreds));
            if (mergedCreds.isConfigured) {
              verifyDhanConnection(mergedCreds);
            }
          }

          if (serverUnlocked === true) {
            setIsUnlocked(true);
            localStorage.setItem('gann_app_access_code_unlocked', 'true');
            sessionStorage.setItem('gann_app_access_code_unlocked', 'true');
          }

          if (accountCapital) {
            localStorage.setItem('gann_app_capital', accountCapital);
          }

          if (pinnedStockIds && Array.isArray(pinnedStockIds)) {
            localStorage.setItem('gann_pinned_stock_ids', JSON.stringify(pinnedStockIds));
          }
        }
      })
      .catch((err) => {
        console.warn('Could not fetch global settings from server:', err);
      });
  }, []);

  // Save credentials to localStorage and server (Client ID hardcoded to 1108346384)
  const handleSaveCredentials = async (newCreds: DhanApiCredentials) => {
    const forcedCreds: DhanApiCredentials = { ...newCreds, clientId: '1108346384' };
    setCredentials(forcedCreds);
    localStorage.setItem('dhan_gann_creds', JSON.stringify(forcedCreds));
    syncGlobalSettings({ dhanCredentials: forcedCreds });
    if (forcedCreds.accessToken?.trim()) {
      fetch('/api/dhan/update-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: '1108346384', accessToken: forcedCreds.accessToken.trim() })
      }).catch(() => {});
    }
    const ok = await verifyDhanConnection(forcedCreds);
    setNotification({
      type: ok ? 'success' : 'error',
      message: ok
        ? 'Dhan API credentials verified & saved globally!'
        : 'Saved Dhan credentials, but verification failed — please check token validity.'
    });
  };

  // Handle Date Change directly from Header bar or Settings
  const handleDateChange = (newDate: string) => {
    const updated = { ...credentials, date: newDate };
    setCredentials(updated);
    localStorage.setItem('dhan_gann_creds', JSON.stringify(updated));
    syncGlobalSettings({ dhanCredentials: updated });
    setNotification({
      type: 'info',
      message: `Date updated to ${newDate}. Click "Fetch All 15m Candles" to load candles for this date.`
    });
  };

  // Update stock prices inline & recalculate Gann values
  const handleUpdateStockPrices = (
    stockId: string,
    openPrice: number,
    closePrice: number,
    highPriceInput?: number | null,
    lowPriceInput?: number | null
  ) => {
    setStocks((prev) =>
      prev.map((s) => {
        if (s.id !== stockId) return s;

        if (openPrice <= 0 && closePrice <= 0) {
          return {
            ...s,
            openPrice: null,
            closePrice: null,
            highPrice: null,
            lowPrice: null,
            openCalc: null,
            closeCalc: null,
            buyAbove: null,
            sellBelow: null,
            targetsUp: [],
            targetsDown: [],
            trend: null,
            isOpenEqualLow: false,
            isOpenEqualHigh: false,
            openLowDiffPct: null,
            openHighDiffPct: null,
            isFetched: false
          };
        }

        const highPrice = highPriceInput !== undefined && highPriceInput !== null ? highPriceInput : s.highPrice;
        const lowPrice = lowPriceInput !== undefined && lowPriceInput !== null ? lowPriceInput : s.lowPrice;

        const calc = calculateGann15Min(openPrice, closePrice, s.rsi, s.vwap, highPrice, lowPrice, 0.001, s.adx, s.first15mHigh, s.first15mLow, s.symbol, s.candleTimestamp);
        return {
          ...s,
          openPrice,
          closePrice,
          highPrice,
          lowPrice,
          openCalc: calc.openCalc,
          closeCalc: calc.closeCalc,
          totalCalc: calc.totalCalc,
          buyAbove: calc.buyAbove,
          sellBelow: calc.sellBelow,
          targetsUp: calc.targetsUp,
          targetsDown: calc.targetsDown,
          trend: calc.trend,
          pctChange: calc.pctChange,
          gannScore: calc.gannScore,
          isOpenEqualLow: calc.isOpenEqualLow,
          isOpenEqualHigh: calc.isOpenEqualHigh,
          openLowDiffPct: calc.openLowDiffPct,
          openHighDiffPct: calc.openHighDiffPct,
          rsi: calc.rsi ?? s.rsi ?? null,
          adx: calc.adx ?? s.adx ?? null,
          vwap: calc.vwap,
          vwapStatus: calc.vwapStatus,
          fib382Bull: calc.fib382Bull,
          fib382Bear: calc.fib382Bear,
          fibPullbackPct: calc.fibPullbackPct,
          fibStatus: calc.fibStatus,
          isFib382Retrace: calc.isFib382Retrace,
          fib382Time: calc.fib382Time,
          isFetched: true
        };
      })
    );
  };

  // Clear all loaded prices
  const handleClearAllPrices = () => {
    setStocks((prev) =>
      prev.map((s) => ({
        ...s,
        openPrice: null,
        closePrice: null,
        openCalc: null,
        closeCalc: null,
        buyAbove: null,
        sellBelow: null,
        targetsUp: [],
        targetsDown: [],
        trend: null,
        volume: null,
        candleTimestamp: null,
        isFetched: false,
        isLoading: false,
        error: null
      }))
    );
    setNotification({
      type: 'info',
      message: 'Cleared all stock candle prices.'
    });
  };

  // Helper function to fetch single stock candle with retries
  const fetchSingleStockCandle = async (stock: StockCalculated, options?: { skipMarketfeed?: boolean }) => {
    const secId = stock.securityId || getDhanSecurityId(stock.symbol);

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch('/api/dhan/intraday-15m', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: credentials.clientId,
            accessToken: credentials.accessToken,
            securityId: secId,
            exchangeSegment: stock.exchangeSegment || credentials.segment || 'NSE_EQ',
            symbol: stock.symbol,
            date: credentials.date,
            skipMarketfeed: Boolean(options?.skipMarketfeed)
          })
        });

        const data = await res.json();
        if (res.ok && data.success) {
          return { success: true, data, secId, status: res.status, authError: false };
        }

        const isAuthFail = Boolean(
          data?.authError ||
          res.status === 401 ||
          res.status === 403 ||
          String(data?.errorCode || '').includes('DH-901') ||
          String(data?.error || '').toLowerCase().includes('expired') ||
          String(data?.error || '').toLowerCase().includes('invalid_authentication')
        );

        if (!isAuthFail && attempt < 2 && (res.status >= 500 || res.status === 429)) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }

        return {
          success: false,
          error: data.error || 'Failed to fetch candle data',
          secId,
          status: res.status,
          authError: isAuthFail,
          errorCode: data?.errorCode || null
        };
      } catch (err: any) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
        return { success: false, error: err.message || 'Network request failed', secId, status: 500, authError: false };
      }
    }
    return { success: false, error: 'Network request failed', secId, status: 500, authError: false };
  };

  // Fetch single stock candle from Dhan API
  const handleFetchSingleDhan = async (stock: StockCalculated) => {
    setStocks((prev) => {
      const exists = prev.some((s) => s.id === stock.id || s.symbol.toUpperCase() === stock.symbol.toUpperCase());
      if (exists) {
        return prev.map((s) => (s.id === stock.id || s.symbol.toUpperCase() === stock.symbol.toUpperCase() ? { ...s, isLoading: true, error: null } : s));
      } else {
        return [...prev, { ...stock, isLoading: true, error: null }];
      }
    });

    const result = await fetchSingleStockCandle(stock);

    if (result.success && result.data) {
      const data = result.data;
      const openPrice = data.open;
      const closePrice = data.close;
      const highPrice = data.high;
      const lowPrice = data.low;
      const rsi = data.rsi;
      const adx = data.adx;
      const vwap = data.vwap !== undefined ? data.vwap : (highPrice && lowPrice ? Math.round(((highPrice + lowPrice + closePrice) / 3) * 100) / 100 : null);
      const calc = calculateGann15Min(openPrice, closePrice, rsi, vwap, highPrice, lowPrice, 0.001, adx, data.first15mHigh, data.first15mLow, stock.symbol, data.candleTimestamp);

      const updatedObj: StockCalculated = {
        ...stock,
        securityId: data.securityId || result.secId,
        openPrice,
        closePrice,
        highPrice,
        lowPrice,
        previousClose: data.previousClose !== undefined ? data.previousClose : stock.previousClose,
        previousDayHigh: data.previousDayHigh !== undefined ? data.previousDayHigh : stock.previousDayHigh,
        previousDayLow: data.previousDayLow !== undefined ? data.previousDayLow : stock.previousDayLow,
        first15mOpen: data.first15mOpen ?? stock.first15mOpen,
        first15mClose: data.first15mClose ?? stock.first15mClose,
        first15mHigh: data.first15mHigh,
        first15mLow: data.first15mLow,
        first1mOpen: data.first1mOpen,
        first1mHigh: data.first1mHigh,
        first1mLow: data.first1mLow,
        first1mClose: data.first1mClose,
        volume: data.volume,
        rsi: rsi !== undefined && rsi !== null ? rsi : (stock.rsi ?? null),
        adx: calc.adx ?? adx ?? stock.adx ?? null,
        stochasticK: data.stochasticK !== undefined && data.stochasticK !== null ? data.stochasticK : (stock.stochasticK ?? null),
        bollingerUpper: data.bollingerUpper !== undefined ? data.bollingerUpper : (stock.bollingerUpper ?? null),
        bollingerMiddle: data.bollingerMiddle !== undefined ? data.bollingerMiddle : (stock.bollingerMiddle ?? null),
        bollingerLower: data.bollingerLower !== undefined ? data.bollingerLower : (stock.bollingerLower ?? null),
        rsiTimeline: data.rsiTimeline || stock.rsiTimeline,
        priorRsiTail: data.priorRsiTail || stock.priorRsiTail,
        post930OneMinCandles: data.post930OneMinCandles || stock.post930OneMinCandles,
        vwap: calc.vwap,
        vwapStatus: calc.vwapStatus,
        candleTimestamp: data.candleTimestamp,
        fetchedDate: data.fetchedDate || stock.fetchedDate,
        openCalc: calc.openCalc,
        closeCalc: calc.closeCalc,
        totalCalc: calc.totalCalc,
        buyAbove: calc.buyAbove,
        sellBelow: calc.sellBelow,
        targetsUp: calc.targetsUp,
        targetsDown: calc.targetsDown,
        trend: calc.trend,
        pctChange: calc.pctChange,
        gannScore: calc.gannScore,
        isOpenEqualLow: calc.isOpenEqualLow,
        isOpenEqualHigh: calc.isOpenEqualHigh,
        openLowDiffPct: calc.openLowDiffPct,
        openHighDiffPct: calc.openHighDiffPct,
        fib382Bull: calc.fib382Bull,
        fib382Bear: calc.fib382Bear,
        fibPullbackPct: calc.fibPullbackPct,
        fibStatus: calc.fibStatus,
        isFib382Retrace: calc.isFib382Retrace,
        fib382Time: calc.fib382Time,
        isFetched: true,
        isLoading: false,
        error: null
      };

      setStocks((prev) => {
        const exists = prev.some((s) => s.id === stock.id || s.symbol.toUpperCase() === stock.symbol.toUpperCase());
        if (exists) {
          return prev.map((s) => (s.id === stock.id || s.symbol.toUpperCase() === stock.symbol.toUpperCase() ? updatedObj : s));
        } else {
          return [...prev, updatedObj];
        }
      });

      setNotification({
        type: 'success',
        message: `Fetched 15-min candle for ${stock.symbol}! Open: ₹${openPrice}, Close: ₹${closePrice}`
      });
    } else {
      if (result.authError || (result.error && (result.error.toLowerCase().includes('missing dhan credentials') || result.error.toLowerCase().includes('client id and access token')))) {
        setDhanConnectionStatus((prev) => ({
          ...prev,
          checked: true,
          checking: false,
          connected: false,
          fundLimitOk: false,
          dataApiConnected: false,
          errorCode: result.errorCode || 'DH-901',
          message: result.error || 'Dhan API authentication failed or token expired.'
        }));
        setIsSettingsOpen(true);
      }
      setStocks((prev) =>
        prev.map((s) =>
          (s.id === stock.id || s.symbol.toUpperCase() === stock.symbol.toUpperCase()) ? { ...s, isLoading: false, error: result.error || 'Fetch failed' } : s
        )
      );
      setNotification({
        type: 'error',
        message: `Error fetching ${stock.symbol}: ${result.error}`
      });
    }
  };

  // Fetch all stocks belonging to a specific sector from Dhan API for real-time sector strength
  const handleFetchSectorStocks = async (symbolOrSectorKey: string) => {
    const cleanSym = (symbolOrSectorKey || '').trim().toUpperCase();
    if (!cleanSym) return;

    const secMeta = getStockSector(cleanSym);
    const targetSectorKey = secMeta.sectorKey !== 'DIVERSIFIED' ? secMeta.sectorKey : cleanSym;

    // Find all peer stocks in that sector from current stocks list
    const sectorPeers = stocks.filter((s) => {
      const sm = getStockSector(s.symbol);
      return sm.sectorKey === targetSectorKey;
    });

    // Check if target symbol is already present
    const existingTarget = stocks.find((s) => s.symbol.toUpperCase() === cleanSym);
    const targetStock: StockCalculated = existingTarget || {
      id: `stock_${cleanSym}`,
      symbol: cleanSym,
      companyName: cleanSym,
      lotSizeJun2026: 500,
      lotSizeJul2026: 500,
      lotSizeAug2026: 500,
      screenerUrl: `https://scanx.trade/company/${cleanSym.toLowerCase()}`,
      securityId: getDhanSecurityId(cleanSym),
      closePrice: null,
      pctChange: 0,
      isFetched: false
    };

    // Combine target stock + its peer sector stocks (limiting to up to 14 peers for fast response)
    const listToFetch: StockCalculated[] = [
      targetStock,
      ...sectorPeers.filter((p) => p.symbol.toUpperCase() !== cleanSym).slice(0, 14)
    ];

    setNotification({
      type: 'info',
      message: `⚡ Fetching live Dhan candles for ${targetStock.symbol} & ${secMeta.sectorName} (${listToFetch.length} stocks)...`
    });

    // Fetch target stock first for immediate feedback
    await handleFetchSingleDhan(targetStock);

    // Fetch peer stocks in parallel batches of 4
    const remainingPeers = listToFetch.filter((s) => s.symbol.toUpperCase() !== cleanSym);
    const CONCURRENCY = 4;
    for (let i = 0; i < remainingPeers.length; i += CONCURRENCY) {
      const chunk = remainingPeers.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(async (stk) => {
          try {
            const result = await fetchSingleStockCandle(stk);
            if (result.success && result.data) {
              const data = result.data;
              const openPrice = data.open;
              const closePrice = data.close;
              const rsi = data.rsi;
              const adx = data.adx;
              const vwap = data.vwap !== undefined ? data.vwap : (data.high && data.low ? Math.round(((data.high + data.low + closePrice) / 3) * 100) / 100 : null);
              const calc = calculateGann15Min(openPrice, closePrice, rsi, vwap, data.high, data.low, 0.001, adx, data.first15mHigh, data.first15mLow, stk.symbol, data.candleTimestamp);

              setStocks((prev) => {
                const exists = prev.some((s) => s.id === stk.id || s.symbol.toUpperCase() === stk.symbol.toUpperCase());
                const updatedItem: StockCalculated = {
                  ...(prev.find((s) => s.id === stk.id || s.symbol.toUpperCase() === stk.symbol.toUpperCase()) || stk),
                  securityId: data.securityId || result.secId,
                  openPrice,
                  closePrice,
                  highPrice: data.high,
                  lowPrice: data.low,
                  previousClose: data.previousClose !== undefined ? data.previousClose : stk.previousClose,
                  previousDayHigh: data.previousDayHigh !== undefined ? data.previousDayHigh : stk.previousDayHigh,
                  previousDayLow: data.previousDayLow !== undefined ? data.previousDayLow : stk.previousDayLow,
                  first15mOpen: data.first15mOpen ?? stk.first15mOpen,
                  first15mClose: data.first15mClose ?? stk.first15mClose,
                  first15mHigh: data.first15mHigh,
                  first15mLow: data.first15mLow,
                  first1mOpen: data.first1mOpen,
                  first1mHigh: data.first1mHigh,
                  first1mLow: data.first1mLow,
                  first1mClose: data.first1mClose,
                  volume: data.volume,
                  rsi: rsi !== undefined && rsi !== null ? rsi : (stk.rsi ?? null),
                  adx: calc.adx ?? adx ?? stk.adx ?? null,
                  stochasticK: data.stochasticK !== undefined && data.stochasticK !== null ? data.stochasticK : (stk.stochasticK ?? null),
                  bollingerUpper: data.bollingerUpper !== undefined ? data.bollingerUpper : (stk.bollingerUpper ?? null),
                  bollingerMiddle: data.bollingerMiddle !== undefined ? data.bollingerMiddle : (stk.bollingerMiddle ?? null),
                  bollingerLower: data.bollingerLower !== undefined ? data.bollingerLower : (stk.bollingerLower ?? null),
                  rsiTimeline: data.rsiTimeline || stk.rsiTimeline,
                  priorRsiTail: data.priorRsiTail || stk.priorRsiTail,
                  post930OneMinCandles: data.post930OneMinCandles || stk.post930OneMinCandles,
                  vwap: calc.vwap,
                  vwapStatus: calc.vwapStatus,
                  candleTimestamp: data.candleTimestamp,
                  fetchedDate: data.fetchedDate || stk.fetchedDate,
                  openCalc: calc.openCalc,
                  closeCalc: calc.closeCalc,
                  totalCalc: calc.totalCalc,
                  buyAbove: calc.buyAbove,
                  sellBelow: calc.sellBelow,
                  targetsUp: calc.targetsUp,
                  targetsDown: calc.targetsDown,
                  trend: calc.trend,
                  pctChange: calc.pctChange,
                  gannScore: calc.gannScore,
                  isOpenEqualLow: calc.isOpenEqualLow,
                  isOpenEqualHigh: calc.isOpenEqualHigh,
                  openLowDiffPct: calc.openLowDiffPct,
                  openHighDiffPct: calc.openHighDiffPct,
                  fib382Bull: calc.fib382Bull,
                  fib382Bear: calc.fib382Bear,
                  fibPullbackPct: calc.fibPullbackPct,
                  fibStatus: calc.fibStatus,
                  isFib382Retrace: calc.isFib382Retrace,
                  fib382Time: calc.fib382Time,
                  isFetched: true,
                  isLoading: false,
                  error: null
                };

                if (exists) {
                  return prev.map((s) => (s.id === stk.id || s.symbol.toUpperCase() === stk.symbol.toUpperCase() ? updatedItem : s));
                } else {
                  return [...prev, updatedItem];
                }
              });
            }
          } catch (e) {
            console.error(`Failed to fetch peer candle for ${stk.symbol}:`, e);
          }
        })
      );
    }

    setNotification({
      type: 'success',
      message: `✅ Live Sector Strength updated for ${secMeta.sectorName} from Dhan API!`
    });
  };

  // Fetch all stocks via Dhan API
  const handleFetchAllDhan = async () => {
    setIsBulkLoading(true);
    setBulkProgress({ current: 0, total: stocks.length });
    setFailedFetches([]);

    // Reset errors
    setStocks((prev) =>
      prev.map((s) => ({ ...s, error: null }))
    );

    let bulkMarketFeed: Record<string, any> = {};
    let bulkAuthErrorMsg = '';
    try {
      const todayStr = getCurrentIstClock().dateStr;
      const isToday = !credentials.date || credentials.date === todayStr;
      
      if (isToday && stocks.length > 0) {
        const instruments = stocks.map(s => {
          const secId = s.securityId || getDhanSecurityId(s.symbol);
          if (!secId) return null;
          const isIdx = isIndexSymbol(s.symbol);
          const seg = isIdx ? 'IDX_I' : (credentials.segment || 'NSE_EQ');
          return { symbol: s.symbol, securityId: secId, exchangeSegment: seg };
        }).filter(Boolean);

        if (instruments.length > 0) {
          const res = await fetch('/api/dhan/bulk-marketfeed', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              clientId: credentials.clientId, 
              accessToken: credentials.accessToken, 
              instruments,
              exchangeSegment: credentials.segment || 'NSE_EQ'
            })
          });
          const data = await res.json().catch(() => null);
          if (!res.ok || data?.status === 'failed' || data?.authError) {
            if (res.status === 401 || res.status === 403 || data?.authError || String(data?.errorCode || '').includes('DH-901')) {
              bulkAuthErrorMsg = data?.error || 'Dhan API authentication failed or token expired (DH-901).';
            }
          } else if (data?.status === 'success' && data?.data) {
            for (const segKey of Object.keys(data.data)) {
              Object.assign(bulkMarketFeed, data.data[segKey]);
            }
          }
        }
      }
    } catch(err) {
      console.error("Failed to fetch bulk marketfeed", err);
    }

    if (bulkAuthErrorMsg) {
      setDhanConnectionStatus((prev) => ({
        ...prev,
        checked: true,
        checking: false,
        connected: false,
        fundLimitOk: false,
        dataApiConnected: false,
        errorCode: 'DH-901',
        message: bulkAuthErrorMsg,
        checkedAt: getCurrentIstClock().timeStr
      }));
      setIsSettingsOpen(true);
      setIsBulkLoading(false);
      setNotification({
        type: 'error',
        message: `${bulkAuthErrorMsg} Update your Dhan Access Token in Settings.`
      });
      return;
    }

    const CONCURRENCY = 5;
    let completed = 0;
    let authErrorOccurred = false;
    let firstAuthErrorMessage = '';

    for (let i = 0; i < stocks.length; i += CONCURRENCY) {
      const chunk = stocks.slice(i, i + CONCURRENCY);

      const chunkIds = new Set(chunk.map((c) => c.id));
      setStocks((prev) =>
        prev.map((s) => (chunkIds.has(s.id) ? { ...s, isLoading: true, error: null } : s))
      );

      await Promise.all(
        chunk.map(async (stock) => {
          const secId = String(stock.securityId || getDhanSecurityId(stock.symbol));
          const hasBulkFeed = Boolean(bulkMarketFeed[secId]);
          const result = await fetchSingleStockCandle(stock, { skipMarketfeed: hasBulkFeed });

          const success = Boolean(result.success && result.data);
          const data = result.data;

          if (success && data) {
            const finalSecId = data.securityId || result.secId || secId;
            let openPrice = data.open;
            let closePrice = data.close;
            let highPrice = data.high;
            let lowPrice = data.low;
            
            if (bulkMarketFeed[finalSecId]) {
               const feed = bulkMarketFeed[finalSecId];
               if (feed.ohlc?.open > 0) openPrice = feed.ohlc.open;
               if (feed.ohlc?.high > 0) highPrice = Math.max(highPrice, feed.ohlc.high);
               if (feed.ohlc?.low > 0) lowPrice = lowPrice > 0 ? Math.min(lowPrice, feed.ohlc.low) : feed.ohlc.low;
               if (feed.last_price > 0) closePrice = feed.last_price;
            }

            const rsi = data.rsi;
            const adx = data.adx;
            const vwap = data.vwap !== undefined ? data.vwap : (highPrice && lowPrice ? Math.round(((highPrice + lowPrice + closePrice) / 3) * 100) / 100 : null);
            const calc = calculateGann15Min(openPrice, closePrice, rsi, vwap, highPrice, lowPrice, 0.001, adx, data.first15mHigh, data.first15mLow, stock.symbol, data.candleTimestamp);

            setStocks((prev) =>
              prev.map((s) =>
                s.id === stock.id
                  ? {
                      ...s,
                      securityId: finalSecId,
                      openPrice,
                      closePrice,
                      highPrice,
                      lowPrice,
                      previousClose: data.previousClose !== undefined ? data.previousClose : s.previousClose,
                      previousDayHigh: data.previousDayHigh !== undefined ? data.previousDayHigh : s.previousDayHigh,
                      previousDayLow: data.previousDayLow !== undefined ? data.previousDayLow : s.previousDayLow,
                      first15mOpen: data.first15mOpen ?? s.first15mOpen,
                      first15mClose: data.first15mClose ?? s.first15mClose,
                      first15mHigh: data.first15mHigh,
                      first15mLow: data.first15mLow,
                      first1mOpen: data.first1mOpen,
                      first1mHigh: data.first1mHigh,
                      first1mLow: data.first1mLow,
                      first1mClose: data.first1mClose,
                      volume: data.volume,
                      rsi: rsi !== undefined && rsi !== null ? rsi : (s.rsi ?? null),
                      adx: calc.adx ?? adx ?? s.adx ?? null,
                      stochasticK: data.stochasticK !== undefined && data.stochasticK !== null ? data.stochasticK : (s.stochasticK ?? null),
                      bollingerUpper: data.bollingerUpper !== undefined ? data.bollingerUpper : (s.bollingerUpper ?? null),
                      bollingerMiddle: data.bollingerMiddle !== undefined ? data.bollingerMiddle : (s.bollingerMiddle ?? null),
                      bollingerLower: data.bollingerLower !== undefined ? data.bollingerLower : (s.bollingerLower ?? null),
                      rsiTimeline: data.rsiTimeline || s.rsiTimeline,
                      priorRsiTail: data.priorRsiTail || s.priorRsiTail,
                      post930OneMinCandles: data.post930OneMinCandles || s.post930OneMinCandles,
                      vwap: calc.vwap,
                      vwapStatus: calc.vwapStatus,
                      candleTimestamp: data.candleTimestamp,
                      fetchedDate: data.fetchedDate || s.fetchedDate,
                      openCalc: calc.openCalc,
                      closeCalc: calc.closeCalc,
                      totalCalc: calc.totalCalc,
                      buyAbove: calc.buyAbove,
                      sellBelow: calc.sellBelow,
                      targetsUp: calc.targetsUp,
                      targetsDown: calc.targetsDown,
                      trend: calc.trend,
                      pctChange: calc.pctChange,
                      gannScore: calc.gannScore,
                      isOpenEqualLow: calc.isOpenEqualLow,
                      isOpenEqualHigh: calc.isOpenEqualHigh,
                      openLowDiffPct: calc.openLowDiffPct,
                      openHighDiffPct: calc.openHighDiffPct,
                      fib382Bull: calc.fib382Bull,
                      fib382Bear: calc.fib382Bear,
                      fibPullbackPct: calc.fibPullbackPct,
                      fibStatus: calc.fibStatus,
                      isFib382Retrace: calc.isFib382Retrace,
                      fib382Time: calc.fib382Time,
                      isFetched: true,
                      isLoading: false,
                      error: null
                    }
                  : s
              )
            );
          } else {
            if (result.authError || (result.error && (result.error.toLowerCase().includes('missing dhan credentials') || result.error.toLowerCase().includes('client id and access token')))) {
              authErrorOccurred = true;
              if (!firstAuthErrorMessage) {
                firstAuthErrorMessage = result.error || 'Dhan API token invalid or expired.';
              }
            }
            setFailedFetches(prev => [...prev, { symbol: stock.symbol, error: result.error || 'Fetch failed' }]);
            setStocks((prev) =>
              prev.map((s) =>
                s.id === stock.id
                  ? { ...s, isLoading: false, error: result.error || 'Fetch failed' }
                  : s
              )
            );
          }

          completed++;
          setBulkProgress({ current: completed, total: stocks.length });
        })
      );

      if (authErrorOccurred) {
        setDhanConnectionStatus((prev) => ({
          ...prev,
          checked: true,
          checking: false,
          connected: false,
          fundLimitOk: false,
          dataApiConnected: false,
          errorCode: 'DH-901',
          message: firstAuthErrorMessage || 'Dhan API credentials invalid or expired.',
          checkedAt: getCurrentIstClock().timeStr
        }));
        setIsSettingsOpen(true);
        setNotification({
          type: 'error',
          message: firstAuthErrorMessage || 'Dhan API credentials required or expired! Please update your Access Token in Settings.'
        });
        setIsBulkLoading(false);
        return;
      }

      // Short delay between chunks to stay safely within Dhan API rate limits while keeping 9:30-9:35 sweeps fast
      await new Promise((r) => setTimeout(r, 80));
    }

    setIsBulkLoading(false);
    const nowTimeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLastFetchTime(nowTimeStr);
    const { intervalSeconds, modeLabel } = getEffectiveAutoFetchConfig();
    setActiveAutoFetchMode(modeLabel);
    setNextFetchSeconds(intervalSeconds);
    setNotification({
      type: 'success',
      message: modeLabel === 'BURST_930'
        ? '⚡ 9:30–9:35 AM Super ORB sweep complete! Quick 15m & live marketfeed signals updated.'
        : 'Completed fetching 15-minute candles for all stocks from Dhan API!'
    });
  };

  // Ultra-fast single-request live LTP/OHLC sync between full candle sweeps during 9:30-9:45 AM IST
  const handleFastLivePriceSync = async () => {
    if (isBulkLoadingRef.current || !credentialsRef.current.isConfigured) return;
    const currentStocks = stocksRef.current;
    if (!currentStocks || currentStocks.length === 0 || !currentStocks.some((s) => s.isFetched)) return;

    const ist = getCurrentIstClock();
    const isToday = !credentialsRef.current.date || credentialsRef.current.date === ist.dateStr;
    if (!isToday) return;

    try {
      const instruments = currentStocks
        .map((s) => {
          const secId = s.securityId || getDhanSecurityId(s.symbol);
          if (!secId) return null;
          const isIdx = isIndexSymbol(s.symbol);
          const seg = isIdx ? 'IDX_I' : (credentialsRef.current.segment || 'NSE_EQ');
          return { symbol: s.symbol, securityId: secId, exchangeSegment: seg };
        })
        .filter(Boolean);

      if (instruments.length === 0) return;

      const res = await fetch('/api/dhan/bulk-marketfeed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentialsRef.current.clientId,
          accessToken: credentialsRef.current.accessToken,
          instruments,
          exchangeSegment: credentialsRef.current.segment || 'NSE_EQ'
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status === 'failed' || data?.authError) {
        if (res.status === 401 || res.status === 403 || data?.authError || String(data?.errorCode || '').includes('DH-901')) {
          setDhanConnectionStatus((prev) => ({
            ...prev,
            checked: true,
            checking: false,
            connected: false,
            fundLimitOk: false,
            dataApiConnected: false,
            errorCode: data?.errorCode || 'DH-901',
            message: data?.error || 'Dhan API token expired or invalid.',
            checkedAt: getCurrentIstClock().timeStr
          }));
        }
        return;
      }
      if (data?.status !== 'success' || !data?.data) return;

      const bulkMarketFeed: Record<string, any> = {};
      for (const segKey of Object.keys(data.data)) {
        Object.assign(bulkMarketFeed, data.data[segKey]);
      }

      // Compute active 15m slot string matching rsiTimeline format (e.g. "09:30 AM")
      const activeSlotMins = Math.min(915, Math.max(555, Math.floor(ist.totalMinutes / 15) * 15));
      const slotH24 = Math.floor(activeSlotMins / 60);
      const slotM = activeSlotMins % 60;
      const slotAmPm = slotH24 >= 12 ? 'PM' : 'AM';
      const slotH12 = slotH24 % 12 === 0 ? 12 : slotH24 % 12;
      const activeSlotStr = `${String(slotH12).padStart(2, '0')}:${String(slotM).padStart(2, '0')} ${slotAmPm}`;

      setStocks((prev) =>
        prev.map((s) => {
          if (!s.isFetched) return s;
          const secId = String(s.securityId || getDhanSecurityId(s.symbol));
          const feed = bulkMarketFeed[secId];
          if (!feed) return s;

          const openPrice = feed.ohlc?.open > 0 ? feed.ohlc.open : (s.openPrice ?? 0);
          const closePrice = feed.last_price > 0 ? feed.last_price : (s.closePrice ?? openPrice);
          const highPrice = feed.ohlc?.high > 0 ? Math.max(s.highPrice ?? 0, feed.ohlc.high) : (s.highPrice ?? closePrice);
          const lowPrice = feed.ohlc?.low > 0 ? Math.min(s.lowPrice && s.lowPrice > 0 ? s.lowPrice : feed.ohlc.low, feed.ohlc.low) : (s.lowPrice ?? closePrice);
          if (!openPrice || !closePrice) return s;

          // Only update the currently forming 15m bar inside rsiTimeline when its slot matches activeSlotStr; never alter closed bars
          let updatedTimeline = s.rsiTimeline;
          if (s.rsiTimeline && s.rsiTimeline.length > 0 && ist.totalMinutes >= 555 && ist.totalMinutes <= 930) {
            const lastIdx = s.rsiTimeline.length - 1;
            const lastBar = s.rsiTimeline[lastIdx];
            if (lastBar?.timeStr === activeSlotStr) {
              updatedTimeline = [
                ...s.rsiTimeline.slice(0, lastIdx),
                {
                  ...lastBar,
                  close: closePrice,
                  high: Math.max(lastBar.high ?? closePrice, closePrice),
                  low: Math.min(lastBar.low && lastBar.low > 0 ? lastBar.low : closePrice, closePrice)
                }
              ];
            }
          }

          const calc = calculateGann15Min(
            openPrice,
            closePrice,
            s.rsi ?? null,
            s.vwap ?? null,
            highPrice,
            lowPrice,
            0.001,
            s.adx ?? null,
            s.first15mHigh ?? null,
            s.first15mLow ?? null,
            s.symbol,
            s.candleTimestamp ?? undefined
          );

          return {
            ...s,
            openPrice,
            closePrice,
            highPrice,
            lowPrice,
            previousClose: feed.ohlc?.close > 0 ? feed.ohlc.close : s.previousClose,
            rsiTimeline: updatedTimeline,
            openCalc: calc.openCalc,
            closeCalc: calc.closeCalc,
            totalCalc: calc.totalCalc,
            buyAbove: calc.buyAbove,
            sellBelow: calc.sellBelow,
            targetsUp: calc.targetsUp,
            targetsDown: calc.targetsDown,
            trend: calc.trend,
            pctChange: calc.pctChange,
            gannScore: calc.gannScore,
            isOpenEqualLow: calc.isOpenEqualLow,
            isOpenEqualHigh: calc.isOpenEqualHigh,
            openLowDiffPct: calc.openLowDiffPct,
            openHighDiffPct: calc.openHighDiffPct
          };
        })
      );

      setLastFetchTime(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch {
      // Silent fallback on intermediate live price sync
    }
  };

  handleFetchAllRef.current = handleFetchAllDhan;
  handleFastLiveSyncRef.current = handleFastLivePriceSync;

  const handleToggleAutoFetch = () => {
    setIsAutoFetchEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('dhan_auto_fetch_enabled', String(next));
      if (next) {
        const { intervalSeconds, modeLabel } = getEffectiveAutoFetchConfig();
        setActiveAutoFetchMode(modeLabel);
        setNextFetchSeconds(intervalSeconds);
      }
      return next;
    });
  };

  const handleToggleAutoBoostPost930 = () => {
    setAutoBoostPost930((prev) => {
      const next = !prev;
      localStorage.setItem('dhan_auto_boost_post930', String(next));
      autoBoostPost930Ref.current = next;
      const { intervalSeconds, modeLabel } = getEffectiveAutoFetchConfig();
      setActiveAutoFetchMode(modeLabel);
      setNextFetchSeconds((curr) => Math.min(curr, intervalSeconds));
      setNotification({
        type: 'info',
        message: next
          ? '⚡ Post-9:30 AM IST Auto-Boost ON (45s burst 9:30–9:35, 1m–2m auto refresh after 9:30)'
          : 'Post-9:30 AM Auto-Boost paused (using standard manual interval)'
      });
      return next;
    });
  };

  const handleChangeAutoFetchInterval = (mins: number) => {
    setAutoFetchIntervalMinutes(mins);
    localStorage.setItem('dhan_auto_fetch_interval_mins', String(mins));
    autoFetchIntervalMinutesRef.current = mins;
    const { intervalSeconds, modeLabel } = getEffectiveAutoFetchConfig();
    setActiveAutoFetchMode(modeLabel);
    setNextFetchSeconds(intervalSeconds);
  };

  // IST-Clock-Aware Auto-Fetch Interval Effect (with automatic 9:30-9:35 AM IST Super ORB burst & post-9:30 rapid refresh)
  useEffect(() => {
    if (!isAutoFetchEnabled) return;

    const intervalId = setInterval(() => {
      const { ist, isToday, intervalSeconds, modeLabel } = getEffectiveAutoFetchConfig();
      setActiveAutoFetchMode(modeLabel);

      // Automatic immediate trigger at 09:30:04+ AM IST when entering the 9:30-9:35 Super ORB window
      const inOpeningBurst = isToday && ist.totalMinutes >= 570 && ist.totalMinutes <= 575;
      const canTriggerImmediate930 =
        inOpeningBurst &&
        (ist.totalMinutes > 570 || ist.seconds >= 4) &&
        triggered930BurstDateRef.current !== ist.dateStr &&
        credentialsRef.current.isConfigured &&
        !isBulkLoadingRef.current;

      if (canTriggerImmediate930) {
        triggered930BurstDateRef.current = ist.dateStr;
        setNextFetchSeconds(intervalSeconds);
        setTimeout(() => {
          if (credentialsRef.current.isConfigured && !isBulkLoadingRef.current) {
            handleFetchAllRef.current();
            setNotification({
              type: 'info',
              message: '🚀 9:30 AM IST Super ORB Burst started! Auto-fetching 15m & live price signals until 9:35 AM...'
            });
          }
        }, 0);
        return;
      }

      setNextFetchSeconds((prev) => {
        const clampedPrev = prev > intervalSeconds ? intervalSeconds : prev;

        // Intermediate fast bulk-marketfeed live price pulse midway during 9:30-9:45 AM IST
        if (isToday && ist.totalMinutes >= 570 && ist.totalMinutes <= 585 && clampedPrev === Math.floor(intervalSeconds / 2)) {
          setTimeout(() => {
            handleFastLiveSyncRef.current();
          }, 0);
        }

        if (clampedPrev <= 1) {
          setTimeout(() => {
            if (credentialsRef.current.isConfigured && !isBulkLoadingRef.current) {
              handleFetchAllRef.current();
              setNotification({
                type: 'info',
                message: modeLabel === 'BURST_930'
                  ? '⚡ 9:30–9:35 IST Auto-Refresh: Updating Super ORB 15m & live quick signals...'
                  : modeLabel === 'POST_930_1M' || modeLabel === 'POST_930_2M'
                  ? `⚡ Post-9:30 Auto-Fetch triggered (${intervalSeconds}s cadence)!`
                  : `⏱️ Auto-Fetch triggered (${autoFetchIntervalMinutes}m interval)! Updating 15m candles...`
              });
            }
          }, 0);
          return intervalSeconds;
        }
        return clampedPrev - 1;
      });
    }, 1000);

    return () => clearInterval(intervalId);
  }, [isAutoFetchEnabled, autoFetchIntervalMinutes, autoBoostPost930]);

  // Add/edit manual stock entry
  const handleAddOrEditManualStock = (manualStock: StockCalculated) => {
    setStocks((prev) => {
      const existsIdx = prev.findIndex((s) => s.symbol === manualStock.symbol || s.id === manualStock.id);
      if (existsIdx >= 0) {
        const updated = [...prev];
        updated[existsIdx] = { ...updated[existsIdx], ...manualStock };
        return updated;
      } else {
        return [manualStock, ...prev];
      }
    });

    setNotification({
      type: 'success',
      message: `Updated calculations for ${manualStock.symbol}`
    });
  };

  // Reset CSV stock list to initial list
  const handleResetToDefaultCSV = () => {
    setStocks(
      INITIAL_STOCKS.map((item) => ({
        ...item,
        isFetched: false,
        isLoading: false
      }))
    );
    setNotification({
      type: 'info',
      message: 'Reset stock list to original Nifty Futures CSV.'
    });
  };

  // Import custom stock list
  const handleImportStocks = (imported: StockItem[]) => {
    setStocks(
      imported.map((item) => {
        if (item.openPrice && item.closePrice) {
          const calc = calculateGann15Min(item.openPrice, item.closePrice);
          return {
            ...item,
            openCalc: calc.openCalc,
            closeCalc: calc.closeCalc,
            buyAbove: calc.buyAbove,
            sellBelow: calc.sellBelow,
            targetsUp: calc.targetsUp,
            targetsDown: calc.targetsDown,
            trend: calc.trend,
            isFetched: true,
            isLoading: false,
            candleTimestamp: 'CSV Imported'
          };
        }
        return {
          ...item,
          isFetched: false,
          isLoading: false
        };
      })
    );
    setNotification({
      type: 'success',
      message: `Imported ${imported.length} stocks from custom CSV.`
    });
  };

  // Export report to CSV
  const handleExportCsv = () => {
    const headers = [
      'Symbol',
      'Company Name',
      'Lot Size (Jun 2026)',
      '15m Open Price',
      '15m Close Price',
      '15m Volume',
      'Open Calculation',
      'Close Calculation',
      'Buy Above (45°)',
      'Sell Below (-45°)',
      'Trend'
    ];

    const rows = stocks.map((s) => [
      `"${s.symbol}"`,
      `"${s.companyName.replace(/"/g, '""')}"`,
      s.lotSizeJun2026 ?? '',
      s.openPrice !== undefined && s.openPrice !== null ? s.openPrice.toFixed(2) : '',
      s.closePrice !== undefined && s.closePrice !== null ? s.closePrice.toFixed(2) : '',
      s.volume !== undefined && s.volume !== null ? s.volume : '',
      s.openCalc !== undefined && s.openCalc !== null ? s.openCalc.toFixed(4) : '',
      s.closeCalc !== undefined && s.closeCalc !== null ? s.closeCalc.toFixed(4) : '',
      s.buyAbove !== undefined && s.buyAbove !== null ? s.buyAbove.toFixed(2) : '',
      s.sellBelow !== undefined && s.sellBelow !== null ? s.sellBelow.toFixed(2) : '',
      `"${s.trend || ''}"`
    ]);

    const csvText = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `StockMarket_ATM_15Min_Report_${credentials.date}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const calculatedCount = stocks.filter((s) => s.openCalc !== undefined && s.openCalc !== null).length;

  if (!isUnlocked) {
    return <AccessCodeGate onUnlock={() => {
      setIsUnlocked(true);
      syncGlobalSettings({ isUnlocked: true });
    }} />;
  }

  const niftyStock = stocks.find(s => s.symbol === 'NIFTY');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans flex flex-col selection:bg-blue-600 selection:text-white antialiased">
      
      {/* Toast Notification */}
      {notification && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center space-x-2.5 px-4 py-3 bg-slate-900 border border-slate-800 rounded-xl shadow-xl text-xs font-semibold text-white animate-fade-in">
          <CheckCircle className="w-4 h-4 text-emerald-400" />
          <span>{notification.message}</span>
        </div>
      )}

      {/* Main Header */}
      {failedFetches.length > 0 && (
        <div className="bg-rose-950/90 border-b border-rose-800 px-4 py-2.5 text-rose-200 text-xs flex items-center justify-between z-40 relative">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              <strong>⚠️ {failedFetches.length} stock(s) failed</strong> to fetch data from Dhan API during bulk fetch: <span className="font-mono">{failedFetches.map(f => f.symbol).join(', ')}</span>
            </span>
          </div>
          <button
            onClick={() => {
              setFailedFetches([]);
              handleFetchAllDhan();
            }}
            className="bg-rose-900 hover:bg-rose-800 text-white px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer"
          >
            Retry Failed Fetches
          </button>
        </div>
      )}

      <Header
        credentials={credentials}
        onOpenSettings={() => setIsDhanGateOpen(true)}
        onOpenManualCalc={() => {
          setEditingStockManual(null);
          setIsManualCalcOpen(true);
        }}
        onOpenPositionSizer={() => handleOpenPositionSizer(null)}
        onOpenCsvImport={() => setIsCsvImportOpen(true)}
        onOpenMarketfeedModal={() => setIsMarketfeedModalOpen(true)}
        onExportCsv={handleExportCsv}
        totalStocks={stocks.length}
        calculatedCount={calculatedCount}
        onSimulateAll={handleClearAllPrices}
        isBulkLoading={isBulkLoading}
        onFetchAll={handleFetchAllDhan}
        onDateChange={handleDateChange}
        onLock={() => {
          localStorage.removeItem('gann_app_access_code_unlocked');
          sessionStorage.removeItem('gann_app_access_code_unlocked');
          sessionStorage.removeItem('ai_backtester_module_unlocked');
          sessionStorage.removeItem('fii_dii_module_unlocked');
          setIsAiBacktesterUnlocked(false);
          setIsFiiDiiUnlocked(false);
          setIsUnlocked(false);
        }}
        activeDashboardTab={activeDashboardTab}
        onChangeDashboardTab={setActiveDashboardTab}
        isAutoFetchEnabled={isAutoFetchEnabled}
        onToggleAutoFetch={handleToggleAutoFetch}
        nextFetchSeconds={nextFetchSeconds}
        lastFetchTime={lastFetchTime}
        autoFetchIntervalMinutes={autoFetchIntervalMinutes}
        onChangeAutoFetchInterval={handleChangeAutoFetchInterval}
        autoBoostPost930={autoBoostPost930}
        onToggleAutoBoostPost930={handleToggleAutoBoostPost930}
        activeAutoFetchMode={activeAutoFetchMode}
      />

      {/* Main Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* Live Notification & Market Signal Scroller */}
        <NotificationScroller
          stocks={stocks}
          faded100Log={faded100Log}
          onSelectStockDetail={setSelectedDetailStock}
        />

        {/* Protected Dhan Setup Banner when not configured */}
        {!credentials.isConfigured && (
          <div className="p-4 bg-slate-100 border border-slate-200/80 rounded-2xl shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start space-x-3">
              <div className="p-2 bg-slate-800 text-white rounded-xl shadow-2xs mt-0.5">
                <RefreshCw className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>Dhan Data API Integration</span>
                  <span className="bg-slate-200 text-slate-800 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase">Protected</span>
                </h4>
                <p className="text-xs text-slate-600 mt-0.5 max-w-2xl leading-relaxed">
                  Live 15-minute market candle fetching via Dhan HQ. Access code required for setup.
                </p>
              </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              <button
                onClick={() => setIsDhanGateOpen(true)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl shadow-2xs transition-colors flex items-center space-x-1.5"
              >
                <span>Setup API Credentials (1212)</span>
              </button>
              <button
                onClick={() => setIsCsvImportOpen(true)}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold text-xs rounded-xl shadow-2xs transition-colors"
              >
                <span>Import CSV</span>
              </button>
            </div>
          </div>
        )}

        {/* Dhan Token Expired / Disconnected Alert Banner */}
        {credentials.isConfigured && dhanConnectionStatus.checked && !dhanConnectionStatus.connected && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start space-x-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-rose-900">
                  Dhan Data API Disconnected {dhanConnectionStatus.errorCode ? `(${dhanConnectionStatus.errorCode})` : ''}
                </h4>
                <p className="text-xs text-rose-700 mt-0.5">
                  {dhanConnectionStatus.message || 'Your Dhan Access Token is expired or invalid. Update it in Settings to fetch real 15m OHLC candles.'}
                </p>
              </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              <button
                onClick={() => verifyDhanConnection(credentials)}
                disabled={dhanConnectionStatus.checking}
                className="px-3 py-1.5 bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 font-bold text-xs rounded-lg transition-colors cursor-pointer"
              >
                {dhanConnectionStatus.checking ? 'Testing...' : 'Re-test Connection'}
              </button>
              <button
                onClick={() => setIsDhanGateOpen(true)}
                className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                Update Dhan Token
              </button>
            </div>
          </div>
        )}

        {/* Bulk Loading Banner */}
        {isBulkLoading && (
          <div className="p-4 bg-white border border-blue-200/80 rounded-xl shadow-sm flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <RefreshCw className="w-5 h-5 text-blue-600 animate-spin" />
              <div>
                <div className="text-xs font-bold text-slate-900">Fetching Dhan 15-Minute Candles...</div>
                <div className="text-[11px] text-slate-500">
                  Processing stock {bulkProgress.current} of {bulkProgress.total}
                </div>
              </div>
            </div>
            <div className="w-36 bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200">
              <div 
                className="bg-blue-600 h-full transition-all duration-200"
                style={{ width: `${(bulkProgress.current / bulkProgress.total) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Dashboard View Switcher */}
        {activeDashboardTab === 'followed_stocks' ? (
          /* Dedicated Followed Stocks Real-Time Monitor with 2-Min Polling & Alarms */
          <FollowedStocksDashboard
            followedSymbols={followedSymbols}
            onToggleFollow={handleToggleFollow}
            stocks={stocks}
            onFetchSingleStock={handleFetchSingleDhan}
            followedAlerts={followedAlerts}
            onClearAlerts={() => setFollowedAlerts([])}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            isLoading={isBulkLoading}
          />
        ) : activeDashboardTab === 'gann' ? (
          <>
            {/* Gann Pro Signals & Open=Low/High Highlights Banner */}
            <GannHighlights
              stocks={stocks}
              onSelectStockDetail={(s) => setSelectedDetailStock(s)}
              onSelectTrendFilter={(f) => setActiveTrendFilter(f)}
            />

            {/* ⭐ 10:15 AM Daily Power Picks (Top 3 Bullish & Top 3 Bearish for the Day) */}
            <TenFifteenPicksHub
              stocks={stocks}
              onSelectStockDetail={(s) => setSelectedDetailStock(s)}
              onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
              onOpenRsiAnalyst={(s) => setRsiAnalystStock(s)}
              onRefreshAllPrices={handleFetchAllDhan}
              isLoading={isBulkLoading}
            />

            {/* 🎯 Ideal Options & High-Conviction Stocks to Trade NOW (Updated on Every Fetch) */}
            <IdealTradeRadar
              idealTrades={idealTrades}
              stocks={stocks}
              tradeJourneys={tradeJourneys}
              onSelectStockDetail={(s) => setSelectedDetailStock(s)}
              onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
              onOpenRsiAnalyst={(s) => setRsiAnalystStock(s)}
              onRefreshAllPrices={handleFetchAllDhan}
              isLoading={isBulkLoading}
            />

            {/* 🚀 Trade Profit & Timings Journey Tracker */}
            <TradeProfitTracker
              tradeJourneys={tradeJourneys}
              stocks={stocks}
              onSelectStockDetail={(s) => setSelectedDetailStock(s)}
              onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
              onOpenRsiAnalyst={(s) => setRsiAnalystStock(s)}
              onClearJourneys={handleClearTradeJourneys}
            />

            {/* Stock Table */}
            <div id="stock-table-section">
              <StockTable
                stocks={stocks}
                faded100Log={faded100Log}
                onUpdateStockPrices={handleUpdateStockPrices}
                onFetchSingleStock={handleFetchSingleDhan}
                onSelectStockDetail={(s) => setSelectedDetailStock(s)}
                onEditStockManual={(s) => {
                  setEditingStockManual(s);
                  setIsManualCalcOpen(true);
                }}
                onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
                onOpenRsiAnalyst={(s) => setRsiAnalystStock(s)}
                onOpenTimingAnalysis={(s) => setTimingModalStock(s)}
                credentials={credentials}
                tradeJourneys={tradeJourneys}
                activeTrendFilter={activeTrendFilter}
                onTrendFilterChange={(f) => setActiveTrendFilter(f)}
              />
            </div>
          </>
        ) : activeDashboardTab === 'gann_dashboard' ? (
          /* Dedicated Gann Month High/Low Dashboard */
          <GannDashboard
            stocks={stocks}
            credentials={credentials}
            onOpenSettings={() => setIsDhanGateOpen(true)}
            selectedDate={credentials.date}
          />
        ) : activeDashboardTab === 'rsi_pullback' ? (
          /* Dedicated RSI Pullback Dashboard */
          <RsiPullbackDashboard
            stocks={stocks}
            faded100Log={faded100Log}
            onClearFadedLog={handleClearFadedLog}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onOpenRsiAnalyst={(s) => setRsiAnalystStock(s)}
            onFetchSingleStock={handleFetchSingleDhan}
            selectedDate={credentials.date}
            onDateChange={handleDateChange}
            onFetchAll={handleFetchAllDhan}
            isBulkLoading={isBulkLoading}
            activeTimingFilter={activeTimingFilter}
            onClearTimingFilter={() => setActiveTimingFilter({ active: false, date: '', timeSlot: '', qualifyingSymbols: [] })}
          />
        ) : activeDashboardTab === 'parabolic_rally' ? (
          /* Dedicated 15-Minute Parabolic Rally & Breakdown Probability Engine */
          <ParabolicRallyDashboard
            stocks={stocks}
            credentials={credentials}
            onFetchSingleStock={handleFetchSingleDhan}
            onFetchAllStocks={handleFetchAllDhan}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onOpenSettings={() => setIsDhanGateOpen(true)}
            isLoading={isBulkLoading}
            activeTimingFilter={activeTimingFilter}
            onClearTimingFilter={() => setActiveTimingFilter({ active: false, date: '', timeSlot: '', qualifyingSymbols: [] })}
          />

        ) : activeDashboardTab === 'sector_strength' ? (
          /* Dedicated Sector Strength & Real-Time Stock Confluence Hub */
          <SectorStrengthDashboard
            stocks={stocks}
            credentials={credentials}
            onFetchSingleStock={handleFetchSingleDhan}
            onFetchSectorStocks={handleFetchSectorStocks}
            onFetchAllStocks={handleFetchAllDhan}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onOpenRsiAnalyst={(s) => setRsiAnalystStock(s)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            isLoading={isBulkLoading}
          />
        ) : activeDashboardTab === 'open_high_low' ? (
          /* Dedicated Open = High/Low Strategy Hub */
          <OpenHighLowScanner
            stocks={stocks}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
          />
        ) : activeDashboardTab === 'hundred_bearish' ? (
          /* Dedicated 100% Bearish Retest & Breakdown Scanner */
          <HundredPercentBearishScanner
            stocks={stocks}
            niftyStock={niftyStock}
            tradeJourneys={tradeJourneys}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onOpenRsiAnalyst={(s) => setRsiAnalystStock(s)}
          />
        ) : activeDashboardTab === 'nifty_parabolic' ? (
          /* Dedicated Exclusive Nifty 50 Parabolic Pro Module */
          <Nifty50ParabolicTracker
            stocks={stocks}
            credentials={credentials}
            onFetchSingleStock={handleFetchSingleDhan}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onOpenSettings={() => setIsDhanGateOpen(true)}
            isLoading={isBulkLoading}
          />
        ) : activeDashboardTab === 'ema_dynamic_engine' ? (
          /* Dedicated 3 EMA Dynamic Engine Module */
          <EmaDynamicEngineDashboard
            stocks={stocks}
            credentials={credentials}
            onFetchAllStocks={handleFetchAllDhan}
            isLoading={isBulkLoading}
          />
        ) : activeDashboardTab === 'orb_breakout' ? (
          /* Dedicated ORB Bullish & Bearish Breakout Hub */
          <OrbBullishBearishScanner
            stocks={stocks}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onFetchSingleStock={(s) => handleFetchSingleDhan(s)}
            onFetchAllStocks={handleFetchAllDhan}
            isBulkLoading={isBulkLoading}
            dhanConfigured={credentials.isConfigured}
            dhanConnectionStatus={dhanConnectionStatus}
            onVerifyDhanConnection={() => verifyDhanConnection(credentials)}
            onOpenDhanSettings={() => setIsDhanGateOpen(true)}
            activeTimingFilter={activeTimingFilter}
            onClearTimingFilter={() => setActiveTimingFilter({ active: false, date: '', timeSlot: '', qualifyingSymbols: [] })}
          />
        ) : activeDashboardTab === 'timing_quality' ? (
          /* Dedicated Precision Timing Range Scan */
          <DhanTimingQualityScanner
            stocks={stocks}
            credentials={credentials}
            onUpdateCredentials={(c) => setCredentials(c)}
            onFetchSingle={(s) => handleFetchSingleDhan(s)}
            onRefreshAll={handleFetchAllDhan}
            isBulkLoading={isBulkLoading}
            activeTimingFilter={activeTimingFilter}
            onApplyTimingFilter={(date, timeSlot, symbols) => {
              setActiveTimingFilter({ active: true, date, timeSlot, qualifyingSymbols: symbols });
              setActiveDashboardTab('gann');
              setNotification({ type: 'success', message: `Applied timing filter (${date} @ ${timeSlot}) across all sections.` });
            }}
            onClearTimingFilter={() => setActiveTimingFilter({ active: false, date: '', timeSlot: '', qualifyingSymbols: [] })}
            onChangeDashboardTab={(t) => setActiveDashboardTab(t)}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
          />
        ) : activeDashboardTab === 'cpr_scanner' ? (
          /* Dedicated Narrow CPR + Reversal CPR Scanner Pro Module */
          <CprScannerModule
            stocks={stocks}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onFetchSingleStock={(s) => handleFetchSingleDhan(s)}
            onRefreshAll={handleFetchAllDhan}
            isLoading={isBulkLoading}
          />
        ) : activeDashboardTab === 'super_trend_color_change' ? (
          /* Dedicated Super Trend Color Change Module */
          <SuperTrendColorChangeModule
            stocks={stocks}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onFetchSingleStock={(s) => handleFetchSingleDhan(s)}
            onRefreshAll={handleFetchAllDhan}
            isLoading={isBulkLoading}
          />
        ) : activeDashboardTab === 'heikin_ashi' ? (
          /* Dedicated Heikin-Ashi Trend Change Scanner Module */
          <HeikinAshiScannerModule
            stocks={stocks}
            credentials={credentials}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onFetchSingleStock={(s) => handleFetchSingleDhan(s)}
            onRefreshAll={handleFetchAllDhan}
            onOpenSettings={() => setIsSettingsOpen(true)}
            isLoading={isBulkLoading}
          />
        ) : activeDashboardTab === 'pdh_pdl' ? (
          /* Dedicated Bearish PDH Rejection & PDL Bounce Confirmation Filter Module */
          <PdhPdlRejectionModule
            stocks={stocks}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onFetchAll={handleFetchAllDhan}
            isBulkLoading={isBulkLoading}
          />
        ) : activeDashboardTab === 'killswitch' ? (
          /* Password-Protected Dhan Killswitch Module */
          <KillswitchModule
            stocks={stocks}
            credentials={credentials}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        ) : activeDashboardTab === 'ai_backtester' ? (
          /* ChatGPT-Style Dhan HQ CSV Backtester Module */
          isAiBacktesterUnlocked ? (
            <AiChatBacktester
              watchlistStocks={stocks}
              credentials={credentials}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            />
          ) : (
            <ModulePasswordGate
              moduleTitle="AI Backtester Access"
              moduleDescription="Enter the 4-digit password to unlock the AI Chat Backtester module."
              storageKey="ai_backtester_module_unlocked"
              expectedPassword="3337"
              accentColor="blue"
              onUnlock={() => setIsAiBacktesterUnlocked(true)}
            />
          )
        ) : activeDashboardTab === 'fii_dii_prediction' ? (
          /* FII DII Prediction & Historical Backtest Module */
          isFiiDiiUnlocked ? (
            <FiiDiiPredictorHub
              credentials={credentials}
              onOpenSettings={() => setIsSettingsOpen(true)}
            />
          ) : (
            <ModulePasswordGate
              moduleTitle="FII / DII Prediction Access"
              moduleDescription="Enter the 4-digit password to unlock the FII / DII Prediction & Trend Analyzer module."
              storageKey="fii_dii_module_unlocked"
              expectedPassword="3337"
              accentColor="emerald"
              onUnlock={() => setIsFiiDiiUnlocked(true)}
            />
          )
        ) : activeDashboardTab === 'bullish_stocks' ? (
          /* Dedicated Bullish Stocks (Daily HA & Volume) Scanner Module */
          <BullishStocksScannerModule
            stocks={stocks}
            credentials={credentials}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        ) : activeDashboardTab === 'eleven_fifteen' ? (
          /* 11.15 Buy or Sell (1-Hour Timeframe Engine) */
          <ElevenFifteenBuySellScanner
            stocks={stocks}
            credentials={credentials}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onDateChange={handleDateChange}
          />
        ) : activeDashboardTab === 'rsi_50_crossover' ? (
          /* RSI 50 / EMA 50 15-Minute Crossover Scanner */
          <RsiFiftyCrossoverScanner
            stocks={stocks}
            credentials={credentials}
            onSelectStockDetail={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onDateChange={handleDateChange}
          />
        ) : (
          /* Dedicated AI BTST & STBT Gap Prediction Hub */
          <BtstPredictionHub
            stocks={stocks}
            onSelectStock={(s) => setSelectedDetailStock(s)}
            onOpenPositionSizing={(s) => handleOpenPositionSizer(s)}
            isStandaloneView={true}
          />
        )}


      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-6 pb-16 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div>
            StockMarket ATM &bull; Powered by Dhan HQ Data API & Nifty F&O Master List
          </div>
          <div className="text-slate-400 font-mono text-[11px]">
            Protected Access System
          </div>
        </div>
      </footer>

      {/* Modals */}
      <DhanApiGateModal
        isOpen={isDhanGateOpen}
        onClose={() => setIsDhanGateOpen(false)}
        onSuccess={() => {
          setIsDhanGateOpen(false);
          setIsSettingsOpen(true);
        }}
      />

      <DhanSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        credentials={credentials}
        onSaveCredentials={handleSaveCredentials}
      />

      <ManualCalculatorModal
        isOpen={isManualCalcOpen}
        onClose={() => setIsManualCalcOpen(false)}
        onAddManualStock={handleAddOrEditManualStock}
        existingStock={editingStockManual}
      />

      <StockDetailModal
        stock={selectedDetailStock}
        allStocks={stocks}
        tradeJourney={selectedDetailStock ? tradeJourneys[selectedDetailStock.id] || null : null}
        onClose={() => setSelectedDetailStock(null)}
        onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
        onOpenRsiAnalyst={(s) => setRsiAnalystStock(s)}
      />

      <RsiAnalystModal
        stock={rsiAnalystStock}
        onClose={() => setRsiAnalystStock(null)}
      />

      <StockTimingModal
        stock={timingModalStock}
        tradeJourney={timingModalStock ? tradeJourneys[timingModalStock.id] || null : null}
        onClose={() => setTimingModalStock(null)}
      />

      <PositionSizingModal
        isOpen={isPositionSizerOpen}
        onClose={() => setIsPositionSizerOpen(false)}
        selectedStock={positionSizerStock}
        allStocks={stocks}
      />

      <CsvImportModal
        isOpen={isCsvImportOpen}
        onClose={() => setIsCsvImportOpen(false)}
        onImportStocks={handleImportStocks}
        onResetToDefault={handleResetToDefaultCSV}
      />

      <DhanMarketfeedModal
        isOpen={isMarketfeedModalOpen}
        onClose={() => setIsMarketfeedModalOpen(false)}
        credentials={credentials}
        stocks={stocks}
      />

      {/* Bullish Rally Popup / Popunder Alert */}
      <BullishRallyPopup
        stocks={stocks}
        onSelectStockDetail={(s) => setSelectedDetailStock(s)}
        onOpenPositionSizer={(s) => handleOpenPositionSizer(s)}
      />

    </div>
  );
}
