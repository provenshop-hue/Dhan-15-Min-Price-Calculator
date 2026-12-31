import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Brain,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Download,
  History,
  Key,
  Lock,
  MessageSquare,
  Minus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  DhanApiCredentials,
  FiiDiiAnalysisScorecard,
  FiiDiiBacktestResponse,
  FiiDiiBacktestRow,
  FiiDiiChatMessage,
  FiiDiiChatResponse,
  FiiDiiCollectiveAnalysisResponse,
  FiiDiiDailyPrediction,
  FiiDiiEvaluateAnalysesResponse,
  FiiDiiIstGateStatus,
  FiiDiiLatestResponse,
  FiiDiiSuperAiAnalysis,
  FiiDiiSuperAiAnalysisResponse,
  FiiDiiVerdict,
} from '../types';
import { exportFiiDiiDayAnalysisPdf } from '../utils/fiiDiiAnalysisPdf';

interface FiiDiiPredictorHubProps {
  credentials: DhanApiCredentials;
  onOpenSettings: () => void;
}

const LOOKBACK_PRESETS: Array<{ days: 7 | 30 | 90 | 180; label: string; short: string }> = [
  { days: 7, label: 'Last 1 Week (7D)', short: '1 Week' },
  { days: 30, label: 'Last 1 Month (30D)', short: '1 Month' },
  { days: 90, label: 'Last 90 Days', short: '90 Days' },
  { days: 180, label: 'Last 180 Days', short: '180 Days' },
];

const CHAT_STARTER_PROMPTS: Array<{ title: string; prompt: string }> = [
  {
    title: 'FII Index Futures <= -1,000 Cr (180D)',
    prompt: 'find dates where fii index futures is 1000 crores or more negative in the past 180 days',
  },
  {
    title: 'FII Cash, DII Cash & FII Idx Fut ALL Positive (180D)',
    prompt: 'tell me where FII CASH MARKET, DII CASH MARKET, FII INDEX FUTURES ALL ARE positive in the past 180 days',
  },
  {
    title: 'FII Stock Futures Positive Dates (180D)',
    prompt: 'find all dates where fii stock futures is positive in the past 180 days',
  },
  {
    title: 'FII Stock Futures <= -1,000 Cr (180D)',
    prompt: 'find dates where fii stock futures is 1000 crores or more negative in the past 180 days',
  },
  {
    title: 'All 4 Bearish Verdict Days (180D)',
    prompt: 'find all bearish verdict dates where FII cash, DII cash, FII index futures, and combined cash are all negative in the past 180 days',
  },
  {
    title: 'FII Long Ratio Above 50% (180D)',
    prompt: 'find dates in the past 180 days where FII long ratio percentage is above 50 percent',
  },
];

function formatCrores(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}₹${Math.abs(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Cr`;
}

function formatPrice(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatSignedContracts(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}${Math.abs(Math.round(val)).toLocaleString('en-IN')}`;
}

function evaluateClientFormula(fiiCash: number, diiCash: number, fiiIndexFutures: number) {
  const combinedCash = Math.round((fiiCash + diiCash) * 100) / 100;
  const allPositive = fiiCash > 0 && diiCash > 0 && fiiIndexFutures > 0 && combinedCash > 0;
  const allNegative = fiiCash < 0 && diiCash < 0 && fiiIndexFutures < 0 && combinedCash < 0;
  const verdict: FiiDiiVerdict = allPositive ? 'BULLISH' : allNegative ? 'BEARISH' : 'NEUTRAL';
  return { combinedCash, verdict };
}

export const FiiDiiPredictorHub: React.FC<FiiDiiPredictorHubProps> = ({
  credentials,
  onOpenSettings,
}) => {
  const [gateStatus, setGateStatus] = useState<FiiDiiIstGateStatus | null>(null);
  const [latestPrediction, setLatestPrediction] = useState<FiiDiiDailyPrediction | null>(null);
  const [isFetchingLatest, setIsFetchingLatest] = useState(false);
  const [latestError, setLatestError] = useState<string | null>(null);
  const [isNeedsDhanAuth, setIsNeedsDhanAuth] = useState(false);

  // Calendar previous-day lookup state
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() - 1);
    return dt.toISOString().split('T')[0];
  });
  const [isFetchingByDate, setIsFetchingByDate] = useState(false);

  // Backtest state
  const [lookbackDays, setLookbackDays] = useState<7 | 30 | 90 | 180>(30);
  const [backtestData, setBacktestData] = useState<FiiDiiBacktestResponse | null>(null);
  const [isBacktesting, setIsBacktesting] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [verdictFilter, setVerdictFilter] = useState<'ALL' | FiiDiiVerdict>('ALL');

  // Interactive Formula Check Sandbox
  const [showCalculator, setShowCalculator] = useState(false);
  const [simFiiCash, setSimFiiCash] = useState<string>('');
  const [simDiiCash, setSimDiiCash] = useState<string>('');
  const [simFiiFut, setSimFiiFut] = useState<string>('');

  // Module sub-view & AI Chat (180D Query) state
  const [activeSubTab, setActiveSubTab] = useState<'predictor' | 'trend_analyzer' | 'ai_chat' | 'long_short_history' | 'hedging_filter' | 'analysis'>('predictor');
  const [lsHistoryFilter, setLsHistoryFilter] = useState<'ALL' | 'BULLISH' | 'BEARISH' | 'EXTREME_LONG' | 'EXTREME_SHORT'>('ALL');
  const [hedgingTableFilter, setHedgingTableFilter] = useState<'ALL' | 'TRAPS_FILTERED' | 'UNHEDGED_BULLISH' | 'UNHEDGED_BEARISH' | 'EXPIRY_NOISE'>('ALL');
  const [chatInput, setChatInput] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<FiiDiiChatMessage[]>([]);
  const [isSendingChat, setIsSendingChat] = useState<boolean>(false);
  const chatBottomRef = React.useRef<HTMLDivElement | null>(null);

  // Super AI Daily Analysis state (cached per trading session date)
  const [superAiCache, setSuperAiCache] = useState<Record<string, FiiDiiSuperAiAnalysis>>(() => {
    try {
      const raw = localStorage.getItem('fii_dii_super_ai_analyses_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [isRunningSuperAi, setIsRunningSuperAi] = useState<boolean>(false);
  const [superAiError, setSuperAiError] = useState<string | null>(null);
  const [selectedAnalysisDate, setSelectedAnalysisDate] = useState<string>('');
  const [analysisScorecard, setAnalysisScorecard] = useState<FiiDiiAnalysisScorecard | null>(null);
  const [isEvaluatingScorecard, setIsEvaluatingScorecard] = useState<boolean>(false);
  const autoAttemptedDatesRef = React.useRef<Set<string>>(new Set());

  // Collective Date / Week Trend Analyzer state
  const [collectiveMode, setCollectiveMode] = useState<'date' | 'week' | 'range'>('week');
  const [collectiveTargetDate, setCollectiveTargetDate] = useState<string>(() => {
    const dt = new Date();
    return dt.toISOString().split('T')[0];
  });
  const [collectiveFromDate, setCollectiveFromDate] = useState<string>(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() - 6);
    return dt.toISOString().split('T')[0];
  });
  const [collectiveToDate, setCollectiveToDate] = useState<string>(() => {
    const dt = new Date();
    return dt.toISOString().split('T')[0];
  });
  const [collectiveResult, setCollectiveResult] = useState<FiiDiiCollectiveAnalysisResponse | null>(null);
  const [isAnalyzingCollective, setIsAnalyzingCollective] = useState(false);
  const [collectiveError, setCollectiveError] = useState<string | null>(null);

  const persistSuperAiCache = (next: Record<string, FiiDiiSuperAiAnalysis>) => {
    setSuperAiCache(next);
    try {
      localStorage.setItem('fii_dii_super_ai_analyses_v1', JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const handleRunSuperAiAnalysis = async (params?: {
    daily?: FiiDiiDailyPrediction;
    date?: string;
    force?: boolean;
  }) => {
    const targetDate = params?.daily?.date || params?.date || selectedAnalysisDate || latestPrediction?.date;
    if (targetDate && !params?.force && superAiCache[targetDate]) {
      setSelectedAnalysisDate(targetDate);
      setSuperAiError(null);
      return;
    }

    if (targetDate) {
      setSelectedAnalysisDate(targetDate);
    }
    setIsRunningSuperAi(true);
    setSuperAiError(null);
    try {
      const res = await fetch('/api/fii-dii/super-ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          daily: params?.daily,
          date: params?.daily ? undefined : targetDate || undefined,
          recentRows: backtestData?.rows?.slice(0, 10),
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
        }),
      });
      const data: FiiDiiSuperAiAnalysisResponse = await res.json();
      if (data.gateStatus) {
        setGateStatus(data.gateStatus);
      }
      if (!res.ok || !data.success || !data.analysis) {
        setSuperAiError(data.error || 'Super AI could not complete the analysis for this session.');
        return;
      }
      const result = data.analysis;
      setSelectedAnalysisDate(result.date);
      setSuperAiCache((prev) => {
        const next = { ...prev, [result.date]: result };
        try {
          localStorage.setItem('fii_dii_super_ai_analyses_v1', JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        void handleEvaluateScorecard(next);
        return next;
      });
    } catch (err: any) {
      setSuperAiError(err?.message || 'Network error running Super AI analysis.');
    } finally {
      setIsRunningSuperAi(false);
    }
  };

  const fetchGateStatus = async () => {
    try {
      const res = await fetch('/api/fii-dii/gate-status');
      const data = await res.json();
      if (data?.gateStatus) {
        setGateStatus(data.gateStatus);
      }
    } catch {
      // ignore transient network check
    }
  };

  useEffect(() => {
    fetchGateStatus();
    const timer = setInterval(fetchGateStatus, 30000);
    return () => clearInterval(timer);
  }, []);

  const handleFetchLatestAfter8Pm = async () => {
    setIsFetchingLatest(true);
    setLatestError(null);
    setIsNeedsDhanAuth(false);
    try {
      const res = await fetch('/api/fii-dii/fetch-latest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
        }),
      });

      const data: FiiDiiLatestResponse = await res.json();
      if (data.gateStatus) {
        setGateStatus(data.gateStatus);
      }

      if (!res.ok || !data.success || !data.latest) {
        if (res.status === 401) {
          setIsNeedsDhanAuth(true);
        }
        setLatestError(data.error || 'Failed to fetch Dhan HQ & institutional FII/DII data.');
        return;
      }

      setLatestPrediction(data.latest);
      setSelectedCalendarDate(data.latest.date);
      setSelectedAnalysisDate(data.latest.date);
      setSimFiiCash(String(data.latest.fiiCash));
      setSimDiiCash(String(data.latest.diiCash));
      setSimFiiFut(String(data.latest.fiiIndexFutures));
      void handleRunSuperAiAnalysis({ daily: data.latest, force: true });
    } catch (err: any) {
      setLatestError(err?.message || 'Network error while fetching Dhan HQ & FII/DII data.');
    } finally {
      setIsFetchingLatest(false);
    }
  };

  const handleLookupCalendarDate = async (targetDate: string = selectedCalendarDate) => {
    if (!targetDate) return;
    setSelectedCalendarDate(targetDate);
    setIsFetchingByDate(true);
    setLatestError(null);
    setIsNeedsDhanAuth(false);
    try {
      const res = await fetch('/api/fii-dii/by-date', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: targetDate,
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
        }),
      });
      const data: FiiDiiLatestResponse = await res.json();
      if (data.gateStatus) {
        setGateStatus(data.gateStatus);
      }
      if (!res.ok || !data.success || !data.latest) {
        setLatestError(data.error || 'Could not retrieve FII/DII data for selected calendar date.');
        return;
      }
      setLatestPrediction(data.latest);
      setSelectedAnalysisDate(data.latest.date);
      setSimFiiCash(String(data.latest.fiiCash));
      setSimDiiCash(String(data.latest.diiCash));
      setSimFiiFut(String(data.latest.fiiIndexFutures));
      void handleRunSuperAiAnalysis({ daily: data.latest });
    } catch (err: any) {
      setLatestError(err?.message || 'Network error looking up selected calendar date.');
    } finally {
      setIsFetchingByDate(false);
    }
  };

  const shiftCalendarDay = (deltaDays: number) => {
    const base = latestPrediction?.date || selectedCalendarDate || new Date().toISOString().split('T')[0];
    const dt = new Date(`${base}T00:00:00Z`);
    if (Number.isNaN(dt.getTime())) return;
    // Skip Sat/Sun when stepping backward/forward with arrows
    do {
      dt.setUTCDate(dt.getUTCDate() + (deltaDays >= 0 ? 1 : -1));
    } while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6);
    const nextIso = dt.toISOString().split('T')[0];
    const maxIso = gateStatus?.istDate || new Date().toISOString().split('T')[0];
    if (nextIso > maxIso) return;
    handleLookupCalendarDate(nextIso);
  };

  const handleRunBacktest = async (targetDays: 7 | 30 | 90 | 180 = lookbackDays) => {
    setLookbackDays(targetDays);
    setIsBacktesting(true);
    setBacktestError(null);
    try {
      const res = await fetch('/api/fii-dii/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          days: targetDays,
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
        }),
      });
      const data: FiiDiiBacktestResponse = await res.json();
      if (data.gateStatus) {
        setGateStatus(data.gateStatus);
      }
      if (!res.ok || !data.success) {
        setBacktestError(data.error || 'Failed to execute FII/DII historical backtest.');
        return;
      }
      setBacktestData(data);
    } catch (err: any) {
      setBacktestError(err?.message || 'Network error running FII/DII historical backtest.');
    } finally {
      setIsBacktesting(false);
    }
  };

  // Run initial 30-day backtest on mount so the table populates right away
  useEffect(() => {
    handleRunBacktest(30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Available dates for Super AI Analysis selector (newest first)
  const analysisDateOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (latestPrediction?.date) {
      map.set(latestPrediction.date, latestPrediction.displayDate);
    }
    (backtestData?.rows || []).forEach((r) => {
      if (r.date && !map.has(r.date)) {
        map.set(r.date, r.displayDate);
      }
    });
    (Object.values(superAiCache) as FiiDiiSuperAiAnalysis[]).forEach((item) => {
      if (item.date && !map.has(item.date)) {
        map.set(item.date, item.displayDate);
      }
    });
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, displayDate]) => ({ date, displayDate }));
  }, [latestPrediction, backtestData, superAiCache]);

  const savedAnalysesList = useMemo(() => {
    return (Object.values(superAiCache) as FiiDiiSuperAiAnalysis[]).sort((a, b) => b.date.localeCompare(a.date));
  }, [superAiCache]);

  const activeAnalysisDate = selectedAnalysisDate || latestPrediction?.date || analysisDateOptions[0]?.date || '';
  const activeAnalysis = activeAnalysisDate ? superAiCache[activeAnalysisDate] || null : null;

  const handleEvaluateScorecard = async (cacheOverride?: Record<string, FiiDiiSuperAiAnalysis>) => {
    const sourceMap = cacheOverride || superAiCache;
    const list = (Object.values(sourceMap) as FiiDiiSuperAiAnalysis[]).map((a) => ({
      date: a.date,
      displayDate: a.displayDate,
      bullishPct: a.bullishPct,
      first60MinMove: a.first60MinMove,
      first60MinBullishPct: a.first60MinBullishPct,
    }));
    if (list.length === 0) {
      setAnalysisScorecard(null);
      return;
    }
    setIsEvaluatingScorecard(true);
    try {
      const res = await fetch('/api/fii-dii/evaluate-analyses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          analyses: list,
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
        }),
      });
      const data: FiiDiiEvaluateAnalysesResponse = await res.json();
      if (res.ok && data.success && data.scorecard) {
        setAnalysisScorecard(data.scorecard);
      }
    } catch {
      // non-blocking scorecard check
    } finally {
      setIsEvaluatingScorecard(false);
    }
  };

  // Automatically trigger Super AI once when entering the Analysis tab for an unanalyzed session
  useEffect(() => {
    if (activeSubTab !== 'analysis') return;
    if (savedAnalysesList.length > 0 && !analysisScorecard && !isEvaluatingScorecard) {
      void handleEvaluateScorecard();
    }
    if (isRunningSuperAi) return;
    if (!activeAnalysisDate) return;
    if (superAiCache[activeAnalysisDate]) return;
    if (autoAttemptedDatesRef.current.has(activeAnalysisDate)) return;
    autoAttemptedDatesRef.current.add(activeAnalysisDate);
    const matchingDaily = latestPrediction?.date === activeAnalysisDate ? latestPrediction : undefined;
    void handleRunSuperAiAnalysis({ daily: matchingDaily, date: activeAnalysisDate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubTab, activeAnalysisDate]);

  const filteredBacktestRows: FiiDiiBacktestRow[] = useMemo(() => {
    const rows = backtestData?.rows || [];
    if (verdictFilter === 'ALL') return rows;
    return rows.filter((r) => r.verdict === verdictFilter);
  }, [backtestData, verdictFilter]);

  const lsHistoryRows = useMemo(() => {
    const rows = backtestData?.rows || [];
    return rows.filter((r) => r.fiiLongShortRatio !== null && r.fiiLongShortRatio !== undefined);
  }, [backtestData]);

  const filteredLsRows = useMemo(() => {
    if (lsHistoryFilter === 'ALL') return lsHistoryRows;
    if (lsHistoryFilter === 'BULLISH') return lsHistoryRows.filter((r) => (r.fiiLongShortRatio || 0) >= 1.0);
    if (lsHistoryFilter === 'BEARISH') return lsHistoryRows.filter((r) => (r.fiiLongShortRatio || 0) < 1.0);
    if (lsHistoryFilter === 'EXTREME_LONG') return lsHistoryRows.filter((r) => (r.fiiLongShortRatio || 0) >= 1.2);
    if (lsHistoryFilter === 'EXTREME_SHORT') return lsHistoryRows.filter((r) => (r.fiiLongShortRatio || 0) < 0.8);
    return lsHistoryRows;
  }, [lsHistoryRows, lsHistoryFilter]);

  const lsStats = useMemo(() => {
    const total = lsHistoryRows.length;
    if (total === 0) return { avgRatio: 0, winRateAbove1: 0, avgReturnAbove1: 0, total: 0 };
    let sumRatio = 0;
    let above1Correct = 0;
    let above1Total = 0;
    let sumReturn = 0;

    lsHistoryRows.forEach((r) => {
      const ratio = r.fiiLongShortRatio || 0;
      sumRatio += ratio;
      if (r.nextNiftyReturnPct !== null && r.nextNiftyReturnPct !== undefined) {
        sumReturn += r.nextNiftyReturnPct;
      }
      if (ratio >= 1.0) {
        above1Total++;
        if (r.nextNiftyPoints !== null && r.nextNiftyPoints > 0) {
          above1Correct++;
        }
      }
    });

    const avgRatio = sumRatio / total;
    const winRateAbove1 = above1Total > 0 ? Math.round((above1Correct / above1Total) * 100) : 0;
    const avgReturnAbove1 = total > 0 ? Math.round((sumReturn / total) * 100) / 100 : 0;

    return { avgRatio, winRateAbove1, avgReturnAbove1, total };
  }, [lsHistoryRows]);

  const hedgingRows = useMemo(() => {
    const rows = backtestData?.rows || [];
    return rows;
  }, [backtestData]);

  const filteredHedgingRows = useMemo(() => {
    if (hedgingTableFilter === 'ALL') return hedgingRows;
    if (hedgingTableFilter === 'TRAPS_FILTERED') {
      return hedgingRows.filter((r) => r.filteredIntent?.includes('False Bullish Trap') || r.filteredIntent?.includes('Capped Upside'));
    }
    if (hedgingTableFilter === 'UNHEDGED_BULLISH') {
      return hedgingRows.filter((r) => r.filteredIntent?.includes('Unhedged Clean Bullish'));
    }
    if (hedgingTableFilter === 'UNHEDGED_BEARISH') {
      return hedgingRows.filter((r) => r.filteredIntent?.includes('Unhedged Clean Bearish'));
    }
    if (hedgingTableFilter === 'EXPIRY_NOISE') {
      return hedgingRows.filter((r) => r.isExpiryDay || r.filteredIntent?.includes('Expiry Rollover'));
    }
    return hedgingRows;
  }, [hedgingRows, hedgingTableFilter]);

  const hedgingStats = useMemo(() => {
    const total = hedgingRows.length;
    if (total === 0) return { rawWinRate: 0, filteredWinRate: 0, trapsFilteredCount: 0 };
    let rawWins = 0;
    let rawSignals = 0;
    let filteredWins = 0;
    let filteredSignals = 0;
    let trapsCount = 0;

    hedgingRows.forEach((r) => {
      if (r.verdict === 'BULLISH' || r.verdict === 'BEARISH') {
        rawSignals++;
        if (r.outcome === 'CORRECT') rawWins++;
      }
      if (r.filteredBias === 'STRONG_BULLISH' || r.filteredBias === 'STRONG_BEARISH' || r.filteredBias === 'REVERSAL_WATCH') {
        filteredSignals++;
        if (r.outcome === 'CORRECT') filteredWins++;
      }
      if (r.filteredIntent?.includes('Trap') || r.filteredIntent?.includes('Capped Upside') || r.filteredIntent?.includes('Noise')) {
        trapsCount++;
      }
    });

    const rawWinRate = rawSignals > 0 ? Math.round((rawWins / rawSignals) * 100) : 0;
    const filteredWinRate = filteredSignals > 0 ? Math.round((filteredWins / filteredSignals) * 100) : 0;

    return { rawWinRate, filteredWinRate, trapsFilteredCount: trapsCount };
  }, [hedgingRows]);

  const exportRowsCsv = (rowsToExport: FiiDiiBacktestRow[], filenamePrefix: string) => {
    if (!rowsToExport.length) return;
    const headers = [
      'Date',
      'FII_Cash_Cr',
      '3D_FII_Cash_Cr',
      '5D_FII_Cash_Cr',
      'DII_Cash_Cr',
      'Combined_Cash_Cr',
      'FII_Index_Futures_Cr',
      'FII_Stock_Futures_Cr',
      'FII_Index_Options_Cr',
      'FII_Long_Pct',
      'FII_Long_Short_Ratio',
      'FII_Idx_Fut_Long_Contracts',
      'FII_Idx_Fut_Short_Contracts',
      'FII_Net_Call_OI',
      'FII_Net_Put_OI',
      'FII_Net_Options_Bias',
      'Client_Net_Idx_Futures',
      'FII_vs_Client_Spread',
      'NIFTY_Close',
      'NIFTY_20_EMA',
      'Above_20_EMA',
      'India_VIX',
      'India_VIX_Chg_Pct',
      'SP500_Close',
      'SP500_Chg_Pct',
      'Verdict_Tomorrow',
      'Composite_Trend',
      'Composite_Score',
      'Next_Trading_Day',
      'Next_NIFTY_Close',
      'Next_Day_Points',
      'Next_Day_Return_Pct',
      'Actual_Direction',
      'Outcome',
    ].join(',');
    const lines = rowsToExport.map((r) =>
      [
        r.date,
        r.fiiCash,
        r.rolling3dFiiCash ?? '',
        r.rolling5dFiiCash ?? '',
        r.diiCash,
        r.combinedCash,
        r.fiiIndexFutures,
        r.fiiStockFutures ?? '',
        r.fiiIndexOptions ?? '',
        r.fiiLongRatioPct ?? '',
        r.fiiLongShortRatio ?? '',
        r.fiiIndexFutureLong ?? '',
        r.fiiIndexFutureShort ?? '',
        r.fiiNetCallOi ?? '',
        r.fiiNetPutOi ?? '',
        r.fiiNetOptionsBias ?? '',
        r.clientNetIndexFutures ?? '',
        r.fiiVsClientFuturesSpread ?? '',
        r.niftyClose ?? '',
        r.niftyEma20 ?? '',
        r.niftyAboveEma20 === null || r.niftyAboveEma20 === undefined ? '' : r.niftyAboveEma20 ? 'YES' : 'NO',
        r.indiaVix ?? '',
        r.indiaVixChangePct ?? '',
        r.sp500Close ?? '',
        r.sp500ChangePct ?? '',
        r.verdict,
        r.compositeTrend ?? '',
        r.compositeScore !== undefined && r.compositeMaxScore !== undefined
          ? `${r.compositeScore}/${r.compositeMaxScore}`
          : '',
        r.nextTradingDate ?? '',
        r.nextNiftyClose ?? '',
        r.nextNiftyPoints ?? '',
        r.nextNiftyReturnPct ?? '',
        r.actualDirection,
        r.outcome,
      ].join(',')
    );
    const blob = new Blob([[headers, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (!backtestData?.rows?.length) return;
    exportRowsCsv(filteredBacktestRows, `fii_dii_nifty_backtest_${lookbackDays}d`);
  };

  const handleSendChatQuery = async (overridePrompt?: string) => {
    const queryText = (overridePrompt !== undefined ? overridePrompt : chatInput).trim();
    if (!queryText || isSendingChat) return;

    const userMsg: FiiDiiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: queryText,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    if (overridePrompt === undefined) {
      setChatInput('');
    }
    setIsSendingChat(true);

    try {
      const res = await fetch('/api/fii-dii/chat-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: queryText,
          history: chatMessages.slice(-4).map((m) => ({ role: m.role, content: m.content })),
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
        }),
      });

      const data: FiiDiiChatResponse = await res.json();
      if (!res.ok || !data.success) {
        const errMsg: FiiDiiChatMessage = {
          id: `e_${Date.now()}`,
          role: 'error',
          content: data.error || 'Could not process your FII/DII query.',
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        };
        setChatMessages((prev) => [...prev, errMsg]);
        return;
      }

      const assistantMsg: FiiDiiChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: data.answerSummary || data.plan?.explanation || 'Query completed.',
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        result: data,
      };
      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      const errMsg: FiiDiiChatMessage = {
        id: `e_${Date.now()}`,
        role: 'error',
        content: err?.message || 'Network error communicating with FII/DII AI chat.',
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      };
      setChatMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsSendingChat(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'ai_chat' && chatMessages.length > 0) {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [chatMessages, activeSubTab]);

  const handleInspectDateFromChat = (dateStr: string) => {
    setActiveSubTab('predictor');
    handleLookupCalendarDate(dateStr);
  };

  const handleRunCollectiveAnalysis = async (override?: {
    mode?: 'date' | 'week' | 'range';
    targetDate?: string;
    fromDate?: string;
    toDate?: string;
  }) => {
    const nextMode = override?.mode ?? collectiveMode;
    const nextTarget = override?.targetDate ?? collectiveTargetDate;
    const nextFrom = override?.fromDate ?? collectiveFromDate;
    const nextTo = override?.toDate ?? collectiveToDate;

    setCollectiveMode(nextMode);
    if (override?.targetDate) setCollectiveTargetDate(override.targetDate);
    if (override?.fromDate) setCollectiveFromDate(override.fromDate);
    if (override?.toDate) setCollectiveToDate(override.toDate);

    setIsAnalyzingCollective(true);
    setCollectiveError(null);
    try {
      const res = await fetch('/api/fii-dii/collective-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: nextMode,
          targetDate: nextTarget,
          fromDate: nextFrom,
          toDate: nextTo,
          clientId: credentials.clientId,
          accessToken: credentials.accessToken,
        }),
      });
      const data: FiiDiiCollectiveAnalysisResponse = await res.json();
      if (data.gateStatus) {
        setGateStatus(data.gateStatus);
      }
      if (!res.ok || !data.success) {
        setCollectiveError(data.error || 'Could not analyze collective FII/DII trend.');
        return;
      }
      setCollectiveResult(data);
    } catch (err: any) {
      setCollectiveError(err?.message || 'Network error running collective FII/DII trend analysis.');
    } finally {
      setIsAnalyzingCollective(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'trend_analyzer' && !collectiveResult && !isAnalyzingCollective) {
      handleRunCollectiveAnalysis({ mode: 'week' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubTab]);

  const simEval = useMemo(() => {
    const fc = parseFloat(simFiiCash);
    const dc = parseFloat(simDiiCash);
    const ff = parseFloat(simFiiFut);
    if (!Number.isFinite(fc) || !Number.isFinite(dc) || !Number.isFinite(ff)) return null;
    return evaluateClientFormula(fc, dc, ff);
  }, [simFiiCash, simDiiCash, simFiiFut]);

  const canFetch = gateStatus ? gateStatus.canFetchLiveToday : true;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 space-y-6 pb-20">
      {/* Top Workstation Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2.5">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                FII / DII NIFTY Direction Predictor
              </h2>
              <span className="text-xs font-mono text-slate-500">
                {gateStatus ? `${gateStatus.istDate} · ${gateStatus.istTimeDisplay}` : 'Loading IST clock...'}
              </span>
            </div>
            <p className="text-xs text-slate-600 max-w-3xl leading-relaxed">
              Tomorrow NIFTY formula: <strong className="text-emerald-700">Bullish</strong> only when FII Cash, DII Cash, FII Index Futures, and Combined Cash Flow are all positive.{' '}
              <strong className="text-rose-700">Bearish</strong> only when all four are negative. Otherwise Neutral.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!credentials.isConfigured && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 transition-colors cursor-pointer"
              >
                <Key className="w-3.5 h-3.5" />
                <span>Configure Dhan HQ Token</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleFetchLatestAfter8Pm}
              disabled={isFetchingLatest || !canFetch}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-all shadow-xs ${
                canFetch
                  ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-60'
                  : 'bg-slate-100 text-slate-500 border border-slate-300 cursor-not-allowed'
              }`}
            >
              {isFetchingLatest ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : canFetch ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-600" />
              )}
              <span>
                {isFetchingLatest
                  ? 'Fetching Dhan HQ & FII/DII...'
                  : canFetch
                    ? 'Fetch Dhan HQ & FII/DII Data'
                    : `Locked Until 8:00 PM IST${gateStatus?.unlockCountdownText ? ` (${gateStatus.unlockCountdownText})` : ''}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab((t) => (t === 'ai_chat' ? 'predictor' : 'ai_chat'))}
              className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                activeSubTab === 'ai_chat'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{activeSubTab === 'ai_chat' ? 'Back to Predictor & Backtest' : 'AI Chat (180D Query)'}</span>
            </button>
          </div>
        </div>

        {/* Sub-Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveSubTab('predictor')}
            className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              activeSubTab === 'predictor'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Tomorrow Predictor, Calendar &amp; Backtest</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('trend_analyzer')}
            className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              activeSubTab === 'trend_analyzer'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Collective Trend Analyzer (Date / Week)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('ai_chat')}
            className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              activeSubTab === 'ai_chat'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Chat (180-Day Flow Search)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('long_short_history')}
            className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              activeSubTab === 'long_short_history'
                ? 'bg-purple-700 text-white border-purple-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>FII Long/Short Ratio History vs Tomorrow</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('hedging_filter')}
            className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              activeSubTab === 'hedging_filter'
                ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Hedging &amp; OI Filter</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('analysis')}
            className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              activeSubTab === 'analysis'
                ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Brain className="w-3.5 h-3.5" />
            <span>Analysis</span>
            {savedAnalysesList.length > 0 && (
              <span
                className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                  activeSubTab === 'analysis' ? 'bg-indigo-500 text-white' : 'bg-indigo-50 text-indigo-700'
                }`}
              >
                {savedAnalysesList.length}
              </span>
            )}
          </button>
        </div>

        {/* Calendar Lookup Bar + 8:00 PM IST Daily Release Gate Notice */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 flex items-center space-x-1.5">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span>Previous Days Calendar:</span>
            </span>

            <button
              type="button"
              onClick={() => shiftCalendarDay(-1)}
              disabled={isFetchingByDate}
              title="Previous Trading Day"
              className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <input
              type="date"
              value={selectedCalendarDate}
              max={gateStatus?.istDate || undefined}
              onChange={(e) => {
                const nextVal = e.target.value;
                setSelectedCalendarDate(nextVal);
                if (nextVal) {
                  handleLookupCalendarDate(nextVal);
                }
              }}
              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
            />

            <button
              type="button"
              onClick={() => shiftCalendarDay(1)}
              disabled={
                isFetchingByDate ||
                (Boolean(gateStatus?.istDate) && (latestPrediction?.date || selectedCalendarDate) >= (gateStatus?.istDate || ''))
              }
              title="Next Trading Day"
              className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => handleLookupCalendarDate(selectedCalendarDate)}
              disabled={isFetchingByDate || !selectedCalendarDate}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white cursor-pointer disabled:opacity-50"
            >
              {isFetchingByDate && <RefreshCw className="w-3 h-3 animate-spin" />}
              <span>{isFetchingByDate ? 'Loading...' : 'View Selected Date'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCalculator((v) => !v)}
            className="text-xs font-semibold text-slate-700 hover:text-slate-950 underline underline-offset-2 shrink-0 cursor-pointer text-left lg:text-right"
          >
            {showCalculator ? 'Hide Formula Tester' : 'Open Custom Formula Tester'}
          </button>
        </div>

        {gateStatus && (
          <div
            className={`flex items-center space-x-2 px-3.5 py-2.5 rounded-lg border text-xs ${
              gateStatus.canFetchLiveToday
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {gateStatus.canFetchLiveToday ? (
              <Clock className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            )}
            <span>
              <strong>8:00 PM IST Gate:</strong> {gateStatus.gateMessage}
            </span>
          </div>
        )}

        {/* Fetch Error / Auth Prompt */}
        {latestError && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
            <div className="flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{latestError}</span>
            </div>
            {isNeedsDhanAuth && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold shrink-0 cursor-pointer"
              >
                Open Dhan Settings
              </button>
            )}
          </div>
        )}

        {/* Optional Custom Formula Tester */}
        {showCalculator && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Custom Formula Tester (₹ Crores)
              </span>
              <span className="text-[11px] text-slate-500">
                Tests exact 4-condition Bullish / Bearish rule without altering live feeds
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  FII Cash Market (₹ Cr)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={simFiiCash}
                  onChange={(e) => setSimFiiCash(e.target.value)}
                  placeholder="e.g. 1450.25"
                  className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  DII Cash Market (₹ Cr)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={simDiiCash}
                  onChange={(e) => setSimDiiCash(e.target.value)}
                  placeholder="e.g. 920.50"
                  className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  FII Index Futures (₹ Cr)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={simFiiFut}
                  onChange={(e) => setSimFiiFut(e.target.value)}
                  placeholder="e.g. 640.10"
                  className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="bg-white border border-slate-200 rounded-md px-3 py-1.5">
                <div className="text-[10px] text-slate-500 uppercase font-semibold">Simulated Verdict</div>
                {simEval ? (
                  <div className="flex items-center justify-between text-xs font-mono font-bold mt-0.5">
                    <span
                      className={
                        simEval.verdict === 'BULLISH'
                          ? 'text-emerald-700'
                          : simEval.verdict === 'BEARISH'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }
                    >
                      {simEval.verdict}
                    </span>
                    <span className="text-slate-600">Net: {formatCrores(simEval.combinedCash)}</span>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 mt-0.5">Enter 3 values</div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {activeSubTab === 'ai_chat' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>FII / DII Historical AI Chat Query (Past 180 Days)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ask in plain English for any FII Cash, DII Cash, FII Index Futures, FII Stock Futures, FII Index Options, FII Long/Short Ratio, Combined Cash, or Tomorrow Verdict dates across historical sessions.
              </p>
            </div>
            {chatMessages.length > 0 && (
              <button
                type="button"
                onClick={() => setChatMessages([])}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Chat</span>
              </button>
            )}
          </div>

          {/* Starter Prompt Shortcuts */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Quick Query Examples (Click to Run)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {CHAT_STARTER_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  disabled={isSendingChat}
                  onClick={() => handleSendChatQuery(item.prompt)}
                  className="text-left p-3 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-blue-50/60 hover:border-blue-300 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <div className="text-xs font-bold text-slate-900">{item.title}</div>
                  <div className="text-[11px] text-slate-600 mt-0.5 line-clamp-1">&ldquo;{item.prompt}&rdquo;</div>
                </button>
              ))}
            </div>
          </div>

          {/* Conversation Messages & Matched Data Tables */}
          <div className="space-y-4">
            {chatMessages.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  Ask any question about institutional flows over the last 180 days
                </p>
                <p className="text-xs text-slate-500 max-w-2xl mx-auto">
                  Try queries like &ldquo;find dates where fii index futures is 1000 crores or more negative&rdquo; or &ldquo;tell me where FII CASH MARKET, DII CASH MARKET, FII INDEX FUTURES ALL ARE positive&rdquo;.
                </p>
              </div>
            ) : (
              chatMessages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-2xl bg-blue-600 text-white rounded-xl px-4 py-2.5 text-xs sm:text-sm shadow-xs">
                        <div className="font-medium">{msg.content}</div>
                        <div className="text-[10px] text-blue-100 mt-1 text-right">{msg.timestamp}</div>
                      </div>
                    </div>
                  );
                }

                if (msg.role === 'error') {
                  return (
                    <div
                      key={msg.id}
                      className="flex items-start space-x-2.5 bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-900"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="font-bold">Query Error</div>
                        <div>{msg.content}</div>
                      </div>
                    </div>
                  );
                }

                const resData = msg.result;
                const matchedRows = resData?.rows || [];

                return (
                  <div
                    key={msg.id}
                    className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="text-xs font-bold text-slate-900 flex items-center space-x-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                          <span>{resData?.plan?.explanation || 'AI Search Results'}</span>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">{msg.content}</p>
                        {resData?.plan?.conditions && resData.plan.conditions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] font-mono">
                            <span className="text-slate-500 font-sans font-semibold">
                              Filters ({resData.plan.logic}):
                            </span>
                            {resData.plan.conditions.map((c, idx) => (
                              <span
                                key={`${msg.id}_cond_${idx}`}
                                className="px-2 py-0.5 rounded-md bg-white border border-slate-300 text-slate-800"
                              >
                                {c.label || `${c.field} ${c.operator} ${c.value ?? c.textValue ?? ''}`}
                              </span>
                            ))}
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                              Window: {resData.plan.lookbackDays}D
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center space-x-2 shrink-0">
                        {matchedRows.length > 0 && (
                          <button
                            type="button"
                            onClick={() => exportRowsCsv(matchedRows, 'fii_dii_ai_query_matches')}
                            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>CSV ({matchedRows.length})</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {resData && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="bg-white border border-slate-200 rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">Matched Dates</div>
                          <div className="text-lg font-bold font-mono tabular-nums text-blue-700 mt-0.5">
                            {resData.matchedCount ?? matchedRows.length} / {resData.scannedSessions ?? 0}
                          </div>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">Date Range</div>
                          <div className="text-xs font-bold font-mono tabular-nums text-slate-800 mt-1.5">
                            {resData.fromDate || '—'} → {resData.toDate || '—'}
                          </div>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">
                            Avg Next-Day NIFTY
                          </div>
                          <div
                            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                              resData.avgNextDayReturnPct === null || resData.avgNextDayReturnPct === undefined
                                ? 'text-slate-400'
                                : resData.avgNextDayReturnPct >= 0
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                            }`}
                          >
                            {resData.avgNextDayReturnPct !== null && resData.avgNextDayReturnPct !== undefined
                              ? `${resData.avgNextDayReturnPct >= 0 ? '+' : ''}${resData.avgNextDayReturnPct}%`
                              : '—'}
                          </div>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">
                            Directional Win Rate
                          </div>
                          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                            {resData.matchingWinRatePct !== null && resData.matchingWinRatePct !== undefined
                              ? `${resData.matchingWinRatePct}%`
                              : '—'}
                          </div>
                        </div>
                      </div>
                    )}

                    {matchedRows.length > 0 && (
                      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="overflow-x-auto max-h-[420px]">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 text-slate-600 uppercase text-[11px]">
                              <tr>
                                <th className="py-2.5 px-3 font-semibold">Date</th>
                                <th className="py-2.5 px-3 font-semibold text-right">FII Cash</th>
                                <th className="py-2.5 px-3 font-semibold text-right">DII Cash</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Combined Cash</th>
                                <th className="py-2.5 px-3 font-semibold text-right">FII Idx Futures</th>
                                <th className="py-2.5 px-3 font-semibold text-right">FII Stk Futures</th>
                                <th className="py-2.5 px-3 font-semibold text-right">FII Idx Options</th>
                                <th className="py-2.5 px-3 font-semibold text-right">FII Long %</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Long ÷ Short</th>
                                <th className="py-2.5 px-3 font-semibold text-right">NIFTY Close</th>
                                <th className="py-2.5 px-3 font-semibold">Tomorrow Verdict</th>
                                <th className="py-2.5 px-3 font-semibold">Composite Trend</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Next-Day Move</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Outcome</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                              {matchedRows.map((row) => (
                                <tr
                                  key={`${msg.id}_${row.date}`}
                                  onClick={() => handleInspectDateFromChat(row.date)}
                                  title={`Click to inspect ${row.displayDate} in Predictor`}
                                  className="hover:bg-blue-50/60 transition-colors cursor-pointer"
                                >
                                  <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">
                                    <div className="flex items-center space-x-1.5">
                                      <Calendar className="w-3 h-3 text-slate-400" />
                                      <span>{row.displayDate}</span>
                                    </div>
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right whitespace-nowrap font-semibold ${
                                      row.fiiCash > 0 ? 'text-emerald-700' : row.fiiCash < 0 ? 'text-rose-700' : 'text-slate-600'
                                    }`}
                                  >
                                    {formatCrores(row.fiiCash)}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right whitespace-nowrap font-semibold ${
                                      row.diiCash > 0 ? 'text-emerald-700' : row.diiCash < 0 ? 'text-rose-700' : 'text-slate-600'
                                    }`}
                                  >
                                    {formatCrores(row.diiCash)}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right whitespace-nowrap font-bold ${
                                      row.combinedCash > 0
                                        ? 'text-emerald-700'
                                        : row.combinedCash < 0
                                          ? 'text-rose-700'
                                          : 'text-slate-600'
                                    }`}
                                  >
                                    {formatCrores(row.combinedCash)}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right whitespace-nowrap font-semibold ${
                                      row.fiiIndexFutures > 0
                                        ? 'text-emerald-700'
                                        : row.fiiIndexFutures < 0
                                          ? 'text-rose-700'
                                          : 'text-slate-600'
                                    }`}
                                  >
                                    {formatCrores(row.fiiIndexFutures)}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right whitespace-nowrap font-semibold ${
                                      row.fiiStockFutures === null || row.fiiStockFutures === undefined
                                        ? 'text-slate-400'
                                        : row.fiiStockFutures > 0
                                          ? 'text-emerald-700'
                                          : row.fiiStockFutures < 0
                                            ? 'text-rose-700'
                                            : 'text-slate-600'
                                    }`}
                                  >
                                    {row.fiiStockFutures !== null && row.fiiStockFutures !== undefined
                                      ? `${formatCrores(row.fiiStockFutures)} (${row.fiiStockFutures > 0 ? 'Pos' : row.fiiStockFutures < 0 ? 'Neg' : 'Flat'})`
                                      : '—'}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right whitespace-nowrap font-semibold ${
                                      row.fiiIndexOptions === null || row.fiiIndexOptions === undefined
                                        ? 'text-slate-400'
                                        : row.fiiIndexOptions > 0
                                          ? 'text-emerald-700'
                                          : row.fiiIndexOptions < 0
                                            ? 'text-rose-700'
                                            : 'text-slate-600'
                                    }`}
                                  >
                                    {row.fiiIndexOptions !== null && row.fiiIndexOptions !== undefined
                                      ? `${formatCrores(row.fiiIndexOptions)} (${row.fiiIndexOptions > 0 ? 'Pos' : row.fiiIndexOptions < 0 ? 'Neg' : 'Flat'})`
                                      : '—'}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right whitespace-nowrap font-semibold ${
                                      row.fiiLongRatioPct === null || row.fiiLongRatioPct === undefined
                                        ? 'text-slate-400'
                                        : row.fiiLongRatioPct >= 50
                                          ? 'text-emerald-700'
                                          : 'text-rose-700'
                                    }`}
                                    title={
                                      row.fiiIndexFutureLong !== null &&
                                      row.fiiIndexFutureLong !== undefined &&
                                      row.fiiIndexFutureShort !== null &&
                                      row.fiiIndexFutureShort !== undefined
                                        ? `Long: ${row.fiiIndexFutureLong.toLocaleString('en-IN')} · Short: ${row.fiiIndexFutureShort.toLocaleString('en-IN')} contracts`
                                        : undefined
                                    }
                                  >
                                    {row.fiiLongRatioPct !== null && row.fiiLongRatioPct !== undefined
                                      ? `${row.fiiLongRatioPct.toFixed(2)}%`
                                      : '—'}
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right whitespace-nowrap font-bold ${
                                      row.fiiLongShortRatio === null || row.fiiLongShortRatio === undefined
                                        ? 'text-slate-400'
                                        : row.fiiLongShortRatio >= 1
                                          ? 'text-emerald-700'
                                          : 'text-rose-700'
                                    }`}
                                    title={
                                      row.fiiIndexFutureLong !== null &&
                                      row.fiiIndexFutureLong !== undefined &&
                                      row.fiiIndexFutureShort !== null &&
                                      row.fiiIndexFutureShort !== undefined &&
                                      row.fiiLongShortRatio !== null &&
                                      row.fiiLongShortRatio !== undefined
                                        ? `${row.fiiIndexFutureLong.toLocaleString('en-IN')} ÷ ${row.fiiIndexFutureShort.toLocaleString('en-IN')} = ${row.fiiLongShortRatio.toFixed(2)}`
                                        : undefined
                                    }
                                  >
                                    {row.fiiLongShortRatio !== null && row.fiiLongShortRatio !== undefined
                                      ? row.fiiLongShortRatio.toFixed(2)
                                      : '—'}
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap text-slate-800">
                                    {formatPrice(row.niftyClose)}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap font-sans">
                                    <span
                                      className={`inline-flex items-center space-x-1 font-bold text-xs ${
                                        row.verdict === 'BULLISH'
                                          ? 'text-emerald-700'
                                          : row.verdict === 'BEARISH'
                                            ? 'text-rose-700'
                                            : 'text-amber-700'
                                      }`}
                                    >
                                      {row.verdict === 'BULLISH' ? (
                                        <ArrowUpRight className="w-3.5 h-3.5" />
                                      ) : row.verdict === 'BEARISH' ? (
                                        <ArrowDownRight className="w-3.5 h-3.5" />
                                      ) : (
                                        <Minus className="w-3.5 h-3.5" />
                                      )}
                                      <span>{row.verdict}</span>
                                    </span>
                                  </td>
                                  <td
                                    className="py-2 px-3 whitespace-nowrap font-sans"
                                    title={row.compositeReason || undefined}
                                  >
                                    {row.compositeTrend ? (
                                      <span
                                        className={`inline-flex items-center space-x-1 font-bold text-xs ${
                                          row.compositeTrend.includes('BULLISH')
                                            ? 'text-emerald-700'
                                            : row.compositeTrend.includes('BEARISH')
                                              ? 'text-rose-700'
                                              : 'text-slate-600'
                                        }`}
                                      >
                                        {row.compositeTrend.includes('BULLISH') ? (
                                          <ArrowUpRight className="w-3.5 h-3.5" />
                                        ) : row.compositeTrend.includes('BEARISH') ? (
                                          <ArrowDownRight className="w-3.5 h-3.5" />
                                        ) : (
                                          <Minus className="w-3.5 h-3.5" />
                                        )}
                                        <span>{row.compositeTrend}</span>
                                        {row.compositeScore !== undefined && row.compositeMaxScore !== undefined && (
                                          <span className="font-mono text-[11px] opacity-80">
                                            ({row.compositeScore >= 0 ? '+' : ''}
                                            {row.compositeScore}/{row.compositeMaxScore})
                                          </span>
                                        )}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap">
                                    {row.nextNiftyPoints !== null && row.nextNiftyReturnPct !== null ? (
                                      <span
                                        className={
                                          row.nextNiftyPoints > 0
                                            ? 'text-emerald-700 font-semibold'
                                            : row.nextNiftyPoints < 0
                                              ? 'text-rose-700 font-semibold'
                                              : 'text-slate-600'
                                        }
                                      >
                                        {row.nextNiftyPoints >= 0 ? '+' : ''}
                                        {row.nextNiftyPoints} pts ({row.nextNiftyReturnPct >= 0 ? '+' : ''}
                                        {row.nextNiftyReturnPct}%)
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">Pending</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap font-sans">
                                    {row.outcome === 'CORRECT' ? (
                                      <span className="text-emerald-700 font-bold">CORRECT</span>
                                    ) : row.outcome === 'WRONG' ? (
                                      <span className="text-rose-700 font-bold">WRONG</span>
                                    ) : row.outcome === 'NEUTRAL' ? (
                                      <span className="text-slate-500 font-medium">NEUTRAL</span>
                                    ) : (
                                      <span className="text-blue-700 font-semibold">PENDING</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {isSendingChat && (
              <div className="flex items-center space-x-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                <span>Scanning up to 180 days of institutional FII/DII &amp; Index Futures data...</span>
              </div>
            )}
            <div ref={chatBottomRef} />
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChatQuery();
            }}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-slate-200"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={isSendingChat}
              placeholder="Ask e.g. 'find dates where fii index futures is 1000 crores or more negative in the past 180 days'"
              className="flex-1 bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={isSendingChat || !chatInput.trim()}
              className="flex items-center justify-center space-x-2 px-5 py-2.5 rounded-lg text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50 shrink-0"
            >
              {isSendingChat ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{isSendingChat ? 'Searching...' : 'Search 180D Data'}</span>
            </button>
          </form>
        </div>
      )}

      {activeSubTab === 'trend_analyzer' && (
        <div className="space-y-6">
          {/* Search & Period Selector Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                  <BarChart3 className="w-4 h-4 text-emerald-700" />
                  <span>Collective Date &amp; Week FII/DII Trend Analyzer</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Search any specific date, week, or custom range to evaluate cumulative FII Cash, 3D &amp; 5D FII Momentum, NIFTY 20-EMA alignment, Index Futures, Combined Cash, and FII Long ÷ Short trajectory alongside VIX, S&amp;P 500, and Options OI confluences.
                </p>
              </div>
              {collectiveResult?.rows && collectiveResult.rows.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportRowsCsv(collectiveResult.rows || [], 'fii_dii_collective_trend')}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 cursor-pointer shrink-0 self-start"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV ({collectiveResult.rows.length})</span>
                </button>
              )}
            </div>

            {/* Mode Switcher + Quick Week Presets */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'date', label: 'Single Date (+3D Context)' },
                    { id: 'week', label: '1 Week (7D)' },
                    { id: 'range', label: 'Custom Date Range' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'week') {
                        const endIso = gateStatus?.istDate || new Date().toISOString().split('T')[0];
                        const dt = new Date(`${endIso}T00:00:00Z`);
                        dt.setUTCDate(dt.getUTCDate() - 6);
                        const startIso = dt.toISOString().split('T')[0];
                        handleRunCollectiveAnalysis({ mode: 'week', fromDate: startIso, toDate: endIso });
                      } else if (item.id === 'date') {
                        handleRunCollectiveAnalysis({ mode: 'date', targetDate: collectiveTargetDate });
                      } else {
                        setCollectiveMode('range');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      collectiveMode === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Quick Rolling Range Shortcuts */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500 font-semibold mr-1">Quick Windows:</span>
                {[
                  { label: 'Last 7D', days: 6 },
                  { label: 'Last 14D', days: 13 },
                  { label: 'Last 30D', days: 29 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isAnalyzingCollective}
                    onClick={() => {
                      const endIso = gateStatus?.istDate || new Date().toISOString().split('T')[0];
                      const dt = new Date(`${endIso}T00:00:00Z`);
                      dt.setUTCDate(dt.getUTCDate() - preset.days);
                      const startIso = dt.toISOString().split('T')[0];
                      handleRunCollectiveAnalysis({
                        mode: preset.days === 6 ? 'week' : 'range',
                        fromDate: startIso,
                        toDate: endIso,
                      });
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Date / Range Inputs */}
            <div className="flex flex-wrap items-end gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              {collectiveMode === 'date' ? (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Select Target Date
                  </label>
                  <input
                    type="date"
                    value={collectiveTargetDate}
                    max={gateStatus?.istDate || undefined}
                    onChange={(e) => setCollectiveTargetDate(e.target.value)}
                    className="bg-white border border-slate-300 rounded-md px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      From Date
                    </label>
                    <input
                      type="date"
                      value={collectiveFromDate}
                      max={gateStatus?.istDate || undefined}
                      onChange={(e) => setCollectiveFromDate(e.target.value)}
                      className="bg-white border border-slate-300 rounded-md px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      To Date
                    </label>
                    <input
                      type="date"
                      value={collectiveToDate}
                      max={gateStatus?.istDate || undefined}
                      onChange={(e) => setCollectiveToDate(e.target.value)}
                      className="bg-white border border-slate-300 rounded-md px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </>
              )}

              <button
                type="button"
                disabled={isAnalyzingCollective}
                onClick={() => handleRunCollectiveAnalysis()}
                className="flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer disabled:opacity-60"
              >
                {isAnalyzingCollective ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BarChart3 className="w-3.5 h-3.5" />
                )}
                <span>{isAnalyzingCollective ? 'Analyzing Collective Data...' : 'Analyze Collective Trend'}</span>
              </button>
            </div>

            {collectiveError && (
              <div className="flex items-center space-x-2 px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{collectiveError}</span>
              </div>
            )}
          </div>

          {/* Collective Verdict & Analytics Output */}
          {collectiveResult?.success && collectiveResult.metrics && collectiveResult.collectiveVerdict && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
              {/* Primary Collective Verdict Banner */}
              <div
                className={`rounded-xl p-5 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  collectiveResult.collectiveVerdict.includes('BULLISH')
                    ? 'bg-emerald-50 border-emerald-300'
                    : collectiveResult.collectiveVerdict.includes('BEARISH')
                      ? 'bg-rose-50 border-rose-300'
                      : 'bg-amber-50/80 border-amber-300'
                }`}
              >
                <div className="flex items-start space-x-3.5">
                  <div
                    className={`p-2.5 rounded-lg border shrink-0 ${
                      collectiveResult.collectiveVerdict.includes('BULLISH')
                        ? 'bg-emerald-600 border-emerald-700 text-white'
                        : collectiveResult.collectiveVerdict.includes('BEARISH')
                          ? 'bg-rose-600 border-rose-700 text-white'
                          : 'bg-amber-600 border-amber-700 text-white'
                    }`}
                  >
                    {collectiveResult.collectiveVerdict.includes('BULLISH') ? (
                      <TrendingUp className="w-6 h-6" />
                    ) : collectiveResult.collectiveVerdict.includes('BEARISH') ? (
                      <TrendingDown className="w-6 h-6" />
                    ) : (
                      <Minus className="w-6 h-6" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Collective Institutional Verdict · {collectiveResult.effectiveFromDate} →{' '}
                      {collectiveResult.effectiveToDate} ({collectiveResult.sessionCount} sessions)
                    </div>
                    <div
                      className={`text-2xl font-black tracking-tight flex flex-wrap items-baseline gap-2.5 ${
                        collectiveResult.collectiveVerdict.includes('BULLISH')
                          ? 'text-emerald-800'
                          : collectiveResult.collectiveVerdict.includes('BEARISH')
                            ? 'text-rose-800'
                            : 'text-amber-900'
                      }`}
                    >
                      <span>{collectiveResult.collectiveVerdict}</span>
                      <span className="text-base font-mono font-bold opacity-85">
                        (Score {(collectiveResult.collectiveScore ?? 0) >= 0 ? '+' : ''}
                        {collectiveResult.collectiveScore}/{collectiveResult.collectiveMaxScore})
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed max-w-3xl">
                      {collectiveResult.collectiveSummary}
                    </p>
                  </div>
                </div>

                {/* Period NIFTY Price Summary Box */}
                <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 shrink-0 min-w-[220px]">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase">
                    NIFTY Over Window
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatPrice(collectiveResult.metrics.endNiftyClose)}
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums mt-1">
                    {collectiveResult.metrics.periodNiftyPoints !== null &&
                    collectiveResult.metrics.periodNiftyReturnPct !== null ? (
                      <span
                        className={
                          collectiveResult.metrics.periodNiftyPoints >= 0
                            ? 'text-emerald-700 font-semibold'
                            : 'text-rose-700 font-semibold'
                        }
                      >
                        {collectiveResult.metrics.periodNiftyPoints >= 0 ? '+' : ''}
                        {collectiveResult.metrics.periodNiftyPoints} pts (
                        {collectiveResult.metrics.periodNiftyReturnPct >= 0 ? '+' : ''}
                        {collectiveResult.metrics.periodNiftyReturnPct}%)
                      </span>
                    ) : (
                      <span className="text-slate-400">EOD Close</span>
                    )}
                    {collectiveResult.metrics.compositeWinRatePct !== null && (
                      <span className="text-slate-600 font-semibold">
                        Hit: {collectiveResult.metrics.compositeWinRatePct}%
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Collective KPI Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Cumulative FII Cash
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums ${
                      collectiveResult.metrics.totalFiiCash >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatCrores(collectiveResult.metrics.totalFiiCash)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {collectiveResult.metrics.fiiCashPositiveDays} Pos ·{' '}
                    {collectiveResult.metrics.fiiCashNegativeDays} Neg · Avg{' '}
                    {formatCrores(collectiveResult.metrics.avgFiiCashPerDay)}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    DII Cash &amp; Combined Net
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums ${
                      collectiveResult.metrics.totalCombinedCash >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatCrores(collectiveResult.metrics.totalCombinedCash)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    DII Total: {formatCrores(collectiveResult.metrics.totalDiiCash)}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Cumulative FII Index Futures
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums ${
                      collectiveResult.metrics.totalFiiIndexFutures >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatCrores(collectiveResult.metrics.totalFiiIndexFutures)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Stk Fut: {formatCrores(collectiveResult.metrics.totalFiiStockFutures)}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    FII Long ÷ Short Shift
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums flex items-baseline justify-between ${
                      (collectiveResult.metrics.deltaLongShortRatio ?? 0) >= 0 ||
                      (collectiveResult.metrics.endLongShortRatio ?? 0) >= 1
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    <span>
                      {collectiveResult.metrics.endLongShortRatio !== null
                        ? collectiveResult.metrics.endLongShortRatio.toFixed(2)
                        : '—'}
                    </span>
                    {collectiveResult.metrics.deltaLongShortRatio !== null && (
                      <span className="text-xs font-semibold">
                        ({collectiveResult.metrics.deltaLongShortRatio >= 0 ? '+' : ''}
                        {collectiveResult.metrics.deltaLongShortRatio.toFixed(2)} Δ)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {collectiveResult.metrics.startLongShortRatio !== null &&
                    collectiveResult.metrics.endLongShortRatio !== null
                      ? `${collectiveResult.metrics.startLongShortRatio.toFixed(2)} → ${collectiveResult.metrics.endLongShortRatio.toFixed(2)} · `
                      : ''}
                    {collectiveResult.metrics.endLongRatioPct !== null
                      ? `${collectiveResult.metrics.endLongRatioPct.toFixed(2)}% Long`
                      : '—'}
                  </div>
                </div>
              </div>

              {/* Extended Confluence Strip: 5D Momentum, 20-EMA, VIX/S&P 500, Options & Client Spread */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    5-Day FII Cash Momentum
                  </div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums ${
                      collectiveResult.metrics.rolling5dFiiCashEnd === null
                        ? 'text-slate-400'
                        : collectiveResult.metrics.rolling5dFiiCashEnd >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {formatCrores(collectiveResult.metrics.rolling5dFiiCashEnd)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    3D Sum: {formatCrores(collectiveResult.metrics.rolling3dFiiCashEnd)}
                  </div>
                </div>

                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    NIFTY vs 20-Day EMA
                  </div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums ${
                      collectiveResult.metrics.endNiftyAboveEma20 === null
                        ? 'text-slate-400'
                        : collectiveResult.metrics.endNiftyAboveEma20
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {collectiveResult.metrics.endNiftyAboveEma20 === null
                      ? '—'
                      : collectiveResult.metrics.endNiftyAboveEma20
                        ? 'Above 20-EMA'
                        : 'Below 20-EMA'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    20-EMA: {formatPrice(collectiveResult.metrics.endNiftyEma20)} · Close:{' '}
                    {formatPrice(collectiveResult.metrics.endNiftyClose)}
                  </div>
                </div>

                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    India VIX &amp; S&amp;P 500 Cue
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900 flex items-baseline justify-between gap-2">
                    <span>
                      VIX{' '}
                      {collectiveResult.metrics.endIndiaVix !== null
                        ? collectiveResult.metrics.endIndiaVix.toFixed(2)
                        : '—'}
                    </span>
                    {collectiveResult.metrics.endIndiaVixChangePct !== null && (
                      <span
                        className={`text-xs font-semibold ${
                          collectiveResult.metrics.endIndiaVixChangePct <= 0
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {collectiveResult.metrics.endIndiaVixChangePct >= 0 ? '+' : ''}
                        {collectiveResult.metrics.endIndiaVixChangePct}%
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    S&amp;P 500:{' '}
                    {collectiveResult.metrics.endSp500Close !== null
                      ? `${formatPrice(collectiveResult.metrics.endSp500Close)} (${
                          collectiveResult.metrics.endSp500ChangePct !== null
                            ? `${collectiveResult.metrics.endSp500ChangePct >= 0 ? '+' : ''}${collectiveResult.metrics.endSp500ChangePct}%`
                            : '—'
                        })`
                      : '—'}
                  </div>
                </div>

                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    FII Net Options &amp; Client Spread
                  </div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums ${
                      collectiveResult.metrics.endFiiNetOptionsBias === null
                        ? 'text-slate-400'
                        : collectiveResult.metrics.endFiiNetOptionsBias >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    Opt Bias: {formatSignedContracts(collectiveResult.metrics.endFiiNetOptionsBias)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Retail Fut: {formatSignedContracts(collectiveResult.metrics.endClientNetIndexFutures)} · Spread:{' '}
                    {formatSignedContracts(collectiveResult.metrics.endFiiVsClientSpread)}
                  </div>
                </div>
              </div>

              {/* Signal Breakdown Cards */}
              {collectiveResult.signals && collectiveResult.signals.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Collective Formula Factor Breakdown
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {collectiveResult.signals.map((sig) => (
                      <div
                        key={sig.label}
                        className={`rounded-lg border p-3.5 space-y-1 ${
                          sig.impact === 'BULLISH'
                            ? 'bg-emerald-50/50 border-emerald-200'
                            : sig.impact === 'BEARISH'
                              ? 'bg-rose-50/50 border-rose-200'
                              : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-800">{sig.label}</span>
                          <span
                            className={`font-mono font-bold ${
                              sig.points > 0
                                ? 'text-emerald-700'
                                : sig.points < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {sig.points > 0 ? `+${sig.points}` : sig.points} pt
                          </span>
                        </div>
                        <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                          {sig.value}
                        </div>
                        <div className="text-[11px] text-slate-600 leading-snug">{sig.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Collective Sessions Table */}
              {collectiveResult.rows && collectiveResult.rows.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto max-h-[480px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 text-slate-600 uppercase text-[11px]">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Date</th>
                          <th className="py-2.5 px-3 font-semibold text-right">FII Cash</th>
                          <th className="py-2.5 px-3 font-semibold text-right">3D FII Sum</th>
                          <th className="py-2.5 px-3 font-semibold text-right">5D FII Sum</th>
                          <th className="py-2.5 px-3 font-semibold text-right">DII Cash</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Combined Cash</th>
                          <th className="py-2.5 px-3 font-semibold text-right">FII Idx Futures</th>
                          <th className="py-2.5 px-3 font-semibold text-right">FII Long %</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Long ÷ Short</th>
                          <th className="py-2.5 px-3 font-semibold text-right">FII Net Opt</th>
                          <th className="py-2.5 px-3 font-semibold text-right">NIFTY Close</th>
                          <th className="py-2.5 px-3 font-semibold text-right">vs 20-EMA</th>
                          <th className="py-2.5 px-3 font-semibold text-right">VIX</th>
                          <th className="py-2.5 px-3 font-semibold">Composite Trend</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Next-Day Move</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {collectiveResult.rows.map((row) => (
                          <tr
                            key={`col_${row.date}`}
                            onClick={() => handleInspectDateFromChat(row.date)}
                            title={`Click to inspect ${row.displayDate} in Predictor`}
                            className="hover:bg-blue-50/60 transition-colors cursor-pointer"
                          >
                            <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                              <div className="flex items-center space-x-1.5">
                                <Calendar className="w-3 h-3 text-slate-400" />
                                <span>{row.displayDate}</span>
                              </div>
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                                row.fiiCash > 0
                                  ? 'text-emerald-700'
                                  : row.fiiCash < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {formatCrores(row.fiiCash)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                                row.rolling3dFiiCash === null || row.rolling3dFiiCash === undefined
                                  ? 'text-slate-400'
                                  : row.rolling3dFiiCash > 0
                                    ? 'text-emerald-700'
                                    : row.rolling3dFiiCash < 0
                                      ? 'text-rose-700'
                                      : 'text-slate-600'
                              }`}
                            >
                              {formatCrores(row.rolling3dFiiCash)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                                row.rolling5dFiiCash === null || row.rolling5dFiiCash === undefined
                                  ? 'text-slate-400'
                                  : row.rolling5dFiiCash > 0
                                    ? 'text-emerald-700'
                                    : row.rolling5dFiiCash < 0
                                      ? 'text-rose-700'
                                      : 'text-slate-600'
                              }`}
                            >
                              {formatCrores(row.rolling5dFiiCash)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                                row.diiCash > 0
                                  ? 'text-emerald-700'
                                  : row.diiCash < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {formatCrores(row.diiCash)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-bold ${
                                row.combinedCash > 0
                                  ? 'text-emerald-700'
                                  : row.combinedCash < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {formatCrores(row.combinedCash)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                                row.fiiIndexFutures > 0
                                  ? 'text-emerald-700'
                                  : row.fiiIndexFutures < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {formatCrores(row.fiiIndexFutures)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                                row.fiiLongRatioPct === null || row.fiiLongRatioPct === undefined
                                  ? 'text-slate-400'
                                  : row.fiiLongRatioPct >= 50
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                              }`}
                            >
                              {row.fiiLongRatioPct !== null && row.fiiLongRatioPct !== undefined
                                ? `${row.fiiLongRatioPct.toFixed(2)}%`
                                : '—'}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-bold ${
                                row.fiiLongShortRatio === null || row.fiiLongShortRatio === undefined
                                  ? 'text-slate-400'
                                  : row.fiiLongShortRatio >= 1
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                              }`}
                            >
                              {row.fiiLongShortRatio !== null && row.fiiLongShortRatio !== undefined
                                ? row.fiiLongShortRatio.toFixed(2)
                                : '—'}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                                row.fiiNetOptionsBias === null || row.fiiNetOptionsBias === undefined
                                  ? 'text-slate-400'
                                  : row.fiiNetOptionsBias >= 0
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                              }`}
                              title={
                                row.fiiNetCallOi !== null && row.fiiNetPutOi !== null
                                  ? `Calls: ${formatSignedContracts(row.fiiNetCallOi)} · Puts: ${formatSignedContracts(row.fiiNetPutOi)}`
                                  : undefined
                              }
                            >
                              {formatSignedContracts(row.fiiNetOptionsBias)}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-800">
                              {formatPrice(row.niftyClose)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                                row.niftyAboveEma20 === null || row.niftyAboveEma20 === undefined
                                  ? 'text-slate-400'
                                  : row.niftyAboveEma20
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                              }`}
                              title={row.niftyEma20 ? `20-EMA: ${formatPrice(row.niftyEma20)}` : undefined}
                            >
                              {row.niftyAboveEma20 === null || row.niftyAboveEma20 === undefined
                                ? '—'
                                : row.niftyAboveEma20
                                  ? 'Above'
                                  : 'Below'}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-700">
                              {row.indiaVix !== null && row.indiaVix !== undefined
                                ? row.indiaVix.toFixed(2)
                                : '—'}
                            </td>
                            <td
                              className="py-2.5 px-3 whitespace-nowrap font-sans"
                              title={row.compositeReason || undefined}
                            >
                              {row.compositeTrend ? (
                                <span
                                  className={`inline-flex items-center space-x-1 font-bold text-xs ${
                                    row.compositeTrend.includes('BULLISH')
                                      ? 'text-emerald-700'
                                      : row.compositeTrend.includes('BEARISH')
                                        ? 'text-rose-700'
                                        : 'text-slate-600'
                                  }`}
                                >
                                  {row.compositeTrend.includes('BULLISH') ? (
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  ) : row.compositeTrend.includes('BEARISH') ? (
                                    <ArrowDownRight className="w-3.5 h-3.5" />
                                  ) : (
                                    <Minus className="w-3.5 h-3.5" />
                                  )}
                                  <span>{row.compositeTrend}</span>
                                  {row.compositeScore !== undefined && row.compositeMaxScore !== undefined && (
                                    <span className="font-mono text-[11px] opacity-80">
                                      ({row.compositeScore >= 0 ? '+' : ''}
                                      {row.compositeScore}/{row.compositeMaxScore})
                                    </span>
                                  )}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              {row.nextNiftyPoints !== null && row.nextNiftyReturnPct !== null ? (
                                <span
                                  className={
                                    row.nextNiftyPoints > 0
                                      ? 'text-emerald-700 font-semibold'
                                      : row.nextNiftyPoints < 0
                                        ? 'text-rose-700 font-semibold'
                                        : 'text-slate-600'
                                  }
                                >
                                  {row.nextNiftyPoints >= 0 ? '+' : ''}
                                  {row.nextNiftyPoints} pts ({row.nextNiftyReturnPct >= 0 ? '+' : ''}
                                  {row.nextNiftyReturnPct}%)
                                </span>
                              ) : (
                                <span className="text-slate-400">Pending</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'long_short_history' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <History className="w-4 h-4 text-purple-600" />
                <span>FII Index Futures Long/Short Ratio History vs Next-Day Market Direction</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Analyze historical FII Long ÷ Short ratios and Long percentages against the actual market direction and NIFTY return that occurred on the following trading day.
              </p>
            </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => exportRowsCsv(filteredLsRows, 'fii_long_short_ratio_history')}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV ({filteredLsRows.length})</span>
              </button>
            </div>
          </div>

          {/* Metric Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Sessions Analyzed</div>
              <div className="text-lg font-bold font-mono tabular-nums text-purple-700 mt-0.5">
                {lsStats.total} Sessions
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Average L/S Ratio</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {lsStats.avgRatio.toFixed(2)}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Win Rate when L/S ≥ 1.0</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                {lsStats.winRateAbove1}%
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Avg Next-Day Return</div>
              <div className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${lsStats.avgReturnAbove1 >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {lsStats.avgReturnAbove1 >= 0 ? '+' : ''}{lsStats.avgReturnAbove1}%
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-semibold text-slate-600 mr-1">Filter L/S Ratios:</span>
            {[
              { id: 'ALL', label: `All (${lsHistoryRows.length})` },
              { id: 'BULLISH', label: 'Bullish L/S (≥ 1.0)' },
              { id: 'BEARISH', label: 'Bearish L/S (< 1.0)' },
              { id: 'EXTREME_LONG', label: 'Extreme Long (≥ 1.2)' },
              { id: 'EXTREME_SHORT', label: 'Extreme Short (< 0.8)' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLsHistoryFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  lsHistoryFilter === f.id
                    ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Historical Table */}
          {filteredLsRows.length === 0 ? (
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">No sessions match the selected FII L/S ratio filter.</p>
              <p className="text-xs text-slate-500">Try switching to "All" or loading a longer backtest window (e.g. 90 or 180 days) using the backtest controls.</p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[520px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Long Contracts</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Short Contracts</th>
                      <th className="py-2.5 px-3 font-semibold text-right">L / S Ratio</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Long %</th>
                      <th className="py-2.5 px-3 font-semibold text-right">NIFTY Close</th>
                      <th className="py-2.5 px-3 font-semibold">Next Trading Day</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Next NIFTY Move</th>
                      <th className="py-2.5 px-3 font-semibold">Actual Direction</th>
                      <th className="py-2.5 px-3 font-semibold">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {filteredLsRows.map((row) => (
                      <tr
                        key={`ls_hist_${row.date}`}
                        onClick={() => handleInspectDateFromChat(row.date)}
                        title={`Click to inspect ${row.displayDate} in Predictor`}
                        className="hover:bg-purple-50/60 transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          <div className="flex items-center space-x-1.5">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{row.displayDate}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700">
                          {row.fiiIndexFutureLong !== null && row.fiiIndexFutureLong !== undefined ? row.fiiIndexFutureLong.toLocaleString('en-IN') : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700">
                          {row.fiiIndexFutureShort !== null && row.fiiIndexFutureShort !== undefined ? row.fiiIndexFutureShort.toLocaleString('en-IN') : '—'}
                        </td>
                        <td className={`py-2.5 px-3 text-right font-bold ${(row.fiiLongShortRatio || 0) >= 1.0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {row.fiiLongShortRatio !== null && row.fiiLongShortRatio !== undefined ? row.fiiLongShortRatio.toFixed(2) : '—'}
                        </td>
                        <td className={`py-2.5 px-3 text-right ${(row.fiiLongRatioPct || 0) >= 50 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {row.fiiLongRatioPct !== null && row.fiiLongRatioPct !== undefined ? `${row.fiiLongRatioPct.toFixed(2)}%` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-800">
                          {formatPrice(row.niftyClose)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {row.nextTradingDate ? row.nextTradingDate : 'Pending'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {row.nextNiftyPoints !== null && row.nextNiftyReturnPct !== null ? (
                            <span className={row.nextNiftyPoints >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                              {row.nextNiftyPoints >= 0 ? '+' : ''}{row.nextNiftyPoints} pts ({row.nextNiftyReturnPct >= 0 ? '+' : ''}{row.nextNiftyReturnPct}%)
                            </span>
                          ) : (
                            <span className="text-slate-400">Pending</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-sans font-semibold">
                          <span className={`px-2 py-0.5 rounded text-[10px] ${
                            row.actualDirection === 'UP' ? 'bg-emerald-100 text-emerald-800' : row.actualDirection === 'DOWN' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {row.actualDirection}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-sans font-bold">
                          <span className={`px-2 py-0.5 rounded text-[10px] ${
                            row.outcome === 'CORRECT' ? 'bg-emerald-100 text-emerald-800' : row.outcome === 'WRONG' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {row.outcome}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'hedging_filter' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                <span>Hedging &amp; OI Filter &bull; Institutional Trap Detector</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Detects when headline FII/DII cash buying or selling is neutralized by derivatives hedging, index put/call positioning, or expiry rollover noise.
              </p>
            </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => exportRowsCsv(filteredHedgingRows, 'fii_hedging_and_oi_filter')}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV ({filteredHedgingRows.length})</span>
              </button>
            </div>
          </div>

          {/* Top Summary Cards: Raw vs Filtered Win Rate & Traps Filtered */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Raw 4-Condition Win Rate</div>
              <div className="text-2xl font-black font-mono tabular-nums text-slate-800">
                {hedgingStats.rawWinRate}%
              </div>
              <p className="text-xs text-slate-500">Standard formula without derivatives hedging checks.</p>
            </div>

            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-1.5">
              <div className="text-[11px] font-bold uppercase text-amber-900">Hedging-Filtered Win Rate</div>
              <div className="text-2xl font-black font-mono tabular-nums text-emerald-700">
                {hedgingStats.filteredWinRate}%
              </div>
              <p className="text-xs text-amber-800">Accuracy after filtering false traps &amp; expiry noise.</p>
            </div>

            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-1.5">
              <div className="text-[11px] font-bold uppercase text-indigo-900">False Traps / Noise Filtered</div>
              <div className="text-2xl font-black font-mono tabular-nums text-indigo-700">
                {hedgingStats.trapsFilteredCount} Sessions
              </div>
              <p className="text-xs text-indigo-800">Hedged buying &amp; call writing traps successfully avoided.</p>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-semibold text-slate-600 mr-1">Filter Intent:</span>
            {[
              { id: 'ALL', label: `All Sessions (${hedgingRows.length})` },
              { id: 'TRAPS_FILTERED', label: 'False Traps / Capped Upside' },
              { id: 'UNHEDGED_BULLISH', label: 'Unhedged Clean Bullish' },
              { id: 'UNHEDGED_BEARISH', label: 'Unhedged Clean Bearish' },
              { id: 'EXPIRY_NOISE', label: 'Expiry Rollover / Noise' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setHedgingTableFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  hedgingTableFilter === f.id
                    ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Comparison Table */}
          {filteredHedgingRows.length === 0 ? (
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">No sessions match the selected hedging filter.</p>
              <p className="text-xs text-slate-500">Try switching to "All Sessions" or running a backtest with more days.</p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[560px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Raw Signal</th>
                      <th className="py-2.5 px-3 font-semibold">True Institutional Intent (Filtered)</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Cash</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Idx Fut</th>
                      <th className="py-2.5 px-3 font-semibold text-right">LS Ratio % ($\Delta$)</th>
                      <th className="py-2.5 px-3 font-semibold">Options Hedge Clue</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Next-Day Move</th>
                      <th className="py-2.5 px-3 font-semibold">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {filteredHedgingRows.map((row) => (
                      <tr
                        key={`hedging_row_${row.date}`}
                        onClick={() => handleInspectDateFromChat(row.date)}
                        title={`Click to inspect ${row.displayDate} in Predictor`}
                        className="hover:bg-amber-50/60 transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          <div className="flex items-center space-x-1.5">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{row.displayDate}</span>
                            {row.isExpiryDay && (
                              <span className="bg-purple-100 text-purple-800 text-[9px] font-bold px-1.5 py-0.2 rounded">
                                EXPIRY
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 font-sans font-semibold whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            row.verdict === 'BULLISH' ? 'bg-emerald-100 text-emerald-800' : row.verdict === 'BEARISH' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {row.verdict}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 font-sans font-bold">
                          <span className={`px-2 py-1 rounded text-[11px] inline-block ${
                            row.filteredIntent?.includes('Trap') || row.filteredIntent?.includes('Capped Upside')
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : row.filteredIntent?.includes('Clean Bullish')
                                ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                : row.filteredIntent?.includes('Clean Bearish')
                                  ? 'bg-rose-100 text-rose-900 border border-rose-300'
                                  : 'bg-slate-100 text-slate-800'
                          }`}>
                            {row.filteredIntent || 'Standard Setup'}
                          </span>
                        </td>

                        <td className={`py-2.5 px-3 text-right font-semibold ${row.fiiCash >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {formatCrores(row.fiiCash)}
                        </td>

                        <td className={`py-2.5 px-3 text-right font-semibold ${row.fiiIndexFutures >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {formatCrores(row.fiiIndexFutures)}
                        </td>

                        <td className="py-2.5 px-3 text-right">
                          <div>
                            <span className="font-bold text-slate-900">
                              {row.fiiLongRatioPct !== null && row.fiiLongRatioPct !== undefined ? `${row.fiiLongRatioPct.toFixed(1)}%` : '—'}
                            </span>
                            {row.deltaLongShortRatio !== null && row.deltaLongShortRatio !== undefined && (
                              <span className={`block text-[10px] ${row.deltaLongShortRatio >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                ({row.deltaLongShortRatio >= 0 ? '+' : ''}{row.deltaLongShortRatio.toFixed(2)} Δ)
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 font-sans text-slate-700 max-w-xs truncate" title={row.hedgeClueSummary || ''}>
                          {row.hedgeClueSummary || 'No major divergence'}
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {row.nextNiftyPoints !== null && row.nextNiftyReturnPct !== null ? (
                            <span className={row.nextNiftyPoints >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                              {row.nextNiftyPoints >= 0 ? '+' : ''}{row.nextNiftyPoints} pts ({row.nextNiftyReturnPct >= 0 ? '+' : ''}{row.nextNiftyReturnPct}%)
                            </span>
                          ) : (
                            <span className="text-slate-400">Pending</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-sans font-bold">
                          <span className={`px-2 py-0.5 rounded text-[10px] ${
                            row.outcome === 'CORRECT' ? 'bg-emerald-100 text-emerald-800' : row.outcome === 'WRONG' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {row.outcome}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'analysis' && (
        <div className="space-y-5">
          {/* Top Control Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                  <Brain className="w-4 h-4 text-indigo-700" />
                  <span>Super AI Institutional Analysis</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reads each session&apos;s FII/DII cash, futures, participant OI, VIX, and global cues to estimate bullish vs bearish odds and the first 60 minutes (09:15–10:15 AM IST) opening move.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {analysisDateOptions.length > 0 && (
                  <select
                    value={activeAnalysisDate}
                    onChange={(e) => {
                      const picked = e.target.value;
                      setSelectedAnalysisDate(picked);
                      setSuperAiError(null);
                      if (!superAiCache[picked]) {
                        const matchingDaily = latestPrediction?.date === picked ? latestPrediction : undefined;
                        void handleRunSuperAiAnalysis({ daily: matchingDaily, date: picked });
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    aria-label="Select session date for Super AI analysis"
                  >
                    {analysisDateOptions.map((opt) => (
                      <option key={opt.date} value={opt.date}>
                        {opt.displayDate} {superAiCache[opt.date] ? '• Analyzed' : ''}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  disabled={isRunningSuperAi}
                  onClick={() => {
                    const matchingDaily = latestPrediction?.date === activeAnalysisDate ? latestPrediction : undefined;
                    void handleRunSuperAiAnalysis({
                      daily: matchingDaily,
                      date: activeAnalysisDate || undefined,
                      force: true,
                    });
                  }}
                  className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    isRunningSuperAi
                      ? 'bg-indigo-100 text-indigo-500 border border-indigo-200 cursor-wait'
                      : 'bg-indigo-700 hover:bg-indigo-800 text-white shadow-xs'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRunningSuperAi ? 'animate-spin' : ''}`} />
                  <span>
                    {isRunningSuperAi
                      ? 'Analyzing with Super AI...'
                      : activeAnalysis
                        ? 'Re-analyze Session'
                        : 'Run Super AI Analysis'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!activeAnalysis}
                  onClick={() => {
                    if (!activeAnalysis) return;
                    const evalRow = analysisScorecard?.rows.find((r) => r.date === activeAnalysis.date) || null;
                    exportFiiDiiDayAnalysisPdf(activeAnalysis, evalRow);
                  }}
                  className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    activeAnalysis
                      ? 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900 cursor-pointer shadow-xs'
                      : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                  }`}
                  title={activeAnalysis ? `Export ${activeAnalysis.displayDate} analysis as PDF` : 'Run analysis first to export PDF'}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export PDF</span>
                </button>
              </div>
            </div>

            {savedAnalysesList.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">Saved Daily Analyses:</span>
                {savedAnalysesList.slice(0, 10).map((item) => {
                  const isActive = item.date === activeAnalysisDate;
                  const leansBull = item.bullishPct > item.bearishPct;
                  const leansBear = item.bearishPct > item.bullishPct;
                  return (
                    <div
                      key={item.date}
                      className={`inline-flex items-center rounded-md text-[11px] font-semibold border transition-colors tabular-nums overflow-hidden ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAnalysisDate(item.date);
                          setSuperAiError(null);
                        }}
                        className="px-2.5 py-1 cursor-pointer"
                      >
                        <span>{item.displayDate}</span>
                        <span
                          className={`ml-1.5 ${
                            isActive
                              ? leansBull
                                ? 'text-emerald-300'
                                : leansBear
                                  ? 'text-rose-300'
                                  : 'text-slate-300'
                              : leansBull
                                ? 'text-emerald-700'
                                : leansBear
                                  ? 'text-rose-700'
                                  : 'text-slate-500'
                          }`}
                        >
                          {item.bullishPct}%B / {item.bearishPct}%S
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const evalRow = analysisScorecard?.rows.find((r) => r.date === item.date) || null;
                          exportFiiDiiDayAnalysisPdf(item, evalRow);
                        }}
                        className={`px-1.5 py-1 border-l cursor-pointer transition-colors ${
                          isActive
                            ? 'border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800'
                            : 'border-slate-200 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50'
                        }`}
                        title={`Download PDF report for ${item.displayDate}`}
                        aria-label={`Download PDF report for ${item.displayDate}`}
                      >
                        <Download className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    autoAttemptedDatesRef.current.clear();
                    persistSuperAiCache({});
                  }}
                  className="ml-auto flex items-center space-x-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-rose-700 cursor-pointer"
                  title="Clear saved daily analyses"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear History</span>
                </button>
              </div>
            )}
          </div>

          {superAiError && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start space-x-2.5 text-rose-900 text-xs">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Super AI analysis could not run</p>
                <p className="text-rose-800">{superAiError}</p>
              </div>
            </div>
          )}

          {isRunningSuperAi && !activeAnalysis ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3 shadow-xs">
              <RefreshCw className="w-6 h-6 text-indigo-600 animate-spin mx-auto" />
              <p className="text-sm font-bold text-slate-900">
                Super AI is reading institutional positioning for {activeAnalysisDate || 'latest session'}...
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Weighing cash flows, index futures, participant OI, hedging traps, India VIX, and overnight global cues to forecast full-day odds and the opening 60 minutes.
              </p>
            </div>
          ) : !activeAnalysis ? (
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
              <Brain className="w-7 h-7 text-indigo-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800">No Super AI analysis selected yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Click &ldquo;Run Super AI Analysis&rdquo; above or fetch any trading day&apos;s data from the header or calendar. Super AI automatically evaluates each newly fetched day.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* 2-Column Hero: Overall Bullish/Bearish % + First 60 Minutes Forecast */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Left Card: Overall Next-Session Odds */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Next-Session Probability Split
                      </p>
                      <h4 className="text-sm font-bold text-slate-900 mt-0.5">
                        Post-{activeAnalysis.displayDate} Institutional Thesis
                      </h4>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                          activeAnalysis.overallStance.includes('BULLISH')
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : activeAnalysis.overallStance.includes('BEARISH')
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        {activeAnalysis.overallStance}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                        Confidence: {activeAnalysis.confidenceLevel}
                      </span>
                    </div>
                  </div>

                  {/* Big Bullish vs Bearish Percentages */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-emerald-50/80 border border-emerald-200 rounded-lg p-3.5">
                      <div className="flex items-center justify-between text-emerald-800 text-xs font-semibold">
                        <span>Bullish Probability</span>
                        <TrendingUp className="w-4 h-4" />
                      </div>
                      <p className="text-4xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
                        {activeAnalysis.bullishPct}%
                      </p>
                    </div>
                    <div className="bg-rose-50/80 border border-rose-200 rounded-lg p-3.5">
                      <div className="flex items-center justify-between text-rose-800 text-xs font-semibold">
                        <span>Bearish Probability</span>
                        <TrendingDown className="w-4 h-4" />
                      </div>
                      <p className="text-4xl font-extrabold font-mono tabular-nums text-rose-700 mt-1">
                        {activeAnalysis.bearishPct}%
                      </p>
                    </div>
                  </div>

                  {/* Dual Horizontal Bar */}
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-full rounded-full overflow-hidden flex bg-slate-100 border border-slate-200">
                      <div
                        className="bg-emerald-500 h-full transition-all duration-300"
                        style={{ width: `${activeAnalysis.bullishPct}%` }}
                      />
                      <div
                        className="bg-rose-500 h-full transition-all duration-300"
                        style={{ width: `${activeAnalysis.bearishPct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-600">
                      <span>Bulls {activeAnalysis.bullishPct}%</span>
                      <span>Bears {activeAnalysis.bearishPct}%</span>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    {activeAnalysis.executiveSummary}
                  </p>

                  {activeAnalysis.regimeBaseRate && (
                    <div className="bg-indigo-50/70 border border-indigo-200 rounded-lg p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-indigo-900">
                          180-Day Regime Base Rate ({activeAnalysis.regimeBaseRate.sampleSize} analogs)
                        </span>
                        <span className="font-mono font-bold tabular-nums text-indigo-800">
                          Base {activeAnalysis.regimeBaseRate.baseFullDayBullishPct}%B / {activeAnalysis.regimeBaseRate.baseFullDayBearishPct}%S
                          {activeAnalysis.baseRateDeltaFullDay !== null && activeAnalysis.baseRateDeltaFullDay !== undefined && (
                            <span className="ml-1.5 text-[10px] text-slate-600">
                              (AI adj {activeAnalysis.baseRateDeltaFullDay >= 0 ? '+' : ''}
                              {activeAnalysis.baseRateDeltaFullDay} pts)
                            </span>
                          )}
                        </span>
                      </div>
                      {activeAnalysis.adjustmentNotes && (
                        <p className="text-[11px] leading-relaxed text-slate-700">
                          {activeAnalysis.adjustmentNotes}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Card: First 60 Minutes (09:15 - 10:15 AM IST) Initial Move */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1">
                        <Clock className="w-3.5 h-3.5 text-indigo-600" />
                        <span>First 60 Minutes · 09:15–10:15 AM IST</span>
                      </p>
                      <h4 className="text-sm font-bold text-slate-900 mt-0.5">
                        Predicted Initial Opening Move
                      </h4>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-md text-xs font-extrabold border ${
                        activeAnalysis.first60MinMove === 'BULLISH'
                          ? 'bg-emerald-600 text-white border-emerald-700'
                          : activeAnalysis.first60MinMove === 'BEARISH'
                            ? 'bg-rose-600 text-white border-rose-700'
                            : 'bg-amber-100 text-amber-900 border-amber-300'
                      }`}
                    >
                      {activeAnalysis.first60MinMove === 'BULLISH'
                        ? 'INITIAL MOVE: BULLISH'
                        : activeAnalysis.first60MinMove === 'BEARISH'
                          ? 'INITIAL MOVE: BEARISH'
                          : 'VOLATILE / CHOPPY'}
                    </span>
                  </div>

                  <div
                    className={`rounded-lg p-4 border ${
                      activeAnalysis.first60MinMove === 'BULLISH'
                        ? 'bg-emerald-50 border-emerald-200'
                        : activeAnalysis.first60MinMove === 'BEARISH'
                          ? 'bg-rose-50 border-rose-200'
                          : 'bg-amber-50 border-amber-200'
                    }`}
                  >
                    <p
                      className={`text-sm font-bold ${
                        activeAnalysis.first60MinMove === 'BULLISH'
                          ? 'text-emerald-900'
                          : activeAnalysis.first60MinMove === 'BEARISH'
                            ? 'text-rose-900'
                            : 'text-amber-900'
                      }`}
                    >
                      {activeAnalysis.first60MinHeadline}
                    </p>
                    <div className="mt-3 space-y-1.5">
                      <div className="flex justify-between text-xs font-bold font-mono tabular-nums">
                        <span className="text-emerald-700">
                          Opening Bullish: {activeAnalysis.first60MinBullishPct}%
                        </span>
                        <span className="text-rose-700">
                          Opening Bearish: {activeAnalysis.first60MinBearishPct}%
                        </span>
                      </div>
                      <div className="h-3 w-full rounded-full overflow-hidden flex bg-white border border-slate-200">
                        <div
                          className="bg-emerald-500 h-full transition-all duration-300"
                          style={{ width: `${activeAnalysis.first60MinBullishPct}%` }}
                        />
                        <div
                          className="bg-rose-500 h-full transition-all duration-300"
                          style={{ width: `${activeAnalysis.first60MinBearishPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="bg-indigo-50/60 border border-indigo-200 rounded-lg p-3 space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-800">
                      Opening-Hour Playbook (09:15–10:15 AM IST)
                    </p>
                    <p className="text-xs leading-relaxed text-slate-800">
                      {activeAnalysis.first60MinPlaybook}
                    </p>
                  </div>

                  {activeAnalysis.regimeBaseRate && (
                    <div className="grid grid-cols-3 gap-2 text-[11px] pt-1">
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                        <p className="text-[10px] text-slate-500 font-semibold">60m Base Rate</p>
                        <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                          {activeAnalysis.regimeBaseRate.baseFirst60BullishPct !== null
                            ? `${activeAnalysis.regimeBaseRate.baseFirst60BullishPct}%B / ${activeAnalysis.regimeBaseRate.baseFirst60BearishPct}%S`
                            : 'N/A'}
                        </p>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                        <p className="text-[10px] text-slate-500 font-semibold">Avg Opening Gap</p>
                        <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                          {activeAnalysis.regimeBaseRate.avgGapPct !== null
                            ? `${activeAnalysis.regimeBaseRate.avgGapPct >= 0 ? '+' : ''}${activeAnalysis.regimeBaseRate.avgGapPct}%`
                            : '—'}
                        </p>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                        <p className="text-[10px] text-slate-500 font-semibold">Gap-Fade Rate</p>
                        <p className={`font-mono font-bold tabular-nums mt-0.5 ${(activeAnalysis.regimeBaseRate.gapFadeRatePct ?? 0) >= 55 ? 'text-amber-700' : 'text-slate-900'}`}>
                          {activeAnalysis.regimeBaseRate.gapFadeRatePct !== null
                            ? `${activeAnalysis.regimeBaseRate.gapFadeRatePct}%`
                            : '—'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Compact Context Snapshot Strip */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Session Data Snapshot Reviewed by Super AI
                  </h4>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeAnalysis.contextSnapshot.expiryLabel ? (
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                          activeAnalysis.contextSnapshot.isExpiryDay
                            ? 'bg-amber-100 text-amber-900 border-amber-200'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {activeAnalysis.contextSnapshot.expiryLabel}
                      </span>
                    ) : activeAnalysis.contextSnapshot.isExpiryDay ? (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                        Expiry Day
                      </span>
                    ) : null}
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold">
                      Hedging Intent: {activeAnalysis.contextSnapshot.filteredIntent}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold">
                      Formula: {activeAnalysis.contextSnapshot.rawVerdict}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[10px] text-slate-500 font-semibold">FII Cash</p>
                    <p className={`font-mono font-bold tabular-nums mt-0.5 ${activeAnalysis.contextSnapshot.fiiCash >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCrores(activeAnalysis.contextSnapshot.fiiCash)}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[10px] text-slate-500 font-semibold">DII Cash</p>
                    <p className={`font-mono font-bold tabular-nums mt-0.5 ${activeAnalysis.contextSnapshot.diiCash >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCrores(activeAnalysis.contextSnapshot.diiCash)}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[10px] text-slate-500 font-semibold">Combined Cash</p>
                    <p className={`font-mono font-bold tabular-nums mt-0.5 ${activeAnalysis.contextSnapshot.combinedCash >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCrores(activeAnalysis.contextSnapshot.combinedCash)}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[10px] text-slate-500 font-semibold">FII Idx Fut</p>
                    <p className={`font-mono font-bold tabular-nums mt-0.5 ${activeAnalysis.contextSnapshot.fiiIndexFutures >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCrores(activeAnalysis.contextSnapshot.fiiIndexFutures)}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[10px] text-slate-500 font-semibold">FII Stk Fut</p>
                    <p className={`font-mono font-bold tabular-nums mt-0.5 ${(activeAnalysis.contextSnapshot.fiiStockFutures ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCrores(activeAnalysis.contextSnapshot.fiiStockFutures)}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[10px] text-slate-500 font-semibold">FII L/S Ratio</p>
                    <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                      {activeAnalysis.contextSnapshot.fiiLongShortRatio !== null
                        ? activeAnalysis.contextSnapshot.fiiLongShortRatio.toFixed(2)
                        : '—'}
                      {activeAnalysis.contextSnapshot.deltaLongShortRatio !== null && (
                        <span
                          className={`ml-1 text-[10px] ${
                            activeAnalysis.contextSnapshot.deltaLongShortRatio >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          ({activeAnalysis.contextSnapshot.deltaLongShortRatio >= 0 ? '+' : ''}
                          {activeAnalysis.contextSnapshot.deltaLongShortRatio.toFixed(2)})
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[10px] text-slate-500 font-semibold">India VIX</p>
                    <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                      {activeAnalysis.contextSnapshot.indiaVix !== null
                        ? activeAnalysis.contextSnapshot.indiaVix.toFixed(2)
                        : '—'}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[10px] text-slate-500 font-semibold">NIFTY vs 20-EMA</p>
                    <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                      {activeAnalysis.contextSnapshot.niftyClose !== null
                        ? formatPrice(activeAnalysis.contextSnapshot.niftyClose)
                        : '—'}{' '}
                      {activeAnalysis.contextSnapshot.niftyAboveEma20 !== null && (
                        <span
                          className={`text-[10px] ${
                            activeAnalysis.contextSnapshot.niftyAboveEma20 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {activeAnalysis.contextSnapshot.niftyAboveEma20 ? '↑' : '↓'}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* Indian Market Pre-Open & Domestic News Catalysts */}
              {activeAnalysis.indianNewsSummary && (
                <div className="bg-white border border-indigo-200 rounded-xl p-4 shadow-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-800 flex items-center space-x-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        Indian Market Pre-Open &amp; Domestic News Catalysts
                        {activeAnalysis.indianNewsTargetDate ? ` (For ${activeAnalysis.indianNewsTargetDate} Open)` : ''}
                      </span>
                    </h4>
                    <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                      Factored into First 60m Move
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                    {activeAnalysis.indianNewsSummary}
                  </p>
                  {activeAnalysis.indianNewsSources && activeAnalysis.indianNewsSources.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                      <span className="text-[10px] font-semibold text-slate-500 mr-1">Sources:</span>
                      {activeAnalysis.indianNewsSources.map((src, idx) => (
                        <a
                          key={idx}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded transition-colors max-w-[220px] truncate"
                          title={src.title || src.url}
                        >
                          {src.title || src.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 3-Column Drivers & Risks */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white border border-emerald-200 rounded-xl p-4 shadow-xs space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center space-x-1.5">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Bullish Drivers</span>
                  </h4>
                  <ul className="space-y-2">
                    {activeAnalysis.bullishDrivers.length > 0 ? (
                      activeAnalysis.bullishDrivers.map((item, idx) => (
                        <li key={idx} className="text-xs text-slate-700 flex items-start space-x-2 leading-relaxed">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-xs text-slate-400">No strong bullish drivers flagged.</li>
                    )}
                  </ul>
                </div>

                <div className="bg-white border border-rose-200 rounded-xl p-4 shadow-xs space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800 flex items-center space-x-1.5">
                    <TrendingDown className="w-3.5 h-3.5" />
                    <span>Bearish Drivers</span>
                  </h4>
                  <ul className="space-y-2">
                    {activeAnalysis.bearishDrivers.length > 0 ? (
                      activeAnalysis.bearishDrivers.map((item, idx) => (
                        <li key={idx} className="text-xs text-slate-700 flex items-start space-x-2 leading-relaxed">
                          <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-xs text-slate-400">No strong bearish drivers flagged.</li>
                    )}
                  </ul>
                </div>

                <div className="bg-white border border-amber-200 rounded-xl p-4 shadow-xs space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800 flex items-center space-x-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Risks &amp; Traps to Watch</span>
                  </h4>
                  <ul className="space-y-2">
                    {activeAnalysis.riskWarnings.length > 0 ? (
                      activeAnalysis.riskWarnings.map((item, idx) => (
                        <li key={idx} className="text-xs text-slate-700 flex items-start space-x-2 leading-relaxed">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-xs text-slate-400">No major hedging traps detected.</li>
                    )}
                  </ul>
                </div>
              </div>

              {/* Tactical Execution Plan */}
              <div className="bg-slate-900 text-white rounded-xl p-5 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center space-x-1.5">
                    <Compass className="w-4 h-4" />
                    <span>Tactical Execution &amp; Confirmation Plan</span>
                  </h4>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {activeAnalysis.analystLabel} ·{' '}
                    {new Date(activeAnalysis.analyzedAt).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-200">
                  {activeAnalysis.keyLevelsAndPlan}
                </p>
              </div>

              {/* Overnight Macro Cues & Gross Participant OI */}
              {activeAnalysis.macroCues && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Overnight Macro Cues &amp; Gross FII / PRO Options OI
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <p className="text-[10px] text-slate-500 font-semibold">Nasdaq Fut</p>
                      <p className={`font-mono font-bold tabular-nums mt-0.5 ${(activeAnalysis.macroCues.nasdaqFutures?.changePct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {activeAnalysis.macroCues.nasdaqFutures?.changePct !== null && activeAnalysis.macroCues.nasdaqFutures?.changePct !== undefined
                          ? `${activeAnalysis.macroCues.nasdaqFutures.changePct >= 0 ? '+' : ''}${activeAnalysis.macroCues.nasdaqFutures.changePct}%`
                          : '—'}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <p className="text-[10px] text-slate-500 font-semibold">S&amp;P 500</p>
                      <p className={`font-mono font-bold tabular-nums mt-0.5 ${(activeAnalysis.macroCues.sp500?.changePct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {activeAnalysis.macroCues.sp500?.changePct !== null && activeAnalysis.macroCues.sp500?.changePct !== undefined
                          ? `${activeAnalysis.macroCues.sp500.changePct >= 0 ? '+' : ''}${activeAnalysis.macroCues.sp500.changePct}%`
                          : '—'}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <p className="text-[10px] text-slate-500 font-semibold">USD / INR</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                        {activeAnalysis.macroCues.usdInr?.close !== null && activeAnalysis.macroCues.usdInr?.close !== undefined
                          ? activeAnalysis.macroCues.usdInr.close.toFixed(2)
                          : '—'}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <p className="text-[10px] text-slate-500 font-semibold">DXY</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                        {activeAnalysis.macroCues.dxy?.close !== null && activeAnalysis.macroCues.dxy?.close !== undefined
                          ? activeAnalysis.macroCues.dxy.close.toFixed(2)
                          : '—'}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <p className="text-[10px] text-slate-500 font-semibold">Brent Crude</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                        {activeAnalysis.macroCues.brentCrude?.close !== null && activeAnalysis.macroCues.brentCrude?.close !== undefined
                          ? `$${activeAnalysis.macroCues.brentCrude.close.toFixed(1)}`
                          : '—'}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <p className="text-[10px] text-slate-500 font-semibold">US 10Y Yield</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                        {activeAnalysis.macroCues.us10yYield?.close !== null && activeAnalysis.macroCues.us10yYield?.close !== undefined
                          ? `${activeAnalysis.macroCues.us10yYield.close.toFixed(2)}%`
                          : '—'}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <p className="text-[10px] text-slate-500 font-semibold">FII Put L / Call S</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5 text-[11px]">
                        {activeAnalysis.contextSnapshot.fiiIndexPutLong !== null && activeAnalysis.contextSnapshot.fiiIndexPutLong !== undefined
                          ? `${Math.round(activeAnalysis.contextSnapshot.fiiIndexPutLong / 1000)}k`
                          : '—'}{' '}
                        /{' '}
                        {activeAnalysis.contextSnapshot.fiiIndexCallShort !== null && activeAnalysis.contextSnapshot.fiiIndexCallShort !== undefined
                          ? `${Math.round(activeAnalysis.contextSnapshot.fiiIndexCallShort / 1000)}k`
                          : '—'}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <p className="text-[10px] text-slate-500 font-semibold">PRO Call S / Put S</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 mt-0.5 text-[11px]">
                        {activeAnalysis.contextSnapshot.proIndexCallShort !== null && activeAnalysis.contextSnapshot.proIndexCallShort !== undefined
                          ? `${Math.round(activeAnalysis.contextSnapshot.proIndexCallShort / 1000)}k`
                          : '—'}{' '}
                        /{' '}
                        {activeAnalysis.contextSnapshot.proIndexPutShort !== null && activeAnalysis.contextSnapshot.proIndexPutShort !== undefined
                          ? `${Math.round(activeAnalysis.contextSnapshot.proIndexPutShort / 1000)}k`
                          : '—'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Closest 180-Day Historical Analogs */}
              {activeAnalysis.regimeBaseRate && activeAnalysis.regimeBaseRate.analogs.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Closest Historical Regime Analogs (180-Day Window)
                    </h4>
                    <span className="text-[10px] font-medium text-slate-500">
                      60m Source: {activeAnalysis.regimeBaseRate.first60DataSource}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 text-[10px] uppercase tracking-wider">
                          <th className="py-2 px-2 text-left">Session</th>
                          <th className="py-2 px-2 text-right">Match</th>
                          <th className="py-2 px-2 text-right">FII Cash</th>
                          <th className="py-2 px-2 text-right">FII Idx Fut</th>
                          <th className="py-2 px-2 text-right">L/S</th>
                          <th className="py-2 px-2 text-right">Open Gap</th>
                          <th className="py-2 px-2 text-right">First 60m</th>
                          <th className="py-2 px-2 text-right">Next Day</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {activeAnalysis.regimeBaseRate.analogs.map((a) => (
                          <tr key={a.date} className="hover:bg-slate-50">
                            <td className="py-2 px-2 font-sans font-medium text-slate-800">{a.displayDate}</td>
                            <td className="py-2 px-2 text-right text-indigo-700 font-bold">{a.similarityScore}%</td>
                            <td className={`py-2 px-2 text-right ${a.fiiCash >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {formatCrores(a.fiiCash)}
                            </td>
                            <td className={`py-2 px-2 text-right ${a.fiiIndexFutures >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {formatCrores(a.fiiIndexFutures)}
                            </td>
                            <td className="py-2 px-2 text-right text-slate-700">
                              {a.fiiLongShortRatio !== null ? a.fiiLongShortRatio.toFixed(2) : '—'}
                            </td>
                            <td className={`py-2 px-2 text-right ${(a.gapPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {a.gapPct !== null ? `${a.gapPct >= 0 ? '+' : ''}${a.gapPct}%` : '—'}
                            </td>
                            <td className={`py-2 px-2 text-right ${(a.first60ReturnPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {a.first60ReturnPct !== null ? `${a.first60ReturnPct >= 0 ? '+' : ''}${a.first60ReturnPct}%` : '—'}
                            </td>
                            <td className={`py-2 px-2 text-right font-bold ${(a.nextDayReturnPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {a.nextDayReturnPct !== null ? `${a.nextDayReturnPct >= 0 ? '+' : ''}${a.nextDayReturnPct}%` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live Prediction Accuracy Scorecard */}
          {savedAnalysesList.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Prediction Accuracy Scorecard (Live Calibration)
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Grades your saved Super AI forecasts against actual next-day NIFTY closes and actual 09:15–10:15 AM IST candles.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isEvaluatingScorecard}
                  onClick={() => void handleEvaluateScorecard()}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isEvaluatingScorecard ? 'animate-spin' : ''}`} />
                  <span>{isEvaluatingScorecard ? 'Grading...' : 'Refresh Scorecard'}</span>
                </button>
              </div>

              {analysisScorecard && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-500">Full-Day Hit Rate</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                        {analysisScorecard.fullDayHitRatePct !== null ? `${analysisScorecard.fullDayHitRatePct}%` : '—'}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {analysisScorecard.fullDayHits}W / {analysisScorecard.fullDayMisses}L ({analysisScorecard.fullDayGradedCount} graded)
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-500">First 60m Hit Rate</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums text-indigo-700 mt-0.5">
                        {analysisScorecard.first60HitRatePct !== null ? `${analysisScorecard.first60HitRatePct}%` : '—'}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {analysisScorecard.first60Hits}W / {analysisScorecard.first60Misses}L ({analysisScorecard.first60GradedCount} graded)
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-500">Full-Day Brier</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                        {analysisScorecard.avgFullDayBrier !== null ? analysisScorecard.avgFullDayBrier.toFixed(2) : '—'}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">Lower is better (&lt;0.25 beats coin)</p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-500">First 60m Brier</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                        {analysisScorecard.avgFirst60Brier !== null ? analysisScorecard.avgFirst60Brier.toFixed(2) : '—'}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">Lower is better (&lt;0.25 beats coin)</p>
                    </div>
                  </div>

                  {analysisScorecard.rows.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 text-[10px] uppercase tracking-wider">
                            <th className="py-2 px-2 text-left">Forecast Date</th>
                            <th className="py-2 px-2 text-right">Pred Day</th>
                            <th className="py-2 px-2 text-right">Actual Day</th>
                            <th className="py-2 px-2 text-center">Day Result</th>
                            <th className="py-2 px-2 text-right">Pred 60m</th>
                            <th className="py-2 px-2 text-right">Actual 60m</th>
                            <th className="py-2 px-2 text-center">60m Result</th>
                            <th className="py-2 px-2 text-center">PDF</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                          {analysisScorecard.rows.map((r) => (
                            <tr key={r.date} className="hover:bg-slate-50">
                              <td className="py-2 px-2 font-sans font-medium text-slate-800">{r.displayDate}</td>
                              <td className="py-2 px-2 text-right text-slate-700">{r.predictedBullishPct}%B</td>
                              <td className={`py-2 px-2 text-right font-semibold ${(r.actualNextDayReturnPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                {r.actualNextDayReturnPct !== null ? `${r.actualNextDayReturnPct >= 0 ? '+' : ''}${r.actualNextDayReturnPct}%` : 'Pending'}
                              </td>
                              <td className="py-2 px-2 text-center font-sans">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    r.fullDayOutcome === 'HIT'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : r.fullDayOutcome === 'MISS'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {r.fullDayOutcome}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-right text-slate-700">
                                {r.predictedFirst60BullishPct}%B
                              </td>
                              <td className={`py-2 px-2 text-right font-semibold ${(r.actualFirst60ReturnPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                {r.actualFirst60ReturnPct !== null ? `${r.actualFirst60ReturnPct >= 0 ? '+' : ''}${r.actualFirst60ReturnPct}%` : 'Pending'}
                              </td>
                              <td className="py-2 px-2 text-center font-sans">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    r.first60Outcome === 'HIT'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : r.first60Outcome === 'MISS'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {r.first60Outcome}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-center font-sans">
                                {superAiCache[r.date] ? (
                                  <button
                                    type="button"
                                    onClick={() => exportFiiDiiDayAnalysisPdf(superAiCache[r.date], r)}
                                    className="inline-flex items-center space-x-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 text-[10px] font-bold cursor-pointer"
                                    title={`Export PDF report for ${r.displayDate}`}
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>PDF</span>
                                  </button>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'predictor' && (
        <>
      {/* Section 1: Latest Live FII / DII & Dhan HQ Tomorrow Prediction */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
              <Activity className="w-4 h-4 text-blue-600" />
              <span>Tomorrow NIFTY Prediction (Post-8:00 PM IST Fetch)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Fetches live NIFTY Spot/EOD via Dhan HQ API paired with NSE FII Cash, DII Cash, FII Index Futures, FII Stock Futures, FII Index Options &amp; Participant OI Long/Short Ratio.
            </p>
          </div>
          {latestPrediction && (
            <div className="text-xs font-mono text-slate-600 tabular-nums">
              Session: <strong className="text-slate-900">{latestPrediction.displayDate}</strong> ·{' '}
              {latestPrediction.sources.niftySource}
            </div>
          )}
        </div>

        {!latestPrediction ? (
          <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              {canFetch
                ? 'Click "Fetch Dhan HQ & FII/DII Data" or pick any previous date from the calendar above.'
                : `Today's live fetch is locked until 8:00 PM IST (${gateStatus?.unlockCountdownText || 'waiting for 20:00 IST'}). Select any previous date from the calendar above or explore the backtest table below.`}
            </p>
            <p className="text-xs text-slate-500 max-w-xl mx-auto">
              After 8:00 PM IST daily, NSE publishes FII Cash, DII Cash, and FII Index Futures figures. You can also inspect any historical trading date from the calendar to view its institutional flows and next-day NIFTY outcome.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {latestPrediction.resolvedFromNonTradingDay && latestPrediction.requestedDate && (
              <div className="flex items-center space-x-2 px-3.5 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                <Calendar className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  Selected calendar date <strong>{latestPrediction.requestedDate}</strong> was a weekend or market holiday — showing nearest prior trading session (<strong>{latestPrediction.displayDate}</strong>).
                </span>
              </div>
            )}

            {/* Primary Verdict Banner */}
            <div
              className={`rounded-xl p-5 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                latestPrediction.verdict === 'BULLISH'
                  ? 'bg-emerald-50 border-emerald-300'
                  : latestPrediction.verdict === 'BEARISH'
                    ? 'bg-rose-50 border-rose-300'
                    : 'bg-amber-50/80 border-amber-300'
              }`}
            >
              <div className="flex items-start space-x-3.5">
                <div
                  className={`p-2.5 rounded-lg border shrink-0 ${
                    latestPrediction.verdict === 'BULLISH'
                      ? 'bg-emerald-600 border-emerald-700 text-white'
                      : latestPrediction.verdict === 'BEARISH'
                        ? 'bg-rose-600 border-rose-700 text-white'
                        : 'bg-amber-600 border-amber-700 text-white'
                  }`}
                >
                  {latestPrediction.verdict === 'BULLISH' ? (
                    <TrendingUp className="w-6 h-6" />
                  ) : latestPrediction.verdict === 'BEARISH' ? (
                    <TrendingDown className="w-6 h-6" />
                  ) : (
                    <Minus className="w-6 h-6" />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Prediction for Next Trading Session
                  </div>
                  <div
                    className={`text-2xl font-black tracking-tight ${
                      latestPrediction.verdict === 'BULLISH'
                        ? 'text-emerald-800'
                        : latestPrediction.verdict === 'BEARISH'
                          ? 'text-rose-800'
                          : 'text-amber-900'
                    }`}
                  >
                    {latestPrediction.verdictLabel}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed max-w-2xl">
                    {latestPrediction.verdictReason}
                  </p>
                  {latestPrediction.compositeTrend && (
                    <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-600">Composite Trend:</span>
                      <span
                        className={`font-bold ${
                          latestPrediction.compositeTrend.includes('BULLISH')
                            ? 'text-emerald-800'
                            : latestPrediction.compositeTrend.includes('BEARISH')
                              ? 'text-rose-800'
                              : 'text-slate-700'
                        }`}
                      >
                        {latestPrediction.compositeTrend} (
                        {(latestPrediction.compositeScore ?? 0) >= 0 ? '+' : ''}
                        {latestPrediction.compositeScore}/{latestPrediction.compositeMaxScore})
                      </span>
                      {latestPrediction.compositeReason && (
                        <span className="text-[11px] font-mono text-slate-600">
                          — {latestPrediction.compositeReason}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Dhan HQ NIFTY Level Box */}
              <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 shrink-0 min-w-[210px]">
                <div className="text-[11px] font-semibold text-slate-500 uppercase">
                  Dhan HQ NIFTY 50 ({latestPrediction.displayDate})
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {formatPrice(latestPrediction.niftyClose)}
                </div>
                <div className="flex items-center justify-between text-xs font-mono tabular-nums mt-1">
                  {latestPrediction.niftyChange !== null ? (
                    <span
                      className={
                        latestPrediction.niftyChange >= 0
                          ? 'text-emerald-700 font-semibold'
                          : 'text-rose-700 font-semibold'
                      }
                    >
                      {latestPrediction.niftyChange >= 0 ? '+' : ''}
                      {latestPrediction.niftyChange} ({latestPrediction.niftyChangePct}%)
                    </span>
                  ) : (
                    <span className="text-slate-400">EOD Close</span>
                  )}
                  {latestPrediction.indiaVix !== null && (
                    <span className="text-slate-500">VIX: {latestPrediction.indiaVix}</span>
                  )}
                </div>
              </div>
            </div>

            {latestPrediction.nextDayOutcome && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <div className="flex items-center space-x-2 text-slate-700">
                  <History className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>
                    <strong>Next Trading Day ({latestPrediction.nextDayOutcome.nextTradingDate}):</strong>{' '}
                    NIFTY closed at{' '}
                    <strong className="font-mono">{formatPrice(latestPrediction.nextDayOutcome.nextNiftyClose)}</strong>{' '}
                    (
                    <span
                      className={`font-mono font-bold ${
                        (latestPrediction.nextDayOutcome.nextNiftyPoints || 0) >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {(latestPrediction.nextDayOutcome.nextNiftyPoints || 0) >= 0 ? '+' : ''}
                      {latestPrediction.nextDayOutcome.nextNiftyPoints} pts /{' '}
                      {(latestPrediction.nextDayOutcome.nextNiftyReturnPct || 0) >= 0 ? '+' : ''}
                      {latestPrediction.nextDayOutcome.nextNiftyReturnPct}%
                    </span>
                    )
                  </span>
                </div>
                <div className="font-bold">
                  Verdict Result:{' '}
                  <span
                    className={
                      latestPrediction.nextDayOutcome.outcome === 'CORRECT'
                        ? 'text-emerald-700'
                        : latestPrediction.nextDayOutcome.outcome === 'WRONG'
                          ? 'text-rose-700'
                          : 'text-slate-600'
                    }
                  >
                    {latestPrediction.nextDayOutcome.outcome}
                  </span>
                </div>
              </div>
            )}

            {/* Key Institutional Figures (4 Verdict Inputs + FII Derivatives + Participant OI Long/Short Ratio) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* FII Cash Market */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">FII Cash Market</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.fiiCash > 0
                        ? 'text-emerald-700'
                        : latestPrediction.fiiCash < 0
                          ? 'text-rose-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {latestPrediction.fiiCash > 0 ? 'Positive' : latestPrediction.fiiCash < 0 ? 'Negative' : 'Flat'}
                  </span>
                </div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    latestPrediction.fiiCash >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatCrores(latestPrediction.fiiCash)}
                </div>
                {latestPrediction.fiiCashBuy !== null && latestPrediction.fiiCashSell !== null && (
                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                    Buy ₹{latestPrediction.fiiCashBuy?.toLocaleString('en-IN')} · Sell ₹
                    {latestPrediction.fiiCashSell?.toLocaleString('en-IN')}
                  </div>
                )}
              </div>

              {/* DII Cash Market */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">DII Cash Market</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.diiCash > 0
                        ? 'text-emerald-700'
                        : latestPrediction.diiCash < 0
                          ? 'text-rose-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {latestPrediction.diiCash > 0 ? 'Positive' : latestPrediction.diiCash < 0 ? 'Negative' : 'Flat'}
                  </span>
                </div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    latestPrediction.diiCash >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatCrores(latestPrediction.diiCash)}
                </div>
                {latestPrediction.diiCashBuy !== null && latestPrediction.diiCashSell !== null && (
                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                    Buy ₹{latestPrediction.diiCashBuy?.toLocaleString('en-IN')} · Sell ₹
                    {latestPrediction.diiCashSell?.toLocaleString('en-IN')}
                  </div>
                )}
              </div>

              {/* FII Index Futures */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">FII Index Futures</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.fiiIndexFutures > 0
                        ? 'text-emerald-700'
                        : latestPrediction.fiiIndexFutures < 0
                          ? 'text-rose-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {latestPrediction.fiiIndexFutures > 0
                      ? 'Positive'
                      : latestPrediction.fiiIndexFutures < 0
                        ? 'Negative'
                        : 'Flat'}
                  </span>
                </div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    latestPrediction.fiiIndexFutures >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatCrores(latestPrediction.fiiIndexFutures)}
                </div>
                {latestPrediction.fiiIndexFuturesBuy !== null &&
                  latestPrediction.fiiIndexFuturesSell !== null && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      Buy ₹{latestPrediction.fiiIndexFuturesBuy?.toLocaleString('en-IN')} · Sell ₹
                      {latestPrediction.fiiIndexFuturesSell?.toLocaleString('en-IN')}
                    </div>
                  )}
              </div>

              {/* FII Stock Futures */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">FII Stock Futures</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.fiiStockFutures === null || latestPrediction.fiiStockFutures === undefined
                        ? 'text-slate-400'
                        : latestPrediction.fiiStockFutures > 0
                          ? 'text-emerald-700'
                          : latestPrediction.fiiStockFutures < 0
                            ? 'text-rose-700'
                            : 'text-slate-600'
                    }`}
                  >
                    {latestPrediction.fiiStockFutures === null || latestPrediction.fiiStockFutures === undefined
                      ? 'N/A'
                      : latestPrediction.fiiStockFutures > 0
                        ? 'Positive'
                        : latestPrediction.fiiStockFutures < 0
                          ? 'Negative'
                          : 'Flat'}
                  </span>
                </div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    latestPrediction.fiiStockFutures === null || latestPrediction.fiiStockFutures === undefined
                      ? 'text-slate-400'
                      : latestPrediction.fiiStockFutures >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                  }`}
                >
                  {formatCrores(latestPrediction.fiiStockFutures)}
                </div>
                {latestPrediction.fiiStockFuturesBuy !== null &&
                  latestPrediction.fiiStockFuturesBuy !== undefined &&
                  latestPrediction.fiiStockFuturesSell !== null &&
                  latestPrediction.fiiStockFuturesSell !== undefined && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      Buy ₹{latestPrediction.fiiStockFuturesBuy.toLocaleString('en-IN')} · Sell ₹
                      {latestPrediction.fiiStockFuturesSell.toLocaleString('en-IN')}
                    </div>
                  )}
              </div>

              {/* FII Index Options */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">FII Index Options</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.fiiIndexOptions === null || latestPrediction.fiiIndexOptions === undefined
                        ? 'text-slate-400'
                        : latestPrediction.fiiIndexOptions > 0
                          ? 'text-emerald-700'
                          : latestPrediction.fiiIndexOptions < 0
                            ? 'text-rose-700'
                            : 'text-slate-600'
                    }`}
                  >
                    {latestPrediction.fiiIndexOptions === null || latestPrediction.fiiIndexOptions === undefined
                      ? 'N/A'
                      : latestPrediction.fiiIndexOptions > 0
                        ? 'Positive'
                        : latestPrediction.fiiIndexOptions < 0
                          ? 'Negative'
                          : 'Flat'}
                  </span>
                </div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    latestPrediction.fiiIndexOptions === null || latestPrediction.fiiIndexOptions === undefined
                      ? 'text-slate-400'
                      : latestPrediction.fiiIndexOptions >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                  }`}
                >
                  {formatCrores(latestPrediction.fiiIndexOptions)}
                </div>
                {latestPrediction.fiiIndexOptionsBuy !== null &&
                  latestPrediction.fiiIndexOptionsBuy !== undefined &&
                  latestPrediction.fiiIndexOptionsSell !== null &&
                  latestPrediction.fiiIndexOptionsSell !== undefined && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      Buy ₹{latestPrediction.fiiIndexOptionsBuy.toLocaleString('en-IN')} · Sell ₹
                      {latestPrediction.fiiIndexOptionsSell.toLocaleString('en-IN')}
                    </div>
                  )}
              </div>

              {/* FII Index Futures Long/Short Ratio (NSE Participant OI) */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">FII Long ÷ Short</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.fiiLongRatioPct === null || latestPrediction.fiiLongRatioPct === undefined
                        ? 'text-slate-400'
                        : latestPrediction.fiiLongRatioPct >= 50
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {latestPrediction.fiiLongRatioPct === null || latestPrediction.fiiLongRatioPct === undefined
                      ? 'N/A'
                      : latestPrediction.fiiLongRatioPct >= 50
                        ? 'Net Long'
                        : 'Net Short'}
                  </span>
                </div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums flex items-baseline justify-between gap-2 ${
                    latestPrediction.fiiLongShortRatio === null || latestPrediction.fiiLongShortRatio === undefined
                      ? 'text-slate-400'
                      : latestPrediction.fiiLongShortRatio >= 1
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                  }`}
                >
                  <span>
                    {latestPrediction.fiiLongShortRatio !== null && latestPrediction.fiiLongShortRatio !== undefined
                      ? latestPrediction.fiiLongShortRatio.toFixed(2)
                      : '—'}
                  </span>
                  {latestPrediction.fiiLongRatioPct !== null && latestPrediction.fiiLongRatioPct !== undefined && (
                    <span className="text-xs font-semibold text-slate-600">
                      ({latestPrediction.fiiLongRatioPct.toFixed(2)}% Long)
                    </span>
                  )}
                </div>
                {latestPrediction.fiiIndexFutureLong !== null &&
                  latestPrediction.fiiIndexFutureLong !== undefined &&
                  latestPrediction.fiiIndexFutureShort !== null &&
                  latestPrediction.fiiIndexFutureShort !== undefined && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      {latestPrediction.fiiIndexFutureLong.toLocaleString('en-IN')} L ÷{' '}
                      {latestPrediction.fiiIndexFutureShort.toLocaleString('en-IN')} S
                    </div>
                  )}
              </div>

              {/* Overall Combined Cash Flow */}
              <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">Combined Cash Flow</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.combinedCash > 0
                        ? 'text-emerald-700'
                        : latestPrediction.combinedCash < 0
                          ? 'text-rose-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {latestPrediction.combinedCash > 0
                      ? 'Positive'
                      : latestPrediction.combinedCash < 0
                        ? 'Negative'
                        : 'Flat'}
                  </span>
                </div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    latestPrediction.combinedCash >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatCrores(latestPrediction.combinedCash)}
                </div>
                <div className="text-[11px] font-mono text-slate-500">FII Cash + DII Cash Net</div>
              </div>
            </div>

            {/* Market & Options Confluence Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 5-Day & 3-Day FII Cash Momentum */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">5-Day FII Cash</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.rolling5dFiiCash === null ||
                      latestPrediction.rolling5dFiiCash === undefined
                        ? 'text-slate-400'
                        : latestPrediction.rolling5dFiiCash > 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {latestPrediction.rolling5dFiiCash === null ||
                    latestPrediction.rolling5dFiiCash === undefined
                      ? 'N/A'
                      : latestPrediction.rolling5dFiiCash >= 0
                        ? 'Positive'
                        : 'Negative'}
                  </span>
                </div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums ${
                    latestPrediction.rolling5dFiiCash === null ||
                    latestPrediction.rolling5dFiiCash === undefined
                      ? 'text-slate-400'
                      : latestPrediction.rolling5dFiiCash >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                  }`}
                >
                  {formatCrores(latestPrediction.rolling5dFiiCash)}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  3D FII Sum: {formatCrores(latestPrediction.rolling3dFiiCash)}
                </div>
              </div>

              {/* NIFTY vs 20-Day EMA */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">NIFTY vs 20-Day EMA</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.niftyAboveEma20 === null ||
                      latestPrediction.niftyAboveEma20 === undefined
                        ? 'text-slate-400'
                        : latestPrediction.niftyAboveEma20
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {latestPrediction.niftyAboveEma20 === null ||
                    latestPrediction.niftyAboveEma20 === undefined
                      ? 'N/A'
                      : latestPrediction.niftyAboveEma20
                        ? 'Above'
                        : 'Below'}
                  </span>
                </div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums ${
                    latestPrediction.niftyAboveEma20 === null ||
                    latestPrediction.niftyAboveEma20 === undefined
                      ? 'text-slate-400'
                      : latestPrediction.niftyAboveEma20
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                  }`}
                >
                  {formatPrice(latestPrediction.niftyEma20)}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Spot: {formatPrice(latestPrediction.niftyClose)}
                </div>
              </div>

              {/* India VIX & S&P 500 Overnight Cue */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">India VIX &amp; S&amp;P 500</span>
                  {latestPrediction.indiaVixChangePct !== null &&
                    latestPrediction.indiaVixChangePct !== undefined && (
                      <span
                        className={`font-mono font-bold ${
                          latestPrediction.indiaVixChangePct <= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {latestPrediction.indiaVixChangePct >= 0 ? '+' : ''}
                        {latestPrediction.indiaVixChangePct}% VIX
                      </span>
                    )}
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  VIX{' '}
                  {latestPrediction.indiaVix !== null && latestPrediction.indiaVix !== undefined
                    ? latestPrediction.indiaVix.toFixed(2)
                    : '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  S&amp;P 500:{' '}
                  {latestPrediction.sp500Close !== null && latestPrediction.sp500Close !== undefined
                    ? `${formatPrice(latestPrediction.sp500Close)} (${
                        latestPrediction.sp500ChangePct !== null &&
                        latestPrediction.sp500ChangePct !== undefined
                          ? `${latestPrediction.sp500ChangePct >= 0 ? '+' : ''}${latestPrediction.sp500ChangePct}%`
                          : '—'
                      })`
                    : '—'}
                </div>
              </div>

              {/* FII Net Index Options OI & Client Futures Divergence */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">FII Net Options OI</span>
                  <span
                    className={`font-bold ${
                      latestPrediction.fiiNetOptionsBias === null ||
                      latestPrediction.fiiNetOptionsBias === undefined
                        ? 'text-slate-400'
                        : latestPrediction.fiiNetOptionsBias >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {latestPrediction.fiiNetOptionsBias === null ||
                    latestPrediction.fiiNetOptionsBias === undefined
                      ? 'N/A'
                      : latestPrediction.fiiNetOptionsBias >= 0
                        ? 'Call Bias'
                        : 'Put Bias'}
                  </span>
                </div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums ${
                    latestPrediction.fiiNetOptionsBias === null ||
                    latestPrediction.fiiNetOptionsBias === undefined
                      ? 'text-slate-400'
                      : latestPrediction.fiiNetOptionsBias >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                  }`}
                >
                  {formatSignedContracts(latestPrediction.fiiNetOptionsBias)}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Retail Fut: {formatSignedContracts(latestPrediction.clientNetIndexFutures)} · Spread:{' '}
                  {formatSignedContracts(latestPrediction.fiiVsClientFuturesSpread)}
                </div>
              </div>
            </div>

            {/* 4/4 Formula Checklist */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>Bullish Checklist (All 4 Must Be Positive)</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {latestPrediction.formulaChecks.bullishPassedCount} / 4
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    {
                      label: 'FII Cash > 0',
                      ok: latestPrediction.formulaChecks.fiiCashPositive,
                    },
                    {
                      label: 'DII Cash > 0',
                      ok: latestPrediction.formulaChecks.diiCashPositive,
                    },
                    {
                      label: 'FII Index Fut > 0',
                      ok: latestPrediction.formulaChecks.fiiIndexFuturesPositive,
                    },
                    {
                      label: 'Combined Cash > 0',
                      ok: latestPrediction.formulaChecks.combinedCashPositive,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-md border ${
                        item.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      {item.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="font-medium">{item.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>Bearish Checklist (All 4 Must Be Negative)</span>
                  <span className="font-mono tabular-nums text-rose-700">
                    {latestPrediction.formulaChecks.bearishPassedCount} / 4
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    {
                      label: 'FII Cash < 0',
                      ok: latestPrediction.formulaChecks.fiiCashNegative,
                    },
                    {
                      label: 'DII Cash < 0',
                      ok: latestPrediction.formulaChecks.diiCashNegative,
                    },
                    {
                      label: 'FII Index Fut < 0',
                      ok: latestPrediction.formulaChecks.fiiIndexFuturesNegative,
                    },
                    {
                      label: 'Combined Cash < 0',
                      ok: latestPrediction.formulaChecks.combinedCashNegative,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-md border ${
                        item.ok
                          ? 'bg-rose-50 border-rose-200 text-rose-800'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      {item.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="font-medium">{item.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Historical Backtest (1 Week, 1 Month, 90 Days, 180 Days) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
              <History className="w-4 h-4 text-blue-600" />
              <span>Historical FII / DII &amp; Index Futures Backtest</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compares our 4-condition tomorrow verdict against actual next-day NIFTY direction over 1 Week, 1 Month, 90, and 180 days.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {LOOKBACK_PRESETS.map((preset) => (
              <button
                key={preset.days}
                type="button"
                disabled={isBacktesting}
                onClick={() => handleRunBacktest(preset.days)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer disabled:opacity-60 ${
                  lookbackDays === preset.days
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {preset.short}
              </button>
            ))}

            <button
              type="button"
              onClick={() => handleRunBacktest(lookbackDays)}
              disabled={isBacktesting}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBacktesting ? 'animate-spin' : ''}`} />
              <span>{isBacktesting ? 'Running...' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!backtestData?.rows?.length}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {backtestError && (
          <div className="flex items-center space-x-2 px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{backtestError}</span>
          </div>
        )}

        {backtestData?.summary && (
          <>
            {/* Backtest Summary KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Window Analyzed ({backtestData.summary.lookbackDays}D)
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {backtestData.summary.totalSessions} Sessions
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {backtestData.summary.fromDate} → {backtestData.summary.toDate}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Bullish Verdict Win Rate
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {backtestData.summary.bullishWinRatePct !== null
                    ? `${backtestData.summary.bullishWinRatePct}%`
                    : '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {backtestData.summary.bullishWins} / {backtestData.summary.bullishSignals} signals · Avg{' '}
                  {backtestData.summary.avgReturnOnBullishPct !== null
                    ? `${backtestData.summary.avgReturnOnBullishPct >= 0 ? '+' : ''}${backtestData.summary.avgReturnOnBullishPct}%`
                    : '—'}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Bearish Verdict Win Rate
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-1">
                  {backtestData.summary.bearishWinRatePct !== null
                    ? `${backtestData.summary.bearishWinRatePct}%`
                    : '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {backtestData.summary.bearishWins} / {backtestData.summary.bearishSignals} signals · Avg{' '}
                  {backtestData.summary.avgReturnOnBearishPct !== null
                    ? `${backtestData.summary.avgReturnOnBearishPct >= 0 ? '+' : ''}${backtestData.summary.avgReturnOnBearishPct}%`
                    : '—'}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Overall Directional Accuracy
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-blue-700 mt-1">
                  {backtestData.summary.overallWinRatePct !== null
                    ? `${backtestData.summary.overallWinRatePct}%`
                    : '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {backtestData.summary.totalDirectionalWins} / {backtestData.summary.totalDirectionalSignals} directional ·{' '}
                  {backtestData.summary.neutralDays} Neutral
                </div>
              </div>
            </div>

            {/* Filter & Source Strip */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 font-semibold mr-1">Filter Verdict:</span>
                {(['ALL', 'BULLISH', 'BEARISH', 'NEUTRAL'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setVerdictFilter(f)}
                    className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer transition-colors ${
                      verdictFilter === f
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f === 'ALL' ? `All (${backtestData.rows.length})` : f}
                  </button>
                ))}
              </div>
              <div className="flex items-center space-x-1.5 text-[11px] text-slate-500 font-mono">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>NIFTY Source: {backtestData.summary.niftySource}</span>
              </div>
            </div>

            {/* Row-by-Row Backtest Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Cash</th>
                      <th className="py-2.5 px-3 font-semibold text-right">5D FII Sum</th>
                      <th className="py-2.5 px-3 font-semibold text-right">DII Cash</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Combined Cash</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Idx Futures</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Stk Futures</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Idx Options</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Long %</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Long ÷ Short</th>
                      <th className="py-2.5 px-3 font-semibold text-right">FII Net Opt</th>
                      <th className="py-2.5 px-3 font-semibold text-right">NIFTY Close</th>
                      <th className="py-2.5 px-3 font-semibold text-right">vs 20-EMA</th>
                      <th className="py-2.5 px-3 font-semibold text-right">VIX</th>
                      <th className="py-2.5 px-3 font-semibold">Tomorrow Verdict</th>
                      <th className="py-2.5 px-3 font-semibold">Composite Trend</th>
                      <th className="py-2.5 px-3 font-semibold">Next Trading Day</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Next-Day NIFTY Move</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {filteredBacktestRows.length === 0 ? (
                      <tr>
                        <td colSpan={19} className="py-8 text-center text-slate-500 font-sans">
                          No sessions match the selected verdict filter in this {lookbackDays}-day window.
                        </td>
                      </tr>
                    ) : (
                      filteredBacktestRows.map((row) => (
                        <tr
                          key={row.date}
                          onClick={() => handleLookupCalendarDate(row.date)}
                          title={`Click to view ${row.displayDate} details in predictor`}
                          className={`hover:bg-blue-50/60 transition-colors cursor-pointer ${
                            latestPrediction?.date === row.date ? 'bg-blue-50/80' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                            <div className="flex items-center space-x-1.5">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              <span>{row.displayDate}</span>
                            </div>
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.fiiCash > 0 ? 'text-emerald-700' : row.fiiCash < 0 ? 'text-rose-700' : 'text-slate-600'
                            }`}
                          >
                            {formatCrores(row.fiiCash)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.rolling5dFiiCash === null || row.rolling5dFiiCash === undefined
                                ? 'text-slate-400'
                                : row.rolling5dFiiCash > 0
                                  ? 'text-emerald-700'
                                  : row.rolling5dFiiCash < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                            }`}
                          >
                            {formatCrores(row.rolling5dFiiCash)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.diiCash > 0 ? 'text-emerald-700' : row.diiCash < 0 ? 'text-rose-700' : 'text-slate-600'
                            }`}
                          >
                            {formatCrores(row.diiCash)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-bold ${
                              row.combinedCash > 0
                                ? 'text-emerald-700'
                                : row.combinedCash < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {formatCrores(row.combinedCash)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.fiiIndexFutures > 0
                                ? 'text-emerald-700'
                                : row.fiiIndexFutures < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {formatCrores(row.fiiIndexFutures)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.fiiStockFutures === null || row.fiiStockFutures === undefined
                                ? 'text-slate-400'
                                : row.fiiStockFutures > 0
                                  ? 'text-emerald-700'
                                  : row.fiiStockFutures < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                            }`}
                          >
                            {row.fiiStockFutures !== null && row.fiiStockFutures !== undefined
                              ? `${formatCrores(row.fiiStockFutures)} (${row.fiiStockFutures > 0 ? 'Pos' : row.fiiStockFutures < 0 ? 'Neg' : 'Flat'})`
                              : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.fiiIndexOptions === null || row.fiiIndexOptions === undefined
                                ? 'text-slate-400'
                                : row.fiiIndexOptions > 0
                                  ? 'text-emerald-700'
                                  : row.fiiIndexOptions < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                            }`}
                          >
                            {row.fiiIndexOptions !== null && row.fiiIndexOptions !== undefined
                              ? `${formatCrores(row.fiiIndexOptions)} (${row.fiiIndexOptions > 0 ? 'Pos' : row.fiiIndexOptions < 0 ? 'Neg' : 'Flat'})`
                              : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.fiiLongRatioPct === null || row.fiiLongRatioPct === undefined
                                ? 'text-slate-400'
                                : row.fiiLongRatioPct >= 50
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                            }`}
                            title={
                              row.fiiIndexFutureLong !== null &&
                              row.fiiIndexFutureLong !== undefined &&
                              row.fiiIndexFutureShort !== null &&
                              row.fiiIndexFutureShort !== undefined
                                ? `Long: ${row.fiiIndexFutureLong.toLocaleString('en-IN')} · Short: ${row.fiiIndexFutureShort.toLocaleString('en-IN')} contracts`
                                : undefined
                            }
                          >
                            {row.fiiLongRatioPct !== null && row.fiiLongRatioPct !== undefined
                              ? `${row.fiiLongRatioPct.toFixed(2)}%`
                              : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-bold ${
                              row.fiiLongShortRatio === null || row.fiiLongShortRatio === undefined
                                ? 'text-slate-400'
                                : row.fiiLongShortRatio >= 1
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                            }`}
                            title={
                              row.fiiIndexFutureLong !== null &&
                              row.fiiIndexFutureLong !== undefined &&
                              row.fiiIndexFutureShort !== null &&
                              row.fiiIndexFutureShort !== undefined &&
                              row.fiiLongShortRatio !== null &&
                              row.fiiLongShortRatio !== undefined
                                ? `${row.fiiIndexFutureLong.toLocaleString('en-IN')} ÷ ${row.fiiIndexFutureShort.toLocaleString('en-IN')} = ${row.fiiLongShortRatio.toFixed(2)}`
                                : undefined
                            }
                          >
                            {row.fiiLongShortRatio !== null && row.fiiLongShortRatio !== undefined
                              ? row.fiiLongShortRatio.toFixed(2)
                              : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.fiiNetOptionsBias === null || row.fiiNetOptionsBias === undefined
                                ? 'text-slate-400'
                                : row.fiiNetOptionsBias >= 0
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                            }`}
                            title={
                              row.fiiNetCallOi !== null && row.fiiNetPutOi !== null
                                ? `Net Calls: ${formatSignedContracts(row.fiiNetCallOi)} · Net Puts: ${formatSignedContracts(row.fiiNetPutOi)}`
                                : undefined
                            }
                          >
                            {formatSignedContracts(row.fiiNetOptionsBias)}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-800">
                            {formatPrice(row.niftyClose)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${
                              row.niftyAboveEma20 === null || row.niftyAboveEma20 === undefined
                                ? 'text-slate-400'
                                : row.niftyAboveEma20
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                            }`}
                            title={row.niftyEma20 ? `20-EMA: ${formatPrice(row.niftyEma20)}` : undefined}
                          >
                            {row.niftyAboveEma20 === null || row.niftyAboveEma20 === undefined
                              ? '—'
                              : row.niftyAboveEma20
                                ? 'Above'
                                : 'Below'}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-700">
                            {row.indiaVix !== null && row.indiaVix !== undefined
                              ? row.indiaVix.toFixed(2)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-sans">
                            <span
                              className={`inline-flex items-center space-x-1 font-bold text-xs ${
                                row.verdict === 'BULLISH'
                                  ? 'text-emerald-700'
                                  : row.verdict === 'BEARISH'
                                    ? 'text-rose-700'
                                    : 'text-amber-700'
                              }`}
                            >
                              {row.verdict === 'BULLISH' ? (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              ) : row.verdict === 'BEARISH' ? (
                                <ArrowDownRight className="w-3.5 h-3.5" />
                              ) : (
                                <Minus className="w-3.5 h-3.5" />
                              )}
                              <span>{row.verdict}</span>
                            </span>
                          </td>
                          <td
                            className="py-2.5 px-3 whitespace-nowrap font-sans"
                            title={row.compositeReason || undefined}
                          >
                            {row.compositeTrend ? (
                              <span
                                className={`inline-flex items-center space-x-1 font-bold text-xs ${
                                  row.compositeTrend.includes('BULLISH')
                                    ? 'text-emerald-700'
                                    : row.compositeTrend.includes('BEARISH')
                                      ? 'text-rose-700'
                                      : 'text-slate-600'
                                }`}
                              >
                                {row.compositeTrend.includes('BULLISH') ? (
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                ) : row.compositeTrend.includes('BEARISH') ? (
                                  <ArrowDownRight className="w-3.5 h-3.5" />
                                ) : (
                                  <Minus className="w-3.5 h-3.5" />
                                )}
                                <span>{row.compositeTrend}</span>
                                {row.compositeScore !== undefined && row.compositeMaxScore !== undefined && (
                                  <span className="font-mono text-[11px] opacity-80">
                                    ({row.compositeScore >= 0 ? '+' : ''}
                                    {row.compositeScore}/{row.compositeMaxScore})
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                            {row.nextTradingDate || 'Next Session Pending'}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {row.nextNiftyPoints !== null && row.nextNiftyReturnPct !== null ? (
                              <span
                                className={
                                  row.nextNiftyPoints > 0
                                    ? 'text-emerald-700 font-semibold'
                                    : row.nextNiftyPoints < 0
                                      ? 'text-rose-700 font-semibold'
                                      : 'text-slate-600'
                                }
                              >
                                {row.nextNiftyPoints >= 0 ? '+' : ''}
                                {row.nextNiftyPoints} pts ({row.nextNiftyReturnPct >= 0 ? '+' : ''}
                                {row.nextNiftyReturnPct}%)
                              </span>
                            ) : (
                              <span className="text-slate-400">Pending</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap font-sans">
                            {row.outcome === 'CORRECT' ? (
                              <span className="text-emerald-700 font-bold">CORRECT</span>
                            ) : row.outcome === 'WRONG' ? (
                              <span className="text-rose-700 font-bold">WRONG</span>
                            ) : row.outcome === 'NEUTRAL' ? (
                              <span className="text-slate-500 font-medium">NEUTRAL</span>
                            ) : (
                              <span className="text-blue-700 font-semibold">PENDING</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
        </>
      )}
    </div>
  );
};
