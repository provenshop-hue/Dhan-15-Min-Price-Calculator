import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Send,
  Upload,
  Play,
  Square,
  Plus,
  Trash2,
  Download,
  ChevronDown,
  ChevronRight,
  Search,
  Sparkles,
  FileSpreadsheet,
  Key,
  AlertCircle,
  CheckCircle2,
  RotateCcw
} from 'lucide-react';
import { parseCSVToStocks, StockItem } from '../data/stocks';
import { getDhanSecurityId, isIndexSymbol } from '../data/dhanSecurityMap';
import type {
  BacktestChatMessage,
  BacktestIndicatorType,
  BacktestRule,
  BacktestRuleCondition,
  BacktestStockResult,
  BacktestStrategy,
  BacktestSymbolError,
  DhanApiCredentials,
  StockCalculated
} from '../types';

interface AiChatBacktesterProps {
  watchlistStocks: StockCalculated[];
  credentials: DhanApiCredentials;
  onOpenSettings: () => void;
  onSelectStockDetail?: (stock: StockCalculated) => void;
}

type CsvSourceMode = 'csv_only' | 'watchlist_only' | 'merged';
type TargetScopeMode = 'all' | 'stocks_only' | 'indices_only' | 'picked';

interface UniverseEntry {
  symbol: string;
  companyName: string;
  securityId?: string;
  exchangeSegment?: string;
  isIndex: boolean;
}

const BUILTIN_INDICES: UniverseEntry[] = [
  { symbol: 'NIFTY', companyName: 'Nifty 50 Index', securityId: '13', exchangeSegment: 'IDX_I', isIndex: true },
  { symbol: 'BANKNIFTY', companyName: 'Nifty Bank Index', securityId: '25', exchangeSegment: 'IDX_I', isIndex: true },
  { symbol: 'FINNIFTY', companyName: 'Nifty Financial Services', securityId: '27', exchangeSegment: 'IDX_I', isIndex: true },
  { symbol: 'MIDCPNIFTY', companyName: 'Nifty Midcap Select', securityId: '442', exchangeSegment: 'IDX_I', isIndex: true },
  { symbol: 'SENSEX', companyName: 'BSE Sensex Index', securityId: '51', exchangeSegment: 'IDX_I', isIndex: true },
  { symbol: 'INDIAVIX', companyName: 'India VIX Index', securityId: '21', exchangeSegment: 'IDX_I', isIndex: true }
];

const STORAGE_CSV_KEY = 'dhan_ai_backtester_csv_stocks_v1';
const STORAGE_SOURCE_MODE_KEY = 'dhan_ai_backtester_source_mode_v1';
const STORAGE_SCOPE_MODE_KEY = 'dhan_ai_backtester_scope_mode_v1';
const STORAGE_PICKED_SYMBOLS_KEY = 'dhan_ai_backtester_picked_symbols_v1';

const CONDITION_OPTIONS: Record<
  BacktestIndicatorType,
  Array<{ value: BacktestRuleCondition; label: string; needsValue?: boolean; needsMax?: boolean; needsPeriod?: boolean; needsPeriod2?: boolean; needsSignal?: boolean; needsStdDev?: boolean }>
> = {
  RSI: [
    { value: 'gt', label: 'RSI > Value', needsPeriod: true, needsValue: true },
    { value: 'gte', label: 'RSI >= Value', needsPeriod: true, needsValue: true },
    { value: 'lt', label: 'RSI < Value', needsPeriod: true, needsValue: true },
    { value: 'lte', label: 'RSI <= Value', needsPeriod: true, needsValue: true },
    { value: 'between', label: 'RSI Between Min & Max', needsPeriod: true, needsValue: true, needsMax: true },
    { value: 'crosses_above', label: 'RSI Crosses Above', needsPeriod: true, needsValue: true },
    { value: 'crosses_below', label: 'RSI Crosses Below', needsPeriod: true, needsValue: true }
  ],
  STOCHASTIC: [
    { value: 'stoch_k_cross_above_d', label: '%K Crosses Above %D (Bullish)', needsPeriod: true, needsPeriod2: true },
    { value: 'stoch_k_cross_below_d', label: '%K Crosses Below %D (Bearish)', needsPeriod: true, needsPeriod2: true },
    { value: 'stoch_k_gt', label: '%K > Value', needsPeriod: true, needsPeriod2: true, needsValue: true },
    { value: 'stoch_k_lt', label: '%K < Value', needsPeriod: true, needsPeriod2: true, needsValue: true },
    { value: 'stoch_k_between', label: '%K Between Min & Max', needsPeriod: true, needsPeriod2: true, needsValue: true, needsMax: true },
    { value: 'stoch_d_gt', label: '%D > Value', needsPeriod: true, needsPeriod2: true, needsValue: true },
    { value: 'stoch_d_lt', label: '%D < Value', needsPeriod: true, needsPeriod2: true, needsValue: true },
    { value: 'stoch_overbought', label: 'Overbought (%K >=)', needsPeriod: true, needsPeriod2: true, needsValue: true },
    { value: 'stoch_oversold', label: 'Oversold (%K <=)', needsPeriod: true, needsPeriod2: true, needsValue: true }
  ],
  MACD: [
    { value: 'macd_cross_above_signal', label: 'MACD Crosses Above Signal (Bullish)', needsPeriod: true, needsPeriod2: true, needsSignal: true },
    { value: 'macd_cross_below_signal', label: 'MACD Crosses Below Signal (Bearish)', needsPeriod: true, needsPeriod2: true, needsSignal: true },
    { value: 'macd_above_signal', label: 'MACD > Signal Line', needsPeriod: true, needsPeriod2: true, needsSignal: true },
    { value: 'macd_below_signal', label: 'MACD < Signal Line', needsPeriod: true, needsPeriod2: true, needsSignal: true },
    { value: 'macd_above_zero', label: 'MACD > Zero Line', needsPeriod: true, needsPeriod2: true, needsSignal: true },
    { value: 'macd_below_zero', label: 'MACD < Zero Line', needsPeriod: true, needsPeriod2: true, needsSignal: true },
    { value: 'macd_hist_positive', label: 'Histogram > 0', needsPeriod: true, needsPeriod2: true, needsSignal: true },
    { value: 'macd_hist_negative', label: 'Histogram < 0', needsPeriod: true, needsPeriod2: true, needsSignal: true },
    { value: 'macd_hist_rising', label: 'Histogram Rising', needsPeriod: true, needsPeriod2: true, needsSignal: true }
  ],
  BOLLINGER: [
    { value: 'bb_close_above_upper', label: 'Close > Upper Band', needsPeriod: true, needsStdDev: true },
    { value: 'bb_close_below_lower', label: 'Close < Lower Band', needsPeriod: true, needsStdDev: true },
    { value: 'bb_high_above_upper', label: 'High >= Upper Band', needsPeriod: true, needsStdDev: true },
    { value: 'bb_low_below_lower', label: 'Low <= Lower Band', needsPeriod: true, needsStdDev: true },
    { value: 'bb_close_above_middle', label: 'Close > Middle Band (20 SMA)', needsPeriod: true, needsStdDev: true },
    { value: 'bb_close_below_middle', label: 'Close < Middle Band (20 SMA)', needsPeriod: true, needsStdDev: true },
    { value: 'bb_cross_above_upper', label: 'Close Crosses Above Upper Band', needsPeriod: true, needsStdDev: true },
    { value: 'bb_cross_below_lower', label: 'Close Crosses Below Lower Band', needsPeriod: true, needsStdDev: true },
    { value: 'bb_cross_above_middle', label: 'Close Crosses Above Middle Band', needsPeriod: true, needsStdDev: true },
    { value: 'bb_cross_below_middle', label: 'Close Crosses Below Middle Band', needsPeriod: true, needsStdDev: true }
  ],
  EMA: [
    { value: 'price_above_ma', label: 'Close > EMA', needsPeriod: true },
    { value: 'price_below_ma', label: 'Close < EMA', needsPeriod: true },
    { value: 'price_cross_above_ma', label: 'Close Crosses Above EMA', needsPeriod: true },
    { value: 'price_cross_below_ma', label: 'Close Crosses Below EMA', needsPeriod: true },
    { value: 'ma_above_ma2', label: 'Fast EMA > Slow EMA', needsPeriod: true, needsPeriod2: true },
    { value: 'ma_below_ma2', label: 'Fast EMA < Slow EMA', needsPeriod: true, needsPeriod2: true },
    { value: 'ma_cross_above_ma2', label: 'EMA Bullish Crossover (Fast x> Slow)', needsPeriod: true, needsPeriod2: true },
    { value: 'ma_cross_below_ma2', label: 'EMA Bearish Crossover (Fast x< Slow)', needsPeriod: true, needsPeriod2: true }
  ],
  SMA: [
    { value: 'price_above_ma', label: 'Close > SMA', needsPeriod: true },
    { value: 'price_below_ma', label: 'Close < SMA', needsPeriod: true },
    { value: 'price_cross_above_ma', label: 'Close Crosses Above SMA', needsPeriod: true },
    { value: 'price_cross_below_ma', label: 'Close Crosses Below SMA', needsPeriod: true },
    { value: 'ma_above_ma2', label: 'Fast SMA > Slow SMA', needsPeriod: true, needsPeriod2: true },
    { value: 'ma_below_ma2', label: 'Fast SMA < Slow SMA', needsPeriod: true, needsPeriod2: true },
    { value: 'ma_cross_above_ma2', label: 'SMA Bullish Crossover (Fast x> Slow)', needsPeriod: true, needsPeriod2: true },
    { value: 'ma_cross_below_ma2', label: 'SMA Bearish Crossover (Fast x< Slow)', needsPeriod: true, needsPeriod2: true }
  ],
  CANDLE_PATTERN: [
    { value: 'open_equal_low', label: 'Open = Low (Tolerance %)', needsValue: true },
    { value: 'open_equal_high', label: 'Open = High (Tolerance %)', needsValue: true },
    { value: 'high_equal_close', label: 'High = Close (Tolerance %)', needsValue: true },
    { value: 'bullish_candle', label: 'Bullish Candle (Close > Open)' },
    { value: 'bearish_candle', label: 'Bearish Candle (Close < Open)' },
    { value: 'body_pct_gte', label: 'Candle Body % >=', needsValue: true },
    { value: 'breakout_pct_gte', label: 'Candle Move % >=', needsValue: true },
    { value: 'volume_spike', label: 'Volume >= N x 20-Avg Volume', needsValue: true }
  ]
};

function createDefaultRule(indicator: BacktestIndicatorType): BacktestRule {
  const id = `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  switch (indicator) {
    case 'RSI':
      return { id, enabled: true, indicator: 'RSI', condition: 'gt', period: 14, value: 50 };
    case 'STOCHASTIC':
      return { id, enabled: true, indicator: 'STOCHASTIC', condition: 'stoch_k_cross_above_d', period: 14, period2: 3, value: 20 };
    case 'MACD':
      return { id, enabled: true, indicator: 'MACD', condition: 'macd_cross_above_signal', period: 12, period2: 26, signalPeriod: 9 };
    case 'BOLLINGER':
      return { id, enabled: true, indicator: 'BOLLINGER', condition: 'bb_close_above_upper', period: 20, stdDev: 2 };
    case 'EMA':
      return { id, enabled: true, indicator: 'EMA', condition: 'ma_cross_above_ma2', period: 9, period2: 21 };
    case 'SMA':
      return { id, enabled: true, indicator: 'SMA', condition: 'price_above_ma', period: 200, period2: 50 };
    case 'CANDLE_PATTERN':
      return { id, enabled: true, indicator: 'CANDLE_PATTERN', condition: 'open_equal_low', value: 0.15 };
  }
}

function parseFlexibleCsvUniverse(rawText: string): StockItem[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Try existing standard CSV parser if header row contains known columns
  const firstLineLower = trimmed.split(/\r?\n/)[0].toLowerCase();
  if (
    firstLineLower.includes('symbol') ||
    firstLineLower.includes('company') ||
    firstLineLower.includes('ticker') ||
    firstLineLower.includes('script')
  ) {
    const parsed = parseCSVToStocks(trimmed);
    if (parsed.length > 0) return parsed;
  }

  // Fallback: handle simple symbol lists (one per line or comma-separated)
  const tokens = trimmed
    .split(/[\r\n,;]+/)
    .map((t) => t.trim().replace(/^["']|["']$/g, '').toUpperCase())
    .filter((t) => t.length > 0 && t !== 'SYMBOL' && t !== 'SYMBOLS' && t !== 'STOCK' && !t.startsWith('HTTP'));

  const seen = new Set<string>();
  const items: StockItem[] = [];
  tokens.forEach((sym, idx) => {
    if (seen.has(sym)) return;
    seen.add(sym);
    items.push({
      id: `csv_custom_${sym}_${idx}`,
      symbol: sym,
      companyName: sym,
      screenerUrl: `https://scanx.trade/company/${sym.toLowerCase()}`,
      lotSizeJun2026: null,
      lotSizeJul2026: null,
      lotSizeAug2026: null,
      securityId: getDhanSecurityId(sym)
    });
  });
  return items;
}

const STARTER_PROMPTS = [
  'opening candle rsi > 50 , open=low give me the list of stocks that are bullish in the last 90 days',
  'MACD bullish crossover and price above 200 SMA in daily candles last 60 days',
  'Stochastic %K crosses above %D below 30 and 9 EMA above 21 EMA bullish 15m last 30 days',
  'Close above upper bollinger band with RSI between 60 and 75 bullish last 45 days'
];

export const AiChatBacktester: React.FC<AiChatBacktesterProps> = ({
  watchlistStocks,
  credentials,
  onOpenSettings,
  onSelectStockDetail
}) => {
  // CSV Stock Universe State
  const [dedicatedCsvStocks, setDedicatedCsvStocks] = useState<StockItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CSV_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [sourceMode, setSourceMode] = useState<CsvSourceMode>(() => {
    const saved = localStorage.getItem(STORAGE_SOURCE_MODE_KEY) as CsvSourceMode | null;
    if (saved === 'csv_only' || saved === 'watchlist_only' || saved === 'merged') {
      return saved;
    }
    return 'watchlist_only';
  });

  const [scopeMode, setScopeMode] = useState<TargetScopeMode>(() => {
    const saved = localStorage.getItem(STORAGE_SCOPE_MODE_KEY) as TargetScopeMode | null;
    if (saved === 'all' || saved === 'stocks_only' || saved === 'indices_only' || saved === 'picked') {
      return saved;
    }
    return 'all';
  });

  const [pickedSymbols, setPickedSymbols] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PICKED_SYMBOLS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.map((s) => String(s).toUpperCase());
      }
    } catch {
      // ignore
    }
    return ['NIFTY', 'BANKNIFTY'];
  });

  const [pickerTypeFilter, setPickerTypeFilter] = useState<'all' | 'stocks' | 'indices'>('all');
  const [showPasteCsvBox, setShowPasteCsvBox] = useState(false);
  const [pasteCsvText, setPasteCsvText] = useState('');
  const [showUniversePreview, setShowUniversePreview] = useState(false);
  const [universeFilter, setUniverseFilter] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CSV_KEY, JSON.stringify(dedicatedCsvStocks));
    } catch {
      // ignore storage quota errors
    }
  }, [dedicatedCsvStocks]);

  useEffect(() => {
    localStorage.setItem(STORAGE_SOURCE_MODE_KEY, sourceMode);
  }, [sourceMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_SCOPE_MODE_KEY, scopeMode);
  }, [scopeMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PICKED_SYMBOLS_KEY, JSON.stringify(pickedSymbols));
    } catch {
      // ignore
    }
  }, [pickedSymbols]);

  // Deduplicated base CSV/watchlist universe
  const activeUniverse = useMemo<UniverseEntry[]>(() => {
    const map = new Map<string, UniverseEntry>();

    const addList = (list: Array<StockItem | StockCalculated>) => {
      for (const item of list) {
        const sym = (item.symbol || '').trim().toUpperCase();
        if (!sym) continue;
        if (!map.has(sym)) {
          const isIdx = isIndexSymbol(sym);
          map.set(sym, {
            symbol: sym,
            companyName: item.companyName || sym,
            securityId: item.securityId || getDhanSecurityId(sym),
            exchangeSegment: isIdx ? 'IDX_I' : (item.exchangeSegment || credentials.segment || 'NSE_EQ'),
            isIndex: isIdx
          });
        }
      }
    };

    if (sourceMode === 'csv_only') {
      addList(dedicatedCsvStocks);
    } else if (sourceMode === 'watchlist_only') {
      addList(watchlistStocks);
    } else {
      addList(dedicatedCsvStocks);
      addList(watchlistStocks);
    }

    return Array.from(map.values());
  }, [dedicatedCsvStocks, watchlistStocks, sourceMode, credentials.segment]);

  // Available Indices (from base universe with valid IDs + built-in Spot Indices)
  const availableIndices = useMemo<UniverseEntry[]>(() => {
    const map = new Map<string, UniverseEntry>();
    for (const idx of BUILTIN_INDICES) {
      map.set(idx.symbol, idx);
    }
    for (const item of activeUniverse) {
      if (item.isIndex && item.securityId) {
        map.set(item.symbol, item);
      }
    }
    return Array.from(map.values());
  }, [activeUniverse]);

  // Available Equities (non-index stocks from base universe)
  const availableStocks = useMemo<UniverseEntry[]>(() => {
    return activeUniverse.filter((s) => !s.isIndex);
  }, [activeUniverse]);

  // Combined pickable catalog for "Pick Specific" mode
  const pickerCatalog = useMemo<UniverseEntry[]>(() => {
    const map = new Map<string, UniverseEntry>();
    for (const idx of availableIndices) map.set(idx.symbol, idx);
    for (const stk of availableStocks) {
      if (!map.has(stk.symbol)) map.set(stk.symbol, stk);
    }
    return Array.from(map.values());
  }, [availableIndices, availableStocks]);

  const pickedSet = useMemo(() => new Set(pickedSymbols), [pickedSymbols]);

  // Final Scoped Universe sent to Dhan HQ Backtest
  const scopedUniverse = useMemo<UniverseEntry[]>(() => {
    if (scopeMode === 'stocks_only') {
      return availableStocks;
    }
    if (scopeMode === 'indices_only') {
      return availableIndices;
    }
    if (scopeMode === 'picked') {
      return pickerCatalog.filter((s) => pickedSet.has(s.symbol));
    }
    return activeUniverse;
  }, [scopeMode, availableStocks, availableIndices, pickerCatalog, pickedSet, activeUniverse]);

  const filteredPreviewSymbols = useMemo(() => {
    const baseList =
      scopeMode === 'picked'
        ? pickerCatalog
        : scopeMode === 'indices_only'
          ? availableIndices
          : scopeMode === 'stocks_only'
            ? availableStocks
            : pickerCatalog;

    const byType =
      pickerTypeFilter === 'indices'
        ? baseList.filter((s) => s.isIndex)
        : pickerTypeFilter === 'stocks'
          ? baseList.filter((s) => !s.isIndex)
          : baseList;

    const q = universeFilter.trim().toUpperCase();
    if (!q) return byType;
    return byType.filter(
      (s) => s.symbol.includes(q) || s.companyName.toUpperCase().includes(q)
    );
  }, [scopeMode, pickerCatalog, availableIndices, availableStocks, pickerTypeFilter, universeFilter]);

  const togglePickSymbol = (symbol: string) => {
    const clean = symbol.toUpperCase();
    setPickedSymbols((prev) =>
      prev.includes(clean) ? prev.filter((s) => s !== clean) : [...prev, clean]
    );
    if (scopeMode !== 'picked') {
      setScopeMode('picked');
    }
  };

  const pickOnlySymbol = (symbol: string) => {
    setPickedSymbols([symbol.toUpperCase()]);
    setScopeMode('picked');
  };

  // Strategy State (Synced with ChatGPT parser + Visual Rule Builder)
  const [strategy, setStrategy] = useState<BacktestStrategy>(() => ({
    days: 90,
    timeframe: '15m',
    candleScope: 'opening_15m',
    direction: 'BULLISH',
    logic: 'AND',
    rules: [
      { id: 'init_rsi', enabled: true, indicator: 'RSI', condition: 'gt', period: 14, value: 50 },
      { id: 'init_openlow', enabled: true, indicator: 'CANDLE_PATTERN', condition: 'open_equal_low', value: 0.15 }
    ]
  }));

  // ChatGPT-style Conversation State
  const [chatInput, setChatInput] = useState('');
  const [autoRunAfterParse, setAutoRunAfterParse] = useState(true);
  const [isParsingChat, setIsParsingChat] = useState(false);
  const [chatMessages, setChatMessages] = useState<BacktestChatMessage[]>([
    {
      id: 'welcome_msg',
      role: 'assistant',
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      content:
        'Describe any Dhan HQ backtest query across RSI, Stochastic, MACD, Bollinger Bands, EMA/SMA crossovers, Open=Low/High, lookback days, and Bullish/Bearish bias. I will translate your prompt into live editable rules and scan your CSV stock list.'
    }
  ]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  // Backtest Execution & Results State
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState({ scanned: 0, total: 0 });
  const [results, setResults] = useState<BacktestStockResult[]>([]);
  const [symbolErrors, setSymbolErrors] = useState<BacktestSymbolError[]>([]);
  const [runError, setRunError] = useState<string | null>(null);
  const [hasRunOnce, setHasRunOnce] = useState(false);
  const [expandedSymbols, setExpandedSymbols] = useState<Set<string>>(new Set());
  const [showErrorList, setShowErrorList] = useState(false);

  // Results Search & Sort
  const [resultSearch, setResultSearch] = useState('');
  const [resultSort, setResultSort] = useState<'hits' | 'latest' | 'symbol'>('hits');

  const abortControllerRef = useRef<AbortController | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseFlexibleCsvUniverse(text);
      if (parsed.length > 0) {
        setDedicatedCsvStocks(parsed);
        setSourceMode('csv_only');
        setRunError(null);
      } else {
        setRunError('Could not extract valid stock symbols from the uploaded CSV file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyPastedCsv = () => {
    const parsed = parseFlexibleCsvUniverse(pasteCsvText);
    if (parsed.length === 0) {
      setRunError('No valid symbols found in pasted CSV content.');
      return;
    }
    setDedicatedCsvStocks(parsed);
    setSourceMode('csv_only');
    setShowPasteCsvBox(false);
    setPasteCsvText('');
    setRunError(null);
  };

  const executeBacktest = async (targetStrategy: BacktestStrategy) => {
    if (scopedUniverse.length === 0) {
      setRunError(
        scopeMode === 'picked'
          ? 'No stocks or indices are selected in Pick Specific mode. Select at least one symbol below.'
          : 'Your selected stock/index scope is empty. Upload a CSV, switch source, or pick an index.'
      );
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsRunning(true);
    setHasRunOnce(true);
    setRunError(null);
    setResults([]);
    setSymbolErrors([]);
    setProgress({ scanned: 0, total: scopedUniverse.length });

    const BATCH_SIZE = 4;
    const accumulatedResults: BacktestStockResult[] = [];
    const accumulatedErrors: BacktestSymbolError[] = [];

    try {
      for (let i = 0; i < scopedUniverse.length; i += BATCH_SIZE) {
        if (controller.signal.aborted) break;

        const batch = scopedUniverse.slice(i, i + BATCH_SIZE);
        const res = await fetch('/api/backtest/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            clientId: credentials.clientId,
            accessToken: credentials.accessToken,
            exchangeSegment: credentials.segment || 'NSE_EQ',
            stocks: batch,
            strategy: targetStrategy
          })
        });

        const payload = await res.json().catch(() => ({}));
        if (!res.ok || !payload.success) {
          const errMsg = payload.error || `Dhan backtest request failed (HTTP ${res.status})`;
          setRunError(errMsg);
          if (res.status === 401 || res.status === 403) {
            break;
          }
          accumulatedErrors.push(...batch.map((b) => ({ symbol: b.symbol, error: errMsg })));
        } else {
          if (Array.isArray(payload.results) && payload.results.length > 0) {
            accumulatedResults.push(...payload.results);
            setResults([...accumulatedResults]);
            setExpandedSymbols((prev) => {
              const next = new Set(prev);
              payload.results.forEach((r: BacktestStockResult) => {
                if (next.size < 8) next.add(r.symbol);
              });
              return next;
            });
          }
          if (Array.isArray(payload.errors) && payload.errors.length > 0) {
            accumulatedErrors.push(...payload.errors);
            setSymbolErrors([...accumulatedErrors]);
          }
        }

        setProgress({
          scanned: Math.min(i + batch.length, scopedUniverse.length),
          total: scopedUniverse.length
        });
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setRunError(err?.message || 'Backtest execution interrupted.');
      }
    } finally {
      setIsRunning(false);
      abortControllerRef.current = null;
    }
  };

  const handleStopBacktest = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setIsRunning(false);
  };

  const handleSendChatPrompt = async (overridePrompt?: string) => {
    const promptText = (overridePrompt ?? chatInput).trim();
    if (!promptText || isParsingChat) return;

    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    setChatMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'user', content: promptText, timestamp: nowTime }
    ]);
    if (!overridePrompt) setChatInput('');
    setIsParsingChat(true);
    setRunError(null);

    try {
      const res = await fetch('/api/backtest/parse-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: promptText, currentStrategy: strategy })
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success || !data.strategy) {
        const errText = data.error || `Failed to parse strategy query (HTTP ${res.status})`;
        setChatMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'error',
            content: errText,
            timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
          }
        ]);
        return;
      }

      const nextStrategy: BacktestStrategy = data.strategy;
      setStrategy(nextStrategy);

      setChatMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: data.explanation || 'Updated the visual rule builder with your conditions.',
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          appliedRuleCount: nextStrategy.rules.length,
          parsedSummary: `${nextStrategy.days}d · ${nextStrategy.timeframe === '15m' ? (nextStrategy.candleScope === 'opening_15m' ? '15m Opening' : nextStrategy.candleScope === 'session_close' ? '15m Close' : '15m All Candles') : 'Daily'} · ${nextStrategy.direction}`
        }
      ]);

      if (autoRunAfterParse && scopedUniverse.length > 0) {
        await executeBacktest(nextStrategy);
      }
    } catch (err: any) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'error',
          content: err?.message || 'Network error while parsing query.',
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setIsParsingChat(false);
    }
  };

  // Visual Rule Builder Mutators
  const handleAddRule = (indicator: BacktestIndicatorType) => {
    setStrategy((prev) => ({
      ...prev,
      rules: [...prev.rules, createDefaultRule(indicator)]
    }));
  };

  const handleUpdateRule = (ruleId: string, patch: Partial<BacktestRule>) => {
    setStrategy((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r))
    }));
  };

  const handleRemoveRule = (ruleId: string) => {
    setStrategy((prev) => ({
      ...prev,
      rules: prev.rules.filter((r) => r.id !== ruleId)
    }));
  };

  // Displayed Results Filtering & Sorting
  const displayedResults = useMemo(() => {
    const q = resultSearch.trim().toUpperCase();
    const filtered = q
      ? results.filter((r) => r.symbol.includes(q) || r.companyName.toUpperCase().includes(q))
      : [...results];

    filtered.sort((a, b) => {
      if (resultSort === 'hits') {
        if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
        return b.latestMatchDate.localeCompare(a.latestMatchDate);
      }
      if (resultSort === 'latest') {
        const cmp = b.latestMatchDate.localeCompare(a.latestMatchDate);
        if (cmp !== 0) return cmp;
        return b.matchCount - a.matchCount;
      }
      return a.symbol.localeCompare(b.symbol);
    });

    return filtered;
  }, [results, resultSearch, resultSort]);

  const totalDateHits = useMemo(
    () => displayedResults.reduce((sum, r) => sum + r.matchCount, 0),
    [displayedResults]
  );

  const toggleExpandSymbol = (sym: string) => {
    setExpandedSymbols((prev) => {
      const next = new Set(prev);
      if (next.has(sym)) next.delete(sym);
      else next.add(sym);
      return next;
    });
  };

  const handleExpandAll = () => {
    if (expandedSymbols.size === displayedResults.length) {
      setExpandedSymbols(new Set());
    } else {
      setExpandedSymbols(new Set(displayedResults.map((r) => r.symbol)));
    }
  };

  const handleExportResultsCsv = () => {
    if (displayedResults.length === 0) return;
    const headers = [
      'Symbol',
      'Company',
      'Date',
      'Time',
      'Direction',
      'Open',
      'High',
      'Low',
      'Close',
      'ChangePct',
      'Volume',
      'RSI14',
      'StochK',
      'StochD',
      'MACD',
      'MACDSignal',
      'BBLower',
      'BBMiddle',
      'BBUpper',
      'EMA20',
      'EMA50',
      'SMA200',
      'OpenEqualsLow',
      'OpenEqualsHigh',
      'MatchedRules'
    ];

    const rows: string[] = [headers.join(',')];
    for (const stk of displayedResults) {
      for (const m of stk.matches) {
        const cols = [
          stk.symbol,
          `"${stk.companyName.replace(/"/g, '""')}"`,
          m.date,
          m.time,
          m.direction,
          m.open,
          m.high,
          m.low,
          m.close,
          m.changePct,
          m.volume,
          m.metrics.rsi ?? '',
          m.metrics.stochK ?? '',
          m.metrics.stochD ?? '',
          m.metrics.macd ?? '',
          m.metrics.macdSignal ?? '',
          m.metrics.bbLower ?? '',
          m.metrics.bbMiddle ?? '',
          m.metrics.bbUpper ?? '',
          m.metrics.emas['20'] ?? '',
          m.metrics.emas['50'] ?? '',
          m.metrics.smas['200'] ?? '',
          m.metrics.isOpenEqualLow ? 'YES' : 'NO',
          m.metrics.isOpenEqualHigh ? 'YES' : 'NO',
          `"${m.matchedRules.join(' | ').replace(/"/g, '""')}"`
        ];
        rows.push(cols.join(','));
      }
    }

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dhan-backtest-${strategy.timeframe}-${strategy.days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Top CSV Stock Universe Control Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                AI Strategy Backtester — Dhan HQ CSV Query
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
              Queued Target: <strong className="text-slate-900">{scopedUniverse.length}</strong> symbol{scopedUniverse.length === 1 ? '' : 's'} ·
              CSV Base: <strong className="text-slate-900">{activeUniverse.length}</strong> ·
              Stocks: <strong className="text-slate-900">{availableStocks.length}</strong> ·
              Indices: <strong className="text-slate-900">{availableIndices.length}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Universe Source Segmented Control */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setSourceMode('csv_only')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  sourceMode === 'csv_only'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-200/60'
                }`}
              >
                Dedicated CSV ({dedicatedCsvStocks.length})
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('watchlist_only')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  sourceMode === 'watchlist_only'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-200/60'
                }`}
              >
                Watchlist ({watchlistStocks.length})
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('merged')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  sourceMode === 'merged'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-200/60'
                }`}
              >
                Merged
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPasteCsvBox((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Paste CSV / Symbols</span>
            </button>

            <button
              type="button"
              onClick={() => setShowUniversePreview((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{showUniversePreview ? 'Hide Picker' : 'Pick / Preview'}</span>
            </button>

            {dedicatedCsvStocks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDedicatedCsvStocks([]);
                  if (sourceMode === 'csv_only') setSourceMode('watchlist_only');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
                title="Clear uploaded CSV list"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Target Instrument Filter: All / Stocks Only / Indices Only / Pick Specific */}
        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">Backtest Target:</span>
            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => setScopeMode('all')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  scopeMode === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-200/60'
                }`}
              >
                All ({activeUniverse.length})
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('stocks_only')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  scopeMode === 'stocks_only'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-200/60'
                }`}
              >
                Stocks Only ({availableStocks.length})
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('indices_only')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  scopeMode === 'indices_only'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-200/60'
                }`}
              >
                Indices Only ({availableIndices.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setScopeMode('picked');
                  setShowUniversePreview(true);
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  scopeMode === 'picked'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-200/60'
                }`}
              >
                Pick Specific ({pickerCatalog.filter((s) => pickedSet.has(s.symbol)).length})
              </button>
            </div>
          </div>

          {/* One-click Index Quick Pickers */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">Quick Index:</span>
            {availableIndices.map((idx) => {
              const isOnlyThis = scopeMode === 'picked' && pickedSymbols.length === 1 && pickedSymbols[0] === idx.symbol;
              return (
                <button
                  key={idx.symbol}
                  type="button"
                  onClick={() => pickOnlySymbol(idx.symbol)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                    isOnlyThis
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400 hover:bg-blue-50/50'
                  }`}
                  title={`Backtest ${idx.symbol} only`}
                >
                  {idx.symbol}
                </button>
              );
            })}
          </div>
        </div>

        {showPasteCsvBox && (
          <div className="mt-3 pt-3 border-t border-slate-200 space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Paste CSV rows (with Symbol header) or comma/newline-separated NSE symbols (e.g. RELIANCE, TCS, INFY, SBIN)
            </label>
            <textarea
              value={pasteCsvText}
              onChange={(e) => setPasteCsvText(e.target.value)}
              rows={3}
              placeholder="RELIANCE, TCS, HDFCBANK, INFY, SBIN"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-500"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleApplyPastedCsv}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Load Symbols into CSV Universe
              </button>
              <button
                type="button"
                onClick={() => setShowPasteCsvBox(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {showUniversePreview && (
          <div className="mt-3 pt-3 border-t border-slate-200 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {scopeMode === 'picked'
                    ? `Pick Specific Stocks / Indices (${scopedUniverse.length} selected)`
                    : `Queued Symbols (${filteredPreviewSymbols.length})`}
                </span>
                <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPickerTypeFilter('all')}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                      pickerTypeFilter === 'all' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerTypeFilter('stocks')}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                      pickerTypeFilter === 'stocks' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600'
                    }`}
                  >
                    Stocks
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerTypeFilter('indices')}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                      pickerTypeFilter === 'indices' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600'
                    }`}
                  >
                    Indices
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  value={universeFilter}
                  onChange={(e) => setUniverseFilter(e.target.value)}
                  placeholder="Search stock or index..."
                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    const visibleSyms = filteredPreviewSymbols.map((s) => s.symbol);
                    setPickedSymbols((prev) => Array.from(new Set([...prev, ...visibleSyms])));
                    setScopeMode('picked');
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  Select Visible
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPickedSymbols([]);
                    setScopeMode('picked');
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 text-[11px] font-semibold text-slate-600 cursor-pointer"
                >
                  Clear Picked
                </button>
              </div>
            </div>

            {filteredPreviewSymbols.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No stocks or indices match your filter.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-1.5 text-[11px] font-mono">
                {filteredPreviewSymbols.map((s) => {
                  const isSelected = scopeMode === 'picked' ? pickedSet.has(s.symbol) : scopedUniverse.some((u) => u.symbol === s.symbol);
                  return (
                    <div
                      key={s.symbol}
                      className={`flex items-center justify-between gap-1 px-2 py-1 rounded border transition-colors ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50 text-blue-950 font-semibold'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => togglePickSymbol(s.symbol)}
                        className="flex-1 text-left truncate cursor-pointer"
                        title={s.securityId ? `${s.companyName} (${s.isIndex ? 'Index' : 'Equity'} · ID: ${s.securityId}) — Click to toggle` : `${s.symbol}: missing Dhan Security ID`}
                      >
                        {s.symbol}
                        {s.isIndex ? ' · IDX' : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => pickOnlySymbol(s.symbol)}
                        className="text-[10px] text-blue-700 hover:underline font-sans font-semibold shrink-0 cursor-pointer"
                        title={`Run backtest on ${s.symbol} only`}
                      >
                        Only
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Missing Credentials Banner */}
      {!credentials.isConfigured && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-amber-900">
            <Key className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Dhan HQ Client ID and Access Token are required to query historical intraday/daily candles.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Configure Dhan Credentials
          </button>
        </div>
      )}

      {/* Asymmetric Two-Column Strategy Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: ChatGPT-Style Prompt Window */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col h-[540px]">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">ChatGPT Strategy Prompt</h3>
            </div>
            <button
              type="button"
              onClick={() =>
                setChatMessages([
                  {
                    id: 'reset_msg',
                    role: 'assistant',
                    timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
                    content: 'Chat cleared. Type a new condition query to build and run your Dhan HQ backtest.'
                  }
                ])
              }
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Clear Chat
            </button>
          </div>

          {/* Starter Prompt Shortcuts */}
          <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/70 space-y-1.5">
            <span className="block text-[11px] font-semibold text-slate-500">Quick Strategy Prompts</span>
            <div className="flex flex-col gap-1">
              {STARTER_PROMPTS.map((sp, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setChatInput(sp);
                  }}
                  className="text-left text-[11px] leading-snug px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/40 text-slate-700 transition-colors cursor-pointer truncate"
                  title={sp}
                >
                  {sp}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation History */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed border ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : msg.role === 'error'
                        ? 'bg-rose-50 text-rose-900 border-rose-200'
                        : 'bg-slate-50 text-slate-800 border-slate-200'
                  }`}
                >
                  <p>{msg.content}</p>
                  {msg.parsedSummary && (
                    <div className="mt-1.5 pt-1.5 border-t border-slate-200/80 text-[11px] font-mono tabular-nums text-blue-700 font-semibold">
                      {msg.parsedSummary} · {msg.appliedRuleCount ?? 0} rule(s) synced
                    </div>
                  )}
                </div>
                <span className="mt-1 text-[10px] font-mono text-slate-400 px-1">
                  {msg.role === 'user' ? 'You' : msg.role === 'error' ? 'Error' : 'AI Backtester'} · {msg.timestamp}
                </span>
              </div>
            ))}
            {isParsingChat && (
              <div className="flex items-start">
                <div className="rounded-xl px-3.5 py-2.5 text-xs border border-slate-200 bg-slate-50 text-slate-600">
                  Translating query into RSI / MACD / Stochastic / Bollinger / MA rules...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Prompt Input Footer */}
          <div className="p-3 border-t border-slate-200 bg-white rounded-b-xl space-y-2">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRunAfterParse}
                  onChange={(e) => setAutoRunAfterParse(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Auto-run Dhan backtest after AI parses rules</span>
              </label>
            </div>
            <div className="flex gap-2 items-end">
              <textarea
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendChatPrompt();
                  }
                }}
                rows={2}
                placeholder='e.g. opening candle rsi > 50 , open=low give me the list of stocks that are bullish in the last 90 days'
                className="flex-1 resize-none rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => handleSendChatPrompt()}
                disabled={isParsingChat || !chatInput.trim()}
                className="px-3.5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Ask AI</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right Column: Editable Visual Rule Builder */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[540px]">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Editable Visual Rule Builder</h3>
              <p className="text-[11px] text-slate-500">
                Fine-tune AI-parsed rules or construct multi-indicator conditions manually
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isRunning ? (
                <button
                  type="button"
                  onClick={handleStopBacktest}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop Scan</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => executeBacktest(strategy)}
                  disabled={scopedUniverse.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>
                    {scopedUniverse.length === 1
                      ? `Run Dhan Backtest (${scopedUniverse[0].symbol})`
                      : scopeMode === 'indices_only'
                        ? `Run Dhan Backtest (${scopedUniverse.length} Indices)`
                        : scopeMode === 'stocks_only'
                          ? `Run Dhan Backtest (${scopedUniverse.length} Stocks)`
                          : `Run Dhan Backtest (${scopedUniverse.length} Symbols)`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Core Backtest Parameters */}
          <div className="p-4 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 bg-slate-50/50">
            {/* Period of Days */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Lookback Period (Days)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={strategy.days}
                  onChange={(e) =>
                    setStrategy((prev) => ({
                      ...prev,
                      days: Math.max(1, Math.min(365, Number(e.target.value) || 1))
                    }))
                  }
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums font-semibold text-slate-900"
                />
                <div className="flex gap-1">
                  {[15, 30, 60, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setStrategy((prev) => ({ ...prev, days: d }))}
                      className={`px-2 py-1 rounded text-[11px] font-mono font-semibold border cursor-pointer ${
                        strategy.days === d
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Timeframe (15m default + Daily only) */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Candle Timeframe
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setStrategy((prev) => ({
                      ...prev,
                      timeframe: '15m',
                      candleScope: prev.candleScope === 'session_close' ? 'opening_15m' : prev.candleScope
                    }))
                  }
                  className={`py-1.5 rounded text-xs font-semibold cursor-pointer ${
                    strategy.timeframe === '15m'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  15m (Default)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setStrategy((prev) => ({
                      ...prev,
                      timeframe: 'daily',
                      candleScope: 'session_close'
                    }))
                  }
                  className={`py-1.5 rounded text-xs font-semibold cursor-pointer ${
                    strategy.timeframe === 'daily'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Daily (1D)
                </button>
              </div>
            </div>

            {/* Candle Scope */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                15m Candle Evaluation
              </label>
              <select
                value={strategy.timeframe === 'daily' ? 'session_close' : strategy.candleScope}
                disabled={strategy.timeframe === 'daily'}
                onChange={(e) =>
                  setStrategy((prev) => ({
                    ...prev,
                    candleScope: e.target.value as BacktestStrategy['candleScope']
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 text-xs font-semibold text-slate-900"
              >
                <option value="opening_15m">Opening 15m Candle (09:15)</option>
                <option value="any_candle">Any 15m Candle in Day</option>
                <option value="session_close">Last 15m / Session Close</option>
              </select>
            </div>

            {/* Direction Bias */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Market Bias & Logic
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  value={strategy.direction}
                  onChange={(e) =>
                    setStrategy((prev) => ({
                      ...prev,
                      direction: e.target.value as BacktestStrategy['direction']
                    }))
                  }
                  className="flex-1 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                >
                  <option value="BULLISH">Bullish</option>
                  <option value="BEARISH">Bearish</option>
                  <option value="BOTH">Both</option>
                </select>
                <select
                  value={strategy.logic}
                  onChange={(e) =>
                    setStrategy((prev) => ({
                      ...prev,
                      logic: e.target.value as BacktestStrategy['logic']
                    }))
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                >
                  <option value="AND">ALL (AND)</option>
                  <option value="OR">ANY (OR)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Add Condition Toolbar */}
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">Add Condition:</span>
            {(
              [
                ['RSI', 'RSI'],
                ['STOCHASTIC', 'Stochastic'],
                ['MACD', 'MACD'],
                ['BOLLINGER', 'Bollinger Band'],
                ['EMA', 'EMA'],
                ['SMA', 'SMA'],
                ['CANDLE_PATTERN', 'Open=Low / Candle']
              ] as Array<[BacktestIndicatorType, string]>
            ).map(([ind, label]) => (
              <button
                key={ind}
                type="button"
                onClick={() => handleAddRule(ind)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3 text-blue-600" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Condition Rows List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {strategy.rules.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs text-slate-500">
                No indicator conditions added yet. Ask the ChatGPT assistant or click an indicator button above to add rules.
              </div>
            ) : (
              strategy.rules.map((rule, idx) => {
                const condChoices = CONDITION_OPTIONS[rule.indicator];
                const condMeta =
                  condChoices.find((c) => c.value === rule.condition) || condChoices[0];

                return (
                  <div
                    key={rule.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      rule.enabled
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-200 bg-slate-50 opacity-60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => handleUpdateRule(rule.id, { enabled: e.target.checked })}
                        className="rounded border-slate-300 text-blue-600 cursor-pointer"
                      />
                      <span className="text-[11px] font-mono text-slate-400 w-5">
                        #{idx + 1}
                      </span>

                      {/* Indicator Selector */}
                      <select
                        value={rule.indicator}
                        onChange={(e) => {
                          const newInd = e.target.value as BacktestIndicatorType;
                          const def = createDefaultRule(newInd);
                          handleUpdateRule(rule.id, {
                            indicator: newInd,
                            condition: def.condition,
                            period: def.period,
                            period2: def.period2,
                            signalPeriod: def.signalPeriod,
                            stdDev: def.stdDev,
                            value: def.value,
                            valueMax: def.valueMax,
                            label: undefined
                          });
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900"
                      >
                        <option value="RSI">RSI</option>
                        <option value="STOCHASTIC">Stochastic</option>
                        <option value="MACD">MACD</option>
                        <option value="BOLLINGER">Bollinger Band</option>
                        <option value="EMA">EMA</option>
                        <option value="SMA">SMA</option>
                        <option value="CANDLE_PATTERN">Open=Low / Candle</option>
                      </select>

                      {/* Condition Selector */}
                      <select
                        value={condMeta.value}
                        onChange={(e) =>
                          handleUpdateRule(rule.id, {
                            condition: e.target.value as BacktestRuleCondition,
                            label: undefined
                          })
                        }
                        className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                      >
                        {condChoices.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>

                      {/* Numeric Parameters */}
                      {condMeta.needsPeriod && (
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                          <span>{rule.indicator === 'MACD' ? 'Fast' : rule.indicator === 'STOCHASTIC' ? '%K' : 'Period'}</span>
                          <input
                            type="number"
                            min={1}
                            max={300}
                            value={rule.period ?? (rule.indicator === 'MACD' ? 12 : rule.indicator === 'BOLLINGER' ? 20 : 14)}
                            onChange={(e) =>
                              handleUpdateRule(rule.id, { period: Number(e.target.value) || 14, label: undefined })
                            }
                            className="w-14 px-2 py-1 rounded border border-slate-300 font-mono tabular-nums text-xs text-slate-900"
                          />
                        </label>
                      )}

                      {condMeta.needsPeriod2 && (
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                          <span>{rule.indicator === 'MACD' ? 'Slow' : rule.indicator === 'STOCHASTIC' ? '%D' : 'Slow MA'}</span>
                          <input
                            type="number"
                            min={1}
                            max={300}
                            value={rule.period2 ?? (rule.indicator === 'MACD' ? 26 : rule.indicator === 'STOCHASTIC' ? 3 : 50)}
                            onChange={(e) =>
                              handleUpdateRule(rule.id, { period2: Number(e.target.value) || 26, label: undefined })
                            }
                            className="w-14 px-2 py-1 rounded border border-slate-300 font-mono tabular-nums text-xs text-slate-900"
                          />
                        </label>
                      )}

                      {condMeta.needsSignal && (
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                          <span>Sig</span>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={rule.signalPeriod ?? 9}
                            onChange={(e) =>
                              handleUpdateRule(rule.id, { signalPeriod: Number(e.target.value) || 9, label: undefined })
                            }
                            className="w-12 px-2 py-1 rounded border border-slate-300 font-mono tabular-nums text-xs text-slate-900"
                          />
                        </label>
                      )}

                      {condMeta.needsStdDev && (
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                          <span>Std</span>
                          <input
                            type="number"
                            step="0.5"
                            min={0.5}
                            max={5}
                            value={rule.stdDev ?? 2}
                            onChange={(e) =>
                              handleUpdateRule(rule.id, { stdDev: Number(e.target.value) || 2, label: undefined })
                            }
                            className="w-14 px-2 py-1 rounded border border-slate-300 font-mono tabular-nums text-xs text-slate-900"
                          />
                        </label>
                      )}

                      {condMeta.needsValue && (
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                          <span>{condMeta.needsMax ? 'Min' : 'Val'}</span>
                          <input
                            type="number"
                            step="any"
                            value={rule.value ?? 50}
                            onChange={(e) =>
                              handleUpdateRule(rule.id, { value: Number(e.target.value), label: undefined })
                            }
                            className="w-16 px-2 py-1 rounded border border-slate-300 font-mono tabular-nums text-xs text-slate-900"
                          />
                        </label>
                      )}

                      {condMeta.needsMax && (
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                          <span>Max</span>
                          <input
                            type="number"
                            step="any"
                            value={rule.valueMax ?? 75}
                            onChange={(e) =>
                              handleUpdateRule(rule.id, { valueMax: Number(e.target.value), label: undefined })
                            }
                            className="w-16 px-2 py-1 rounded border border-slate-300 font-mono tabular-nums text-xs text-slate-900"
                          />
                        </label>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveRule(rule.id)}
                        className="ml-auto p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                        title="Remove condition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Progress Footer inside Visual Builder */}
          {(isRunning || progress.total > 0) && (
            <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/80 rounded-b-xl">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-700 mb-1.5">
                <span>
                  {isRunning ? 'Scanning Dhan HQ Historical Data...' : 'Scan Complete'} ·{' '}
                  <strong>{progress.scanned}</strong> / {progress.total} CSV stocks
                </span>
                <span>
                  Matched: <strong className="text-emerald-700">{results.length}</strong> stocks ·{' '}
                  <strong className="text-blue-700">{results.reduce((s, r) => s + r.matchCount, 0)}</strong> dates
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{
                    width: `${progress.total > 0 ? Math.round((progress.scanned / progress.total) * 100) : 0}%`
                  }}
                />
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Run Error Disclosure */}
      {runError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs text-rose-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{runError}</span>
          </div>
          {runError.toLowerCase().includes('credential') && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-1 rounded-lg bg-rose-700 text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              Open Settings
            </button>
          )}
        </div>
      )}

      {/* Results Section: List Each Stock with All Matching Dates & Metrics */}
      <section className="bg-white border border-slate-200 rounded-xl">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Backtest Results — Matching Stocks & Dates
            </h3>
            <p className="text-xs text-slate-600 font-mono tabular-nums">
              {hasRunOnce
                ? `Matched Stocks: ${displayedResults.length} · Total Matching Dates: ${totalDateHits} · Lookback: ${strategy.days}d · Timeframe: ${strategy.timeframe === '15m' ? strategy.candleScope.replace(/_/g, ' ') : 'Daily'}`
                : 'Ready to scan Dhan HQ historical candles for your CSV stock universe.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={resultSearch}
                onChange={(e) => setResultSearch(e.target.value)}
                placeholder="Filter matched stocks..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <select
              value={resultSort}
              onChange={(e) => setResultSort(e.target.value as 'hits' | 'latest' | 'symbol')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="hits">Sort: Most Matching Dates</option>
              <option value="latest">Sort: Latest Trigger Date</option>
              <option value="symbol">Sort: Symbol A–Z</option>
            </select>

            {displayedResults.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  {expandedSymbols.size === displayedResults.length ? 'Collapse All' : 'Expand All'}
                </button>
                <button
                  type="button"
                  onClick={handleExportResultsCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Non-fatal Symbol Errors Summary */}
        {symbolErrors.length > 0 && (
          <div className="px-4 py-2 border-b border-slate-200 bg-slate-50 text-xs text-slate-600 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span>
                {symbolErrors.length} CSV symbol(s) returned no historical data or failed to map a Dhan Security ID.
              </span>
              <button
                type="button"
                onClick={() => setShowErrorList((v) => !v)}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                {showErrorList ? 'Hide Details' : 'View Skipped Symbols'}
              </button>
            </div>
            {showErrorList && (
              <div className="max-h-32 overflow-y-auto font-mono text-[11px] text-slate-700 pt-1 space-y-0.5">
                {symbolErrors.map((e, idx) => (
                  <div key={`${e.symbol}_${idx}`}>
                    <strong>{e.symbol}</strong>: {e.error}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Populated / Loading / Empty States */}
        {isRunning && displayedResults.length === 0 ? (
          <div className="p-6 space-y-2.5">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-12 rounded-lg border border-slate-200 bg-slate-100/70 animate-pulse"
              />
            ))}
          </div>
        ) : !hasRunOnce ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              No backtest executed yet
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Ask the ChatGPT Strategy Prompt on the left or configure your RSI, Stochastic, MACD, Bollinger Band, EMA/SMA, and Open=Low/High rules on the right, then run the scan over your CSV stock list.
            </p>
          </div>
        ) : displayedResults.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              0 CSV stocks matched all conditions over the last {strategy.days} days
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Try widening your lookback days, switching combine logic from ALL (AND) to ANY (OR), relaxing an RSI/Stochastic threshold, or changing Candle Evaluation from Opening 15m to Any 15m Candle.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {displayedResults.map((stk) => {
              const isExpanded = expandedSymbols.has(stk.symbol);
              const matchingWatchlistItem = watchlistStocks.find(
                (w) => w.symbol.toUpperCase() === stk.symbol.toUpperCase()
              );

              return (
                <div key={stk.symbol} className="bg-white">
                  {/* Stock Accordion Summary Row */}
                  <div
                    onClick={() => toggleExpandSymbol(stk.symbol)}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sm text-slate-900">
                            {stk.symbol}
                          </span>
                          <span className="text-xs text-slate-500">{stk.companyName}</span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          Latest Match: <strong className="text-slate-800">{stk.latestMatchDate}</strong> ·
                          Bullish Hits: <strong className="text-emerald-700">{stk.bullishCount}</strong> ·
                          Bearish Hits: <strong className="text-rose-700">{stk.bearishCount}</strong> ·
                          Candles Evaluated: {stk.candlesAnalyzed}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{stk.matchCount} matching date{stk.matchCount === 1 ? '' : 's'}</span>
                      </span>
                      {matchingWatchlistItem && onSelectStockDetail && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectStockDetail(matchingWatchlistItem);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          Stock Chart
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded All-Matching-Dates Metrics Table */}
                  {isExpanded && (
                    <div className="px-4 pb-4 overflow-x-auto">
                      <table className="w-full text-xs border-collapse border border-slate-200">
                        <thead>
                          <tr className="bg-slate-50 text-slate-600 text-[11px] uppercase tracking-wider border-b border-slate-200">
                            <th className="py-2 px-2.5 text-left font-semibold">Date</th>
                            <th className="py-2 px-2.5 text-left font-semibold">Candle</th>
                            <th className="py-2 px-2.5 text-left font-semibold">Dir</th>
                            <th className="py-2 px-2.5 text-right font-semibold">Open</th>
                            <th className="py-2 px-2.5 text-right font-semibold">High</th>
                            <th className="py-2 px-2.5 text-right font-semibold">Low</th>
                            <th className="py-2 px-2.5 text-right font-semibold">Close</th>
                            <th className="py-2 px-2.5 text-right font-semibold">Chg %</th>
                            <th className="py-2 px-2.5 text-right font-semibold">RSI(14)</th>
                            <th className="py-2 px-2.5 text-right font-semibold">Stoch %K/%D</th>
                            <th className="py-2 px-2.5 text-right font-semibold">MACD / Sig</th>
                            <th className="py-2 px-2.5 text-right font-semibold">BB (L / U)</th>
                            <th className="py-2 px-2.5 text-right font-semibold">EMA 20 / 50</th>
                            <th className="py-2 px-2.5 text-right font-semibold">SMA 200</th>
                            <th className="py-2 px-2.5 text-left font-semibold">Matched Rules</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                          {stk.matches.map((m, mIdx) => (
                            <tr key={`${stk.symbol}_${m.date}_${m.time}_${mIdx}`} className="hover:bg-slate-50/90 h-[38px]">
                              <td className="py-1.5 px-2.5 text-left font-semibold text-slate-900 whitespace-nowrap">
                                {m.date}
                              </td>
                              <td className="py-1.5 px-2.5 text-left text-slate-600 whitespace-nowrap">
                                {m.time}
                              </td>
                              <td
                                className={`py-1.5 px-2.5 text-left font-bold whitespace-nowrap ${
                                  m.direction === 'BULLISH' ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {m.direction}
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-700">
                                {m.open.toFixed(2)}
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-700">
                                {m.high.toFixed(2)}
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-700">
                                {m.low.toFixed(2)}
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-semibold text-slate-900">
                                {m.close.toFixed(2)}
                              </td>
                              <td
                                className={`py-1.5 px-2.5 text-right font-semibold ${
                                  m.changePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {m.changePct >= 0 ? '+' : ''}
                                {m.changePct.toFixed(2)}%
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-900 font-semibold">
                                {m.metrics.rsi !== null ? m.metrics.rsi.toFixed(1) : '—'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-700 whitespace-nowrap">
                                {m.metrics.stochK !== null ? m.metrics.stochK.toFixed(1) : '—'} /{' '}
                                {m.metrics.stochD !== null ? m.metrics.stochD.toFixed(1) : '—'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-700 whitespace-nowrap">
                                {m.metrics.macd !== null ? m.metrics.macd.toFixed(2) : '—'} /{' '}
                                {m.metrics.macdSignal !== null ? m.metrics.macdSignal.toFixed(2) : '—'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-700 whitespace-nowrap">
                                {m.metrics.bbLower !== null ? m.metrics.bbLower.toFixed(1) : '—'} /{' '}
                                {m.metrics.bbUpper !== null ? m.metrics.bbUpper.toFixed(1) : '—'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-700 whitespace-nowrap">
                                {m.metrics.emas['20'] !== undefined ? m.metrics.emas['20'].toFixed(1) : '—'} /{' '}
                                {m.metrics.emas['50'] !== undefined ? m.metrics.emas['50'].toFixed(1) : '—'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right text-slate-700 whitespace-nowrap">
                                {m.metrics.smas['200'] !== undefined ? m.metrics.smas['200'].toFixed(1) : '—'}
                              </td>
                              <td className="py-1.5 px-2.5 text-left font-sans text-[11px] text-slate-700 min-w-[190px]">
                                {m.matchedRules.join(' · ')}
                                {m.metrics.isOpenEqualLow ? ' · Open=Low' : ''}
                                {m.metrics.isOpenEqualHigh ? ' · Open=High' : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
