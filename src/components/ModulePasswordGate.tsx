import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Lock, ShieldCheck } from 'lucide-react';

interface ModulePasswordGateProps {
  moduleTitle: string;
  moduleDescription: string;
  storageKey: string;
  expectedPassword: string;
  accentColor?: 'blue' | 'emerald';
  onUnlock: () => void;
}

export const ModulePasswordGate: React.FC<ModulePasswordGateProps> = ({
  moduleTitle,
  moduleDescription,
  storageKey,
  expectedPassword,
  accentColor = 'blue',
  onUnlock,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState(false);

  const handleSuccess = () => {
    setError(false);
    sessionStorage.setItem(storageKey, 'true');
    onUnlock();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim() === expectedPassword) {
      handleSuccess();
    } else {
      setError(true);
      setCode('');
    }
  };

  const handleKeyClick = (digit: string) => {
    if (code.length < expectedPassword.length) {
      const next = code + digit;
      setCode(next);
      setError(false);
      if (next === expectedPassword) {
        handleSuccess();
      } else if (next.length === expectedPassword.length) {
        setError(true);
        setTimeout(() => setCode(''), 280);
      }
    }
  };

  const isEmerald = accentColor === 'emerald';

  return (
    <div className="max-w-md mx-auto my-12 px-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-7 shadow-sm text-slate-900 space-y-5">
        <div className="text-center space-y-2">
          <div
            className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center border ${
              isEmerald
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-blue-50 border-blue-200 text-blue-700'
            }`}
          >
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">{moduleTitle}</h2>
          <p className="text-xs text-slate-500 leading-relaxed">{moduleDescription}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex justify-center items-center space-x-3">
            {Array.from({ length: expectedPassword.length }).map((_, idx) => {
              const filled = code.length > idx;
              return (
                <div
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full transition-all border ${
                    filled
                      ? isEmerald
                        ? 'bg-emerald-600 border-emerald-700 scale-110'
                        : 'bg-blue-600 border-blue-700 scale-110'
                      : error
                        ? 'bg-rose-50 border-rose-400'
                        : 'bg-slate-100 border-slate-300'
                  }`}
                />
              );
            })}
          </div>

          <input
            type="password"
            inputMode="numeric"
            maxLength={expectedPassword.length}
            value={code}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, '').slice(0, expectedPassword.length);
              setCode(val);
              setError(false);
              if (val === expectedPassword) {
                handleSuccess();
              } else if (val.length === expectedPassword.length) {
                setError(true);
                setTimeout(() => setCode(''), 280);
              }
            }}
            autoFocus
            placeholder="Enter password"
            className="w-full bg-slate-50 border border-slate-300 focus:border-slate-900 rounded-xl px-4 py-2.5 text-center text-base font-mono font-bold tracking-widest text-slate-900 outline-none"
          />

          {error && (
            <div className="flex items-center justify-center space-x-1.5 text-rose-700 text-xs font-semibold bg-rose-50 border border-rose-200 p-2.5 rounded-lg">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Incorrect password. Please try again.</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 pt-1">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleKeyClick(digit)}
                className="bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 rounded-xl py-2.5 font-mono font-bold text-base text-slate-800 transition-colors cursor-pointer"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setCode('');
                setError(false);
              }}
              className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl py-2.5 text-xs font-semibold text-slate-600 transition-colors cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleKeyClick('0')}
              className="bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 rounded-xl py-2.5 font-mono font-bold text-base text-slate-800 transition-colors cursor-pointer"
            >
              0
            </button>
            <button
              type="submit"
              className={`rounded-xl py-2.5 font-bold text-xs text-white flex items-center justify-center space-x-1 transition-colors cursor-pointer ${
                isEmerald
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              <span>Unlock</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>

        <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-center space-x-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
          <span>Protected Module</span>
        </div>
      </div>
    </div>
  );
};
