import { SuperOrbBreakResult } from './superOrbBreak';
import { SuperOrbLowBreakResult } from './superOrbLowBreak';

export interface NiftyOrbBreakParams {
  symbol?: string | null;
  bullishEval: SuperOrbBreakResult;
  bearishEval: SuperOrbLowBreakResult;
}

export interface NiftyOrbBreakResult {
  hasNiftyOrbBreak: boolean;
  niftyOrbDirection: 'BULLISH' | 'BEARISH' | null;
  niftyOrbBreakTime: string;
}

/**
 * Strictly matches ONLY the NIFTY 50 benchmark symbol (excludes BANKNIFTY, FINNIFTY, MIDCPNIFTY, NIFTYNXT50, NIFTYFPI, and stocks).
 */
export function isNifty50Symbol(symbol?: string | null): boolean {
  const clean = (symbol || '').toUpperCase().replace(/[\s_-]/g, '');
  return clean === 'NIFTY' || clean === 'NIFTY50' || clean === 'NIFTY50INDEX';
}

/**
 * Exclusive Nifty ORB Break evaluator:
 * - Only runs/qualifies for NIFTY 50.
 * - Bullish: uses Super ORB Break conditions (`bullishEval.hasLowerBbOrbBreak`).
 * - Bearish: uses SUPER ORB Low Break conditions (`bearishEval.hasSuperOrbLowBreak`).
 */
export function evaluateNiftyOrbBreak({
  symbol,
  bullishEval,
  bearishEval
}: NiftyOrbBreakParams): NiftyOrbBreakResult {
  if (!isNifty50Symbol(symbol)) {
    return {
      hasNiftyOrbBreak: false,
      niftyOrbDirection: null,
      niftyOrbBreakTime: '-'
    };
  }

  if (bullishEval.hasLowerBbOrbBreak) {
    return {
      hasNiftyOrbBreak: true,
      niftyOrbDirection: 'BULLISH',
      niftyOrbBreakTime: bullishEval.lowerBbOrbBreakTime || '-'
    };
  }

  if (bearishEval.hasSuperOrbLowBreak) {
    return {
      hasNiftyOrbBreak: true,
      niftyOrbDirection: 'BEARISH',
      niftyOrbBreakTime: bearishEval.superOrbLowBreakTime || '9:30 AM'
    };
  }

  return {
    hasNiftyOrbBreak: false,
    niftyOrbDirection: null,
    niftyOrbBreakTime: '-'
  };
}
