import React, { useState } from 'react';
import { X, Key, Calendar, ShieldCheck, CheckCircle2, AlertCircle, RefreshCw, ExternalLink } from 'lucide-react';
import { DhanApiCredentials } from '../types';
import { getCurrentIstClock } from '../utils/superOrbBreak';

interface VerifyResultState {
  success: boolean;
  message: string;
  fundLimitOk?: boolean;
  dataApiConnected?: boolean;
  intraday15mConnected?: boolean;
  errorCode?: string | null;
  sampleOhlc?: {
    symbol?: string;
    niftyLtp?: number | null;
    open?: number;
    high?: number;
    low?: number;
    lastPrice?: number;
    previousClose?: number;
    sampleFirst15m?: {
      timeStr: string;
      open: number;
      high: number;
      low: number;
      close: number;
    } | null;
  } | null;
}

interface DhanSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  credentials: DhanApiCredentials;
  onSaveCredentials: (creds: DhanApiCredentials) => void;
}

export const DhanSettingsModal: React.FC<DhanSettingsModalProps> = ({
  isOpen,
  onClose,
  credentials,
  onSaveCredentials
}) => {
  const [clientId, setClientId] = useState('1108346384');
  const [accessToken, setAccessToken] = useState(credentials.accessToken || '');
  const [date, setDate] = useState(credentials.date || getCurrentIstClock().dateStr);
  const [segment, setSegment] = useState<'NSE_EQ' | 'NSE_FNO'>(credentials.segment || 'NSE_EQ');
  
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<VerifyResultState | null>(null);

  // Sync state when modal opens
  React.useEffect(() => {
    if (isOpen) {
      setClientId('1108346384');
      setAccessToken(credentials.accessToken || '');
      setDate(credentials.date || getCurrentIstClock().dateStr);
      setSegment(credentials.segment || 'NSE_EQ');
      setVerifyStatus(null);
    }
  }, [isOpen, credentials]);

  if (!isOpen) return null;

  const handleTestConnection = async () => {
    if (!clientId || !accessToken.trim()) {
      setVerifyStatus({
        success: false,
        message: 'Please enter both Client ID and Access Token first.'
      });
      return;
    }

    setIsVerifying(true);
    setVerifyStatus(null);

    try {
      const res = await fetch('/api/dhan/verify-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, accessToken: accessToken.trim() })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setVerifyStatus({
          success: true,
          message: data.message || 'Dhan API & Data OHLC endpoints verified successfully!',
          fundLimitOk: data.fundLimitOk,
          dataApiConnected: data.dataApiConnected,
          intraday15mConnected: data.intraday15mConnected,
          errorCode: data.errorCode || null,
          sampleOhlc: data.sampleOhlc || null
        });
      } else {
        setVerifyStatus({
          success: false,
          message: data.error || 'Failed to authenticate with Dhan HQ API.',
          fundLimitOk: data.fundLimitOk,
          dataApiConnected: data.dataApiConnected,
          intraday15mConnected: data.intraday15mConnected,
          errorCode: data.errorCode || null
        });
      }
    } catch (err: any) {
      setVerifyStatus({
        success: false,
        message: err.message || 'Network error while reaching server proxy.'
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSave = () => {
    onSaveCredentials({
      clientId: '1108346384',
      accessToken: accessToken.trim(),
      date,
      segment,
      isConfigured: Boolean(accessToken.trim())
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl text-slate-800 relative">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-blue-50 rounded-xl border border-blue-200/60 text-blue-600">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Settings</h3>
              <p className="text-xs text-slate-500">Configure your Data API credentials for live 15-min candles</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Form */}
        <div className="mt-5 space-y-4">

          {/* Client ID */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">
                Dhan Client ID
              </label>
              <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full font-mono">
                System Hardcoded
              </span>
            </div>
            <input
              type="text"
              readOnly
              value="1108346384"
              className="w-full bg-slate-100 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-600 font-mono cursor-not-allowed shadow-2xs"
            />
          </div>

          {/* Access Token */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Dhan Access Token (JWT)
            </label>
            <textarea
              rows={3}
              placeholder="Paste your Dhan Data Access Token here..."
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              className="w-full bg-white border border-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs text-slate-900 font-mono outline-none transition-colors resize-none shadow-2xs"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span>Generate token in Dhan Web portal &gt; Profile &gt; Data API Settings</span>
              <a 
                href="https://dhanhq.co/" 
                target="_blank" 
                rel="noreferrer"
                className="text-blue-600 hover:underline flex items-center gap-1 font-medium"
              >
                Dhan HQ Portal <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Segment & Date */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Market Segment
              </label>
              <select
                value={segment}
                onChange={(e) => setSegment(e.target.value as 'NSE_EQ' | 'NSE_FNO')}
                className="w-full bg-white border border-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none font-medium shadow-2xs"
              >
                <option value="NSE_EQ">NSE Spot Equity (Spot F&O Stocks)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" /> Trading Date
                </label>
                <button
                  type="button"
                  onClick={() => setDate(getCurrentIstClock().dateStr)}
                  className="text-[10px] font-bold text-blue-600 hover:text-blue-800 hover:underline px-1 py-0.5 rounded bg-blue-50 border border-blue-200/60"
                >
                  Set Today
                </button>
              </div>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-white border border-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none font-medium shadow-2xs"
              />
            </div>
          </div>

          {/* Test Status Banner */}
          {verifyStatus && (
            <div className={`p-3 rounded-xl border text-xs space-y-2 ${
              verifyStatus.success
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-900 border-rose-200'
            }`}>
              <div className="flex items-start space-x-2">
                {verifyStatus.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 flex-1">
                  <div className="font-bold">
                    {verifyStatus.message}
                    {verifyStatus.errorCode ? ` (${verifyStatus.errorCode})` : ''}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                    <span className={`px-2 py-0.5 rounded border ${verifyStatus.fundLimitOk ? 'bg-emerald-100 border-emerald-300 text-emerald-800' : 'bg-rose-100 border-rose-300 text-rose-800'}`}>
                      Auth: {verifyStatus.fundLimitOk ? 'OK' : 'Failed'}
                    </span>
                    <span className={`px-2 py-0.5 rounded border ${verifyStatus.dataApiConnected ? 'bg-emerald-100 border-emerald-300 text-emerald-800' : 'bg-rose-100 border-rose-300 text-rose-800'}`}>
                      OHLC Feed: {verifyStatus.dataApiConnected ? 'Verified' : 'Unavailable'}
                    </span>
                    <span className={`px-2 py-0.5 rounded border ${verifyStatus.intraday15mConnected ? 'bg-emerald-100 border-emerald-300 text-emerald-800' : 'bg-amber-100 border-amber-300 text-amber-800'}`}>
                      15m Candles: {verifyStatus.intraday15mConnected ? 'Verified' : 'Unavailable'}
                    </span>
                  </div>
                  {verifyStatus.sampleOhlc && (
                    <div className="bg-white/80 border border-emerald-200 rounded-lg p-2 text-[10px] font-mono text-slate-700 space-y-0.5">
                      <div>
                        <strong>{verifyStatus.sampleOhlc.symbol || 'HDFCBANK'} Live OHLC:</strong> O: ₹{verifyStatus.sampleOhlc.open} | H: ₹{verifyStatus.sampleOhlc.high} | L: ₹{verifyStatus.sampleOhlc.low} | LTP: ₹{verifyStatus.sampleOhlc.lastPrice}
                        {verifyStatus.sampleOhlc.niftyLtp ? ` | NIFTY: ₹${verifyStatus.sampleOhlc.niftyLtp}` : ''}
                      </div>
                      {verifyStatus.sampleOhlc.sampleFirst15m && (
                        <div>
                          <strong>First 15m ({verifyStatus.sampleOhlc.sampleFirst15m.timeStr}):</strong> O: ₹{verifyStatus.sampleOhlc.sampleFirst15m.open} | H: ₹{verifyStatus.sampleOhlc.sampleFirst15m.high} | L: ₹{verifyStatus.sampleOhlc.sampleFirst15m.low} | C: ₹{verifyStatus.sampleOhlc.sampleFirst15m.close}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Modal Actions */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={isVerifying}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-medium border border-slate-200 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin text-blue-600' : ''}`} />
            <span>{isVerifying ? 'Testing...' : 'Test Credentials'}</span>
          </button>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center space-x-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Save & Apply</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
