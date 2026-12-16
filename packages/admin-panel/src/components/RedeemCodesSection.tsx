import React from 'react';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import { RedeemCodeRecord, RedeemCodeStatus } from '../types/game';
import { getRedeemCodeStatus, toLocalDatetimeInputValue } from '../types/admin';

interface RedeemCodesSectionProps {
  redeemStats: { total: number; active: number; claimed: number; expired: number };
  redeemAmount: string;
  onRedeemAmountChange: (val: string) => void;
  redeemExpiryInput: string;
  onRedeemExpiryInputChange: (val: string) => void;
  redeemCustomCode: string;
  onRedeemCustomCodeChange: (val: string) => void;
  redeemCreating: boolean;
  onCreateRedeemCode: (e: React.FormEvent) => void;
  redeemFilter: 'ALL' | RedeemCodeStatus;
  onRedeemFilterChange: (filter: 'ALL' | RedeemCodeStatus) => void;
  filteredRedeemCodes: RedeemCodeRecord[];
  copiedRedeemId: string | null;
  onCopyRedeemCode: (id: string, code: string) => void;
  onDeleteRedeemCode: (id: string, code: string) => void;
}

export const RedeemCodesSection: React.FC<RedeemCodesSectionProps> = ({
  redeemStats,
  redeemAmount,
  onRedeemAmountChange,
  redeemExpiryInput,
  onRedeemExpiryInputChange,
  redeemCustomCode,
  onRedeemCustomCodeChange,
  redeemCreating,
  onCreateRedeemCode,
  redeemFilter,
  onRedeemFilterChange,
  filteredRedeemCodes,
  copiedRedeemId,
  onCopyRedeemCode,
  onDeleteRedeemCode,
}) => {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
          <div className="text-xs text-slate-400">Active Redeem Codes</div>
          <div className="font-mono text-2xl font-bold text-emerald-400 mt-1">
            {redeemStats.active}
          </div>
        </div>
        <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
          <div className="text-xs text-slate-400">Claimed Codes</div>
          <div className="font-mono text-2xl font-bold text-sky-400 mt-1">
            {redeemStats.claimed}
          </div>
        </div>
        <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
          <div className="text-xs text-slate-400">Expired Codes</div>
          <div className="font-mono text-2xl font-bold text-slate-400 mt-1">
            {redeemStats.expired}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-4 bg-[#161F33] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="pb-4 border-b border-white/[0.08]">
            <h2 className="font-display text-base font-semibold text-white">Generate Redeem Code</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Set a custom credit reward and exact expiry timestamp.
            </p>
          </div>

          <form onSubmit={onCreateRedeemCode} className="space-y-4">
            <div>
              <label htmlFor="rc-amount" className="block text-xs font-medium text-slate-300 mb-1.5">
                Reward Amount (CR)
              </label>
              <input
                id="rc-amount"
                type="number"
                min={1}
                max={100000}
                step="0.01"
                required
                value={redeemAmount}
                onChange={(e) => onRedeemAmountChange(e.target.value)}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label htmlFor="rc-expiry" className="block text-xs font-medium text-slate-300 mb-1.5">
                Expiry Timestamp
              </label>
              <input
                id="rc-expiry"
                type="datetime-local"
                required
                value={redeemExpiryInput}
                onChange={(e) => onRedeemExpiryInputChange(e.target.value)}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {[
                  { label: '+1 Hour', ms: 60 * 60 * 1000 },
                  { label: '+24 Hours', ms: 24 * 60 * 60 * 1000 },
                  { label: '+7 Days', ms: 7 * 24 * 60 * 60 * 1000 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      onRedeemExpiryInputChange(toLocalDatetimeInputValue(Date.now() + preset.ms))
                    }
                    className="h-8 rounded-lg bg-[#0F172A] border border-white/[0.08] hover:border-white/[0.2] text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="rc-custom-code"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Custom Code (Optional)
              </label>
              <input
                id="rc-custom-code"
                type="text"
                maxLength={24}
                value={redeemCustomCode}
                onChange={(e) => onRedeemCustomCodeChange(e.target.value.toUpperCase())}
                placeholder="Leave blank to auto-generate (e.g. WZ-8A2F...)"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-sm text-white placeholder:text-slate-500 uppercase focus:outline-none focus:border-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={redeemCreating}
              className="w-full h-11 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{redeemCreating ? 'Generating...' : 'Generate Redeem Code'}</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#161F33] border border-white/[0.08] rounded-lg">
              {(['ALL', 'ACTIVE', 'CLAIMED', 'EXPIRED'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => onRedeemFilterChange(statusKey)}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    redeemFilter === statusKey
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {statusKey === 'ALL'
                    ? `All (${redeemStats.total})`
                    : statusKey === 'ACTIVE'
                      ? `Active (${redeemStats.active})`
                      : statusKey === 'CLAIMED'
                        ? `Claimed (${redeemStats.claimed})`
                        : `Expired (${redeemStats.expired})`}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
            {filteredRedeemCodes.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-400">
                No redeem codes match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                      <th className="py-3 px-5">Code</th>
                      <th className="py-3 px-4 text-right">Reward</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Expires At</th>
                      <th className="py-3 px-4">Claimed By</th>
                      <th className="py-3 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-xs">
                    {filteredRedeemCodes.map((c) => {
                      const status = getRedeemCodeStatus(c);
                      return (
                        <tr key={c.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-white">{c.code}</span>
                              <button
                                type="button"
                                onClick={() => onCopyRedeemCode(c.id, c.code)}
                                title="Copy code"
                                className="text-slate-400 hover:text-white cursor-pointer"
                              >
                                {copiedRedeemId === c.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400">
                            {c.amount.toFixed(2)} CR
                          </td>
                          <td className="py-3 px-4 font-semibold">
                            {status === 'ACTIVE' && <span className="text-emerald-400">Active</span>}
                            {status === 'CLAIMED' && <span className="text-sky-400">Claimed</span>}
                            {status === 'EXPIRED' && (
                              <span className="text-slate-400">Expired</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-300">
                            {new Date(c.expiresAt).toLocaleString()}
                          </td>
                          <td className="py-3 px-4 text-slate-300">
                            {c.claimedByUsername ? (
                              <div>
                                <span className="text-white font-medium">
                                  {c.claimedByUsername}
                                </span>
                                {c.claimedAt && (
                                  <div className="text-[11px] text-slate-500">
                                    {new Date(c.claimedAt).toLocaleString()}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right">
                            {status !== 'CLAIMED' ? (
                              <button
                                type="button"
                                onClick={() => onDeleteRedeemCode(c.id, c.code)}
                                className="px-2.5 py-1 rounded-md border border-red-500/35 hover:bg-red-500/10 text-red-300 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            ) : (
                              <span className="text-slate-500">Locked</span>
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
        </section>
      </div>
    </div>
  );
};
