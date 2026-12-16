import React from 'react';
import { REFERRAL_MAX_CUMULATIVE_EARNINGS, ReferralRecord } from '../types/game';

interface ReferralsSectionProps {
  totalReferralRewards: number;
  referrals: ReferralRecord[];
}

export const ReferralsSection: React.FC<ReferralsSectionProps> = ({
  totalReferralRewards,
  referrals,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-400">Total Referral Rewards Paid</div>
          <div className="font-mono text-2xl font-bold text-emerald-400 mt-0.5">
            ₹{totalReferralRewards.toFixed(2)} CR
          </div>
        </div>
        <div className="text-right text-xs text-slate-400">
          <div>Qualifying First Deposit: ₹100+ (₹50 base / ₹100 for ₹200+)</div>
          <div className="mt-0.5 text-amber-300">
            Cumulative Cap: ₹{REFERRAL_MAX_CUMULATIVE_EARNINGS.toLocaleString()} per referrer
          </div>
        </div>
      </div>

      <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
        {referrals.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            No referral registrations recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">Referrer</th>
                  <th className="py-3 px-4">Referred User</th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4 text-right">First Deposit</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Reward</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {referrals.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-6 font-medium text-white">{r.referrerUsername}</td>
                    <td className="py-3 px-4 text-slate-200">{r.referredUsername}</td>
                    <td className="py-3 px-4 font-mono text-violet-300">{r.referralCode}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-200">
                      {r.firstDepositAmount !== undefined
                        ? `₹${r.firstDepositAmount.toFixed(2)}`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      {r.status === 'QUALIFIED_REWARDED' ? (
                        <span className="text-emerald-400">Rewarded</span>
                      ) : r.status === 'CAP_REACHED' ? (
                        <span className="text-amber-300">Cap Reached</span>
                      ) : (
                        <span className="text-slate-400">Registered · Awaiting Deposit</span>
                      )}
                    </td>
                    <td className="py-3 px-6 text-right font-mono font-semibold text-emerald-400">
                      {r.rewardAmount > 0 ? `+₹${r.rewardAmount.toFixed(2)}` : '₹0.00'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
