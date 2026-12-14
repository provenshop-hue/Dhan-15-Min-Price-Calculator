import { GoogleGenAI, Type } from '@google/genai';
import type {
  FiiDiiBacktestRow,
  FiiDiiBacktestSummary,
  FiiDiiChatCondition,
  FiiDiiChatField,
  FiiDiiChatOperator,
  FiiDiiChatQueryPlan,
  FiiDiiChatResponse,
  FiiDiiCollectiveAnalysisResponse,
  FiiDiiCollectiveMetrics,
  FiiDiiCollectiveSignal,
  FiiDiiCompositeTrend,
  FiiDiiDailyPrediction,
  FiiDiiFormulaChecks,
  FiiDiiIstGateStatus,
  FiiDiiVerdict,
} from './types.js';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MONTHS_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseFormattedNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? round2(num) : null;
}

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  const monthIdx = Math.max(0, Math.min(11, parseInt(m, 10) - 1));
  return `${d} ${MONTHS_SHORT[monthIdx]} ${y}`;
}

function parseNseDateToIso(nseDate: string): string | null {
  // e.g. "11-Dec-2026"
  const m = String(nseDate || '')
    .trim()
    .match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!m) return null;
  const dd = m[1].padStart(2, '0');
  const mon = MONTHS_MAP[m[2].toLowerCase()];
  if (!mon) return null;
  return `${m[3]}-${mon}-${dd}`;
}

function formatIsoToNseDDMonYYYY(isoDate: string): string | null {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return null;
  const [y, m, d] = parts;
  const monthIdx = parseInt(m, 10) - 1;
  if (monthIdx < 0 || monthIdx > 11) return null;
  return `${d.padStart(2, '0')}-${MONTHS_SHORT[monthIdx]}-${y}`;
}

function epochOrTsToIstDate(tsVal: unknown): string | null {
  if (tsVal === null || tsVal === undefined) return null;
  const num = Number(tsVal);
  let dt: Date;
  if (Number.isFinite(num) && num > 0) {
    const sec = num > 1e11 ? Math.floor(num / 1000) : num;
    dt = new Date(sec * 1000);
  } else {
    dt = new Date(String(tsVal));
  }
  if (Number.isNaN(dt.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export function getIstGateStatus(nowDate: Date = new Date()): FiiDiiIstGateStatus {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(nowDate);

  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const year = map.year || '2026';
  const month = map.month || '01';
  const day = map.day || '01';
  const istDate = `${year}-${month}-${day}`;
  const rawHour = parseInt(map.hour || '0', 10);
  const istHours = rawHour === 24 ? 0 : rawHour;
  const istMinutes = parseInt(map.minute || '0', 10);
  const weekday = (map.weekday || '').toLowerCase();
  const isWeekend = weekday.startsWith('sat') || weekday.startsWith('sun');

  const istTimeDisplay = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(nowDate);

  const isAfter8PmIst = istHours >= 20;
  // Lock rule: On trading weekdays (Mon-Fri) between 09:00 AM IST and 07:59 PM IST,
  // today's institutional FII/DII data is not yet published (unlocks at 8:00 PM IST).
  const isPre8PmTradingDayWindow = !isWeekend && istHours >= 9 && istHours < 20;
  const canFetchLiveToday = !isPre8PmTradingDayWindow;

  let unlockCountdownText: string | null = null;
  let gateMessage = '';

  if (!canFetchLiveToday) {
    const minsNow = istHours * 60 + istMinutes;
    const minsAt8Pm = 20 * 60;
    const remaining = Math.max(1, minsAt8Pm - minsNow);
    const remH = Math.floor(remaining / 60);
    const remM = remaining % 60;
    unlockCountdownText = remH > 0 ? `${remH}h ${remM}m` : `${remM}m`;
    gateMessage = `Locked until 8:00 PM IST daily (${unlockCountdownText} remaining). Provisional NSE FII/DII cash & index futures data publishes after 8:00 PM IST.`;
  } else if (isAfter8PmIst) {
    gateMessage = `Post-8:00 PM IST window open (${istTimeDisplay} IST). Ready to fetch Dhan HQ NIFTY & today's FII/DII figures.`;
  } else {
    gateMessage = `Settled post-8:00 PM IST session available (${istTimeDisplay} IST). Ready to fetch latest settled Dhan HQ NIFTY & FII/DII data.`;
  }

  return {
    istDate,
    istTimeDisplay: `${istTimeDisplay} IST`,
    istHours,
    istMinutes,
    isWeekend,
    isAfter8PmIst,
    canFetchLiveToday,
    gateMessage,
    unlockCountdownText,
  };
}

export function evaluateFiiDiiFormula(
  fiiCash: number,
  diiCash: number,
  fiiIndexFutures: number
): {
  combinedCash: number;
  verdict: FiiDiiVerdict;
  verdictLabel: string;
  verdictReason: string;
  formulaChecks: FiiDiiFormulaChecks;
} {
  const combinedCash = round2(fiiCash + diiCash);

  const fiiCashPositive = fiiCash > 0;
  const diiCashPositive = diiCash > 0;
  const fiiIndexFuturesPositive = fiiIndexFutures > 0;
  const combinedCashPositive = combinedCash > 0;

  const fiiCashNegative = fiiCash < 0;
  const diiCashNegative = diiCash < 0;
  const fiiIndexFuturesNegative = fiiIndexFutures < 0;
  const combinedCashNegative = combinedCash < 0;

  const bullishPassedCount = [
    fiiCashPositive,
    diiCashPositive,
    fiiIndexFuturesPositive,
    combinedCashPositive,
  ].filter(Boolean).length;

  const bearishPassedCount = [
    fiiCashNegative,
    diiCashNegative,
    fiiIndexFuturesNegative,
    combinedCashNegative,
  ].filter(Boolean).length;

  const formulaChecks: FiiDiiFormulaChecks = {
    fiiCashPositive,
    diiCashPositive,
    fiiIndexFuturesPositive,
    combinedCashPositive,
    fiiCashNegative,
    diiCashNegative,
    fiiIndexFuturesNegative,
    combinedCashNegative,
    bullishPassedCount,
    bearishPassedCount,
  };

  if (fiiCashPositive && diiCashPositive && fiiIndexFuturesPositive && combinedCashPositive) {
    return {
      combinedCash,
      verdict: 'BULLISH',
      verdictLabel: 'Bullish for NIFTY Tomorrow',
      verdictReason: `All 4 conditions positive: FII Cash (+₹${fiiCash.toLocaleString('en-IN')} Cr), DII Cash (+₹${diiCash.toLocaleString('en-IN')} Cr), FII Index Futures (+₹${fiiIndexFutures.toLocaleString('en-IN')} Cr), and Combined Cash (+₹${combinedCash.toLocaleString('en-IN')} Cr).`,
      formulaChecks,
    };
  }

  if (fiiCashNegative && diiCashNegative && fiiIndexFuturesNegative && combinedCashNegative) {
    return {
      combinedCash,
      verdict: 'BEARISH',
      verdictLabel: 'Bearish for NIFTY Tomorrow',
      verdictReason: `All 4 conditions negative: FII Cash (-₹${Math.abs(fiiCash).toLocaleString('en-IN')} Cr), DII Cash (-₹${Math.abs(diiCash).toLocaleString('en-IN')} Cr), FII Index Futures (-₹${Math.abs(fiiIndexFutures).toLocaleString('en-IN')} Cr), and Combined Cash (-₹${Math.abs(combinedCash).toLocaleString('en-IN')} Cr).`,
      formulaChecks,
    };
  }

  const posList: string[] = [];
  const negList: string[] = [];
  (fiiCash >= 0 ? posList : negList).push(`FII Cash (${fiiCash >= 0 ? '+' : ''}₹${fiiCash.toLocaleString('en-IN')} Cr)`);
  (diiCash >= 0 ? posList : negList).push(`DII Cash (${diiCash >= 0 ? '+' : ''}₹${diiCash.toLocaleString('en-IN')} Cr)`);
  (fiiIndexFutures >= 0 ? posList : negList).push(`FII Idx Fut (${fiiIndexFutures >= 0 ? '+' : ''}₹${fiiIndexFutures.toLocaleString('en-IN')} Cr)`);
  (combinedCash >= 0 ? posList : negList).push(`Combined Cash (${combinedCash >= 0 ? '+' : ''}₹${combinedCash.toLocaleString('en-IN')} Cr)`);

  return {
    combinedCash,
    verdict: 'NEUTRAL',
    verdictLabel: 'Neutral / Mixed Flows',
    verdictReason: `Divergent signals — Positive: ${posList.join(', ') || 'None'} | Negative: ${negList.join(', ') || 'None'}. Requires all 4 positive for Bullish or all 4 negative for Bearish.`,
    formulaChecks,
  };
}

function evaluateCompositeTrend(params: {
  fiiCash: number;
  diiCash: number;
  combinedCash: number;
  fiiIndexFutures: number;
  fiiStockFutures: number | null;
  fiiLongShortRatio: number | null;
  rolling3dFiiCash?: number | null;
  deltaLongShortRatio?: number | null;
}): {
  compositeTrend: FiiDiiCompositeTrend;
  compositeScore: number;
  compositeMaxScore: number;
  compositeReason: string;
} {
  let score = 0;
  let maxScore = 4;
  const parts: string[] = [];

  // 1. FII Cash Flow conviction (±2 max)
  if (params.fiiCash > 500) {
    score += 2;
    parts.push('FII Cash >₹500Cr (+2)');
  } else if (params.fiiCash > 0) {
    score += 1;
    parts.push('FII Cash >0 (+1)');
  } else if (params.fiiCash < -500) {
    score -= 2;
    parts.push('FII Cash <-₹500Cr (-2)');
  } else if (params.fiiCash < 0) {
    score -= 1;
    parts.push('FII Cash <0 (-1)');
  } else {
    parts.push('FII Cash (0)');
  }

  // 2. 3-Day Rolling FII Cash Momentum (±2 max when available)
  if (params.rolling3dFiiCash !== null && params.rolling3dFiiCash !== undefined) {
    maxScore += 2;
    if (params.rolling3dFiiCash > 1000) {
      score += 2;
      parts.push('3D FII Sum >₹1kCr (+2)');
    } else if (params.rolling3dFiiCash > 0) {
      score += 1;
      parts.push('3D FII Sum >0 (+1)');
    } else if (params.rolling3dFiiCash < -1000) {
      score -= 2;
      parts.push('3D FII Sum <-₹1kCr (-2)');
    } else if (params.rolling3dFiiCash < 0) {
      score -= 1;
      parts.push('3D FII Sum <0 (-1)');
    } else {
      parts.push('3D FII Sum (0)');
    }
  }

  // 3. FII Index Futures (±1)
  if (params.fiiIndexFutures > 0) {
    score += 1;
    parts.push('FII Idx Fut (+1)');
  } else if (params.fiiIndexFutures < 0) {
    score -= 1;
    parts.push('FII Idx Fut (-1)');
  } else {
    parts.push('FII Idx Fut (0)');
  }

  // 4. Combined Cash aligned with FII flow (±1; avoids DII counter-trend trap)
  if (params.fiiCash > 0 && params.combinedCash > 0) {
    score += 1;
    parts.push('Aligned Cash (+1)');
  } else if (params.fiiCash < 0 && params.combinedCash < 0) {
    score -= 1;
    parts.push('Unabsorbed Selling (-1)');
  } else {
    parts.push('DII Divergent (0)');
  }

  // 5. FII Long÷Short Regime & Day-over-Day Shift (±1)
  if (params.fiiLongShortRatio !== null && params.fiiLongShortRatio !== undefined) {
    maxScore += 1;
    const dLs = params.deltaLongShortRatio ?? null;
    if (params.fiiLongShortRatio >= 1.0 || (dLs !== null && dLs >= 0.02)) {
      score += 1;
      parts.push(params.fiiLongShortRatio >= 1.0 ? 'L/S ≥1.0 (+1)' : 'L/S Rising (+1)');
    } else if (params.fiiLongShortRatio < 1.0 && dLs !== null && dLs <= -0.02) {
      score -= 1;
      parts.push('L/S Falling (-1)');
    } else {
      parts.push('L/S Steady (0)');
    }
  }

  let compositeTrend: FiiDiiCompositeTrend = 'NEUTRAL';
  if (score >= 4) compositeTrend = 'STRONG BULLISH';
  else if (score >= 2) compositeTrend = 'BULLISH';
  else if (score <= -4) compositeTrend = 'STRONG BEARISH';
  else if (score <= -2) compositeTrend = 'BEARISH';

  return {
    compositeTrend,
    compositeScore: score,
    compositeMaxScore: maxScore,
    compositeReason: `Score ${score >= 0 ? '+' : ''}${score}/${maxScore}: ${parts.join(', ')}`,
  };
}

interface MergedInstitutionalRow {
  date: string;
  fiiCash: number;
  fiiCashBuy?: number | null;
  fiiCashSell?: number | null;
  diiCash: number;
  diiCashBuy?: number | null;
  diiCashSell?: number | null;
  fiiIndexFutures: number;
  fiiIndexFuturesBuy?: number | null;
  fiiIndexFuturesSell?: number | null;
  fiiStockFutures: number | null;
  fiiStockFuturesBuy?: number | null;
  fiiStockFuturesSell?: number | null;
  fiiIndexOptions: number | null;
  fiiIndexOptionsBuy?: number | null;
  fiiIndexOptionsSell?: number | null;
  fiiLongShortRatio?: number | null;
  fiiLongRatioPct?: number | null;
  fiiIndexFutureLong?: number | null;
  fiiIndexFutureShort?: number | null;
  mcNiftyClose?: number | null;
  mcNiftyPrevClose?: number | null;
  cashSource: string;
  futuresSource: string;
}

interface FiiParticipantOiMetrics {
  fiiLongShortRatio: number | null;
  fiiLongRatioPct: number | null;
  fiiIndexFutureLong: number | null;
  fiiIndexFutureShort: number | null;
}

const participantOiCache = new Map<string, FiiParticipantOiMetrics | null>();

function parseParticipantOiCsv(csvText: string): FiiParticipantOiMetrics | null {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return null;

  let headerIdx = -1;
  let futLongIdx = 1;
  let futShortIdx = 2;

  for (let i = 0; i < Math.min(lines.length, 5); i++) {
    const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim().toLowerCase());
    if (cols[0]?.includes('client type')) {
      headerIdx = i;
      const lIdx = cols.findIndex((c) => c.includes('future index long'));
      const sIdx = cols.findIndex((c) => c.includes('future index short'));
      if (lIdx >= 0) futLongIdx = lIdx;
      if (sIdx >= 0) futShortIdx = sIdx;
      break;
    }
  }

  if (headerIdx === -1) return null;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    if ((cols[0] || '').toUpperCase() === 'FII') {
      const futLong = Number(String(cols[futLongIdx] || '').replace(/,/g, ''));
      const futShort = Number(String(cols[futShortIdx] || '').replace(/,/g, ''));
      if (!Number.isFinite(futLong) || !Number.isFinite(futShort)) return null;
      const total = futLong + futShort;
      return {
        fiiIndexFutureLong: Math.round(futLong),
        fiiIndexFutureShort: Math.round(futShort),
        fiiLongRatioPct: total > 0 ? round2((futLong / total) * 100) : null,
        fiiLongShortRatio: futShort > 0 ? round2(futLong / futShort) : null,
      };
    }
  }
  return null;
}

async function fetchNseParticipantOiForDate(isoDate: string): Promise<FiiParticipantOiMetrics | null> {
  if (participantOiCache.has(isoDate)) {
    return participantOiCache.get(isoDate) ?? null;
  }

  const parts = isoDate.split('-');
  if (parts.length !== 3) return null;
  const [y, m, d] = parts;
  const ddmmyyyy = `${d}${m}${y}`;

  const urls = [
    `https://nsearchives.nseindia.com/content/nsccl/fao_participant_oi_${ddmmyyyy}.csv`,
    `https://archives.nseindia.com/content/nsccl/fao_participant_oi_${ddmmyyyy}.csv`,
  ];

  let saw404 = false;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/csv,text/plain,*/*' },
        signal: AbortSignal.timeout(4000),
      });
      if (res.status === 404) {
        saw404 = true;
        continue;
      }
      if (!res.ok) continue;
      const text = await res.text();
      const parsed = parseParticipantOiCsv(text);
      if (parsed) {
        participantOiCache.set(isoDate, parsed);
        return parsed;
      }
    } catch {
      // try fallback host
    }
  }

  // Only cache misses for older settled dates (holidays) so today's evening file can still resolve once published
  if (saw404) {
    const todayIso = getIstGateStatus().istDate;
    if (isoDate < addDaysIso(todayIso, -2)) {
      participantOiCache.set(isoDate, null);
    }
  }
  return null;
}

async function enrichRowsWithParticipantOi(rows: MergedInstitutionalRow[]): Promise<void> {
  const CONCURRENCY = 12;
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    const chunk = rows.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (row) => {
        const oi = await fetchNseParticipantOiForDate(row.date);
        if (oi) {
          row.fiiLongShortRatio = oi.fiiLongShortRatio;
          row.fiiLongRatioPct = oi.fiiLongRatioPct;
          row.fiiIndexFutureLong = oi.fiiIndexFutureLong;
          row.fiiIndexFutureShort = oi.fiiIndexFutureShort;
        }
      })
    );
  }
}

async function fetchNseLatestCash(): Promise<{
  date: string;
  fiiCash: number;
  fiiCashBuy: number | null;
  fiiCashSell: number | null;
  diiCash: number;
  diiCashBuy: number | null;
  diiCashSell: number | null;
} | null> {
  try {
    const res = await fetch('https://www.nseindia.com/api/fiidiiTradeReact', {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json',
        Referer: 'https://www.nseindia.com/reports/fii-dii',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Record<string, any>>;
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const fiiRow = rows.find((r) => String(r.category || '').toUpperCase().includes('FII'));
    const diiRow = rows.find((r) => String(r.category || '').toUpperCase().includes('DII'));
    if (!fiiRow || !diiRow) return null;

    const isoDate = parseNseDateToIso(String(fiiRow.date || diiRow.date || ''));
    if (!isoDate) return null;

    const fiiNet = parseFormattedNumber(fiiRow.netValue);
    const diiNet = parseFormattedNumber(diiRow.netValue);
    if (fiiNet === null || diiNet === null) return null;

    return {
      date: isoDate,
      fiiCash: fiiNet,
      fiiCashBuy: parseFormattedNumber(fiiRow.buyValue),
      fiiCashSell: parseFormattedNumber(fiiRow.sellValue),
      diiCash: diiNet,
      diiCashBuy: parseFormattedNumber(diiRow.buyValue),
      diiCashSell: parseFormattedNumber(diiRow.sellValue),
    };
  } catch {
    return null;
  }
}

function parseXlsFuturesSegment(
  ascii: string,
  segmentName: 'INDEX FUTURES' | 'STOCK FUTURES' | 'INDEX OPTIONS'
): { netCr: number; buyCr: number; sellCr: number } | null {
  let idx = ascii.indexOf(segmentName);
  if (idx === -1 && segmentName === 'INDEX OPTIONS') {
    idx = ascii.indexOf('INDEX OPTION');
  }
  if (idx === -1) return null;
  const chunk = ascii.slice(idx, idx + 220);
  const nums = chunk.match(/-?\d+(?:\.\d+)?/g);
  // Format after segment label: [BuyContracts, BuyAmtCr, SellContracts, SellAmtCr, ...]
  if (nums && nums.length >= 4) {
    const buyCr = Number(nums[1]);
    const sellCr = Number(nums[3]);
    if (Number.isFinite(buyCr) && Number.isFinite(sellCr)) {
      return {
        netCr: round2(buyCr - sellCr),
        buyCr: round2(buyCr),
        sellCr: round2(sellCr),
      };
    }
  }
  return null;
}

async function fetchNseFiiDerivativesForDate(isoDate: string): Promise<{
  indexFutures: { netCr: number; buyCr: number; sellCr: number } | null;
  stockFutures: { netCr: number; buyCr: number; sellCr: number } | null;
  indexOptions: { netCr: number; buyCr: number; sellCr: number } | null;
} | null> {
  const nseDatePart = formatIsoToNseDDMonYYYY(isoDate);
  if (!nseDatePart) return null;

  const urls = [
    `https://nsearchives.nseindia.com/content/fo/fii_stats_${nseDatePart}.xls`,
    `https://archives.nseindia.com/content/fo/fii_stats_${nseDatePart}.xls`,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      const ascii = buf.toString('latin1');
      const indexFutures = parseXlsFuturesSegment(ascii, 'INDEX FUTURES');
      const stockFutures = parseXlsFuturesSegment(ascii, 'STOCK FUTURES');
      const indexOptions = parseXlsFuturesSegment(ascii, 'INDEX OPTIONS');
      if (indexFutures || stockFutures || indexOptions) {
        return { indexFutures, stockFutures, indexOptions };
      }
    } catch {
      // try fallback host
    }
  }
  return null;
}

async function fetchInstitutionalSeries(startDate: string, endDate: string): Promise<MergedInstitutionalRow[]> {
  const headers = {
    'User-Agent': BROWSER_UA,
    Origin: 'https://www.moneycontrol.com',
    Referer: 'https://www.moneycontrol.com/',
    Accept: 'application/json',
  };

  const cashUrl = `https://api.moneycontrol.com/swiftapi/v1/fii_dii/cash?section=daily&startDate=${startDate}&endDate=${endDate}&responseType=json`;
  const idxFnoUrl = `https://api.moneycontrol.com/swiftapi/v1/fii_dii/fii_fno?section=daily&type=ind&startDate=${startDate}&endDate=${endDate}&responseType=json`;
  const stkFnoUrl = `https://api.moneycontrol.com/swiftapi/v1/fii_dii/fii_fno?section=daily&type=stk&startDate=${startDate}&endDate=${endDate}&responseType=json`;

  const [cashRes, idxFnoRes, stkFnoRes, nseCash] = await Promise.all([
    fetch(cashUrl, { headers, signal: AbortSignal.timeout(12000) }).catch(() => null),
    fetch(idxFnoUrl, { headers, signal: AbortSignal.timeout(12000) }).catch(() => null),
    fetch(stkFnoUrl, { headers, signal: AbortSignal.timeout(12000) }).catch(() => null),
    fetchNseLatestCash().catch(() => null),
  ]);

  const byDate = new Map<string, Partial<MergedInstitutionalRow>>();

  if (cashRes && cashRes.ok) {
    const cashJson = (await cashRes.json().catch(() => null)) as any;
    const cashRows: any[] = cashJson?.data?.cash || [];
    for (const r of cashRows) {
      const date = String(r.date || '').trim();
      if (!date) continue;
      const fiiCash = parseFormattedNumber(r.fiiNet);
      const diiCash = parseFormattedNumber(r.diiNet);
      if (fiiCash === null || diiCash === null) continue;
      byDate.set(date, {
        ...(byDate.get(date) || {}),
        date,
        fiiCash,
        fiiCashBuy: parseFormattedNumber(r.fiiPurchase),
        fiiCashSell: parseFormattedNumber(r.fiiSales),
        diiCash,
        diiCashBuy: parseFormattedNumber(r.diiPurchase),
        diiCashSell: parseFormattedNumber(r.diiSale),
        mcNiftyClose: parseFormattedNumber(r.niftyClose),
        mcNiftyPrevClose: parseFormattedNumber(r.niftyPrevClose),
        cashSource: 'NSE/Provisional Historical Feed',
      });
    }
  }

  if (idxFnoRes && idxFnoRes.ok) {
    const fnoJson = (await idxFnoRes.json().catch(() => null)) as any;
    const fnoRows: any[] = fnoJson?.data?.fno || [];
    for (const r of fnoRows) {
      const date = String(r.date || '').trim();
      if (!date) continue;
      const futNet = parseFormattedNumber(r.futNet);
      if (futNet === null) continue;
      const optNet = parseFormattedNumber(r.optNet);
      const existing = byDate.get(date) || { date };
      byDate.set(date, {
        ...existing,
        date,
        fiiIndexFutures: futNet,
        fiiIndexFuturesBuy: parseFormattedNumber(r.futPurchase),
        fiiIndexFuturesSell: parseFormattedNumber(r.futSales),
        fiiIndexOptions: optNet,
        fiiIndexOptionsBuy: parseFormattedNumber(r.optPurchase),
        fiiIndexOptionsSell: parseFormattedNumber(r.optSale ?? r.optSales),
        mcNiftyClose: existing.mcNiftyClose ?? parseFormattedNumber(r.indexClose),
        mcNiftyPrevClose: existing.mcNiftyPrevClose ?? parseFormattedNumber(r.indexPrevClose),
        futuresSource: 'NSE FII Index & Stock Derivatives Feed',
      });
    }
  }

  if (stkFnoRes && stkFnoRes.ok) {
    const stkJson = (await stkFnoRes.json().catch(() => null)) as any;
    const stkRows: any[] = stkJson?.data?.fno || [];
    for (const r of stkRows) {
      const date = String(r.date || '').trim();
      if (!date) continue;
      const stkFutNet = parseFormattedNumber(r.futNet);
      if (stkFutNet === null) continue;
      const existing = byDate.get(date) || { date };
      byDate.set(date, {
        ...existing,
        date,
        fiiStockFutures: stkFutNet,
        fiiStockFuturesBuy: parseFormattedNumber(r.futPurchase),
        fiiStockFuturesSell: parseFormattedNumber(r.futSales),
      });
    }
  }

  // Merge latest NSE provisional session (handles today after 8 PM IST before secondary feeds sync)
  if (nseCash && nseCash.date >= startDate && nseCash.date <= endDate) {
    const existing: Partial<MergedInstitutionalRow> = byDate.get(nseCash.date) || { date: nseCash.date };
    let futNet = existing.fiiIndexFutures;
    let futBuy = existing.fiiIndexFuturesBuy ?? null;
    let futSell = existing.fiiIndexFuturesSell ?? null;
    let stkFutNet = existing.fiiStockFutures ?? null;
    let stkFutBuy = existing.fiiStockFuturesBuy ?? null;
    let stkFutSell = existing.fiiStockFuturesSell ?? null;
    let optNet = existing.fiiIndexOptions ?? null;
    let optBuy = existing.fiiIndexOptionsBuy ?? null;
    let optSell = existing.fiiIndexOptionsSell ?? null;
    let futSource = existing.futuresSource || 'NSE FII Derivatives Stats';

    if (futNet === undefined || stkFutNet === null || optNet === null) {
      const nseDeriv = await fetchNseFiiDerivativesForDate(nseCash.date);
      if (nseDeriv?.indexFutures && futNet === undefined) {
        futNet = nseDeriv.indexFutures.netCr;
        futBuy = nseDeriv.indexFutures.buyCr;
        futSell = nseDeriv.indexFutures.sellCr;
        futSource = 'NSE FII Derivatives XLS Archive';
      }
      if (nseDeriv?.stockFutures && stkFutNet === null) {
        stkFutNet = nseDeriv.stockFutures.netCr;
        stkFutBuy = nseDeriv.stockFutures.buyCr;
        stkFutSell = nseDeriv.stockFutures.sellCr;
      }
      if (nseDeriv?.indexOptions && optNet === null) {
        optNet = nseDeriv.indexOptions.netCr;
        optBuy = nseDeriv.indexOptions.buyCr;
        optSell = nseDeriv.indexOptions.sellCr;
      }
    }

    if (futNet !== undefined) {
      byDate.set(nseCash.date, {
        ...existing,
        date: nseCash.date,
        fiiCash: nseCash.fiiCash,
        fiiCashBuy: nseCash.fiiCashBuy ?? existing.fiiCashBuy ?? null,
        fiiCashSell: nseCash.fiiCashSell ?? existing.fiiCashSell ?? null,
        diiCash: nseCash.diiCash,
        diiCashBuy: nseCash.diiCashBuy ?? existing.diiCashBuy ?? null,
        diiCashSell: nseCash.diiCashSell ?? existing.diiCashSell ?? null,
        fiiIndexFutures: futNet,
        fiiIndexFuturesBuy: futBuy,
        fiiIndexFuturesSell: futSell,
        fiiStockFutures: stkFutNet,
        fiiStockFuturesBuy: stkFutBuy,
        fiiStockFuturesSell: stkFutSell,
        fiiIndexOptions: optNet,
        fiiIndexOptionsBuy: optBuy,
        fiiIndexOptionsSell: optSell,
        cashSource: 'NSE India Official Cash API',
        futuresSource: futSource,
      });
    }
  }

  const merged: MergedInstitutionalRow[] = [];
  for (const row of byDate.values()) {
    if (
      row.date &&
      typeof row.fiiCash === 'number' &&
      typeof row.diiCash === 'number' &&
      typeof row.fiiIndexFutures === 'number'
    ) {
      merged.push({
        date: row.date,
        fiiCash: row.fiiCash,
        fiiCashBuy: row.fiiCashBuy ?? null,
        fiiCashSell: row.fiiCashSell ?? null,
        diiCash: row.diiCash,
        diiCashBuy: row.diiCashBuy ?? null,
        diiCashSell: row.diiCashSell ?? null,
        fiiIndexFutures: row.fiiIndexFutures,
        fiiIndexFuturesBuy: row.fiiIndexFuturesBuy ?? null,
        fiiIndexFuturesSell: row.fiiIndexFuturesSell ?? null,
        fiiStockFutures: typeof row.fiiStockFutures === 'number' ? row.fiiStockFutures : null,
        fiiStockFuturesBuy: row.fiiStockFuturesBuy ?? null,
        fiiStockFuturesSell: row.fiiStockFuturesSell ?? null,
        fiiIndexOptions: typeof row.fiiIndexOptions === 'number' ? row.fiiIndexOptions : null,
        fiiIndexOptionsBuy: row.fiiIndexOptionsBuy ?? null,
        fiiIndexOptionsSell: row.fiiIndexOptionsSell ?? null,
        mcNiftyClose: row.mcNiftyClose ?? null,
        mcNiftyPrevClose: row.mcNiftyPrevClose ?? null,
        cashSource: row.cashSource || 'NSE Institutional Feed',
        futuresSource: row.futuresSource || 'NSE FII Index & Stock Derivatives Feed',
      });
    }
  }

  // Sort chronological ascending
  merged.sort((a, b) => a.date.localeCompare(b.date));
  return merged;
}

export interface DhanDailyBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

async function fetchDhanIndexHistory(params: {
  securityId: string;
  fromDate: string;
  toDate: string;
  clientId: string;
  accessToken: string;
}): Promise<{ ok: boolean; status: number; bars: DhanDailyBar[]; error?: string }> {
  try {
    const res = await fetch('https://api.dhan.co/v2/charts/historical', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'client-id': params.clientId,
        'access-token': params.accessToken,
      },
      body: JSON.stringify({
        securityId: params.securityId,
        exchangeSegment: 'IDX_I',
        instrument: 'INDEX',
        expiryCode: 0,
        fromDate: params.fromDate,
        toDate: params.toDate,
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (res.status === 401 || res.status === 403) {
      const errBody = (await res.json().catch(() => ({}))) as any;
      return {
        ok: false,
        status: 401,
        bars: [],
        error: errBody?.remarks || errBody?.message || 'Invalid or expired Dhan HQ Access Token.',
      };
    }

    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok || !data || !Array.isArray(data.close)) {
      return {
        ok: false,
        status: res.status || 500,
        bars: [],
        error: data?.remarks || data?.message || 'Dhan HQ historical index request failed.',
      };
    }

    const times: any[] = data.timestamp || data.start_time || data.t || [];
    const bars: DhanDailyBar[] = [];
    for (let i = 0; i < data.close.length; i++) {
      const dateStr = epochOrTsToIstDate(times[i]);
      if (!dateStr) continue;
      bars.push({
        date: dateStr,
        open: round2(Number(data.open?.[i] ?? data.close[i]) || 0),
        high: round2(Number(data.high?.[i] ?? data.close[i]) || 0),
        low: round2(Number(data.low?.[i] ?? data.close[i]) || 0),
        close: round2(Number(data.close[i]) || 0),
      });
    }

    bars.sort((a, b) => a.date.localeCompare(b.date));
    return { ok: true, status: 200, bars };
  } catch (err: any) {
    return { ok: false, status: 500, bars: [], error: err?.message || 'Dhan HQ request failed' };
  }
}

async function fetchDhanLiveNiftyAndVix(clientId: string, accessToken: string): Promise<{
  niftyClose: number | null;
  niftyPrevClose: number | null;
  indiaVix: number | null;
  authError?: string;
}> {
  try {
    const res = await fetch('https://api.dhan.co/v2/marketfeed/ohlc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'client-id': clientId,
        'access-token': accessToken,
      },
      body: JSON.stringify({ IDX_I: [13, 21] }),
      signal: AbortSignal.timeout(6000),
    });

    if (res.status === 401 || res.status === 403) {
      const body = (await res.json().catch(() => ({}))) as any;
      return {
        niftyClose: null,
        niftyPrevClose: null,
        indiaVix: null,
        authError: body?.remarks || body?.message || 'Invalid Dhan HQ credentials.',
      };
    }

    const data = (await res.json().catch(() => null)) as any;
    const idxData = data?.data?.IDX_I || {};
    const nifty = idxData['13'] || idxData[13];
    const vix = idxData['21'] || idxData[21];

    const niftyClose = nifty?.last_price > 0 ? round2(Number(nifty.last_price)) : nifty?.ohlc?.close > 0 ? round2(Number(nifty.ohlc.close)) : null;
    const niftyPrevClose = nifty?.ohlc?.close > 0 ? round2(Number(nifty.ohlc.close)) : null;
    const indiaVix = vix?.last_price > 0 ? round2(Number(vix.last_price)) : null;

    return { niftyClose, niftyPrevClose, indiaVix };
  } catch {
    return { niftyClose: null, niftyPrevClose: null, indiaVix: null };
  }
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().split('T')[0];
}

export async function fetchLatestFiiDiiPredictionWithDhan(params: {
  clientId?: string;
  accessToken?: string;
}): Promise<{
  status: number;
  success: boolean;
  gated?: boolean;
  gateStatus: FiiDiiIstGateStatus;
  latest?: FiiDiiDailyPrediction;
  error?: string;
}> {
  const gateStatus = getIstGateStatus();

  // Strictly enforce post-8:00 PM IST gate on trading days before 8 PM IST
  if (!gateStatus.canFetchLiveToday) {
    return {
      status: 403,
      success: false,
      gated: true,
      gateStatus,
      error: gateStatus.gateMessage,
    };
  }

  if (!params.clientId || !params.accessToken) {
    return {
      status: 401,
      success: false,
      gateStatus,
      error: 'Missing Dhan HQ API credentials. Please configure your Client ID and Access Token in Settings.',
    };
  }

  const toDate = gateStatus.istDate;
  const fromDate = addDaysIso(toDate, -14);

  const [dhanNiftyHist, dhanLive, institutionalRows] = await Promise.all([
    fetchDhanIndexHistory({
      securityId: '13',
      fromDate,
      toDate,
      clientId: params.clientId,
      accessToken: params.accessToken,
    }),
    fetchDhanLiveNiftyAndVix(params.clientId, params.accessToken),
    fetchInstitutionalSeries(fromDate, toDate),
  ]);

  if (dhanNiftyHist.status === 401 || dhanLive.authError) {
    return {
      status: 401,
      success: false,
      gateStatus,
      error: dhanLive.authError || dhanNiftyHist.error || 'Dhan HQ authentication failed. Please refresh your Access Token in Settings.',
    };
  }

  if (institutionalRows.length === 0) {
    return {
      status: 502,
      success: false,
      gateStatus,
      error: 'Unable to fetch latest FII Cash, DII Cash, and FII Index Futures data from NSE/Institutional feed.',
    };
  }

  const latestInst = institutionalRows[institutionalRows.length - 1];
  const latestParticipantOi = await fetchNseParticipantOiForDate(latestInst.date);
  const dhanBars = dhanNiftyHist.bars;
  const dhanMap = new Map(dhanBars.map((b) => [b.date, b]));
  const matchingDhanBar = dhanMap.get(latestInst.date);
  const matchingIdx = dhanBars.findIndex((b) => b.date === latestInst.date);
  const prevDhanBar = matchingIdx > 0 ? dhanBars[matchingIdx - 1] : dhanBars.length >= 2 ? dhanBars[dhanBars.length - 2] : null;

  let niftyClose = matchingDhanBar?.close ?? dhanLive.niftyClose ?? latestInst.mcNiftyClose ?? null;
  let niftyPrevClose = prevDhanBar?.close ?? dhanLive.niftyPrevClose ?? latestInst.mcNiftyPrevClose ?? null;

  const niftySource = matchingDhanBar
    ? 'Dhan HQ API (NIFTY IDX_I Historical)'
    : dhanLive.niftyClose
      ? 'Dhan HQ API (NIFTY IDX_I Live Marketfeed)'
      : 'NSE/Provisional Feed';

  let niftyChange: number | null = null;
  let niftyChangePct: number | null = null;
  if (niftyClose !== null && niftyPrevClose !== null && niftyPrevClose > 0) {
    niftyChange = round2(niftyClose - niftyPrevClose);
    niftyChangePct = round2(((niftyClose - niftyPrevClose) / niftyPrevClose) * 100);
  }

  const evalRes = evaluateFiiDiiFormula(
    latestInst.fiiCash,
    latestInst.diiCash,
    latestInst.fiiIndexFutures
  );

  return {
    status: 200,
    success: true,
    gateStatus,
    latest: {
      date: latestInst.date,
      displayDate: formatDisplayDate(latestInst.date),
      fiiCash: latestInst.fiiCash,
      fiiCashBuy: latestInst.fiiCashBuy ?? null,
      fiiCashSell: latestInst.fiiCashSell ?? null,
      diiCash: latestInst.diiCash,
      diiCashBuy: latestInst.diiCashBuy ?? null,
      diiCashSell: latestInst.diiCashSell ?? null,
      combinedCash: evalRes.combinedCash,
      fiiIndexFutures: latestInst.fiiIndexFutures,
      fiiIndexFuturesBuy: latestInst.fiiIndexFuturesBuy ?? null,
      fiiIndexFuturesSell: latestInst.fiiIndexFuturesSell ?? null,
      fiiStockFutures: latestInst.fiiStockFutures ?? null,
      fiiStockFuturesBuy: latestInst.fiiStockFuturesBuy ?? null,
      fiiStockFuturesSell: latestInst.fiiStockFuturesSell ?? null,
      fiiIndexOptions: latestInst.fiiIndexOptions ?? null,
      fiiIndexOptionsBuy: latestInst.fiiIndexOptionsBuy ?? null,
      fiiIndexOptionsSell: latestInst.fiiIndexOptionsSell ?? null,
      fiiLongShortRatio: latestParticipantOi?.fiiLongShortRatio ?? null,
      fiiLongRatioPct: latestParticipantOi?.fiiLongRatioPct ?? null,
      fiiIndexFutureLong: latestParticipantOi?.fiiIndexFutureLong ?? null,
      fiiIndexFutureShort: latestParticipantOi?.fiiIndexFutureShort ?? null,
      niftyClose,
      niftyPrevClose,
      niftyChange,
      niftyChangePct,
      indiaVix: dhanLive.indiaVix,
      verdict: evalRes.verdict,
      verdictLabel: evalRes.verdictLabel,
      verdictReason: evalRes.verdictReason,
      formulaChecks: evalRes.formulaChecks,
      ...evaluateCompositeTrend({
        fiiCash: latestInst.fiiCash,
        diiCash: latestInst.diiCash,
        combinedCash: evalRes.combinedCash,
        fiiIndexFutures: latestInst.fiiIndexFutures,
        fiiStockFutures: latestInst.fiiStockFutures ?? null,
        fiiLongShortRatio: latestParticipantOi?.fiiLongShortRatio ?? null,
      }),
      sources: {
        cashSource: latestInst.cashSource,
        futuresSource: latestInst.futuresSource,
        niftySource,
      },
    },
  };
}

export async function runFiiDiiHistoricalBacktest(params: {
  days: number;
  clientId?: string;
  accessToken?: string;
}): Promise<{
  status: number;
  success: boolean;
  summary?: FiiDiiBacktestSummary;
  rows?: FiiDiiBacktestRow[];
  gateStatus: FiiDiiIstGateStatus;
  error?: string;
}> {
  const gateStatus = getIstGateStatus();
  const parsedDays = Math.round(Number(params.days) || 30);
  const safeDays = Math.max(1, Math.min(365, parsedDays));
  const toDate = gateStatus.istDate;
  const fromDate = addDaysIso(toDate, -safeDays);
  // Fetch slightly earlier start for NIFTY to ensure previous/next bars align seamlessly
  const dhanFrom = addDaysIso(fromDate, -10);

  const hasDhanCreds = Boolean(params.clientId && params.accessToken);

  const [institutionalRows, dhanNiftyRes] = await Promise.all([
    fetchInstitutionalSeries(fromDate, toDate),
    hasDhanCreds
      ? fetchDhanIndexHistory({
          securityId: '13',
          fromDate: dhanFrom,
          toDate,
          clientId: String(params.clientId),
          accessToken: String(params.accessToken),
        })
      : Promise.resolve({ ok: false, status: 401, bars: [] as DhanDailyBar[], error: 'No Dhan credentials' }),
  ]);

  if (institutionalRows.length === 0) {
    return {
      status: 502,
      success: false,
      gateStatus,
      error: 'Could not retrieve historical FII/DII institutional rows for the selected lookback period.',
    };
  }

  await enrichRowsWithParticipantOi(institutionalRows);

  const dhanBars = dhanNiftyRes.ok ? dhanNiftyRes.bars : [];
  const dhanMap = new Map<string, DhanDailyBar>();
  for (const b of dhanBars) {
    dhanMap.set(b.date, b);
  }

  // Build ordered trading calendar combining Dhan bars + institutional dates
  const niftyByDate = new Map<string, { open: number | null; close: number }>();
  for (const row of institutionalRows) {
    const dBar = dhanMap.get(row.date);
    if (dBar && dBar.close > 0) {
      niftyByDate.set(row.date, { open: dBar.open, close: dBar.close });
    } else if (row.mcNiftyClose && row.mcNiftyClose > 0) {
      niftyByDate.set(row.date, { open: null, close: row.mcNiftyClose });
    }
  }
  for (const b of dhanBars) {
    if (!niftyByDate.has(b.date) && b.close > 0) {
      niftyByDate.set(b.date, { open: b.open, close: b.close });
    }
  }

  const sortedNiftyDates = Array.from(niftyByDate.keys()).sort((a, b) => a.localeCompare(b));

  const backtestRows: FiiDiiBacktestRow[] = [];
  let evaluatedSessions = 0;
  let bullishSignals = 0;
  let bullishWins = 0;
  let bearishSignals = 0;
  let bearishWins = 0;
  let neutralDays = 0;
  const bullishReturns: number[] = [];
  const bearishReturns: number[] = [];

  for (let i = 0; i < institutionalRows.length; i++) {
    const row = institutionalRows[i];
    const evalRes = evaluateFiiDiiFormula(row.fiiCash, row.diiCash, row.fiiIndexFutures);
    const currentNifty = niftyByDate.get(row.date);
    const currentClose = currentNifty?.close ?? null;

    // Next trading session after row.date
    const nextDate = sortedNiftyDates.find((d) => d > row.date) || null;
    const nextNifty = nextDate ? niftyByDate.get(nextDate) || null : null;

    let nextNiftyPoints: number | null = null;
    let nextNiftyReturnPct: number | null = null;
    let actualDirection: 'UP' | 'DOWN' | 'FLAT' | 'PENDING' = 'PENDING';
    let outcome: 'CORRECT' | 'WRONG' | 'NEUTRAL' | 'PENDING' = 'PENDING';

    if (currentClose !== null && nextNifty && nextNifty.close > 0) {
      evaluatedSessions++;
      nextNiftyPoints = round2(nextNifty.close - currentClose);
      nextNiftyReturnPct = round2(((nextNifty.close - currentClose) / currentClose) * 100);
      actualDirection = nextNiftyPoints > 0 ? 'UP' : nextNiftyPoints < 0 ? 'DOWN' : 'FLAT';

      if (evalRes.verdict === 'BULLISH') {
        bullishSignals++;
        bullishReturns.push(nextNiftyReturnPct);
        if (actualDirection === 'UP') {
          bullishWins++;
          outcome = 'CORRECT';
        } else {
          outcome = 'WRONG';
        }
      } else if (evalRes.verdict === 'BEARISH') {
        bearishSignals++;
        bearishReturns.push(nextNiftyReturnPct);
        if (actualDirection === 'DOWN') {
          bearishWins++;
          outcome = 'CORRECT';
        } else {
          outcome = 'WRONG';
        }
      } else {
        neutralDays++;
        outcome = 'NEUTRAL';
      }
    } else {
      if (evalRes.verdict === 'BULLISH') bullishSignals++;
      else if (evalRes.verdict === 'BEARISH') bearishSignals++;
      else neutralDays++;
      outcome = evalRes.verdict === 'NEUTRAL' ? 'NEUTRAL' : 'PENDING';
    }

    const rolling3dFiiCash =
      i >= 2
        ? round2(
            institutionalRows[i].fiiCash +
              institutionalRows[i - 1].fiiCash +
              institutionalRows[i - 2].fiiCash
          )
        : null;
    const prevLs = i >= 1 ? institutionalRows[i - 1].fiiLongShortRatio ?? null : null;
    const deltaLongShortRatio =
      row.fiiLongShortRatio !== null &&
      row.fiiLongShortRatio !== undefined &&
      prevLs !== null &&
      prevLs !== undefined
        ? round2(row.fiiLongShortRatio - prevLs)
        : null;

    backtestRows.push({
      date: row.date,
      displayDate: formatDisplayDate(row.date),
      fiiCash: row.fiiCash,
      diiCash: row.diiCash,
      combinedCash: evalRes.combinedCash,
      fiiIndexFutures: row.fiiIndexFutures,
      fiiStockFutures: row.fiiStockFutures ?? null,
      fiiIndexOptions: row.fiiIndexOptions ?? null,
      fiiLongShortRatio: row.fiiLongShortRatio ?? null,
      fiiLongRatioPct: row.fiiLongRatioPct ?? null,
      fiiIndexFutureLong: row.fiiIndexFutureLong ?? null,
      fiiIndexFutureShort: row.fiiIndexFutureShort ?? null,
      niftyClose: currentClose,
      verdict: evalRes.verdict,
      verdictReason: evalRes.verdictReason,
      formulaChecks: evalRes.formulaChecks,
      ...evaluateCompositeTrend({
        fiiCash: row.fiiCash,
        diiCash: row.diiCash,
        combinedCash: evalRes.combinedCash,
        fiiIndexFutures: row.fiiIndexFutures,
        fiiStockFutures: row.fiiStockFutures ?? null,
        fiiLongShortRatio: row.fiiLongShortRatio ?? null,
        rolling3dFiiCash,
        deltaLongShortRatio,
      }),
      rolling3dFiiCash,
      deltaLongShortRatio,
      nextTradingDate: nextDate,
      nextNiftyOpen: nextNifty?.open ?? null,
      nextNiftyClose: nextNifty?.close ?? null,
      nextNiftyPoints,
      nextNiftyReturnPct,
      actualDirection,
      outcome,
    });
  }

  // Sort most recent first for display
  backtestRows.sort((a, b) => b.date.localeCompare(a.date));

  const evaluatedBullish = bullishReturns.length;
  const evaluatedBearish = bearishReturns.length;
  const totalDirectionalSignals = evaluatedBullish + evaluatedBearish;
  const totalDirectionalWins = bullishWins + bearishWins;

  const avgBull =
    bullishReturns.length > 0
      ? round2(bullishReturns.reduce((acc, v) => acc + v, 0) / bullishReturns.length)
      : null;
  const avgBear =
    bearishReturns.length > 0
      ? round2(bearishReturns.reduce((acc, v) => acc + v, 0) / bearishReturns.length)
      : null;

  const summary: FiiDiiBacktestSummary = {
    lookbackDays: safeDays,
    totalSessions: backtestRows.length,
    evaluatedSessions,
    bullishSignals,
    bullishWins,
    bullishWinRatePct: evaluatedBullish > 0 ? round2((bullishWins / evaluatedBullish) * 100) : null,
    bearishSignals,
    bearishWins,
    bearishWinRatePct: evaluatedBearish > 0 ? round2((bearishWins / evaluatedBearish) * 100) : null,
    neutralDays,
    totalDirectionalSignals,
    totalDirectionalWins,
    overallWinRatePct: totalDirectionalSignals > 0 ? round2((totalDirectionalWins / totalDirectionalSignals) * 100) : null,
    avgReturnOnBullishPct: avgBull,
    avgReturnOnBearishPct: avgBear,
    fromDate: institutionalRows[0].date,
    toDate: institutionalRows[institutionalRows.length - 1].date,
    niftySource:
      dhanBars.length > 0
        ? 'Dhan HQ API (NIFTY IDX_I Historical)'
        : 'NSE/Institutional Closing NIFTY Benchmark',
  };

  return {
    status: 200,
    success: true,
    summary,
    rows: backtestRows,
    gateStatus,
  };
}

export async function fetchFiiDiiPredictionByDate(params: {
  date: string;
  clientId?: string;
  accessToken?: string;
}): Promise<{
  status: number;
  success: boolean;
  gated?: boolean;
  gateStatus: FiiDiiIstGateStatus;
  latest?: FiiDiiDailyPrediction;
  error?: string;
}> {
  const gateStatus = getIstGateStatus();
  const targetDate = String(params.date || '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return {
      status: 400,
      success: false,
      gateStatus,
      error: 'Please select a valid date (YYYY-MM-DD).',
    };
  }

  if (targetDate > gateStatus.istDate) {
    return {
      status: 400,
      success: false,
      gateStatus,
      error: `Selected date ${formatDisplayDate(targetDate)} is in the future (IST today: ${formatDisplayDate(gateStatus.istDate)}).`,
    };
  }

  if (targetDate === gateStatus.istDate && !gateStatus.canFetchLiveToday) {
    return {
      status: 403,
      success: false,
      gated: true,
      gateStatus,
      error: gateStatus.gateMessage,
    };
  }

  const fromDate = addDaysIso(targetDate, -14);
  const rawTo = addDaysIso(targetDate, 10);
  const toDate = rawTo > gateStatus.istDate ? gateStatus.istDate : rawTo;
  const hasDhanCreds = Boolean(params.clientId && params.accessToken);

  const [institutionalRows, dhanNiftyHist] = await Promise.all([
    fetchInstitutionalSeries(fromDate, toDate),
    hasDhanCreds
      ? fetchDhanIndexHistory({
          securityId: '13',
          fromDate,
          toDate,
          clientId: String(params.clientId),
          accessToken: String(params.accessToken),
        })
      : Promise.resolve({ ok: false, status: 401, bars: [] as DhanDailyBar[], error: 'No Dhan credentials' }),
  ]);

  if (institutionalRows.length === 0) {
    return {
      status: 404,
      success: false,
      gateStatus,
      error: `No FII/DII data found around ${formatDisplayDate(targetDate)}.`,
    };
  }

  // Exact trading session match, or snap back to nearest prior trading day (e.g. weekend/NSE holiday)
  const candidates = institutionalRows.filter((r) => r.date <= targetDate);
  if (candidates.length === 0) {
    return {
      status: 404,
      success: false,
      gateStatus,
      error: `No FII/DII trading session found on or before ${formatDisplayDate(targetDate)}.`,
    };
  }

  const matched = candidates[candidates.length - 1];
  const matchedParticipantOi = await fetchNseParticipantOiForDate(matched.date);
  const matchedIdx = institutionalRows.findIndex((r) => r.date === matched.date);
  const prevInst = matchedIdx > 0 ? institutionalRows[matchedIdx - 1] : null;
  const nextInst = matchedIdx >= 0 && matchedIdx + 1 < institutionalRows.length ? institutionalRows[matchedIdx + 1] : null;

  const dhanBars = dhanNiftyHist.ok ? dhanNiftyHist.bars : [];
  const dhanMap = new Map(dhanBars.map((b) => [b.date, b]));
  const dhanMatch = dhanMap.get(matched.date);
  const dhanIdx = dhanBars.findIndex((b) => b.date === matched.date);
  const dhanPrev = dhanIdx > 0 ? dhanBars[dhanIdx - 1] : null;

  const niftyClose = dhanMatch?.close ?? matched.mcNiftyClose ?? null;
  const niftyPrevClose = dhanPrev?.close ?? matched.mcNiftyPrevClose ?? prevInst?.mcNiftyClose ?? null;
  let niftyChange: number | null = null;
  let niftyChangePct: number | null = null;
  if (niftyClose !== null && niftyPrevClose !== null && niftyPrevClose > 0) {
    niftyChange = round2(niftyClose - niftyPrevClose);
    niftyChangePct = round2(((niftyClose - niftyPrevClose) / niftyPrevClose) * 100);
  }

  const evalRes = evaluateFiiDiiFormula(matched.fiiCash, matched.diiCash, matched.fiiIndexFutures);

  // Next trading session outcome (if already settled after matched.date)
  const nextDhanAfter = dhanBars.find((b) => b.date > matched.date) || null;
  const nextDate = nextDhanAfter?.date ?? nextInst?.date ?? null;
  const nextClose = nextDhanAfter?.close ?? nextInst?.mcNiftyClose ?? null;

  let nextDayOutcome: FiiDiiDailyPrediction['nextDayOutcome'] = null;
  if (niftyClose !== null && nextDate && nextClose !== null && nextClose > 0) {
    const nextPts = round2(nextClose - niftyClose);
    const nextPct = round2(((nextClose - niftyClose) / niftyClose) * 100);
    const actualDirection: 'UP' | 'DOWN' | 'FLAT' = nextPts > 0 ? 'UP' : nextPts < 0 ? 'DOWN' : 'FLAT';
    let outcome: 'CORRECT' | 'WRONG' | 'NEUTRAL' = 'NEUTRAL';
    if (evalRes.verdict === 'BULLISH') outcome = actualDirection === 'UP' ? 'CORRECT' : 'WRONG';
    else if (evalRes.verdict === 'BEARISH') outcome = actualDirection === 'DOWN' ? 'CORRECT' : 'WRONG';

    nextDayOutcome = {
      nextTradingDate: nextDate,
      nextNiftyClose: nextClose,
      nextNiftyPoints: nextPts,
      nextNiftyReturnPct: nextPct,
      actualDirection,
      outcome,
    };
  }

  return {
    status: 200,
    success: true,
    gateStatus,
    latest: {
      date: matched.date,
      displayDate: formatDisplayDate(matched.date),
      requestedDate: targetDate,
      resolvedFromNonTradingDay: matched.date !== targetDate,
      fiiCash: matched.fiiCash,
      fiiCashBuy: matched.fiiCashBuy ?? null,
      fiiCashSell: matched.fiiCashSell ?? null,
      diiCash: matched.diiCash,
      diiCashBuy: matched.diiCashBuy ?? null,
      diiCashSell: matched.diiCashSell ?? null,
      combinedCash: evalRes.combinedCash,
      fiiIndexFutures: matched.fiiIndexFutures,
      fiiIndexFuturesBuy: matched.fiiIndexFuturesBuy ?? null,
      fiiIndexFuturesSell: matched.fiiIndexFuturesSell ?? null,
      fiiStockFutures: matched.fiiStockFutures ?? null,
      fiiStockFuturesBuy: matched.fiiStockFuturesBuy ?? null,
      fiiStockFuturesSell: matched.fiiStockFuturesSell ?? null,
      fiiIndexOptions: matched.fiiIndexOptions ?? null,
      fiiIndexOptionsBuy: matched.fiiIndexOptionsBuy ?? null,
      fiiIndexOptionsSell: matched.fiiIndexOptionsSell ?? null,
      fiiLongShortRatio: matchedParticipantOi?.fiiLongShortRatio ?? null,
      fiiLongRatioPct: matchedParticipantOi?.fiiLongRatioPct ?? null,
      fiiIndexFutureLong: matchedParticipantOi?.fiiIndexFutureLong ?? null,
      fiiIndexFutureShort: matchedParticipantOi?.fiiIndexFutureShort ?? null,
      niftyClose,
      niftyPrevClose,
      niftyChange,
      niftyChangePct,
      indiaVix: null,
      verdict: evalRes.verdict,
      verdictLabel: evalRes.verdictLabel,
      verdictReason: evalRes.verdictReason,
      formulaChecks: evalRes.formulaChecks,
      ...evaluateCompositeTrend({
        fiiCash: matched.fiiCash,
        diiCash: matched.diiCash,
        combinedCash: evalRes.combinedCash,
        fiiIndexFutures: matched.fiiIndexFutures,
        fiiStockFutures: matched.fiiStockFutures ?? null,
        fiiLongShortRatio: matchedParticipantOi?.fiiLongShortRatio ?? null,
      }),
      nextDayOutcome,
      sources: {
        cashSource: matched.cashSource,
        futuresSource: matched.futuresSource,
        niftySource: dhanMatch ? 'Dhan HQ API (NIFTY IDX_I Historical)' : 'NSE/Institutional Historical Feed',
      },
    },
  };
}

const VALID_CHAT_FIELDS = new Set<FiiDiiChatField>([
  'fiiCash',
  'diiCash',
  'combinedCash',
  'fiiIndexFutures',
  'fiiStockFutures',
  'fiiIndexOptions',
  'fiiLongRatioPct',
  'fiiLongShortRatio',
  'verdict',
  'nextNiftyReturnPct',
]);

const VALID_CHAT_OPERATORS = new Set<FiiDiiChatOperator>([
  'gt',
  'gte',
  'lt',
  'lte',
  'positive',
  'negative',
  'between',
  'eq',
]);

const VALID_CHAT_SORTS = new Set<FiiDiiChatQueryPlan['sortBy']>([
  'date_desc',
  'date_asc',
  'fiiCash_desc',
  'fiiCash_asc',
  'diiCash_desc',
  'diiCash_asc',
  'fiiIndexFutures_desc',
  'fiiIndexFutures_asc',
  'fiiStockFutures_desc',
  'fiiStockFutures_asc',
  'fiiIndexOptions_desc',
  'fiiIndexOptions_asc',
  'fiiLongRatioPct_desc',
  'fiiLongRatioPct_asc',
  'combinedCash_desc',
  'combinedCash_asc',
]);

function formatDefaultConditionLabel(cond: FiiDiiChatCondition): string {
  const fieldNameMap: Record<FiiDiiChatField, string> = {
    fiiCash: 'FII Cash',
    diiCash: 'DII Cash',
    combinedCash: 'Combined Cash',
    fiiIndexFutures: 'FII Index Futures',
    fiiStockFutures: 'FII Stock Futures',
    fiiIndexOptions: 'FII Index Options',
    fiiLongRatioPct: 'FII Long %',
    fiiLongShortRatio: 'FII L/S Ratio',
    verdict: 'Tomorrow Verdict',
    nextNiftyReturnPct: 'Next-Day NIFTY %',
  };
  const fName = fieldNameMap[cond.field] || cond.field;
  const unit =
    cond.field === 'nextNiftyReturnPct' || cond.field === 'fiiLongRatioPct'
      ? '%'
      : cond.field === 'fiiLongShortRatio'
        ? 'x'
        : cond.field === 'verdict'
          ? ''
          : ' Cr';

  if (cond.field === 'verdict') {
    return `${fName} = ${cond.textValue || 'BULLISH'}`;
  }
  switch (cond.operator) {
    case 'positive':
      return `${fName} > 0${unit}`;
    case 'negative':
      return `${fName} < 0${unit}`;
    case 'gt':
      return `${fName} > ${cond.value ?? 0}${unit}`;
    case 'gte':
      return `${fName} >= ${cond.value ?? 0}${unit}`;
    case 'lt':
      return `${fName} < ${cond.value ?? 0}${unit}`;
    case 'lte':
      return `${fName} <= ${cond.value ?? 0}${unit}`;
    case 'eq':
      return `${fName} = ${cond.value ?? 0}${unit}`;
    case 'between':
      return `${fName} between ${cond.value ?? 0}${unit} & ${cond.valueMax ?? 0}${unit}`;
    default:
      return fName;
  }
}

function evaluateChatCondition(row: FiiDiiBacktestRow, cond: FiiDiiChatCondition): boolean {
  if (cond.field === 'verdict') {
    const target = cond.textValue || 'BULLISH';
    return row.verdict === target;
  }

  const rawVal = row[cond.field];
  if (rawVal === null || rawVal === undefined || !Number.isFinite(rawVal)) {
    return false;
  }
  const num = Number(rawVal);
  const v = typeof cond.value === 'number' && Number.isFinite(cond.value) ? cond.value : 0;
  const vMax = typeof cond.valueMax === 'number' && Number.isFinite(cond.valueMax) ? cond.valueMax : v;

  switch (cond.operator) {
    case 'positive':
      return num > 0;
    case 'negative':
      return num < 0;
    case 'gt':
      return num > v;
    case 'gte':
      return num >= v;
    case 'lt':
      return num < v;
    case 'lte':
      return num <= v;
    case 'eq':
      return Math.abs(num - v) < 0.005;
    case 'between': {
      const lo = Math.min(v, vMax);
      const hi = Math.max(v, vMax);
      return num >= lo && num <= hi;
    }
    default:
      return true;
  }
}

function sortMatchedBacktestRows(rows: FiiDiiBacktestRow[], sortBy: FiiDiiChatQueryPlan['sortBy']): FiiDiiBacktestRow[] {
  const copy = [...rows];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'date_asc':
        return a.date.localeCompare(b.date);
      case 'fiiCash_desc':
        return b.fiiCash - a.fiiCash;
      case 'fiiCash_asc':
        return a.fiiCash - b.fiiCash;
      case 'diiCash_desc':
        return b.diiCash - a.diiCash;
      case 'diiCash_asc':
        return a.diiCash - b.diiCash;
      case 'fiiIndexFutures_desc':
        return b.fiiIndexFutures - a.fiiIndexFutures;
      case 'fiiIndexFutures_asc':
        return a.fiiIndexFutures - b.fiiIndexFutures;
      case 'fiiStockFutures_desc':
        return (b.fiiStockFutures ?? -Infinity) - (a.fiiStockFutures ?? -Infinity);
      case 'fiiStockFutures_asc':
        return (a.fiiStockFutures ?? Infinity) - (b.fiiStockFutures ?? Infinity);
      case 'fiiIndexOptions_desc':
        return (b.fiiIndexOptions ?? -Infinity) - (a.fiiIndexOptions ?? -Infinity);
      case 'fiiIndexOptions_asc':
        return (a.fiiIndexOptions ?? Infinity) - (b.fiiIndexOptions ?? Infinity);
      case 'fiiLongRatioPct_desc':
        return (b.fiiLongRatioPct ?? -Infinity) - (a.fiiLongRatioPct ?? -Infinity);
      case 'fiiLongRatioPct_asc':
        return (a.fiiLongRatioPct ?? Infinity) - (b.fiiLongRatioPct ?? Infinity);
      case 'combinedCash_desc':
        return b.combinedCash - a.combinedCash;
      case 'combinedCash_asc':
        return a.combinedCash - b.combinedCash;
      case 'date_desc':
      default:
        return b.date.localeCompare(a.date);
    }
  });
  return copy;
}

async function parseFiiDiiChatQueryWithGemini(
  prompt: string,
  history?: Array<{ role: string; content: string }>
): Promise<FiiDiiChatQueryPlan> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server. Please add it in Secrets.') as Error & {
      status?: number;
    };
    err.status = 500;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const historyContext = Array.isArray(history) && history.length > 0
    ? `\nRecent conversation context:\n${history
        .slice(-4)
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content || '').slice(0, 300)}`)
        .join('\n')}\n`
    : '';

  const systemInstruction = `You convert natural-language Indian stock market institutional flow queries (FII Cash, DII Cash, FII Index Futures, FII Stock Futures, FII Index Options, Combined Cash, and Next-Day NIFTY outcome) into a structured JSON filter plan.

All numeric institutional values in the dataset are in ₹ Crores (e.g. +1250.45 means ₹1,250.45 Cr net buying; -1400.00 means ₹1,400.00 Cr net selling/negative).
nextNiftyReturnPct is percentage (e.g. +0.85 or -1.10).

Allowed fields:
- "fiiCash": FII Cash Market net flow (₹ Cr)
- "diiCash": DII Cash Market net flow (₹ Cr)
- "combinedCash": FII Cash + DII Cash overall net flow (₹ Cr)
- "fiiIndexFutures": FII Index Futures net flow (₹ Cr)
- "fiiStockFutures": FII Stock Futures net flow (₹ Cr)
- "fiiIndexOptions": FII Index Options net flow (₹ Cr)
- "fiiLongRatioPct": FII Index Futures Long percentage (0 to 100, e.g. 27.0 means 27% Long / 73% Short; >= 50 is net long)
- "fiiLongShortRatio": FII Index Futures Long/Short ratio (Long contracts divided by Short contracts, e.g. 0.37 or 1.45; > 1.0 is net long)
- "verdict": Tomorrow prediction ("BULLISH", "BEARISH", or "NEUTRAL"). Note: BULLISH = all 4 (fiiCash, diiCash, fiiIndexFutures, combinedCash) > 0; BEARISH = all 4 < 0.
- "nextNiftyReturnPct": Next trading session NIFTY % move

Allowed operators:
- "gt", "gte", "lt", "lte", "positive", "negative", "between", "eq"

CRITICAL SIGN & PHRASING RULES (DO NOT INVERT SIGNS):
1. "1000 crores or more negative" / "negative by 1000 Cr or more" / "at least 1000 crores negative" / "sold 1000 Cr or more" -> operator: "lte", value: -1000 (meaning <= -1000, i.e. -1000, -1500, -3000 all match).
2. "more than 1000 crores negative" / "over 1000 Cr outflow" -> operator: "lt", value: -1000.
3. "1000 crores or more positive" / "buying above 1000 Cr" -> operator: "gte", value: 1000 (or "gt" for strictly above).
4. "all positive" across FII CASH MARKET, DII CASH MARKET, FII INDEX FUTURES (and optionally FII STOCK FUTURES if asked) -> emit separate conditions (fiiCash positive, diiCash positive, fiiIndexFutures positive, plus fiiStockFutures positive if mentioned) with logic: "AND". (If user also mentions combined cash or bullish verdict, include combinedCash positive or verdict eq BULLISH).
5. "all negative" across those fields -> emit separate negative conditions with logic: "AND".
6. Default lookbackDays is 180 whenever the user mentions "past 180 days" OR omits a lookback period. If user asks for "last 90 days" -> 90, "last 30 days" / "1 month" -> 30, "last 1 year" / "365 days" -> 365.
7. Default sortBy is "date_desc" unless the user asks for top/biggest/highest/worst days (e.g., "biggest FII Index Futures selling days" -> "fiiIndexFutures_asc"; "highest FII Stock Futures buying" -> "fiiStockFutures_desc"; "highest FII buying days" -> "fiiCash_desc").
8. Keep limit null unless user asks for "top 5", "top 10", "worst 5", etc.`;

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: `${historyContext}Current user query: "${prompt}"`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          lookbackDays: {
            type: Type.INTEGER,
            description: 'Calendar lookback days between 1 and 365. Default 180.',
          },
          logic: {
            type: Type.STRING,
            description: 'Either "AND" or "OR".',
          },
          conditions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                field: {
                  type: Type.STRING,
                  description:
                    'One of fiiCash, diiCash, combinedCash, fiiIndexFutures, fiiStockFutures, fiiIndexOptions, fiiLongRatioPct, fiiLongShortRatio, verdict, nextNiftyReturnPct.',
                },
                operator: {
                  type: Type.STRING,
                  description: 'One of gt, gte, lt, lte, positive, negative, between, eq.',
                },
                value: { type: Type.NUMBER },
                valueMax: { type: Type.NUMBER },
                textValue: {
                  type: Type.STRING,
                  description: 'Used when field is verdict: BULLISH, BEARISH, or NEUTRAL.',
                },
                label: { type: Type.STRING },
              },
              required: ['field', 'operator'],
            },
          },
          sortBy: {
            type: Type.STRING,
            description:
              'One of date_desc, date_asc, fiiCash_desc, fiiCash_asc, diiCash_desc, diiCash_asc, fiiIndexFutures_desc, fiiIndexFutures_asc, fiiStockFutures_desc, fiiStockFutures_asc, fiiIndexOptions_desc, fiiIndexOptions_asc, fiiLongRatioPct_desc, fiiLongRatioPct_asc, combinedCash_desc, combinedCash_asc.',
          },
          limit: {
            type: Type.INTEGER,
            nullable: true,
          },
          explanation: {
            type: Type.STRING,
            description: 'Concise 1-sentence plain-English summary of the filter conditions and timeframe.',
          },
        },
        required: ['lookbackDays', 'logic', 'conditions', 'sortBy', 'explanation'],
      },
    },
  });

  const rawText = (response.text || '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response while parsing the FII/DII query.');
  }

  const parsed = JSON.parse(rawText);
  const lookbackDays = Math.max(1, Math.min(365, Math.round(Number(parsed.lookbackDays) || 180)));
  const logic: 'AND' | 'OR' = parsed.logic === 'OR' ? 'OR' : 'AND';
  const sortBy: FiiDiiChatQueryPlan['sortBy'] = VALID_CHAT_SORTS.has(parsed.sortBy)
    ? parsed.sortBy
    : 'date_desc';
  const limit =
    typeof parsed.limit === 'number' && Number.isFinite(parsed.limit) && parsed.limit > 0
      ? Math.min(500, Math.round(parsed.limit))
      : null;

  const rawConditions = Array.isArray(parsed.conditions) ? parsed.conditions : [];
  const conditions: FiiDiiChatCondition[] = rawConditions
    .filter((c: any) => VALID_CHAT_FIELDS.has(c?.field) && VALID_CHAT_OPERATORS.has(c?.operator))
    .map((c: any) => {
      const normalizedText: FiiDiiVerdict | undefined =
        c.field === 'verdict'
          ? c.textValue === 'BEARISH' || c.textValue === 'NEUTRAL'
            ? c.textValue
            : 'BULLISH'
          : undefined;
      const cond: FiiDiiChatCondition = {
        field: c.field,
        operator: c.operator,
        value: typeof c.value === 'number' && Number.isFinite(c.value) ? c.value : undefined,
        valueMax: typeof c.valueMax === 'number' && Number.isFinite(c.valueMax) ? c.valueMax : undefined,
        textValue: normalizedText,
        label: typeof c.label === 'string' && c.label.trim() ? c.label.trim() : undefined,
      };
      if (!cond.label) {
        cond.label = formatDefaultConditionLabel(cond);
      }
      return cond;
    });

  return {
    lookbackDays,
    logic,
    conditions,
    sortBy,
    limit,
    explanation:
      typeof parsed.explanation === 'string' && parsed.explanation.trim()
        ? parsed.explanation.trim()
        : `Filtered historical institutional sessions across past ${lookbackDays} days.`,
  };
}

export async function queryFiiDiiWithAiChat(params: {
  prompt: string;
  clientId?: string;
  accessToken?: string;
  history?: Array<{ role: string; content: string }>;
}): Promise<{ status: number } & FiiDiiChatResponse> {
  const cleanPrompt = String(params.prompt || '').trim();
  if (!cleanPrompt) {
    return {
      status: 400,
      success: false,
      error: 'Please enter a natural-language query to search FII/DII historical data.',
    };
  }

  const plan = await parseFiiDiiChatQueryWithGemini(cleanPrompt, params.history);

  const histRes = await runFiiDiiHistoricalBacktest({
    days: plan.lookbackDays,
    clientId: params.clientId,
    accessToken: params.accessToken,
  });

  if (!histRes.success || !histRes.rows || !histRes.summary) {
    return {
      status: histRes.status || 502,
      success: false,
      plan,
      error: histRes.error || 'Failed to load historical FII/DII dataset for the requested window.',
    };
  }

  const allRows = histRes.rows;
  let matched = allRows.filter((row) => {
    if (plan.conditions.length === 0) return true;
    return plan.logic === 'OR'
      ? plan.conditions.some((c) => evaluateChatCondition(row, c))
      : plan.conditions.every((c) => evaluateChatCondition(row, c));
  });

  matched = sortMatchedBacktestRows(matched, plan.sortBy);
  const totalMatchedBeforeLimit = matched.length;
  if (plan.limit && plan.limit > 0) {
    matched = matched.slice(0, plan.limit);
  }

  const evaluatedDirectional = matched.filter((r) => r.outcome === 'CORRECT' || r.outcome === 'WRONG');
  const wins = evaluatedDirectional.filter((r) => r.outcome === 'CORRECT').length;
  const matchingWinRatePct =
    evaluatedDirectional.length > 0 ? round2((wins / evaluatedDirectional.length) * 100) : null;

  const withNextReturn = matched.filter(
    (r) => typeof r.nextNiftyReturnPct === 'number' && Number.isFinite(r.nextNiftyReturnPct)
  );
  const avgNextDayReturnPct =
    withNextReturn.length > 0
      ? round2(withNextReturn.reduce((sum, r) => sum + Number(r.nextNiftyReturnPct), 0) / withNextReturn.length)
      : null;

  const avgSummarySnippet =
    avgNextDayReturnPct !== null
      ? ` Average next-day NIFTY move across evaluated matches: ${avgNextDayReturnPct >= 0 ? '+' : ''}${avgNextDayReturnPct}%.`
      : '';
  const limitNote =
    plan.limit && totalMatchedBeforeLimit > matched.length
      ? ` Showing top ${matched.length} of ${totalMatchedBeforeLimit} matches.`
      : '';

  const answerSummary =
    matched.length > 0
      ? `Found ${totalMatchedBeforeLimit} matching session${totalMatchedBeforeLimit === 1 ? '' : 's'} out of ${allRows.length} trading days (${histRes.summary.fromDate} to ${histRes.summary.toDate}).${limitNote}${avgSummarySnippet}`
      : `Found 0 matching sessions out of ${allRows.length} trading days (${histRes.summary.fromDate} to ${histRes.summary.toDate}) matching those criteria.`;

  return {
    status: 200,
    success: true,
    plan,
    answerSummary,
    scannedSessions: allRows.length,
    matchedCount: matched.length,
    matchingWinRatePct,
    avgNextDayReturnPct,
    fromDate: histRes.summary.fromDate,
    toDate: histRes.summary.toDate,
    rows: matched,
  };
}

export async function analyzeFiiDiiCollectiveTrend(params: {
  mode: 'date' | 'week' | 'range';
  targetDate?: string;
  fromDate?: string;
  toDate?: string;
  clientId?: string;
  accessToken?: string;
}): Promise<{ status: number } & FiiDiiCollectiveAnalysisResponse> {
  const gateStatus = getIstGateStatus();
  const mode: 'date' | 'week' | 'range' =
    params.mode === 'date' || params.mode === 'week' ? params.mode : 'range';

  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = gateStatus.istDate;

  let reqFrom = todayIso;
  let reqTo = todayIso;

  if (mode === 'date') {
    const picked = params.targetDate && isoRegex.test(params.targetDate) ? params.targetDate : todayIso;
    reqTo = picked > todayIso ? todayIso : picked;
    reqFrom = reqTo;
  } else if (mode === 'week') {
    const endPicked = params.toDate && isoRegex.test(params.toDate) ? params.toDate : todayIso;
    reqTo = endPicked > todayIso ? todayIso : endPicked;
    reqFrom =
      params.fromDate && isoRegex.test(params.fromDate)
        ? params.fromDate
        : addDaysIso(reqTo, -6);
  } else {
    reqFrom = params.fromDate && isoRegex.test(params.fromDate) ? params.fromDate : addDaysIso(todayIso, -14);
    reqTo = params.toDate && isoRegex.test(params.toDate) ? params.toDate : todayIso;
    if (reqTo > todayIso) reqTo = todayIso;
  }

  if (reqFrom > reqTo) {
    const tmp = reqFrom;
    reqFrom = reqTo;
    reqTo = tmp;
  }

  // Cap range to 180 days so external feeds remain responsive
  const diffDays = Math.max(
    1,
    Math.round((new Date(`${reqTo}T00:00:00Z`).getTime() - new Date(`${reqFrom}T00:00:00Z`).getTime()) / 86400000)
  );
  if (diffDays > 180) {
    reqFrom = addDaysIso(reqTo, -180);
  }

  // Fetch extra trailing days from today backwards so rolling 3-day FII Cash & L/S delta are always accurate
  const lookbackFromToday = Math.min(
    210,
    Math.max(
      15,
      Math.round((new Date(`${todayIso}T00:00:00Z`).getTime() - new Date(`${reqFrom}T00:00:00Z`).getTime()) / 86400000) +
        14
    )
  );

  const histRes = await runFiiDiiHistoricalBacktest({
    days: lookbackFromToday,
    clientId: params.clientId,
    accessToken: params.accessToken,
  });

  if (!histRes.success || !histRes.rows || histRes.rows.length === 0) {
    return {
      status: histRes.status || 502,
      success: false,
      mode,
      requestedFromDate: reqFrom,
      requestedToDate: reqTo,
      effectiveFromDate: reqFrom,
      effectiveToDate: reqTo,
      sessionCount: 0,
      gateStatus,
      error: histRes.error || 'Could not load institutional FII/DII data for collective trend analysis.',
    };
  }

  // Sort chronological ascending for window selection & delta checks
  const ascRows = [...histRes.rows].sort((a, b) => a.date.localeCompare(b.date));

  let selectedAsc: FiiDiiBacktestRow[] = [];
  if (mode === 'date') {
    let idx = -1;
    for (let i = ascRows.length - 1; i >= 0; i--) {
      if (ascRows[i].date <= reqTo) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      return {
        status: 404,
        success: false,
        mode,
        requestedFromDate: reqFrom,
        requestedToDate: reqTo,
        effectiveFromDate: reqFrom,
        effectiveToDate: reqTo,
        sessionCount: 0,
        gateStatus,
        error: `No trading session found on or before ${reqTo}.`,
      };
    }
    // Single-date analysis uses the trailing 3-session collective momentum up to the selected date,
    // and displays up to 5 trailing sessions for full visual context
    selectedAsc = ascRows.slice(Math.max(0, idx - 4), idx + 1);
  } else {
    selectedAsc = ascRows.filter((r) => r.date >= reqFrom && r.date <= reqTo);
  }

  if (selectedAsc.length === 0) {
    return {
      status: 404,
      success: false,
      mode,
      requestedFromDate: reqFrom,
      requestedToDate: reqTo,
      effectiveFromDate: reqFrom,
      effectiveToDate: reqTo,
      sessionCount: 0,
      gateStatus,
      error: `No trading sessions found between ${reqFrom} and ${reqTo} (weekends or holidays only).`,
    };
  }

  // When mode === 'date', focus primary flows on the searched date + 3D/5D collective context
  const endRow = selectedAsc[selectedAsc.length - 1];
  const startRow = selectedAsc[0];
  const primaryRows = mode === 'date' ? [endRow] : selectedAsc;

  const totalFiiCash = round2(primaryRows.reduce((s, r) => s + r.fiiCash, 0));
  const totalDiiCash = round2(primaryRows.reduce((s, r) => s + r.diiCash, 0));
  const totalCombinedCash = round2(primaryRows.reduce((s, r) => s + r.combinedCash, 0));
  const totalFiiIndexFutures = round2(primaryRows.reduce((s, r) => s + r.fiiIndexFutures, 0));

  const stkFutVals = primaryRows
    .map((r) => r.fiiStockFutures)
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
  const totalFiiStockFutures = stkFutVals.length > 0 ? round2(stkFutVals.reduce((s, v) => s + v, 0)) : null;

  const optVals = primaryRows
    .map((r) => r.fiiIndexOptions)
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
  const totalFiiIndexOptions = optVals.length > 0 ? round2(optVals.reduce((s, v) => s + v, 0)) : null;

  const avgFiiCashPerDay = round2(totalFiiCash / primaryRows.length);
  const fiiCashPositiveDays = primaryRows.filter((r) => r.fiiCash > 0).length;
  const fiiCashNegativeDays = primaryRows.filter((r) => r.fiiCash < 0).length;
  const rolling3dFiiCashEnd = endRow.rolling3dFiiCash ?? null;

  const lsRows = selectedAsc.filter(
    (r) => r.fiiLongShortRatio !== null && r.fiiLongShortRatio !== undefined
  );
  const startLongShortRatio = lsRows.length > 0 ? lsRows[0].fiiLongShortRatio ?? null : null;
  const endLongShortRatio = endRow.fiiLongShortRatio ?? null;
  const deltaLongShortRatio =
    startLongShortRatio !== null && endLongShortRatio !== null
      ? round2(endLongShortRatio - startLongShortRatio)
      : endRow.deltaLongShortRatio ?? null;

  const startLongRatioPct = lsRows.length > 0 ? lsRows[0].fiiLongRatioPct ?? null : null;
  const endLongRatioPct = endRow.fiiLongRatioPct ?? null;

  const niftyRows = selectedAsc.filter((r) => r.niftyClose !== null && r.niftyClose !== undefined);
  const startNiftyClose = niftyRows.length > 0 ? niftyRows[0].niftyClose : null;
  const endNiftyClose = endRow.niftyClose ?? (niftyRows.length > 0 ? niftyRows[niftyRows.length - 1].niftyClose : null);
  const periodNiftyPoints =
    startNiftyClose !== null && endNiftyClose !== null ? round2(endNiftyClose - startNiftyClose) : null;
  const periodNiftyReturnPct =
    startNiftyClose !== null && endNiftyClose !== null && startNiftyClose > 0
      ? round2(((endNiftyClose - startNiftyClose) / startNiftyClose) * 100)
      : null;

  // Evaluate how accurate the high-accuracy composite signal was across evaluated days in the window
  let compositeDirectionalSignals = 0;
  let compositeDirectionalWins = 0;
  for (const r of selectedAsc) {
    if (!r.compositeTrend || r.actualDirection === 'PENDING' || r.actualDirection === 'FLAT') continue;
    if (r.compositeTrend.includes('BULLISH')) {
      compositeDirectionalSignals++;
      if (r.actualDirection === 'UP') compositeDirectionalWins++;
    } else if (r.compositeTrend.includes('BEARISH')) {
      compositeDirectionalSignals++;
      if (r.actualDirection === 'DOWN') compositeDirectionalWins++;
    }
  }
  const compositeWinRatePct =
    compositeDirectionalSignals > 0
      ? round2((compositeDirectionalWins / compositeDirectionalSignals) * 100)
      : null;

  // Build collective scoring signals
  const signals: FiiDiiCollectiveSignal[] = [];
  let collectiveScore = 0;
  let collectiveMaxScore = 4;

  // 1. Collective FII Cash Flow (±2)
  const fiiCashThresh = mode === 'date' ? 500 : 1000;
  const fiiCashPts =
    totalFiiCash > fiiCashThresh
      ? 2
      : totalFiiCash > 0
        ? 1
        : totalFiiCash < -fiiCashThresh
          ? -2
          : totalFiiCash < 0
            ? -1
            : 0;
  collectiveScore += fiiCashPts;
  signals.push({
    label: mode === 'date' ? 'FII Cash (Session)' : `Cumulative FII Cash (${primaryRows.length}D)`,
    value: `${totalFiiCash >= 0 ? '+' : '-'}₹${Math.abs(totalFiiCash).toLocaleString('en-IN')} Cr`,
    impact: fiiCashPts > 0 ? 'BULLISH' : fiiCashPts < 0 ? 'BEARISH' : 'NEUTRAL',
    points: fiiCashPts,
    detail:
      mode === 'date'
        ? `Single-session institutional cash flow (conviction threshold ±₹${fiiCashThresh} Cr)`
        : `${fiiCashPositiveDays} positive vs ${fiiCashNegativeDays} negative FII Cash days (avg ₹${avgFiiCashPerDay.toLocaleString('en-IN')} Cr/day)`,
  });

  // 2. 3-Day Rolling FII Cash Momentum ending on target date (±2)
  if (rolling3dFiiCashEnd !== null) {
    collectiveMaxScore += 2;
    const momPts =
      rolling3dFiiCashEnd > 1000
        ? 2
        : rolling3dFiiCashEnd > 0
          ? 1
          : rolling3dFiiCashEnd < -1000
            ? -2
            : rolling3dFiiCashEnd < 0
              ? -1
              : 0;
    collectiveScore += momPts;
    signals.push({
      label: `3-Day FII Cash Momentum (End ${endRow.displayDate})`,
      value: `${rolling3dFiiCashEnd >= 0 ? '+' : '-'}₹${Math.abs(rolling3dFiiCashEnd).toLocaleString('en-IN')} Cr`,
      impact: momPts > 0 ? 'BULLISH' : momPts < 0 ? 'BEARISH' : 'NEUTRAL',
      points: momPts,
      detail: '3-session cumulative FII Cash ending on the latest date in selection (smooths daily noise)',
    });
  }

  // 3. FII Index Futures (±1)
  const futPts = totalFiiIndexFutures > 0 ? 1 : totalFiiIndexFutures < 0 ? -1 : 0;
  collectiveScore += futPts;
  signals.push({
    label: mode === 'date' ? 'FII Index Futures' : 'Cumulative FII Index Futures',
    value: `${totalFiiIndexFutures >= 0 ? '+' : '-'}₹${Math.abs(totalFiiIndexFutures).toLocaleString('en-IN')} Cr`,
    impact: futPts > 0 ? 'BULLISH' : futPts < 0 ? 'BEARISH' : 'NEUTRAL',
    points: futPts,
    detail: 'Net index futures buying/selling across the period',
  });

  // 4. Combined Cash Alignment (FII + DII) without counter-trend DII trap (±1)
  const alignPts =
    totalFiiCash > 0 && totalCombinedCash > 0
      ? 1
      : totalFiiCash < 0 && totalCombinedCash < 0
        ? -1
        : 0;
  collectiveScore += alignPts;
  signals.push({
    label: 'FII + Combined Cash Alignment',
    value: `${totalCombinedCash >= 0 ? '+' : '-'}₹${Math.abs(totalCombinedCash).toLocaleString('en-IN')} Cr`,
    impact: alignPts > 0 ? 'BULLISH' : alignPts < 0 ? 'BEARISH' : 'NEUTRAL',
    points: alignPts,
    detail:
      alignPts > 0
        ? 'FII buying confirmed by positive net FII+DII cash flow'
        : alignPts < 0
          ? 'FII selling unabsorbed — total market cash flow remained negative'
          : `DII counter-flow (${totalDiiCash >= 0 ? '+' : '-'}₹${Math.abs(totalDiiCash).toLocaleString('en-IN')} Cr) offset FII direction`,
  });

  // 5. FII Long ÷ Short Ratio Trajectory (±1)
  if (endLongShortRatio !== null) {
    collectiveMaxScore += 1;
    const lsShift = deltaLongShortRatio ?? 0;
    const lsPts =
      endLongShortRatio >= 1.0 || lsShift >= 0.02
        ? 1
        : endLongShortRatio < 1.0 && lsShift <= -0.02
          ? -1
          : 0;
    collectiveScore += lsPts;
    signals.push({
      label: 'FII Long ÷ Short Trajectory',
      value: `${endLongShortRatio.toFixed(2)} (${lsShift >= 0 ? '+' : ''}${lsShift.toFixed(2)} Δ)`,
      impact: lsPts > 0 ? 'BULLISH' : lsPts < 0 ? 'BEARISH' : 'NEUTRAL',
      points: lsPts,
      detail:
        startLongShortRatio !== null && selectedAsc.length > 1
          ? `Shifted from ${startLongShortRatio.toFixed(2)} to ${endLongShortRatio.toFixed(2)} (${endLongRatioPct?.toFixed(2) ?? '—'}% Long)`
          : `${endLongRatioPct?.toFixed(2) ?? '—'}% Long · ${endRow.fiiIndexFutureLong?.toLocaleString('en-IN') ?? '—'} L ÷ ${endRow.fiiIndexFutureShort?.toLocaleString('en-IN') ?? '—'} S`,
    });
  }

  // 6. FII Stock Futures (±1)
  if (totalFiiStockFutures !== null) {
    collectiveMaxScore += 1;
    const stkPts = totalFiiStockFutures > 0 ? 1 : totalFiiStockFutures < 0 ? -1 : 0;
    collectiveScore += stkPts;
    signals.push({
      label: mode === 'date' ? 'FII Stock Futures' : 'Cumulative FII Stock Futures',
      value: `${totalFiiStockFutures >= 0 ? '+' : '-'}₹${Math.abs(totalFiiStockFutures).toLocaleString('en-IN')} Cr`,
      impact: stkPts > 0 ? 'BULLISH' : stkPts < 0 ? 'BEARISH' : 'NEUTRAL',
      points: stkPts,
      detail: 'Institutional positioning in single-stock futures',
    });
  }

  let collectiveVerdict: FiiDiiCompositeTrend = 'NEUTRAL';
  if (collectiveScore >= 4) collectiveVerdict = 'STRONG BULLISH';
  else if (collectiveScore >= 2) collectiveVerdict = 'BULLISH';
  else if (collectiveScore <= -4) collectiveVerdict = 'STRONG BEARISH';
  else if (collectiveScore <= -2) collectiveVerdict = 'BEARISH';

  const periodLabel =
    mode === 'date'
      ? `${endRow.displayDate} (with ${selectedAsc.length}-day trailing momentum)`
      : `${startRow.displayDate} to ${endRow.displayDate} (${primaryRows.length} sessions)`;

  const collectiveSummary = `Collective Verdict across ${periodLabel}: ${collectiveVerdict} (${collectiveScore >= 0 ? '+' : ''}${collectiveScore}/${collectiveMaxScore}). FII Cash totaled ${totalFiiCash >= 0 ? '+' : '-'}₹${Math.abs(totalFiiCash).toLocaleString('en-IN')} Cr, FII Index Futures ${totalFiiIndexFutures >= 0 ? '+' : '-'}₹${Math.abs(totalFiiIndexFutures).toLocaleString('en-IN')} Cr${rolling3dFiiCashEnd !== null ? `, 3-Day FII Momentum ${rolling3dFiiCashEnd >= 0 ? '+' : '-'}₹${Math.abs(rolling3dFiiCashEnd).toLocaleString('en-IN')} Cr` : ''}${endLongShortRatio !== null ? `, and FII Long÷Short finished at ${endLongShortRatio.toFixed(2)}` : ''}.`;

  const metrics: FiiDiiCollectiveMetrics = {
    totalFiiCash,
    avgFiiCashPerDay,
    fiiCashPositiveDays,
    fiiCashNegativeDays,
    rolling3dFiiCashEnd,
    totalDiiCash,
    totalCombinedCash,
    totalFiiIndexFutures,
    totalFiiStockFutures,
    totalFiiIndexOptions,
    startLongShortRatio,
    endLongShortRatio,
    deltaLongShortRatio,
    startLongRatioPct,
    endLongRatioPct,
    endFiiLongContracts: endRow.fiiIndexFutureLong ?? null,
    endFiiShortContracts: endRow.fiiIndexFutureShort ?? null,
    startNiftyClose,
    endNiftyClose,
    periodNiftyPoints,
    periodNiftyReturnPct,
    compositeWinRatePct,
    compositeDirectionalWins,
    compositeDirectionalSignals,
  };

  return {
    status: 200,
    success: true,
    mode,
    requestedFromDate: reqFrom,
    requestedToDate: reqTo,
    effectiveFromDate: startRow.date,
    effectiveToDate: endRow.date,
    sessionCount: selectedAsc.length,
    collectiveVerdict,
    collectiveScore,
    collectiveMaxScore,
    collectiveSummary,
    metrics,
    signals,
    // Return newest-first for consistent table display
    rows: [...selectedAsc].sort((a, b) => b.date.localeCompare(a.date)),
    gateStatus,
  };
}


