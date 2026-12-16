import React from 'react';
import { GAME_MODES, GameMode, SettledRound, WalletTransaction } from '../types/game';

interface LedgerSectionProps {
  ledgerModeFilter: 'ALL' | GameMode;
  onLedgerModeFilterChange: (filter: 'ALL' | GameMode) => void;
  ledgerSettled: SettledRound[];
  transactions: WalletTransaction[];
}

export const LedgerSection: React.FC<LedgerSectionProps> = ({
  ledgerModeFilter,
  onLedgerModeFilterChange,
  ledgerSettled,
  transactions,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-7 bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-white">Settled Rounds History</h2>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-white/[0.08] rounded-lg">
            <button
              type="button"
              onClick={() => onLedgerModeFilterChange('ALL')}
              className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                ledgerModeFilter === 'ALL'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All
            </button>
            {GAME_MODES.map((cfg) => (
              <button
                key={cfg.mode}
                type="button"
                onClick={() => onLedgerModeFilterChange(cfg.mode)}
                className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  ledgerModeFilter === cfg.mode
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {cfg.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                <th className="py-2.5 px-5">Period</th>
                <th className="py-2.5 px-3">Mode</th>
                <th className="py-2.5 px-3">Win</th>
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-5 text-right">House Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {ledgerSettled.slice(0, 35).map((r) => (
                <tr key={`${r.mode}_${r.periodId}`} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 px-5 font-mono text-slate-200">{r.periodId}</td>
                  <td className="py-2.5 px-3 text-slate-400">{r.mode}</td>
                  <td className="py-2.5 px-3 font-mono font-bold text-white">
                    #{r.winningNumber}
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">
                    {r.resolutionSource === 'AUTO_OPTIMIZE'
                      ? 'Auto-Opt'
                      : r.resolutionSource === 'MANUAL_OVERRIDE'
                        ? 'Manual'
                        : 'RNG'}
                  </td>
                  <td
                    className={`py-2.5 px-5 text-right font-mono font-semibold ${
                      r.houseNet >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {r.houseNet >= 0 ? '+' : ''}
                    {r.houseNet.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="lg:col-span-5 bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08]">
          <h2 className="font-display text-base font-semibold text-white">
            Recent Wallet Transactions
          </h2>
        </div>
        {transactions.length === 0 ? (
          <div className="px-6 py-8 text-xs text-slate-400">No wallet transactions logged yet.</div>
        ) : (
          <div className="divide-y divide-white/[0.06] max-h-[540px] overflow-y-auto">
            {transactions.slice(0, 40).map((t) => (
              <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-white truncate">
                    {t.username} · {t.description}
                  </div>
                  <div className="text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span>{new Date(t.createdAt).toLocaleTimeString()}</span>
                    {typeof t.balanceBefore === 'number' && (
                      <span className="font-mono text-slate-400">
                        {t.balanceBefore.toFixed(2)} → {t.balanceAfter.toFixed(2)} CR
                      </span>
                    )}
                    {typeof t.spentTokensDelta === 'number' && t.spentTokensDelta > 0 && (
                      <span className="font-mono text-amber-400/90">
                        Spent +{t.spentTokensDelta.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
                <div
                  className={`font-mono font-semibold shrink-0 ${
                    t.amount > 0
                      ? 'text-emerald-400'
                      : t.amount < 0
                        ? 'text-red-400'
                        : 'text-slate-400'
                  }`}
                >
                  {t.amount > 0 ? `+${t.amount.toFixed(2)}` : t.amount.toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
