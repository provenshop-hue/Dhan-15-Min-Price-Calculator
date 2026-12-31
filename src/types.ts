export interface StockCalculated {
  id: string;
  companyName: string;
  screenerUrl: string;
  symbol: string;
  lotSizeJun2026: number | null;
  lotSizeJul2026: number | null;
  lotSizeAug2026: number | null;
  securityId?: string;
  exchangeSegment?: 'NSE_EQ' | 'NSE_FNO' | string;
  
  // 15-min Candle Data
  openPrice?: number | null;
  closePrice?: number | null;
  highPrice?: number | null;
  lowPrice?: number | null;
  dayHigh?: number | null;
  dayLow?: number | null;
  ltp?: number | null;
  first15mOpen?: number | null;
  first15mClose?: number | null;
  first15mHigh?: number | null;
  first15mLow?: number | null;
  first1mOpen?: number | null;
  first1mHigh?: number | null;
  first1mLow?: number | null;
  first1mClose?: number | null;
  post930OneMinCandles?: OneMinCandlePoint[];
  volume?: number | null;
  volumeRatio?: number | null;
  volumeSpike?: boolean | null;
  candleTimestamp?: string | null;
  previousClose?: number | null;
  previousDayHigh?: number | null;
  previousDayLow?: number | null;

  // Gann Calculated Values
  openCalc?: number | null; // ((sqrt(open) * 15) - 15) % 15
  closeCalc?: number | null; // ((sqrt(close) * 15) - 15) % 15
  totalCalc?: number | null; // openCalc + closeCalc
  
  // Gann Square of 9 Levels
  buyAbove?: number | null;
  sellBelow?: number | null;
  targetsUp?: number[];
  targetsDown?: number[];
  trend?: 'Very Bullish' | 'Bullish' | 'Very Bearish' | 'Bearish' | 'Neutral' | null;
  pctChange?: number | null;
  gannScore?: number | null;
  rsi?: number | null;
  adx?: number | null;
  stochasticK?: number | null;
  rsiTimeline?: RsiIntradayPoint[];
  vwap?: number | null;
  vwapStatus?: 'Above' | 'Below' | 'At' | null;

  // Open = Low / Open = High / High = Close Intraday Pattern Flags
  isOpenEqualLow?: boolean;
  isOpenEqualHigh?: boolean;
  isHighEqualClose?: boolean;
  openLowDiffPct?: number | null;
  openHighDiffPct?: number | null;

  // Fibonacci 38.2% Retracement
  fib382Bull?: number | null;
  fib382Bear?: number | null;
  fibPullbackPct?: number | null;
  fibStatus?: 'Retraced Yes' | 'Approaching 38.2%' | 'No Retracement' | null;
  isFib382Retrace?: boolean;
  fib382Time?: string | null;

  // Fetch status
  fetchedDate?: string;
  isFetched?: boolean;
  isLoading?: boolean;
  error?: string | null;
  isManual?: boolean;
  hasRetestedAndBounced?: boolean;
  retestTime?: string;
  bounceTime?: string;
  hasFailedRetest?: boolean;
  failTime?: string;
  failReason?: string;
  hasFailedStock?: boolean;
  failedFilterType?: string;
  failureReason?: string;
  failureTime?: string;
  hasImmediateBounce?: boolean;
  immediateRetestTime?: string;
  immediateBounceTime?: string;
  hasOrbLowBounce?: boolean;
  orbLowBounceTime?: string;
  hasBounceAfterDip?: boolean;
  bounceAfterDipTime?: string;
  hasBounceAfterDown?: boolean;
  bounceAfterDownTime?: string;
  hasBounceLowerBb?: boolean;
  bounceLowerBbTime?: string;
  hasOrbBreakNoReversal?: boolean;
  orbBreakNoReversalTime?: string;
  hasOrbSuper?: boolean;
  orbSuperBreakTime?: string;
  hasOrbSuperForming?: boolean;
  hasLowerBbOrbBreak?: boolean;
  lowerBbOrbBreakTime?: string;
  lowerBbOpeningRsi?: number;
  lowerBbOpeningOpen?: number;
  lowerBbOpeningHigh?: number;
  lowerBbOpeningLow?: number;
  lowerBbOpeningClose?: number;
  lowerBbR1Level?: number;
  lowerBbR1Status?: string;
  hasPriorityBbBreak?: boolean;
  priorityBbBreakTime?: string;
  hasTinyWick?: boolean;
  tinyWickTime?: string;
  tinyWickRsi?: number;
  hasGapUpOrb?: boolean;
  gapUpOrbTime?: string;
  hasOrbRocketBounce?: boolean;
  orbRocketBounceTime?: string;
  hasStrongBullishBounce?: boolean;
  hasStrongBearishBounce?: boolean;
  strongBounceEntryTime?: string;
  strongBounceDetails?: {
    entryPrice: number;
    stopLoss: number;
    target: number;
    rrRatio: string;
    passedFilters: string[];
    failedFilters: string[];
    reversalRiskStatus: string;
  };
  hasSuperOrbLowBreak?: boolean;
  superOrbLowBreakTime?: string;
  superOrbLowRsi?: number;
  superOrbLowS1Level?: number;
  superOrbLowS1Status?: string;
  superOrbLowAboveS1Pct?: number;
  superOrbLowSupertrendLine?: number;
  superOrbLowBbLower?: number;
  superOrbLowOpeningOpen?: number;
  superOrbLowOpeningHigh?: number;
  superOrbLowOpeningLow?: number;
  superOrbLowOpeningClose?: number;
  hasNiftyOrbBreak?: boolean;
  niftyOrbDirection?: 'BULLISH' | 'BEARISH' | null;
  niftyOrbBreakTime?: string;
  extremeOrbRocketStatus?: 'EXTREME BULLISH' | 'EXTREME BEARISH' | 'NO TRADE';
  extremeOrbRocketDetails?: {
    bodyPct: number;
    wickPct: number;
    volumeRatio: number;
    rsi: number;
    adx: number;
    isBullishSlope: boolean;
    hasRetest: boolean;
    hasConfirmation: boolean;
    stopLoss: number;
    target: number;
    rrRatio: string;
    timestamp: string;
  };
  hasBounceAndOneDirection?: boolean;
  bounceStrengthPct?: number;
  isHighQualityBullish?: boolean;
  isHighQualityBearish?: boolean;
  hqSignalStatus?: string;
  hqScore?: number;
  hqBreakDistancePct?: number;
  hqBreakDistanceAtr?: number;
  hqCandleBodyPct?: number;
  hqUpperWickPct?: number;
  hqLowerWickPct?: number;
  hqRelativeVolume?: number;
  hqVwapStatus?: string;
  hqNearestSr?: string;
  hqProposedEntry?: number;
  hqStopLoss?: number;
  hqTarget?: number;
  hqRewardRiskRatio?: string;
  hqFailedConditions?: string[];
  hqTimestamp?: string;
  hqBreakoutTime?: string;
  hqEntryTime?: string;
  hasRsiLow?: boolean;
  rsiLowValue?: number;
  rsiLowStochK?: number;
  bollingerUpper?: number | null;
  bollingerMiddle?: number | null;
  bollingerLower?: number | null;
  hasOpenLowRsiBreak?: boolean;
  openLowRsiBreakTime?: string;
  openLowRsiBreakBodyPct?: number;
  openLowRsiBreakUpperWickPct?: number;
  openLowRsiBreakRsi?: number;
  priorRsiTail?: Array<{
    timeStr: string;
    open?: number;
    high?: number;
    low?: number;
    close: number;
    rsi: number;
    rsiSma?: number | null;
  }>;
}

export type TrendFilterType =
  | 'ALL'
  | 'VERY_BULLISH'
  | 'BULLISH'
  | 'BOUNCE_930_BULLISH'
  | 'THIRD_CANDLE_BULLISH'
  | 'VERY_BEARISH'
  | 'BEARISH'
  | 'BOUNCE_930_BEARISH'
  | 'OPEN_LOW'
  | 'OPEN_HIGH'
  | 'HIGH_CLOSE'
  | 'FIB_382_RETRACE'
  | 'GANN_CALC_LESS_3'
  | 'BOTH_CALC_LESS_3'
  | 'OPEN_CALC_LESS_3'
  | 'CLOSE_CALC_LESS_3'
  | 'OPEN_2DEC_LESS_CLOSE'
  | 'OPEN_2DEC_GREATER_CLOSE'
  | 'OPEN_LESS_3_CLOSE_GREATER_10'
  | 'OPEN_GREATER_10_CLOSE_LESS_3'
  | 'BULLISH_COMBO_1'
  | 'BULLISH_COMBO_2'
  | 'BULLISH_COMBO_3'
  | 'BULLISH_COMBO_ALL'
  | 'BULLISH_COMBO_ANY'
  | 'CALCULATED';

export interface DhanApiCredentials {
  clientId: string;
  accessToken: string;
  date: string; // YYYY-MM-DD
  segment: 'NSE_EQ' | 'NSE_FNO';
  isConfigured: boolean;
}

export interface GannCalcResult {
  matchOpenPrice: number;
  matchClosePrice: number;
  openCalc: number;
  closeCalc: number;
  totalCalc: number;
  buyAbove: number;
  sellBelow: number;
  targetsUp: number[];
  targetsDown: number[];
  trend: 'Very Bullish' | 'Bullish' | 'Very Bearish' | 'Bearish' | 'Neutral';
  pctChange: number;
  gannScore: number;
  rsi?: number | null;
  adx?: number | null;
  vwap?: number | null;
  vwapStatus?: 'Above' | 'Below' | 'At' | null;
  isOpenEqualLow?: boolean;
  isOpenEqualHigh?: boolean;
  isHighEqualClose?: boolean;
  openLowDiffPct?: number | null;
  openHighDiffPct?: number | null;
  fib382Bull?: number | null;
  fib382Bear?: number | null;
  fibPullbackPct?: number | null;
  fibStatus?: 'Retraced Yes' | 'Approaching 38.2%' | 'No Retracement' | null;
  isFib382Retrace?: boolean;
  fib382Time?: string | null;
}

export interface OneMinCandlePoint {
  timeStr: string;
  hours: number;
  minutes: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface RsiIntradayPoint {
  timeStr: string; // e.g. "09:15 AM", "09:30 AM", "09:45 AM", etc.
  open?: number;
  high?: number;
  low?: number;
  close: number;
  volume?: number;
  rsi: number;
  rsiSma?: number | null;
  stochasticK?: number | null;
  bollingerUpper?: number | null;
  bollingerMiddle?: number | null;
  bollingerLower?: number | null;
  rsiDirection: 'INCREASING' | 'DECREASING' | 'FLAT';
  rsiDelta: number;
  volumeDirection?: 'INCREASING' | 'DECREASING' | 'FLAT';
  volumeDelta?: number;
  volumeDeltaPct?: number;
}

export interface RsiAiAnalysisReport {
  verdict: 'POSITIVE_BUY' | 'NEGATIVE_AVOID' | 'NEUTRAL_WAIT';
  verdictTitle: string;
  confidencePct: number;
  gradualIncreaseDetected: boolean;
  rsiTrendSummary: string;
  analysisDetails: string;
  entryPoint: string;
  exitTargets: string[];
  stopLoss: string;
  riskRewardRatio: string;
  actionableAdvice: string;
  analyzedAt: string;
}

export interface FadedStockRecord {
  id: string;
  symbol: string;
  companyName: string;
  fadeType: '100% Bullish Move' | '100% Bearish Move';
  fadedAtTime: string; // e.g. "10:25:14 AM"
  fadedAtIso: string;  // ISO timestamp for sorting
  reason: string;      // Detailed explanation of why it faded
  lastLtp: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  pctChange: number;
  vwap?: number | null;
  rsi?: number | null;
}

export type TradeTrajectoryVerdict =
  | 'PROFIT_EXPANDING'
  | 'TARGET_1_HIT'
  | 'TARGET_2_HIT'
  | 'HEALTHY_PULLBACK'
  | 'MOMENTUM_COOLING'
  | 'EXIT_INVALIDATED';

export interface FetchSnapshot {
  timeStr: string;
  isoTimestamp: string;
  price: number;
  open: number;
  high: number;
  low: number;
  trend: 'Very Bullish' | 'Bullish' | 'Very Bearish' | 'Bearish' | 'Neutral';
  rsi?: number | null;
  vwap?: number | null;
  vwapStatus?: 'Above' | 'Below' | 'At' | null;
  gannScore?: number | null;
  pctChange?: number | null;
  pnlFromTriggerPct: number;
  target1Hit: boolean;
  target2Hit: boolean;
  stopLossBreached: boolean;
}

export interface StockTradeJourney {
  stockId: string;
  symbol: string;
  companyName: string;
  signalType: 'BULLISH' | 'BEARISH';
  signalCategory: 'VERY_BULLISH' | 'BULLISH_COMBO' | 'OPEN_LOW' | 'VERY_BEARISH' | 'OPEN_HIGH';
  inceptionTime: string;
  inceptionPrice: number;
  latestPrice: number;
  currentPnLPercent: number;
  currentPnLAmount: number;
  peakPnLPercent: number;
  maxDrawdownPercent: number;
  entryPrice: number;
  target1: number;
  target2: number;
  target3: number;
  stopLoss: number;
  verdict: TradeTrajectoryVerdict;
  verdictTitle: string;
  verdictBadgeClass: string;
  confidenceScore: number;
  actionableGuidance: string;
  keySupportResistance: string;
  fetchSnapshots: FetchSnapshot[];
  totalFetchesTracked: number;
  consecutiveBullishCount: number;
  lastUpdatedTime: string;
}

export type IdealTradeTimingStatus =
  | 'PRIME_ENTRY_NOW'
  | 'BREAKOUT_SURGE'
  | 'PULLBACK_RETEST'
  | 'TARGET_PROGRESSION';

export interface IdealOptionTrade {
  stockId: string;
  symbol: string;
  companyName: string;
  spotPrice: number;
  direction: 'BULLISH_CE' | 'BEARISH_PE';
  convictionScore: number; // 0 to 100
  timingStatus: IdealTradeTimingStatus;
  timingStatusLabel: string;
  recommendedOptionStrike: string; // e.g. "RELIANCE 2900 CE"
  strikePrice: number;
  strikeStep: number;
  optionType: 'CE' | 'PE';
  moneyness: 'ATM' | 'ITM (Delta 0.65)' | 'OTM';
  strikeLadder: {
    atm: number;
    itm: number;
    otm: number;
    atmContract: string;
    itmContract: string;
    otmContract: string;
  };
  lotSize: number;
  approxOptionLtp: number;
  optionEntryRange: string;
  optionTarget1: number;
  optionTarget2: number;
  optionStopLoss: number;
  capitalRequiredPerLot: number;
  potentialGainPerLot: number;
  riskPerLot: number;
  riskRewardRatio: string;
  historicAuditConfluence: string[];
  whyThisWillProfit: string;
  stockAction: 'BUY (Long Cash / Futures)' | 'SELL (Short Cash / Futures)';
  stockBuySellAbove: number;
  stockTarget1: number;
  stockTarget2: number;
  stockStopLoss: number;
  currentSpotPnLPct: number;
  totalFetchesTracked: number;
  lastUpdated: string;
}

export type BtstGapDirection = 'GAP_UP' | 'GAP_DOWN';

export interface BtstConfluenceRule {
  id: string;
  name: string;
  passed: boolean;
  score: number;
  description: string;
}

export interface BtstPredictionItem {
  id: string;
  stockId: string;
  symbol: string;
  companyName: string;
  isIndex: boolean;
  category: 'INDEX' | 'STOCK';
  predictedDirection: BtstGapDirection;
  directionLabel: string;
  convictionScore: number; // 70 - 99%
  convictionTier: 'ULTRA_HIGH' | 'VERY_HIGH' | 'HIGH';
  
  // Price and Gap Metrics
  cmp: number;
  dayOpen: number;
  dayHigh: number;
  dayLow: number;
  dayChangePct: number;
  closeToHighPct: number; // 0-100% position in day's range
  closeToLowPct: number;
  
  // Gap Estimation
  expectedGapPctMin: number;
  expectedGapPctMax: number;
  expectedGapPointsMin: number;
  expectedGapPointsMax: number;
  estimatedOpeningPrice: number;
  
  // Indicators
  vwap?: number | null;
  vwapDistancePct?: number | null;
  rsi?: number | null;
  adx?: number | null;
  gannBuyAbove?: number | null;
  gannSellBelow?: number | null;
  isOpenEqualLow?: boolean;
  isOpenEqualHigh?: boolean;
  isHighEqualClose?: boolean;
  volumeRatio?: number | null;
  
  // Strategy Plans
  cashStrategy: {
    action: 'BUY (BTST)' | 'SELL (STBT)';
    entryWindow: string; // e.g., "3:15 PM - 3:28 PM"
    entryPrice: number;
    targetOpenPrice: number;
    overnightStopLoss: number;
    estimatedGainPct: number;
    riskPct: number;
    riskRewardRatio: string;
  };
  
  optionsStrategy: {
    recommendedContract: string; // e.g. "NIFTY 24600 CE" or "HDFCBANK 1660 CE"
    optionType: 'CE' | 'PE';
    strikePrice: number;
    strikeStep: number;
    lotSize: number;
    approxEntryPremium: number;
    expectedGapOpenPremium: number;
    optionStopLoss: number;
    estProfitPerLot: number;
    estRiskPerLot: number;
    capitalRequiredPerLot: number;
    riskRewardRatio: string;
  };
  
  // AI & Quantitative Synthesis
  aiHeadline: string;
  aiThesis: string;
  institutionalFlowVerdict: string;
  morningExitGuidance: string;
  confluenceRules: BtstConfluenceRule[];
  rulesPassedCount: number;
  rulesTotalCount: number;
  
  lastAnalyzedTime: string;
}

export type InstrumentType = 'EQUITY' | 'CALL_OPTION' | 'PUT_OPTION' | 'FUTURES';
export type PositionSide = 'LONG' | 'SHORT';
export type TradeActionAdvice =
  | 'HOLD_FOR_PROFIT'
  | 'BOOK_PROFIT'
  | 'AVERAGE_PULLBACK'
  | 'EXIT_CUT_LOSS'
  | 'TIGHTEN_STOP_LOSS'
  | 'MONITOR_CLOSELY';

export interface UserTrackedTrade {
  id: string;
  symbol: string;
  companyName: string;
  instrumentType: InstrumentType;
  positionSide: PositionSide; // 'LONG' | 'SHORT'
  
  // Option specific fields
  strikePrice?: number | null;
  optionType?: 'CE' | 'PE' | null;
  expiryDate?: string | null;
  
  // Entry Details
  entryPrice: number; // Entry rate user took
  quantity: number; // Shares or total option contracts
  lots?: number | null;
  lotSize?: number | null;
  entryDate: string; // YYYY-MM-DD
  entryTime: string; // HH:MM AM/PM
  entryNotes?: string;
  strategyTag?: string; // e.g. "15m Bounce", "Gann Breakout", "RSI Dip", "BTST", "Custom"
  
  // User Set Targets / SL
  userStopLoss?: number | null;
  userTarget?: number | null;
  
  // Live Market State (Refreshed via Dhan API every 5 mins)
  stockCMP: number; // Underlying Stock Current Market Price
  optionCMP?: number | null; // Option CMP (Live/Calculated)
  effectiveCMP: number; // CMP used for P&L (stockCMP for equity/fut, optionCMP for options)
  
  // Real-time P&L
  unrealizedPnL: number; // ₹ Total gain/loss
  unrealizedPnLPct: number; // % Gain/loss
  pointsDiff: number; // Points gained/lost per share/contract
  investedCapital: number; // Total amount invested (entryPrice * quantity)
  currentValue: number; // Current value (effectiveCMP * quantity)
  
  // High / Low Peak Journey
  highestPriceSinceEntry: number;
  lowestPriceSinceEntry: number;
  maxProfitAchieved: number;
  maxDrawdownAchieved: number;
  
  // Smart Success Advisory & Guidance
  advice: TradeActionAdvice;
  adviceBadgeClass: string;
  adviceHeadline: string;
  adviceDetails: string;
  confidenceScore: number; // 0 - 100%
  healthScore: number; // 0 - 100% trade health
  
  // Actionable Guidance Steps
  suggestedAction: string; // e.g. "Hang on for Target 2", "Add 1 lot at ₹X pullback", "Book 50% profit", "Exit now"
  suggestedTrailingSL?: number | null;
  suggestedAveragePrice?: number | null;
  suggestedAverageQty?: number | null;
  newAveragePrice?: number | null;
  distanceToTargetPct?: number | null;
  distanceToStopLossPct?: number | null;
  riskRewardRatio?: string;
  
  // Technical Signals from Underlying
  stockTrend?: 'Very Bullish' | 'Bullish' | 'Very Bearish' | 'Bearish' | 'Neutral' | null;
  stockRsi?: number | null;
  stockVwap?: number | null;
  gannBuyAbove?: number | null;
  gannSellBelow?: number | null;
  gannTarget1?: number | null;
  gannTarget2?: number | null;
  gannTarget3?: number | null;
  
  // Timestamps & Status
  lastUpdated: string;
  status: 'OPEN' | 'CLOSED';
  closedAt?: string | null;
  exitPrice?: number | null;
  realizedPnL?: number | null;
  realizedPnLPct?: number | null;
  closingReason?: string | null;

  // Detailed Technical Indicators & Calculated Signals
  rsiValue?: number;
  rsiStatus?: string;
  rsiTrajectory?: 'RISING' | 'FALLING' | 'FLAT';
  volume?: number;
  volumeRatio?: number;
  volumeStatus?: 'SURGE' | 'HIGH' | 'NORMAL' | 'LOW';
  buyerPressurePct?: number;
  sellerPressurePct?: number;
  macdLine?: number;
  macdSignal?: number;
  macdHistogram?: number;
  macdStatus?: string;
  macdSignalColor?: 'GREEN' | 'RED' | 'YELLOW';
  ema9?: number;
  ema21?: number;
  emaAlignment?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  vwapDistancePct?: number;
  confluenceScore?: number;
  confluenceMax?: number;
  holdExitVerdict?: 'HOLD' | 'EXIT' | 'BOOK_PARTIAL' | 'AVERAGE';
  verdictConfidence?: number;
  indicatorChecklist?: {
    name: string;
    value: string;
    verdict: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    description: string;
  }[];
  reasonsToHold?: string[];
  reasonsToExit?: string[];

  // Smart Averaging Guidance Engine
  averagingGuidance?: AveragingGuidanceData;

  // AI Trading Companion (Friend/Co-Pilot Mode)
  companionAdvice?: TradingCompanionData;
}

export interface TradingCompanionData {
  friendGreeting: string; // e.g. "Hey friend, stay calm! Bulls are firmly holding the line."
  overallStatus: 'HOLD_STRONG' | 'WAIT_PATIENTLY' | 'SCALE_IN_AVERAGE' | 'TAKE_PROFIT' | 'PROTECT_CAPITAL_EXIT';
  verdictTitle: string; // e.g. "🤝 STRONG HOLD — High Probability Setup"
  friendlySummary: string; // Conversational story of current trade health
  
  // RSI & Volume Companion Coach
  rsiCoach: {
    value: number;
    trajectory: 'RISING' | 'FALLING' | 'FLAT';
    statusText: string;
    friendlyExplanation: string; // Plain-English friendly interpretation
  };
  volumeCoach: {
    ratio: number;
    buyerPressurePct: number;
    sellerPressurePct: number;
    volumeStatus: 'SURGE' | 'HIGH' | 'NORMAL' | 'LOW';
    friendlyExplanation: string; // Plain-English friendly interpretation
  };

  // Best Place to Exit Plan
  exitPlan: {
    bestTargetPrice: number;
    bestTargetLabel: string;
    expectedProfit: number;
    expectedProfitPct: number;
    partialExitTrigger: string; // e.g. "Book 50% at ₹62.00, trail rest"
    hardStopLoss: number;
    trailingStopLoss: number;
    exitStrategyAdvice: string;
  };

  // Best Price to Average & Quantity
  averagingPlan: {
    isRecommended: boolean;
    recommendationLabel: string; // e.g. "Optimal Scale-In Dip", "Wait for Support Bounce", "Do Not Add"
    bestPrice: number;
    bestPriceZone: string; // e.g. "₹48.00 - ₹49.50"
    bestQuantity: number;
    bestLots?: number;
    capitalNeeded: number;
    newAveragePrice: number;
    breakevenDropPct: number;
    friendlyTip: string;
  };

  // Emotional & Discipline Coaching
  emotionalCoaching: string;
  speechSummary: string; // Optimized text for voice synthesis
}

export interface AveragingStrategyOption {
  name: string; // "Equal 1x (Recommended)", "Conservative 0.5x", "Aggressive 2x"
  ratio: number; // 1.0, 0.5, 2.0
  addQuantity: number;
  addLots?: number;
  addPrice: number;
  capitalRequired: number;
  newAveragePrice: number;
  newTotalQuantity: number;
  reductionInBreakevenPct: number; // e.g. -8.5%
  revisedRiskReward: string;
  revisedStopLoss: number;
}

export interface AveragingGuidanceData {
  status: 'RECOMMENDED' | 'WAIT_FOR_TRIGGER' | 'DO_NOT_AVERAGE' | 'PYRAMID_ON_STRENGTH';
  statusBadge: string;
  statusHeadline: string;
  recommendedPrice: number;
  recommendedPriceRange: string; // e.g. "₹47.50 - ₹49.20"
  recommendedQuantity: number;
  recommendedLots?: number;
  newAveragePrice: number;
  capitalRequired: number;
  breakevenReductionPct: number; // % dropped in breakeven
  hardStopLoss: number;
  maxDrawdownRisk: number; // Max loss if SL hit on combined position
  reason: string;
  technicalSupportLevel: string; // e.g. "Intraday VWAP (₹2,910) / Gann S1"
  strategies: AveragingStrategyOption[];
  isSafeToAverage: boolean;
}

export type CapitalStageType = 'MICRO_GROWTH' | 'CAPITAL_COMPOUNDER' | 'PRO_POSITION_SCALER' | 'INSTITUTIONAL_ELITE';

export interface CapitalJourneyMilestone {
  stageName: string;
  targetCapital: number;
  targetProfitGain: number;
  maxLotsAllowed: number;
  maxPositionsAllowed: number;
  status: 'ACTIVE' | 'UPCOMING' | 'COMPLETED';
  description: string;
}

export interface UserCapitalProfile {
  totalTradingCapital: number; // User configurable bankroll (e.g. ₹1,00,000)
  deployedCapital: number; // Deployed in active open trades
  freeCashCapital: number; // Unallocated cash balance
  reservedAveragingBuffer: number; // 35% suggested allocation for tactical averaging
  emergencyRiskBuffer: number; // 15% safety buffer
  stage: CapitalStageType;
  stageTitle: string;
  stageDescription: string;
  nextMilestoneCapital: number;
  progressToNextMilestonePct: number;
  maxRiskPerTradeAmount: number;
  maxRiskPerTradePct: number; // e.g. 2%
  recommendedMaxActiveTrades: number;
  recommendedMaxLotSize: number;
  milestones: CapitalJourneyMilestone[];
  journeyActionableRules: string[];
  friendJourneyAdvice: string;
}

export interface JourneyTimelineStep {
  stepIndex: number;
  timeStr: string; // e.g. "09:15 AM", "09:20 AM"
  minutesElapsed: number; // 0, 5, 10, 15...
  price: number;
  pointsDiff: number;
  pnl: number;
  pnlPct: number;
  rsi: number;
  rsiTrajectory: 'RISING' | 'FALLING' | 'FLAT';
  volumeRatio: number;
  buyerPressurePct: number;
  vwap: number;
  isAboveVwap: boolean;
  verdictAction: 'STRONG_HOLD' | 'WAIT_PATIENTLY' | 'SCALE_IN_AVERAGE' | 'BOOK_PARTIAL_PROFIT' | 'EXIT_CAPITAL_PRESERVATION';
  verdictBadge: string;
  friendGuidanceMessage: string;
  actionCallout: string;
  isMilestone: boolean;
  milestoneTag?: string; // e.g. "🎯 Target 1 Achieved", "⚖️ Support Bounce & Averaging Trigger"
}

export interface StockJourneyTimelineConfig {
  tradeId: string;
  symbol: string;
  isEnabled: boolean; // Enable / disable 5-minute journey tracking
  timelineStartTime: string; // e.g. "09:15"
  timelineIntervalMinutes: number; // 5
  autoIterateEnabled: boolean;
  lastSimulatedStepIndex: number;
}

export interface StockJourneyData {
  config: StockJourneyTimelineConfig;
  trade: UserTrackedTrade;
  steps: JourneyTimelineStep[];
  totalSteps: number;
  activeStepIndex: number;
  overallJourneySummary: string;
  journeyOutcome: 'IN_PROGRESS' | 'TARGET_HIT' | 'AVERAGED_REBOUND' | 'STOP_LOSS_PRESERVED';
}

// ============================================================================
// AI Strategy Backtester (ChatGPT-Style Dhan HQ Query Module)
// ============================================================================

export type BacktestTimeframe = '15m' | 'daily';
export type BacktestCandleScope = 'opening_15m' | 'any_candle' | 'session_close';
export type BacktestDirection = 'BULLISH' | 'BEARISH' | 'BOTH';
export type BacktestLogicOperator = 'AND' | 'OR';

export type BacktestIndicatorType =
  | 'RSI'
  | 'STOCHASTIC'
  | 'MACD'
  | 'BOLLINGER'
  | 'EMA'
  | 'SMA'
  | 'CANDLE_PATTERN';

export type BacktestRuleCondition =
  // Numeric / RSI
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'crosses_above'
  | 'crosses_below'
  // Stochastic
  | 'stoch_k_gt'
  | 'stoch_k_lt'
  | 'stoch_k_between'
  | 'stoch_d_gt'
  | 'stoch_d_lt'
  | 'stoch_k_cross_above_d'
  | 'stoch_k_cross_below_d'
  | 'stoch_overbought'
  | 'stoch_oversold'
  // MACD
  | 'macd_cross_above_signal'
  | 'macd_cross_below_signal'
  | 'macd_above_signal'
  | 'macd_below_signal'
  | 'macd_above_zero'
  | 'macd_below_zero'
  | 'macd_hist_positive'
  | 'macd_hist_negative'
  | 'macd_hist_rising'
  // Bollinger Bands
  | 'bb_close_above_upper'
  | 'bb_close_below_lower'
  | 'bb_high_above_upper'
  | 'bb_low_below_lower'
  | 'bb_close_above_middle'
  | 'bb_close_below_middle'
  | 'bb_cross_above_upper'
  | 'bb_cross_below_lower'
  | 'bb_cross_above_middle'
  | 'bb_cross_below_middle'
  // EMA & SMA
  | 'price_above_ma'
  | 'price_below_ma'
  | 'price_cross_above_ma'
  | 'price_cross_below_ma'
  | 'ma_above_ma2'
  | 'ma_below_ma2'
  | 'ma_cross_above_ma2'
  | 'ma_cross_below_ma2'
  // Candle Patterns & Open=Low / Open=High
  | 'open_equal_low'
  | 'open_equal_high'
  | 'high_equal_close'
  | 'bullish_candle'
  | 'bearish_candle'
  | 'body_pct_gte'
  | 'breakout_pct_gte'
  | 'volume_spike';

export interface BacktestRule {
  id: string;
  enabled: boolean;
  indicator: BacktestIndicatorType;
  condition: BacktestRuleCondition;
  period?: number;
  period2?: number;
  signalPeriod?: number;
  stdDev?: number;
  value?: number;
  valueMax?: number;
  label?: string;
}

export interface BacktestStrategy {
  days: number;
  timeframe: BacktestTimeframe;
  candleScope: BacktestCandleScope;
  direction: BacktestDirection;
  logic: BacktestLogicOperator;
  rules: BacktestRule[];
}

export interface BacktestMatchMetrics {
  rsi: number | null;
  stochK: number | null;
  stochD: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  emas: Record<string, number>;
  smas: Record<string, number>;
  isOpenEqualLow: boolean;
  isOpenEqualHigh: boolean;
  bodyPct: number;
}

export interface BacktestDateMatch {
  date: string;
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  changePct: number;
  direction: 'BULLISH' | 'BEARISH';
  metrics: BacktestMatchMetrics;
  matchedRules: string[];
}

export interface BacktestStockResult {
  symbol: string;
  companyName: string;
  securityId?: string;
  matchCount: number;
  bullishCount: number;
  bearishCount: number;
  latestMatchDate: string;
  candlesAnalyzed: number;
  matches: BacktestDateMatch[];
}

export interface BacktestSymbolError {
  symbol: string;
  error: string;
}

export interface BacktestChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: string;
  parsedSummary?: string;
  appliedRuleCount?: number;
}

// ============================================================================
// FII / DII Prediction & Historical Backtest Module
// ============================================================================

export type FiiDiiVerdict = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export interface FiiDiiIstGateStatus {
  istDate: string;
  istTimeDisplay: string;
  istHours: number;
  istMinutes: number;
  isWeekend: boolean;
  isAfter8PmIst: boolean;
  canFetchLiveToday: boolean;
  gateMessage: string;
  unlockCountdownText: string | null;
}

export interface FiiDiiFormulaChecks {
  fiiCashPositive: boolean;
  diiCashPositive: boolean;
  fiiIndexFuturesPositive: boolean;
  combinedCashPositive: boolean;
  fiiCashNegative: boolean;
  diiCashNegative: boolean;
  fiiIndexFuturesNegative: boolean;
  combinedCashNegative: boolean;
  bullishPassedCount: number;
  bearishPassedCount: number;
}

export type FiiDiiCompositeTrend =
  | 'STRONG BULLISH'
  | 'BULLISH'
  | 'NEUTRAL'
  | 'BEARISH'
  | 'STRONG BEARISH';

export interface FiiDiiDailyPrediction {
  date: string; // YYYY-MM-DD
  displayDate: string;
  fiiCash: number; // ₹ Cr Net
  fiiCashBuy?: number | null;
  fiiCashSell?: number | null;
  diiCash: number; // ₹ Cr Net
  diiCashBuy?: number | null;
  diiCashSell?: number | null;
  combinedCash: number; // fiiCash + diiCash
  fiiIndexFutures: number; // ₹ Cr Net
  fiiIndexFuturesBuy?: number | null;
  fiiIndexFuturesSell?: number | null;
  fiiStockFutures: number | null; // ₹ Cr Net
  fiiStockFuturesBuy?: number | null;
  fiiStockFuturesSell?: number | null;
  fiiIndexOptions: number | null; // ₹ Cr Net
  fiiIndexOptionsBuy?: number | null;
  fiiIndexOptionsSell?: number | null;
  fiiLongShortRatio?: number | null; // Future Index Long / Short
  fiiLongRatioPct?: number | null; // % Long out of (Long + Short)
  fiiIndexFutureLong?: number | null;
  fiiIndexFutureShort?: number | null;
  fiiNetCallOi?: number | null;
  fiiNetPutOi?: number | null;
  fiiNetOptionsBias?: number | null;
  clientNetIndexFutures?: number | null;
  fiiVsClientFuturesSpread?: number | null;
  fiiIndexPutLong?: number | null;
  fiiIndexCallShort?: number | null;
  proIndexCallShort?: number | null;
  proIndexPutShort?: number | null;
  niftyClose: number | null;
  niftyPrevClose: number | null;
  niftyChange: number | null;
  niftyChangePct: number | null;
  niftyEma20?: number | null;
  niftyAboveEma20?: boolean | null;
  indiaVix: number | null;
  indiaVixChangePct?: number | null;
  sp500Close?: number | null;
  sp500ChangePct?: number | null;
  rolling3dFiiCash?: number | null;
  rolling5dFiiCash?: number | null;
  verdict: FiiDiiVerdict;
  verdictLabel: string;
  verdictReason: string;
  formulaChecks: FiiDiiFormulaChecks;
  compositeTrend?: FiiDiiCompositeTrend;
  compositeScore?: number;
  compositeMaxScore?: number;
  compositeReason?: string;
  requestedDate?: string;
  resolvedFromNonTradingDay?: boolean;
  nextDayOutcome?: {
    nextTradingDate: string | null;
    nextNiftyClose: number | null;
    nextNiftyPoints: number | null;
    nextNiftyReturnPct: number | null;
    actualDirection: 'UP' | 'DOWN' | 'FLAT' | 'PENDING';
    outcome: 'CORRECT' | 'WRONG' | 'NEUTRAL' | 'PENDING';
  } | null;
  sources: {
    cashSource: string;
    futuresSource: string;
    niftySource: string;
  };
}

export interface FiiDiiLatestResponse {
  success: boolean;
  gated?: boolean;
  gateStatus: FiiDiiIstGateStatus;
  latest?: FiiDiiDailyPrediction;
  error?: string;
}

export interface FiiDiiBacktestRow {
  date: string;
  displayDate: string;
  fiiCash: number;
  diiCash: number;
  combinedCash: number;
  fiiIndexFutures: number;
  fiiStockFutures: number | null;
  fiiIndexOptions: number | null;
  fiiLongShortRatio?: number | null;
  fiiLongRatioPct?: number | null;
  fiiIndexFutureLong?: number | null;
  fiiIndexFutureShort?: number | null;
  fiiNetCallOi?: number | null;
  fiiNetPutOi?: number | null;
  fiiNetOptionsBias?: number | null;
  clientNetIndexFutures?: number | null;
  fiiVsClientFuturesSpread?: number | null;
  fiiIndexPutLong?: number | null;
  fiiIndexCallShort?: number | null;
  proIndexCallShort?: number | null;
  proIndexPutShort?: number | null;
  niftyClose: number | null;
  niftyEma20?: number | null;
  niftyAboveEma20?: boolean | null;
  indiaVix?: number | null;
  indiaVixChangePct?: number | null;
  sp500Close?: number | null;
  sp500ChangePct?: number | null;
  verdict: FiiDiiVerdict;
  verdictReason: string;
  formulaChecks: FiiDiiFormulaChecks;
  compositeTrend?: FiiDiiCompositeTrend;
  compositeScore?: number;
  compositeMaxScore?: number;
  compositeReason?: string;
  rolling3dFiiCash?: number | null;
  rolling5dFiiCash?: number | null;
  deltaLongShortRatio?: number | null;
  nextTradingDate: string | null;
  nextNiftyOpen: number | null;
  nextNiftyClose: number | null;
  nextNiftyPoints: number | null;
  nextNiftyReturnPct: number | null;
  actualDirection: 'UP' | 'DOWN' | 'FLAT' | 'PENDING';
  outcome: 'CORRECT' | 'WRONG' | 'NEUTRAL' | 'PENDING';
  isExpiryDay?: boolean;
  filteredIntent?: string;
  filteredBias?: 'STRONG_BULLISH' | 'BULLISH' | 'NEUTRAL' | 'BEARISH' | 'STRONG_BEARISH' | 'REVERSAL_WATCH';
  hedgeDivergenceScore?: number;
  hedgeClueSummary?: string;
}

export interface FiiDiiCollectiveSignal {
  label: string;
  value: string;
  impact: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  points: number;
  detail: string;
}

export interface FiiDiiCollectiveMetrics {
  totalFiiCash: number;
  avgFiiCashPerDay: number;
  fiiCashPositiveDays: number;
  fiiCashNegativeDays: number;
  rolling3dFiiCashEnd: number | null;
  rolling5dFiiCashEnd: number | null;
  totalDiiCash: number;
  totalCombinedCash: number;
  totalFiiIndexFutures: number;
  totalFiiStockFutures: number | null;
  totalFiiIndexOptions: number | null;
  startLongShortRatio: number | null;
  endLongShortRatio: number | null;
  deltaLongShortRatio: number | null;
  startLongRatioPct: number | null;
  endLongRatioPct: number | null;
  endFiiLongContracts: number | null;
  endFiiShortContracts: number | null;
  endFiiNetCallOi: number | null;
  endFiiNetPutOi: number | null;
  endFiiNetOptionsBias: number | null;
  endClientNetIndexFutures: number | null;
  endFiiVsClientSpread: number | null;
  startNiftyClose: number | null;
  endNiftyClose: number | null;
  endNiftyEma20: number | null;
  endNiftyAboveEma20: boolean | null;
  endIndiaVix: number | null;
  endIndiaVixChangePct: number | null;
  endSp500Close: number | null;
  endSp500ChangePct: number | null;
  periodNiftyPoints: number | null;
  periodNiftyReturnPct: number | null;
  compositeWinRatePct: number | null;
  compositeDirectionalWins: number;
  compositeDirectionalSignals: number;
}

export interface FiiDiiCollectiveAnalysisResponse {
  success: boolean;
  mode: 'date' | 'week' | 'range';
  requestedFromDate: string;
  requestedToDate: string;
  effectiveFromDate: string;
  effectiveToDate: string;
  sessionCount: number;
  collectiveVerdict?: FiiDiiCompositeTrend;
  collectiveScore?: number;
  collectiveMaxScore?: number;
  collectiveSummary?: string;
  metrics?: FiiDiiCollectiveMetrics;
  signals?: FiiDiiCollectiveSignal[];
  rows?: FiiDiiBacktestRow[];
  gateStatus: FiiDiiIstGateStatus;
  error?: string;
}

export interface FiiDiiBacktestSummary {
  lookbackDays: number;
  totalSessions: number;
  evaluatedSessions: number;
  bullishSignals: number;
  bullishWins: number;
  bullishWinRatePct: number | null;
  bearishSignals: number;
  bearishWins: number;
  bearishWinRatePct: number | null;
  neutralDays: number;
  totalDirectionalSignals: number;
  totalDirectionalWins: number;
  overallWinRatePct: number | null;
  avgReturnOnBullishPct: number | null;
  avgReturnOnBearishPct: number | null;
  fromDate: string;
  toDate: string;
  niftySource: string;
}

export interface FiiDiiBacktestResponse {
  success: boolean;
  summary: FiiDiiBacktestSummary;
  rows: FiiDiiBacktestRow[];
  gateStatus: FiiDiiIstGateStatus;
  error?: string;
}

export type FiiDiiChatField =
  | 'fiiCash'
  | 'diiCash'
  | 'combinedCash'
  | 'fiiIndexFutures'
  | 'fiiStockFutures'
  | 'fiiIndexOptions'
  | 'fiiLongRatioPct'
  | 'fiiLongShortRatio'
  | 'verdict'
  | 'nextNiftyReturnPct';

export type FiiDiiChatOperator = 'gt' | 'gte' | 'lt' | 'lte' | 'positive' | 'negative' | 'between' | 'eq';

export interface FiiDiiChatCondition {
  field: FiiDiiChatField;
  operator: FiiDiiChatOperator;
  value?: number;
  valueMax?: number;
  textValue?: FiiDiiVerdict;
  label?: string;
}

export interface FiiDiiChatQueryPlan {
  lookbackDays: number;
  logic: 'AND' | 'OR';
  conditions: FiiDiiChatCondition[];
  sortBy:
    | 'date_desc'
    | 'date_asc'
    | 'fiiCash_desc'
    | 'fiiCash_asc'
    | 'diiCash_desc'
    | 'diiCash_asc'
    | 'fiiIndexFutures_desc'
    | 'fiiIndexFutures_asc'
    | 'fiiStockFutures_desc'
    | 'fiiStockFutures_asc'
    | 'fiiIndexOptions_desc'
    | 'fiiIndexOptions_asc'
    | 'fiiLongRatioPct_desc'
    | 'fiiLongRatioPct_asc'
    | 'combinedCash_desc'
    | 'combinedCash_asc';
  limit?: number | null;
  explanation: string;
}

export interface FiiDiiChatResponse {
  success: boolean;
  plan?: FiiDiiChatQueryPlan;
  answerSummary?: string;
  scannedSessions?: number;
  matchedCount?: number;
  matchingWinRatePct?: number | null;
  avgNextDayReturnPct?: number | null;
  fromDate?: string;
  toDate?: string;
  rows?: FiiDiiBacktestRow[];
  error?: string;
}

export interface FiiDiiChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: string;
  result?: FiiDiiChatResponse;
}

export type FiiDiiSuperAiStance =
  | 'STRONG BULLISH'
  | 'BULLISH'
  | 'MILDLY BULLISH'
  | 'BALANCED'
  | 'MILDLY BEARISH'
  | 'BEARISH'
  | 'STRONG BEARISH';

export interface FiiDiiMacroCuePoint {
  close: number | null;
  changePct: number | null;
}

export interface FiiDiiMacroCues {
  sp500?: FiiDiiMacroCuePoint | null;
  nasdaqFutures?: FiiDiiMacroCuePoint | null;
  usdInr?: FiiDiiMacroCuePoint | null;
  dxy?: FiiDiiMacroCuePoint | null;
  brentCrude?: FiiDiiMacroCuePoint | null;
  us10yYield?: FiiDiiMacroCuePoint | null;
  niftyPrevHigh?: number | null;
  niftyPrevLow?: number | null;
  niftyPrevOpen?: number | null;
  niftyPrevRangePct?: number | null;
}

export interface FiiDiiRegimeAnalog {
  date: string;
  displayDate: string;
  similarityScore: number;
  fiiCash: number;
  fiiIndexFutures: number;
  fiiLongShortRatio: number | null;
  nextDayReturnPct: number | null;
  first60ReturnPct: number | null;
  gapPct: number | null;
}

export interface FiiDiiRegimeBaseRate {
  sampleSize: number;
  totalEvaluatedDays: number;
  matchedFactors: string[];
  baseFullDayBullishPct: number;
  baseFullDayBearishPct: number;
  avgNextDayReturnPct: number | null;
  first60SampleSize: number;
  baseFirst60BullishPct: number | null;
  baseFirst60BearishPct: number | null;
  avgFirst60MovePct: number | null;
  avgGapPct: number | null;
  gapFadeRatePct: number | null;
  first60DataSource: string;
  analogs: FiiDiiRegimeAnalog[];
}

export interface FiiDiiSuperAiContextSnapshot {
  fiiCash: number;
  diiCash: number;
  combinedCash: number;
  fiiIndexFutures: number;
  fiiStockFutures: number | null;
  fiiIndexOptions: number | null;
  fiiLongShortRatio: number | null;
  fiiLongRatioPct: number | null;
  deltaLongShortRatio: number | null;
  fiiNetCallOi: number | null;
  fiiNetPutOi: number | null;
  fiiIndexPutLong?: number | null;
  fiiIndexCallShort?: number | null;
  proIndexCallShort?: number | null;
  proIndexPutShort?: number | null;
  fiiVsClientFuturesSpread: number | null;
  niftyClose: number | null;
  niftyChangePct: number | null;
  niftyAboveEma20: boolean | null;
  indiaVix: number | null;
  indiaVixChangePct: number | null;
  sp500ChangePct: number | null;
  isExpiryDay: boolean;
  expiryLabel?: string;
  rawVerdict: FiiDiiVerdict;
  filteredIntent: string;
  filteredBias: string;
  hedgeDivergenceScore: number;
  rolling3dFiiCash: number | null;
  rolling5dFiiCash: number | null;
}

export interface FiiDiiSuperAiAnalysis {
  date: string;
  displayDate: string;
  analyzedAt: string;
  bullishPct: number;
  bearishPct: number;
  overallStance: FiiDiiSuperAiStance;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  first60MinMove: 'BULLISH' | 'BEARISH' | 'VOLATILE_NEUTRAL';
  first60MinBullishPct: number;
  first60MinBearishPct: number;
  first60MinHeadline: string;
  first60MinPlaybook: string;
  executiveSummary: string;
  bullishDrivers: string[];
  bearishDrivers: string[];
  riskWarnings: string[];
  keyLevelsAndPlan: string;
  contextSnapshot: FiiDiiSuperAiContextSnapshot;
  macroCues?: FiiDiiMacroCues;
  regimeBaseRate?: FiiDiiRegimeBaseRate;
  adjustmentNotes?: string;
  baseRateDeltaFullDay?: number | null;
  baseRateDeltaFirst60?: number | null;
  indianNewsTargetDate?: string;
  indianNewsSummary?: string;
  indianNewsSources?: Array<{ title?: string; url: string }>;
  analystLabel: string;
}

export interface FiiDiiSuperAiAnalysisResponse {
  success: boolean;
  analysis?: FiiDiiSuperAiAnalysis;
  gateStatus?: FiiDiiIstGateStatus;
  error?: string;
}

export interface FiiDiiAnalysisEvaluationRow {
  date: string;
  displayDate: string;
  nextTradingDate: string | null;
  predictedBullishPct: number;
  predictedFirst60Move: 'BULLISH' | 'BEARISH' | 'VOLATILE_NEUTRAL';
  predictedFirst60BullishPct: number;
  actualNextDayReturnPct: number | null;
  actualNextDayDirection: 'UP' | 'DOWN' | 'FLAT' | 'PENDING';
  fullDayOutcome: 'HIT' | 'MISS' | 'FLAT' | 'PENDING';
  brierFullDay: number | null;
  actualGapPct: number | null;
  actualFirst60Open: number | null;
  actualFirst60Close: number | null;
  actualFirst60ReturnPct: number | null;
  actualFirst60Direction: 'UP' | 'DOWN' | 'CHOP' | 'PENDING';
  first60Outcome: 'HIT' | 'MISS' | 'CHOP' | 'PENDING';
  brierFirst60: number | null;
}

export interface FiiDiiAnalysisScorecard {
  totalAnalyses: number;
  fullDayGradedCount: number;
  fullDayHits: number;
  fullDayMisses: number;
  fullDayHitRatePct: number | null;
  avgFullDayBrier: number | null;
  first60GradedCount: number;
  first60Hits: number;
  first60Misses: number;
  first60HitRatePct: number | null;
  avgFirst60Brier: number | null;
  rows: FiiDiiAnalysisEvaluationRow[];
}

export interface FiiDiiEvaluateAnalysesResponse {
  success: boolean;
  scorecard?: FiiDiiAnalysisScorecard;
  gateStatus?: FiiDiiIstGateStatus;
  error?: string;
}

export type DashboardTab =
  | 'gann'
  | 'gann_dashboard'
  | 'rsi_pullback'
  | 'btst'
  | 'parabolic_rally'
  | 'sector_strength'
  | 'open_high_low'
  | 'hundred_bearish'
  | 'timing_quality'
  | 'orb_breakout'
  | 'nifty_parabolic'
  | 'ema_dynamic_engine'
  | 'followed_stocks'
  | 'cpr_scanner'
  | 'super_trend_color_change'
  | 'heikin_ashi'
  | 'pdh_pdl'
  | 'killswitch'
  | 'ai_backtester'
  | 'fii_dii_prediction'
  | 'bullish_stocks'
  | 'eleven_fifteen'
  | 'rsi_50_crossover';



