import React from 'react';
import { Check, X } from 'lucide-react';
import { UserPublic, WithdrawalRequest } from '../types/game';

type WithdrawalFilter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';

interface WithdrawalsSectionProps {
  currentTurnoverMultiplier: number;
  turnoverInput: string;
  onTurnoverInputChange: (val: string) => void;
  savingTurnover: boolean;
  onUpdateTurnover: (nextMultiplier: number) => void;
  wdFilter: WithdrawalFilter;
  onWdFilterChange: (filter: WithdrawalFilter) => void;
  withdrawals: WithdrawalRequest[];
  users: UserPublic[];
  onProcessWithdrawal: (id: string, decision: 'APPROVE' | 'REJECT') => void;
}

export const WithdrawalsSection: React.FC<WithdrawalsSectionProps> = ({
  currentTurnoverMultiplier,
  turnoverInput,
  onTurnoverInputChange,
  savingTurnover,
  onUpdateTurnover,
  wdFilter,
  onWdFilterChange,
  withdrawals,
  users,
  onProcessWithdrawal,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-white">
            Mandatory Deposit Wagering Requirement (Turnover)
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            Players must wager (Approved Deposits × Multiplier) in bet history before requesting
            withdrawals.
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onUpdateTurnover(Number(turnoverInput));
          }}
          className="flex flex-wrap items-center gap-2"
        >
          {[1, 1.5, 2, 3, 5].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={savingTurnover}
              onClick={() => onUpdateTurnover(preset)}
              className={`h-9 px-3 rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer ${
                currentTurnoverMultiplier === preset
                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                  : 'bg-[#0B1120] border-white/[0.1] text-slate-300 hover:text-white'
              }`}
            >
              {preset}x
            </button>
          ))}
          <input
            type="number"
            min={0}
            max={20}
            step={0.5}
            value={turnoverInput}
            onChange={(e) => onTurnoverInputChange(e.target.value)}
            aria-label="Custom turnover multiplier"
            className="w-20 h-9 px-2.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-xs text-white focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={savingTurnover}
            className="h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
          >
            {savingTurnover ? 'Saving...' : 'Save'}
          </button>
        </form>
      </div>

      <div className="flex items-center gap-1 p-1 bg-[#161F33] border border-white/[0.08] rounded-lg w-fit">
        {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => onWdFilterChange(f)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              wdFilter === f ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {f === 'ALL' ? 'All' : f.charAt(0) + f.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
        {withdrawals.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            No withdrawal requests match the selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">User</th>
                  <th className="py-3 px-4">Method &amp; Destination</th>
                  <th className="py-3 px-4">Turnover Status</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {withdrawals.map((w) => {
                  const wdUser = users.find((u) => u.id === w.userId);
                  const elig = wdUser?.withdrawalEligibility;
                  return (
                    <tr key={w.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-6">
                        <div className="font-medium text-white">{w.username}</div>
                        <div className="text-xs text-slate-400">
                          {new Date(w.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="text-slate-200 font-medium">{w.method}</div>
                        <div className="text-slate-400 font-mono">{w.destination}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono">
                        {elig && elig.requiredTurnover > 0 ? (
                          <span className={elig.eligible ? 'text-emerald-400' : 'text-amber-300'}>
                            {elig.eligible ? 'Met' : `Short ${elig.remainingTurnover.toFixed(2)} CR`}{' '}
                            ({elig.completedTurnover.toFixed(0)}/{elig.requiredTurnover.toFixed(0)})
                          </span>
                        ) : (
                          <span className="text-emerald-400">Eligible</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-white">
                        {w.amount.toFixed(2)} CR
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        {w.status === 'PENDING' && <span className="text-amber-400">Pending</span>}
                        {w.status === 'APPROVED' && (
                          <span className="text-emerald-400">Approved</span>
                        )}
                        {w.status === 'REJECTED' && <span className="text-red-400">Rejected</span>}
                      </td>
                      <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                        {w.status === 'PENDING' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onProcessWithdrawal(w.id, 'APPROVE')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => onProcessWithdrawal(w.id, 'REJECT')}
                              className="px-3 py-1.5 rounded-lg border border-red-500/40 hover:bg-red-500/10 text-xs font-semibold text-red-300 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              Reject &amp; Refund
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500">{w.adminNote || 'Processed'}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
