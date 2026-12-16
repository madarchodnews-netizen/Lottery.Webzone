import React from 'react';
import { Search, ShieldAlert, Sliders, X } from 'lucide-react';
import { REFERRAL_MAX_CUMULATIVE_EARNINGS, UserPublic } from '../types/game';

interface UsersSectionProps {
  users: UserPublic[];
  userSearch: string;
  onUserSearchChange: (q: string) => void;
  onOpenAdjustModal: (user: UserPublic) => void;
  onToggleUserStatus: (user: UserPublic) => void;
}

export const UsersSection: React.FC<UsersSectionProps> = ({
  users,
  userSearch,
  onUserSearchChange,
  onOpenAdjustModal,
  onToggleUserStatus,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={userSearch}
            onChange={(e) => onUserSearchChange(e.target.value)}
            placeholder="Search username or email..."
            className="w-full h-10 pl-10 pr-3.5 rounded-lg bg-[#161F33] border border-white/[0.08] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
        {users.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            No matching player accounts found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">User</th>
                  <th className="py-3 px-4">Referral Code</th>
                  <th className="py-3 px-4 text-right">Ref. Earned</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Spent</th>
                  <th className="py-3 px-4 text-right">Wagered</th>
                  <th className="py-3 px-4 text-right">Won</th>
                  <th className="py-3 px-4">Turnover</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {users.map((u) => {
                  const elig = u.withdrawalEligibility;
                  return (
                    <tr key={u.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-6">
                        <div className="font-medium text-white">{u.username}</div>
                        <div className="text-xs text-slate-400">
                          {u.email}
                          {u.referredByCode ? ` · Ref: ${u.referredByCode}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-violet-300">
                        {u.referralCode}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-300">
                        ₹{(u.referralEarnings ?? 0).toFixed(0)} / ₹{REFERRAL_MAX_CUMULATIVE_EARNINGS}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-white">
                        {u.balance.toFixed(2)} CR
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-300">
                        {(u.totalSpent ?? u.totalWagered ?? 0).toFixed(2)} CR
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300">
                        {u.totalWagered.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-400">
                        {u.totalWon.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono">
                        {elig && elig.requiredTurnover > 0 ? (
                          <span className={elig.eligible ? 'text-emerald-400' : 'text-amber-300'}>
                            {elig.completedTurnover.toFixed(0)} / {elig.requiredTurnover.toFixed(0)}{' '}
                            CR
                          </span>
                        ) : (
                          <span className="text-slate-500">No lock</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        {u.status === 'active' ? (
                          <span className="text-emerald-400">Active</span>
                        ) : (
                          <span className="text-red-400">Suspended</span>
                        )}
                      </td>
                      <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenAdjustModal(u)}
                          className="px-3 py-1.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.06] text-xs font-medium text-white cursor-pointer"
                        >
                          <Sliders className="w-3.5 h-3.5 inline mr-1" />
                          Adjust
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleUserStatus(u)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                            u.status === 'active'
                              ? 'border-red-500/30 text-red-300 hover:bg-red-500/10'
                              : 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10'
                          }`}
                        >
                          {u.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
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

interface BalanceAdjustmentModalProps {
  user: UserPublic;
  delta: string;
  reason: string;
  onDeltaChange: (val: string) => void;
  onReasonChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const BalanceAdjustmentModal: React.FC<BalanceAdjustmentModalProps> = ({
  user,
  delta,
  reason,
  onDeltaChange,
  onReasonChange,
  onClose,
  onSubmit,
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#161F33] border border-white/[0.12] rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            <h3 className="font-display text-lg font-semibold text-white">
              Adjust Balance · {user.username}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-xs text-slate-400">
          Current Balance:{' '}
          <span className="font-mono font-semibold text-white">{user.balance.toFixed(2)} CR</span>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="adj-delta" className="block text-xs font-medium text-slate-300 mb-1.5">
              Credit (+) or Debit (-) Amount
            </label>
            <input
              id="adj-delta"
              type="number"
              step="0.01"
              required
              value={delta}
              onChange={(e) => onDeltaChange(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label
              htmlFor="adj-reason"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Audit Note
            </label>
            <input
              id="adj-reason"
              type="text"
              maxLength={100}
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg border border-white/[0.1] text-xs font-medium text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white cursor-pointer"
            >
              Apply Adjustment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
