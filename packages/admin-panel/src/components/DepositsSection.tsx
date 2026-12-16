import React from 'react';
import { Check, X } from 'lucide-react';
import { DepositRequest, UPI_ROTATION_IDS, UpiRotationState } from '../types/game';
import { formatSec } from '../types/admin';

type DepositFilter = 'ALL' | 'PENDING_VERIFICATION' | 'AWAITING_UTR' | 'APPROVED' | 'REJECTED';

interface DepositsSectionProps {
  upiRotation: UpiRotationState;
  depFilter: DepositFilter;
  onDepFilterChange: (filter: DepositFilter) => void;
  deposits: DepositRequest[];
  onProcessDeposit: (id: string, decision: 'APPROVE' | 'REJECT') => void;
}

export const DepositsSection: React.FC<DepositsSectionProps> = ({
  upiRotation,
  depFilter,
  onDepFilterChange,
  deposits,
  onProcessDeposit,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-400">
            Active 2-Minute UPI Rotation (Slot #{upiRotation.slotId.slice(-4)})
          </div>
          <div className="font-mono text-base font-bold text-white mt-0.5">
            {upiRotation.activeUpiId}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Pool: {UPI_ROTATION_IDS.join(' · ')}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">Next Rotation</div>
          <div className="font-mono text-xl font-bold text-amber-400 mt-0.5">
            {formatSec(upiRotation.remainingSec)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#161F33] border border-white/[0.08] rounded-lg w-fit">
        {(
          [
            { key: 'ALL', label: 'All' },
            { key: 'PENDING_VERIFICATION', label: 'Pending Review' },
            { key: 'AWAITING_UTR', label: 'Awaiting UTR' },
            { key: 'APPROVED', label: 'Approved' },
            { key: 'REJECTED', label: 'Rejected' },
          ] as const
        ).map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => onDepFilterChange(f.key)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              depFilter === f.key ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
        {deposits.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            No UPI deposits match the selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">User</th>
                  <th className="py-3 px-4">Reference &amp; UPI ID</th>
                  <th className="py-3 px-4">UTR / Ref ID</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {deposits.map((d) => (
                  <tr key={d.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-6">
                      <div className="font-medium text-white">{d.username}</div>
                      <div className="text-xs text-slate-400">
                        {new Date(d.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-mono text-slate-200">{d.referenceToken}</div>
                      <div className="font-mono text-slate-400">{d.upiId}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-200">{d.utr || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-white">
                      ₹{d.amount.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      {d.status === 'PENDING_VERIFICATION' && (
                        <span className="text-amber-400">Pending Review</span>
                      )}
                      {d.status === 'AWAITING_UTR' && (
                        <span className="text-sky-400">Awaiting UTR</span>
                      )}
                      {d.status === 'APPROVED' && (
                        <span className="text-emerald-400">Approved</span>
                      )}
                      {d.status === 'REJECTED' && <span className="text-red-400">Rejected</span>}
                    </td>
                    <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                      {d.status === 'PENDING_VERIFICATION' || d.status === 'AWAITING_UTR' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onProcessDeposit(d.id, 'APPROVE')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve &amp; Credit
                          </button>
                          <button
                            type="button"
                            onClick={() => onProcessDeposit(d.id, 'REJECT')}
                            className="px-3 py-1.5 rounded-lg border border-red-500/40 hover:bg-red-500/10 text-xs font-semibold text-red-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-slate-500">{d.adminNote || 'Processed'}</span>
                      )}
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
