import React from 'react';
import { AdminLiveStats, GAME_MODES, GameMode, RoundPublic } from '../types/game';
import { formatSec } from '../types/admin';

interface LiveUsersSectionProps {
  activeRounds: RoundPublic[];
  activeLiveStats: AdminLiveStats | null;
  onSelectModeForControl: (mode: GameMode) => void;
}

export const LiveUsersSection: React.FC<LiveUsersSectionProps> = ({
  activeRounds,
  activeLiveStats,
  onSelectModeForControl,
}) => {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {GAME_MODES.map((cfg) => {
          const r = activeRounds.find((item) => item.mode === cfg.mode);
          const mb = activeLiveStats?.modeBreakdown[cfg.mode];
          return (
            <div
              key={cfg.mode}
              className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">{cfg.label}</span>
                <span className="font-mono text-xs text-amber-400">
                  {r ? formatSec(r.remainingSec) : '--:--'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Players Online</span>
                <span className="font-mono font-bold text-emerald-400">
                  {mb?.onlineCount ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Ongoing Stakes</span>
                <span className="font-mono font-semibold text-white">
                  {(mb?.ongoingStakes ?? r?.totalPool ?? 0).toFixed(2)} CR (
                  {mb?.betsCount ?? r?.totalBetsCount ?? 0})
                </span>
              </div>
              <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between">
                <span className="font-mono text-[11px] text-slate-500">
                  #{r?.periodId.slice(-4) ?? '----'}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectModeForControl(cfg.mode)}
                  className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                >
                  Control Outcome →
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <section className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Active Gaming Sessions ({activeLiveStats?.activePlayersCount ?? 0})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Real-time connected players, active room selection, and ongoing round stakes.
            </p>
          </div>
          {activeLiveStats?.updatedAt && (
            <span className="font-mono text-xs text-slate-400">
              Updated {new Date(activeLiveStats.updatedAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        {(activeLiveStats?.liveSessions ?? []).length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-400">
            No players are currently connected to active sessions.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">Player</th>
                  <th className="py-3 px-4">Current View</th>
                  <th className="py-3 px-4">Active Mode</th>
                  <th className="py-3 px-4 text-right">Wallet Balance</th>
                  <th className="py-3 px-4 text-right">Ongoing Stake</th>
                  <th className="py-3 px-4 text-right">Open Bets</th>
                  <th className="py-3 px-6 text-right">Connected Since</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {(activeLiveStats?.liveSessions ?? []).map((sess) => (
                  <tr key={sess.userId} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-6">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        <span className="font-medium text-sm text-white">{sess.username}</span>
                        {sess.connectionCount > 1 && (
                          <span className="text-[11px] font-mono text-slate-400">
                            ({sess.connectionCount} tabs)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-300">{sess.currentView}</td>
                    <td className="py-3 px-4 font-mono text-violet-300">
                      {sess.currentMode}
                      {sess.activeModesPlaying.length > 0 && (
                        <span className="text-slate-400 ml-1">
                          (betting: {sess.activeModesPlaying.join(', ')})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-white">
                      {sess.balance.toFixed(2)} CR
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-sky-400">
                      {sess.activeRoundStakes.toFixed(2)} CR
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-200">
                      {sess.activeBetsCount}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-slate-400">
                      {new Date(sess.connectedAt).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
