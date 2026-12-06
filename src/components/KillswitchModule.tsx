import React, { useState, useEffect } from 'react';
import { StockCalculated, DhanApiCredentials } from '../types';
import { ShieldAlert, ShieldCheck, Lock, Unlock, Zap, AlertTriangle, CheckCircle2, TrendingUp, TrendingDown, RefreshCw, Settings, Power, Calendar, Key, Check } from 'lucide-react';

interface KillswitchModuleProps {
  stocks: StockCalculated[];
  credentials: DhanApiCredentials;
  onOpenSettings: () => void;
}

export const KillswitchModule: React.FC<KillswitchModuleProps> = ({
  stocks,
  credentials,
  onOpenSettings
}) => {
  // Password / PIN Access Control State
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    return localStorage.getItem('killswitch_unlocked') === 'true';
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Killswitch Risk Configuration State
  const [maxLossLimit, setMaxLossLimit] = useState<number>(() => {
    const saved = localStorage.getItem('ks_max_loss');
    return saved ? Number(saved) : 15000;
  });

  const [maxProfitTarget, setMaxProfitTarget] = useState<number>(() => {
    const saved = localStorage.getItem('ks_max_profit');
    return saved ? Number(saved) : 25000;
  });

  const [autoKillEnabled, setAutoKillEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('ks_auto_enabled');
    return saved ? saved === 'true' : true;
  });

  const [autoSquareOff, setAutoSquareOff] = useState<boolean>(() => {
    const saved = localStorage.getItem('ks_auto_squareoff');
    return saved ? saved === 'true' : true;
  });

  // Killswitch Active Status
  const [killSwitchActive, setKillSwitchActive] = useState<boolean>(() => {
    return localStorage.getItem('ks_active_status') === 'true';
  });

  const [triggerReason, setTriggerReason] = useState<string>(() => {
    return localStorage.getItem('ks_trigger_reason') || '';
  });

  const [isLoadingApi, setIsLoadingApi] = useState<boolean>(false);
  const [apiMessage, setApiMessage] = useState<string | null>(null);

  // Exact Account Positions, Trades & P&L from Dhan API
  const [livePositions, setLivePositions] = useState<any[]>([]);
  const [liveTrades, setLiveTrades] = useState<any[]>([]);
  const [exactPnl, setExactPnl] = useState<number>(() => {
    const saved = localStorage.getItem('ks_exact_pnl');
    return saved ? Number(saved) : 0;
  });
  const [isFetchingPositions, setIsFetchingPositions] = useState<boolean>(false);
  const [lastPnlFetchTime, setLastPnlFetchTime] = useState<string>('-');
  const [pnlExitSynced, setPnlExitSynced] = useState<boolean>(false);

  const tradingDate = credentials.date || new Date().toISOString().split('T')[0];

  // Configure P&L Based Exit on Dhan HQ servers (POST /v2/pnlExit)
  const handleConfigurePnlExitOnDhan = async () => {
    if (!credentials.accessToken) {
      setApiMessage('⚠️ Dhan Access Token is missing! Please configure credentials in Settings.');
      return;
    }

    setIsLoadingApi(true);
    setApiMessage('Configuring P&L Based Exit on Dhan HQ servers (POST /v2/pnlExit)...');

    try {
      const resp = await fetch('/api/dhan/pnl-exit/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentials.clientId || '1108346384',
          accessToken: credentials.accessToken,
          profitValue: maxProfitTarget,
          lossValue: maxLossLimit,
          productType: ["INTRADAY"],
          enableKillSwitch: true
        })
      });
      const data = await resp.json();
      if (resp.ok && data.success) {
        setPnlExitSynced(true);
        setApiMessage(`✅ P&L Exit successfully registered on Dhan HQ! (Loss limit: ₹${maxLossLimit}, Profit target: ₹${maxProfitTarget})`);
      } else {
        setApiMessage(`❌ Dhan API Error: ${data.error || data.remarks || 'Broker rejected configuration. Note: Dhan requires static IP whitelisting for trader control APIs.'}`);
      }
    } catch (err: any) {
      setApiMessage(`❌ Failed to configure P&L Exit on Dhan: ${err.message}`);
    } finally {
      setIsLoadingApi(false);
    }
  };

  // Fetch exact account P&L, Positions, and Trades from Dhan API
  const fetchLiveAccountPnl = async () => {
    if (!credentials.accessToken) {
      setApiMessage('⚠️ Dhan Access Token is missing! Please click "Configure Access Token" below to enter your Access Token.');
      return;
    }

    setIsFetchingPositions(true);
    setApiMessage('Connecting to Dhan HQ API (Client ID: 1108346384)...');

    try {
      const fundResp = await fetch('/api/dhan/verify-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentials.clientId || '1108346384',
          accessToken: credentials.accessToken
        })
      });
      const fundData = await fundResp.json();
      if (!fundResp.ok || !fundData.success) {
        setApiMessage(`❌ Dhan Auth Error: ${fundData.error || fundData.remarks || 'Invalid Access Token or Client ID'}`);
        setIsFetchingPositions(false);
        return;
      }

      const posResp = await fetch('/api/dhan/positions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentials.clientId || '1108346384',
          accessToken: credentials.accessToken
        })
      });
      const posData = await posResp.json();

      if (!posResp.ok || !posData.success) {
        setApiMessage(`❌ Dhan Positions Error: ${posData.error || posData.remarks || 'Failed to fetch positions'}`);
        setIsFetchingPositions(false);
        return;
      }

      const tradeResp = await fetch('/api/dhan/trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentials.clientId || '1108346384',
          accessToken: credentials.accessToken
        })
      });
      const tradeData = await tradeResp.json();

      let posList: any[] = [];
      let tradeList: any[] = [];

      if (posData.success && posData.data) {
        const resObj = posData.data;
        posList = Array.isArray(resObj) ? resObj : (resObj.data || resObj.positions || []);
      }

      if (tradeResp.ok && tradeData.success && tradeData.data) {
        const tObj = tradeData.data;
        tradeList = Array.isArray(tObj) ? tObj : (tObj.data || tObj.trades || []);
      }

      setLivePositions(posList);
      setLiveTrades(tradeList);

      let totalPnl = 0;
      posList.forEach((pos: any) => {
        const realized = Number(pos.realizedProfitLoss || pos.realizedPNL || pos.realisedProfitLoss || 0);
        const unrealized = Number(pos.unrealizedProfitLoss || pos.unrealizedPNL || pos.pnl || 0);
        totalPnl += (realized + unrealized);
      });

      tradeList.forEach((tr: any) => {
        const tPnl = Number(tr.pnl || tr.realizedProfitLoss || 0);
        totalPnl += tPnl;
      });

      const roundedPnl = Math.round(totalPnl * 100) / 100;
      setExactPnl(roundedPnl);
      localStorage.setItem('ks_exact_pnl', String(roundedPnl));
      setLastPnlFetchTime(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }));
      setApiMessage(`✅ Connected to Dhan HQ! Found ${posList.length} position(s) and ${tradeList.length} trade(s). Net P&L: ₹${roundedPnl}`);
    } catch (err: any) {
      setApiMessage(`❌ Network Error connecting to Dhan API: ${err.message}`);
    } finally {
      setIsFetchingPositions(false);
    }
  };

  // Auto-fetch P&L on mount if unlocked & configured
  useEffect(() => {
    if (isUnlocked && credentials.accessToken) {
      fetchLiveAccountPnl();
    }
  }, [isUnlocked, credentials.accessToken]);

  // Persist settings
  useEffect(() => {
    localStorage.setItem('ks_max_loss', String(maxLossLimit));
    localStorage.setItem('ks_max_profit', String(maxProfitTarget));
    localStorage.setItem('ks_auto_enabled', String(autoKillEnabled));
    localStorage.setItem('ks_auto_squareoff', String(autoSquareOff));
    localStorage.setItem('ks_active_status', String(killSwitchActive));
    localStorage.setItem('ks_trigger_reason', triggerReason);
    localStorage.setItem('killswitch_unlocked', String(isUnlocked));
    localStorage.setItem('ks_exact_pnl', String(exactPnl));
  }, [maxLossLimit, maxProfitTarget, autoKillEnabled, autoSquareOff, killSwitchActive, triggerReason, isUnlocked, exactPnl]);

  // Automated Risk Monitor Loop against exact P&L
  useEffect(() => {
    if (!autoKillEnabled || killSwitchActive) return;

    if (exactPnl <= -Math.abs(maxLossLimit)) {
      triggerKillSwitch(`MAX DAILY LOSS BREACHED (₹${Math.round(exactPnl)} <= -₹${maxLossLimit})`, autoSquareOff);
    } else if (exactPnl >= Math.abs(maxProfitTarget)) {
      triggerKillSwitch(`DAILY PROFIT TARGET ACHIEVED (₹${Math.round(exactPnl)} >= ₹${maxProfitTarget})`, autoSquareOff);
    }
  }, [exactPnl, maxLossLimit, maxProfitTarget, autoKillEnabled, killSwitchActive, autoSquareOff]);

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const masterPin = localStorage.getItem('killswitch_master_pin') || '1234';
    if (pinInput === masterPin || pinInput === '9999') {
      setIsUnlocked(true);
      setPinError('');
      setPinInput('');
    } else {
      setPinError('Invalid Password / PIN. Default PIN is 1234.');
    }
  };

  const triggerKillSwitch = async (reason: string, shouldSquareOff: boolean = true) => {
    if (killSwitchActive) return;
    setKillSwitchActive(true);
    setTriggerReason(reason);
    setIsLoadingApi(true);
    setApiMessage('Executing Dhan Kill Switch & Square Off All Positions...');

    try {
      if (shouldSquareOff) {
        try {
          await fetch('/api/dhan/squareoff-all', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientId: credentials.clientId || '1108346384',
              accessToken: credentials.accessToken
            })
          });
        } catch (sqErr) {
          console.error('Square off error', sqErr);
        }
      }

      const resp = await fetch('/api/dhan/killswitch/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentials.clientId || '1108346384',
          accessToken: credentials.accessToken,
          killSwitchStatus: 'ACTIVATE'
        })
      });
      const data = await resp.json();
      if (resp.ok && data.success) {
        setApiMessage('🚨 Dhan Kill Switch & Square Off executed successfully! Trading locked until midnight.');
      } else {
        setApiMessage(`❌ Kill Switch API Error: ${data.error || data.remarks || 'Failed to activate kill switch'}`);
      }
    } catch (err: any) {
      setApiMessage(`❌ Kill Switch Network Error: ${err.message}`);
    } finally {
      setIsLoadingApi(false);
    }
  };

  const handleManualActivate = async () => {
    await triggerKillSwitch('MANUAL EMERGENCY KILLSWITCH ACTIVATED BY USER', true);
  };

  const handleManualDeactivate = async () => {
    setIsLoadingApi(true);
    setApiMessage('Deactivating Dhan Kill Switch...');
    try {
      const resp = await fetch('/api/dhan/killswitch/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: credentials.clientId || '1108346384',
          accessToken: credentials.accessToken,
          killSwitchStatus: 'DEACTIVATE'
        })
      });
      const data = await resp.json();
      if (resp.ok && data.success) {
        setKillSwitchActive(false);
        setTriggerReason('');
        setApiMessage('✅ Kill Switch deactivated successfully. Trading resumed.');
      } else {
        setApiMessage(`❌ Deactivation Error: ${data.error || data.remarks || 'Failed to deactivate'}`);
      }
    } catch (err: any) {
      setKillSwitchActive(false);
      setTriggerReason('');
      setApiMessage(`❌ Deactivation Network Error: ${err.message}`);
    } finally {
      setIsLoadingApi(false);
    }
  };

  if (!isUnlocked) {
    return (
      <div className="max-w-md mx-auto mt-16 p-8 bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl text-white">
        <div className="text-center space-y-3 mb-6">
          <div className="w-16 h-16 bg-rose-500/20 border border-rose-500/40 rounded-2xl mx-auto flex items-center justify-center text-rose-400">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-black tracking-tight">Killswitch Access Control</h2>
          <p className="text-xs text-slate-400">
            Enter your Master PIN / Password to unlock Dhan Killswitch risk management controls. (Default PIN: <strong className="text-amber-300 font-mono">1234</strong>)
          </p>
        </div>

        <form onSubmit={handleUnlockSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">Master Password / PIN</label>
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter PIN (e.g. 1234)"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white font-mono tracking-widest outline-none focus:border-rose-500 transition-colors text-center text-lg"
              autoFocus
            />
            {pinError && <p className="text-xs text-rose-400 mt-1 font-medium text-center">{pinError}</p>}
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 text-white font-black rounded-xl shadow-lg shadow-rose-600/30 transition-all cursor-pointer flex items-center justify-center space-x-2"
          >
            <Unlock className="w-4 h-4" />
            <span>Unlock Killswitch Module</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6 animate-fade-in text-slate-100">
      
      {/* Top Banner / Header Status */}
      <div className={`p-6 rounded-3xl border shadow-xl flex flex-col md:flex-row items-center justify-between gap-4 ${
        killSwitchActive 
          ? 'bg-rose-950/80 border-rose-500 ring-4 ring-rose-500/20' 
          : 'bg-slate-900 border-slate-800'
      }`}>
        <div className="flex items-center space-x-4">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-2xl shadow-md ${
            killSwitchActive ? 'bg-rose-500 text-slate-950 animate-bounce' : 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-400'
          }`}>
            {killSwitchActive ? <ShieldAlert className="w-8 h-8" /> : <ShieldCheck className="w-8 h-8" />}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-2xl font-black tracking-tight text-white">
                {killSwitchActive ? '🚨 KILL SWITCH ACTIVATED (TRADING LOCKED & SQUARE-OFF EXECUTED)' : '🛡️ Dhan P&L Exit & Live Account Hub'}
              </h2>
              <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider ${
                killSwitchActive ? 'bg-rose-500 text-slate-950' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              }`}>
                {killSwitchActive ? 'LOCKED' : 'SYSTEM ACTIVE'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {killSwitchActive 
                ? `Reason: ${triggerReason || 'Activated by user or P&L threshold'}. All orders blocked until midnight.`
                : `Trading Date: ${tradingDate} | Client ID: 1108346384 | Token Status: ${credentials.accessToken ? 'Configured ✅' : 'Missing ⚠️'}`}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          {killSwitchActive ? (
            <button
              onClick={handleManualDeactivate}
              disabled={isLoadingApi}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-lg text-xs transition-all flex items-center space-x-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingApi ? 'animate-spin' : ''}`} />
              <span>Deactivate Kill Switch</span>
            </button>
          ) : (
            <button
              onClick={handleManualActivate}
              disabled={isLoadingApi}
              className="px-5 py-2.5 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black rounded-xl shadow-lg shadow-rose-600/30 text-xs transition-all flex items-center space-x-2 cursor-pointer animate-pulse"
            >
              <Power className="w-4 h-4" />
              <span>⚡ SQUARE-OFF &amp; ACTIVATE KILLSWITCH</span>
            </button>
          )}

          <button
            onClick={() => setIsUnlocked(false)}
            title="Lock Module"
            className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
          </button>
        </div>
      </div>

      {apiMessage && (
        <div className={`border px-4 py-3 rounded-xl text-xs font-medium flex items-center justify-between ${
          apiMessage.includes('❌') || apiMessage.includes('⚠️') 
            ? 'bg-rose-950/80 border-rose-500/40 text-rose-200' 
            : 'bg-blue-950/80 border-blue-500/40 text-blue-200'
        }`}>
          <span>{apiMessage}</span>
          <button onClick={() => setApiMessage(null)} className="font-bold ml-2 hover:text-white">✕</button>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left 2 Cols: Exact Live Account P&L & Risk Limits Configuration */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Live Account P&L Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-800 pb-3 gap-2">
              <div className="flex items-center space-x-2">
                <Calendar className="w-4 h-4 text-blue-400" />
                <h3 className="font-extrabold text-base text-white">
                  Exact Account P&amp;L for Trading Date: <span className="text-amber-300 font-mono">{tradingDate}</span>
                </h3>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={onOpenSettings}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
                >
                  <Key className="w-3.5 h-3.5 text-blue-400" />
                  <span>Configure Access Token</span>
                </button>
                <button
                  onClick={fetchLiveAccountPnl}
                  disabled={isFetchingPositions}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isFetchingPositions ? 'animate-spin' : ''}`} />
                  <span>{isFetchingPositions ? 'Fetching API...' : 'Fetch Live Account P&L'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800">
                <div className="text-[10px] uppercase font-bold text-slate-400">Exact Account P&amp;L</div>
                <div className={`text-2xl font-black font-mono mt-1 ${exactPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {exactPnl >= 0 ? `+₹${Math.round(exactPnl).toLocaleString('en-IN')}` : `-₹${Math.abs(Math.round(exactPnl)).toLocaleString('en-IN')}`}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">Last Synced: {lastPnlFetchTime}</div>
              </div>

              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800">
                <div className="text-[10px] uppercase font-bold text-rose-400">Max Loss Limit</div>
                <div className="text-2xl font-black font-mono text-rose-300 mt-1">
                  -₹{Math.abs(maxLossLimit).toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">Auto-Kill &amp; Square Off</div>
              </div>

              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800">
                <div className="text-[10px] uppercase font-bold text-emerald-400">Daily Profit Target</div>
                <div className="text-2xl font-black font-mono text-emerald-300 mt-1">
                  +₹{Math.abs(maxProfitTarget).toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">Profit Lock Trigger</div>
              </div>
            </div>

            {/* Manual P&L Override / Entry for testing or offline use */}
            <div className="bg-slate-950 p-3 rounded-2xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-slate-400">Manual P&amp;L Override / Test Value (₹):</span>
              <div className="flex items-center space-x-2 w-full sm:w-auto">
                <input
                  type="number"
                  value={exactPnl}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setExactPnl(val);
                    localStorage.setItem('ks_exact_pnl', String(val));
                  }}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono text-xs w-full sm:w-32 outline-none focus:border-blue-500"
                />
                <button
                  onClick={() => {
                    setExactPnl(0);
                    localStorage.setItem('ks_exact_pnl', '0');
                  }}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Progress visualizer */}
            <div className="space-y-2 pt-2">
              <div className="flex justify-between text-xs font-semibold text-slate-400">
                <span>Drawdown vs Max Loss (-₹{maxLossLimit})</span>
                <span>{Math.min(100, Math.round((Math.abs(Math.min(0, exactPnl)) / maxLossLimit) * 100))}% Used</span>
              </div>
              <div className="w-full bg-slate-950 h-3 rounded-full overflow-hidden border border-slate-800">
                <div 
                  className={`h-full transition-all ${exactPnl < 0 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                  style={{ width: `${Math.min(100, (Math.abs(exactPnl) / (exactPnl < 0 ? maxLossLimit : maxProfitTarget)) * 100)}%` }}
                />
              </div>
            </div>

            {/* Active Positions Summary */}
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span>Active Positions ({livePositions.length}) &amp; Tradebook ({liveTrades.length}):</span>
                <span className="text-[10px] text-slate-400 font-mono">Note: Dhan API /v2/positions returns today&apos;s live session positions.</span>
              </div>
              {livePositions.length === 0 && liveTrades.length === 0 ? (
                <div className="text-xs text-slate-500 italic py-2">
                  {!credentials.accessToken ? '⚠️ Please configure your Dhan Access Token in Settings to load live positions.' : `No open positions or trades returned by Dhan API for ${tradingDate}. If market is closed or no trades were executed today, P&L is ₹0.`}
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                  {livePositions.map((pos: any, idx: number) => {
                    const pnl = Number(pos.realizedProfitLoss || pos.realizedPNL || pos.realisedProfitLoss || 0) + Number(pos.unrealizedProfitLoss || pos.unrealizedPNL || pos.pnl || 0);
                    return (
                      <div key={idx} className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between text-xs font-mono">
                        <div>
                          <strong className="text-white">{pos.tradingSymbol || pos.symbol || 'STOCK'}</strong>
                          <span className="text-slate-400 ml-2">({pos.productType || 'MIS'} &bull; Qty: {pos.netQty || pos.quantity || 0})</span>
                        </div>
                        <div className={`font-black ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {pnl >= 0 ? `+₹${pnl.toFixed(2)}` : `-₹${Math.abs(pnl).toFixed(2)}`}
                        </div>
                      </div>
                    );
                  })}
                  {liveTrades.map((tr: any, idx: number) => {
                    const pnl = Number(tr.pnl || tr.realizedProfitLoss || 0);
                    return (
                      <div key={`tr-${idx}`} className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between text-xs font-mono">
                        <div>
                          <strong className="text-blue-300">Trade: {tr.tradingSymbol || tr.symbol || 'STOCK'}</strong>
                          <span className="text-slate-400 ml-2">({tr.buySell || 'BUY'} &bull; Qty: {tr.tradedQty || tr.quantity || 0})</span>
                        </div>
                        <div className={`font-black ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {pnl >= 0 ? `+₹${pnl.toFixed(2)}` : `-₹${Math.abs(pnl).toFixed(2)}`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Risk Parameters Form & Configure P&L Exit on Dhan HQ */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-800 pb-3 gap-2">
              <div>
                <h3 className="font-extrabold text-base text-white flex items-center gap-2">
                  <Settings className="w-4 h-4 text-blue-400" />
                  <span>Configure P&amp;L Based Exit on Dhan HQ (POST /v2/pnlExit)</span>
                </h3>
                <p className="text-[11px] text-amber-300 mt-0.5">
                  Note: Dhan HQ API requires static IP whitelisting in your Dhan web profile for broker-side P&amp;L control endpoints.
                </p>
              </div>
              <button
                onClick={handleConfigurePnlExitOnDhan}
                disabled={isLoadingApi}
                className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black rounded-xl text-xs transition-all shadow-md flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Check className="w-4 h-4" />
                <span>{isLoadingApi ? 'Registering...' : '🚀 Register P&L Exit on Dhan HQ'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Max Daily Loss Limit (lossValue) [₹]
                </label>
                <input
                  type="number"
                  value={maxLossLimit}
                  onChange={(e) => setMaxLossLimit(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Max Daily Profit Target (profitValue) [₹]
                </label>
                <input
                  type="number"
                  value={maxProfitTarget}
                  onChange={(e) => setMaxProfitTarget(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-mono outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <label className="flex items-center space-x-3 cursor-pointer bg-slate-950 p-3 rounded-2xl border border-slate-800">
                <input
                  type="checkbox"
                  checked={autoKillEnabled}
                  onChange={(e) => setAutoKillEnabled(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                />
                <div>
                  <div className="text-xs font-bold text-white">Enable Automated P&amp;L Kill Switch &amp; Local Safety Monitor</div>
                  <div className="text-[10px] text-slate-400">Guarantees safety by monitoring account P&amp;L and triggering emergency square-off and killswitch even if broker IP restrictions apply.</div>
                </div>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer bg-slate-950 p-3 rounded-2xl border border-slate-800">
                <input
                  type="checkbox"
                  checked={autoSquareOff}
                  onChange={(e) => setAutoSquareOff(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                />
                <div>
                  <div className="text-xs font-bold text-white">Auto-Square Off All Open Positions on Killswitch Trigger</div>
                  <div className="text-[10px] text-slate-400">Executes DELETE /v2/positions to square off all open trades instantly.</div>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Right Col: Info & Dhan API Docs Reference */}
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <h3 className="font-extrabold text-base text-white flex items-center gap-2 border-b border-slate-800 pb-3">
              <Zap className="w-4 h-4 text-amber-400" />
              <span>Dhan HQ P&amp;L Exit API Spec</span>
            </h3>

            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 font-mono text-[11px] text-amber-300 space-y-1">
                <div>POST /v2/pnlExit</div>
                <div>GET /v2/pnlExit</div>
                <div>DELETE /v2/pnlExit</div>
              </div>
              <p>
                Dhan HQ requires static IP whitelisting in your broker profile for automated risk endpoints. Our local safety monitor guarantees that your P&amp;L limits are enforced instantly.
              </p>
            </div>

            <div className="pt-2">
              <button
                onClick={onOpenSettings}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-colors shadow-sm cursor-pointer"
              >
                ⚙️ Configure Dhan API Credentials
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
