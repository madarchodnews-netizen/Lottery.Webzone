import React from 'react';
import { Play } from 'lucide-react';
import {
  AdminExposureSnapshot,
  GAME_MODES,
  GameMode,
  RoundPublic,
  SettledRound,
  getModeConfig,
  getWinningColors,
  getWinningSize,
} from '../types/game';
import { QuickOverrideCategory, formatSec } from '../types/admin';

interface RoundsOptimizerSectionProps {
  selectedMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  activeRounds: RoundPublic[];
  exposureByMode: Partial<Record<GameMode, AdminExposureSnapshot>>;
  overviewExposures: AdminExposureSnapshot[];
  activeExposure: AdminExposureSnapshot | undefined;
  allSettledRounds: SettledRound[];
  selectedModeSettled: SettledRound[];
  currentRound: RoundPublic | undefined;
  onModeControl: (updates: {
    resolutionMode?: 'AUTO_OPTIMIZE' | 'FAIR_RNG';
    manualOverrideNumber?: number | null;
  }) => void;
  onToggleNumberOverride: (num: number) => void;
  onToggleCategoryOverride: (category: QuickOverrideCategory) => void;
  onClearManualOverride: () => void;
  onTriggerRound: (forcedNumber?: number) => void;
}

export const RoundsOptimizerSection: React.FC<RoundsOptimizerSectionProps> = ({
  selectedMode,
  onSelectMode,
  activeRounds,
  exposureByMode,
  overviewExposures,
  activeExposure,
  allSettledRounds,
  selectedModeSettled,
  currentRound,
  onModeControl,
  onToggleNumberOverride,
  onToggleCategoryOverride,
  onClearManualOverride,
  onTriggerRound,
}) => {
  const lockedNum = activeExposure?.manualOverrideNumber ?? null;
  const isBigActive = lockedNum !== null && lockedNum >= 5;
  const isSmallActive = lockedNum !== null && lockedNum <= 4;
  const lockedColors = lockedNum !== null ? getWinningColors(lockedNum) : [];

  const colorTiles: Array<{
    key: 'green' | 'purple' | 'red';
    label: string;
    nums: string;
    pool: number;
    activeClass: string;
    hoverClass: string;
    dotClass: string;
    accentText: string;
  }> = [
    {
      key: 'green',
      label: 'Green',
      nums: '1, 3, 5, 7, 9',
      pool: activeExposure?.colorPools.green ?? 0,
      activeClass: 'bg-emerald-500/20 border-emerald-400 text-white',
      hoverClass: 'hover:border-emerald-400/50',
      dotClass: 'bg-emerald-500',
      accentText: 'text-emerald-300',
    },
    {
      key: 'purple',
      label: 'Purple',
      nums: '0, 5',
      pool: activeExposure?.colorPools.purple ?? 0,
      activeClass: 'bg-violet-500/20 border-violet-400 text-white',
      hoverClass: 'hover:border-violet-400/50',
      dotClass: 'bg-violet-500',
      accentText: 'text-violet-300',
    },
    {
      key: 'red',
      label: 'Red',
      nums: '0, 2, 4, 6, 8',
      pool: activeExposure?.colorPools.red ?? 0,
      activeClass: 'bg-rose-500/20 border-rose-400 text-white',
      hoverClass: 'hover:border-rose-400/50',
      dotClass: 'bg-rose-500',
      accentText: 'text-rose-300',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Mode Tabs (30 Sec, 1 Min, 3 Min, 5 Min) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#161F33] border border-white/[0.08] rounded-lg">
          {GAME_MODES.map((cfg) => {
            const r = activeRounds.find((item) => item.mode === cfg.mode);
            const modeExp =
              exposureByMode[cfg.mode] ?? overviewExposures.find((e) => e.mode === cfg.mode);
            const active = selectedMode === cfg.mode;
            return (
              <button
                key={cfg.mode}
                type="button"
                onClick={() => onSelectMode(cfg.mode)}
                className={`px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-800 text-white border border-white/[0.1]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <span>{cfg.label}</span>
                <span className="font-mono text-amber-400">
                  {r ? formatSec(r.remainingSec) : '--:--'}
                </span>
                {modeExp?.manualOverrideNumber !== null &&
                  modeExp?.manualOverrideNumber !== undefined && (
                    <span className="font-mono text-[11px] text-amber-300">
                      · Lock #{modeExp.manualOverrideNumber}
                    </span>
                  )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onTriggerRound()}
            className="h-10 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Trigger {getModeConfig(selectedMode).label} Result Now</span>
          </button>
        </div>
      </div>

      {/* Quick 4-Duration Status & Latest Outcome Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {GAME_MODES.map((cfg) => {
          const r = activeRounds.find((item) => item.mode === cfg.mode);
          const modeExp =
            exposureByMode[cfg.mode] ?? overviewExposures.find((e) => e.mode === cfg.mode);
          const latestResult = allSettledRounds.find((sr) => sr.mode === cfg.mode);
          const isSelected = selectedMode === cfg.mode;
          return (
            <button
              key={cfg.mode}
              type="button"
              onClick={() => onSelectMode(cfg.mode)}
              className={`text-left rounded-xl p-4 border transition-colors cursor-pointer space-y-2 ${
                isSelected
                  ? 'bg-[#1D2842] border-amber-500/60'
                  : 'bg-[#161F33] border-white/[0.08] hover:border-white/[0.18]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  {cfg.label} ({cfg.mode})
                </span>
                <span className="font-mono text-xs font-bold text-amber-400">
                  {r ? formatSec(r.remainingSec) : '--:--'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Latest Result</span>
                {latestResult ? (
                  <span className="font-mono font-bold text-emerald-400">
                    #{latestResult.winningNumber} ·{' '}
                    {(
                      latestResult.winningSize ?? getWinningSize(latestResult.winningNumber)
                    ).toUpperCase()}
                  </span>
                ) : (
                  <span className="text-slate-500">—</span>
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Pool: {(modeExp?.totalPool ?? r?.totalPool ?? 0).toFixed(0)} CR</span>
                <span>
                  {modeExp?.manualOverrideNumber !== null &&
                  modeExp?.manualOverrideNumber !== undefined ? (
                    <span className="text-amber-300 font-semibold">
                      Override #{modeExp.manualOverrideNumber}
                    </span>
                  ) : modeExp?.resolutionMode === 'FAIR_RNG' ? (
                    'Fair RNG'
                  ) : (
                    'Auto-Opt'
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Algorithm Control & Direct Outcome Selection Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-[#161F33] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div>
              <div className="text-xs text-slate-400">
                Active Period · {getModeConfig(selectedMode).label} ({selectedMode})
              </div>
              <div className="font-mono text-xl font-bold text-white mt-0.5">
                {currentRound?.periodId ?? activeExposure?.periodId ?? '...'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">Countdown</div>
              <div className="font-mono text-xl font-bold text-amber-400 mt-0.5">
                {currentRound ? formatSec(currentRound.remainingSec) : '00:00'}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-medium text-slate-300">Result Resolution Algorithm</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onModeControl({ resolutionMode: 'AUTO_OPTIMIZE' })}
                className={`px-3.5 py-2.5 rounded-lg border text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeExposure?.resolutionMode === 'AUTO_OPTIMIZE'
                    ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                    : 'bg-[#0F172A] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                Auto-Optimize (24/7)
              </button>
              <button
                type="button"
                onClick={() => onModeControl({ resolutionMode: 'FAIR_RNG' })}
                className={`px-3.5 py-2.5 rounded-lg border text-xs font-semibold text-left transition-colors cursor-pointer ${
                  activeExposure?.resolutionMode === 'FAIR_RNG'
                    ? 'bg-sky-600/20 border-sky-500 text-sky-300'
                    : 'bg-[#0F172A] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                Fair Random (RNG)
              </button>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Auto-Optimize continuously evaluates live wager volumes across 0–9 and automatically
              selects the winning outcome with the lowest total payout liability.
            </p>
          </div>

          <div className="pt-4 border-t border-white/[0.08] space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Round Total Pool</span>
              <span className="font-mono font-semibold text-white">
                {(activeExposure?.totalPool ?? 0).toFixed(2)} CR (
                {activeExposure?.totalBetsCount ?? 0} bets)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Color Pools (G / P / R)</span>
              <span className="font-mono text-slate-200">
                {(activeExposure?.colorPools.green ?? 0).toFixed(0)} /{' '}
                {(activeExposure?.colorPools.purple ?? 0).toFixed(0)} /{' '}
                {(activeExposure?.colorPools.red ?? 0).toFixed(0)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Size Pools (Big / Small)</span>
              <span className="font-mono text-slate-200">
                {(activeExposure?.sizePools?.big ?? 0).toFixed(0)} /{' '}
                {(activeExposure?.sizePools?.small ?? 0).toFixed(0)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Optimizer Pick</span>
              <span className="font-mono font-semibold text-emerald-400">
                Number #{activeExposure?.recommendedNumber ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Manual Override</span>
              {lockedNum !== null ? (
                <span className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-amber-400">Locked #{lockedNum}</span>
                  <button
                    type="button"
                    onClick={onClearManualOverride}
                    className="text-slate-400 hover:text-white underline cursor-pointer"
                  >
                    Clear
                  </button>
                </span>
              ) : (
                <span className="text-slate-500">None</span>
              )}
            </div>
          </div>
        </div>

        {/* Direct Outcome Selection Grid */}
        <div className="lg:col-span-7 bg-[#161F33] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Direct Outcome Selection Grid
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Tap Big, Small, a Color, or any number 0–9 to set or toggle the winning outcome.
              </p>
            </div>
            {lockedNum !== null ? (
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-amber-300">
                  Locked #{lockedNum}
                </span>
                <button
                  type="button"
                  onClick={onClearManualOverride}
                  className="h-8 px-3 rounded-lg border border-white/[0.12] hover:bg-white/[0.06] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            ) : (
              <span className="font-mono text-xs text-emerald-400">
                Auto Pick: #{activeExposure?.recommendedNumber ?? 0}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">Big / Small</div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onToggleCategoryOverride('big')}
                className={`min-h-[52px] px-4 py-3 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  isBigActive
                    ? 'bg-amber-500/20 border-amber-400 text-white'
                    : 'bg-[#0F172A] border-white/[0.08] hover:border-amber-400/50 text-slate-200'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold">Big (5–9)</div>
                  <div className="text-[11px] text-slate-400">
                    Pool {(activeExposure?.sizePools?.big ?? 0).toFixed(0)} CR
                  </div>
                </div>
                <span
                  className={`font-mono text-xs font-semibold ${
                    isBigActive ? 'text-amber-300' : 'text-slate-400'
                  }`}
                >
                  {isBigActive ? `Locked #${lockedNum}` : 'Tap to Set'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onToggleCategoryOverride('small')}
                className={`min-h-[52px] px-4 py-3 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  isSmallActive
                    ? 'bg-sky-500/20 border-sky-400 text-white'
                    : 'bg-[#0F172A] border-white/[0.08] hover:border-sky-400/50 text-slate-200'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold">Small (0–4)</div>
                  <div className="text-[11px] text-slate-400">
                    Pool {(activeExposure?.sizePools?.small ?? 0).toFixed(0)} CR
                  </div>
                </div>
                <span
                  className={`font-mono text-xs font-semibold ${
                    isSmallActive ? 'text-sky-300' : 'text-slate-400'
                  }`}
                >
                  {isSmallActive ? `Locked #${lockedNum}` : 'Tap to Set'}
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">Colors</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {colorTiles.map((ct) => {
                const isColorActive = lockedColors.includes(ct.key);
                return (
                  <button
                    key={ct.key}
                    type="button"
                    onClick={() => onToggleCategoryOverride(ct.key)}
                    className={`min-h-[52px] px-4 py-3 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isColorActive
                        ? ct.activeClass
                        : `bg-[#0F172A] border-white/[0.08] ${ct.hoverClass} text-slate-200`
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${ct.dotClass}`} />
                        <span className="text-sm font-semibold">{ct.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {ct.nums} · {ct.pool.toFixed(0)} CR
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold shrink-0 ${
                        isColorActive ? ct.accentText : 'text-slate-400'
                      }`}
                    >
                      {isColorActive ? `#${lockedNum}` : 'Set'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Numbers (0–9)</span>
              <span className="text-slate-400">Tap a number to lock or toggle off</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {Array.from({ length: 10 }, (_, num) => {
                const row = activeExposure?.outcomes.find((o) => o.number === num);
                const colors = row?.colors ?? getWinningColors(num);
                const isOverridden = activeExposure?.manualOverrideNumber === num;
                const isRecommended =
                  activeExposure?.recommendedNumber === num &&
                  activeExposure?.manualOverrideNumber === null;
                const houseNet = row?.houseNet ?? 0;
                const directWager = row?.directNumberWager ?? 0;
                const sizeLabel = num >= 5 ? 'Big' : 'Small';

                const badgeColorClass =
                  num === 0
                    ? 'bg-gradient-to-br from-rose-500 to-violet-600'
                    : num === 5
                      ? 'bg-gradient-to-br from-emerald-500 to-violet-600'
                      : colors.includes('green')
                        ? 'bg-emerald-600'
                        : 'bg-rose-600';

                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => onToggleNumberOverride(num)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-2 ${
                      isOverridden
                        ? 'bg-amber-500/20 border-amber-400'
                        : isRecommended
                          ? 'bg-emerald-500/12 border-emerald-500/50 hover:border-emerald-400'
                          : 'bg-[#0F172A] border-white/[0.08] hover:border-white/[0.25]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`w-8 h-8 rounded-lg ${badgeColorClass} text-white font-mono text-base font-bold flex items-center justify-center shrink-0`}
                      >
                        {num}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          isOverridden
                            ? 'text-amber-300'
                            : isRecommended
                              ? 'text-emerald-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {isOverridden ? 'Locked' : isRecommended ? 'Optimal' : sizeLabel}
                      </span>
                    </div>

                    <div className="space-y-0.5 text-[11px] font-mono tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Net</span>
                        <span
                          className={
                            houseNet >= 0
                              ? 'text-emerald-400 font-semibold'
                              : 'text-rose-400 font-semibold'
                          }
                        >
                          {houseNet >= 0 ? '+' : ''}
                          {houseNet.toFixed(0)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Bet</span>
                        <span className="text-slate-300">{directWager.toFixed(0)}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {lockedNum !== null && (
            <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300">
                Ready to settle {getModeConfig(selectedMode).label} with{' '}
                <span className="font-mono font-bold text-amber-300">#{lockedNum}</span> (
                {getWinningColors(lockedNum)
                  .map((c) => c.toUpperCase())
                  .join(' + ')}{' '}
                · {lockedNum >= 5 ? 'BIG' : 'SMALL'})
              </div>
              <button
                type="button"
                onClick={() => onTriggerRound(lockedNum)}
                className="h-9 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Settle with #{lockedNum} Now</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Separate Settled Results Table for Selected Duration */}
      <section className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Recent Results · {getModeConfig(selectedMode).label} ({selectedMode})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Separate settled period history, resolution source, and house P&amp;L for{' '}
              {getModeConfig(selectedMode).label} rounds.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400">
            Showing {Math.min(20, selectedModeSettled.length)} of {selectedModeSettled.length}{' '}
            settled
          </span>
        </div>

        {selectedModeSettled.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            No settled rounds recorded yet for {getModeConfig(selectedMode).label}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">Period ID</th>
                  <th className="py-3 px-4">Number</th>
                  <th className="py-3 px-4">Color / Size</th>
                  <th className="py-3 px-4 text-right">Total Pool</th>
                  <th className="py-3 px-4 text-right">Payout</th>
                  <th className="py-3 px-4 text-right">House Net</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-6 text-right">Settled Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {selectedModeSettled.slice(0, 20).map((r) => {
                  const sizeVal = r.winningSize ?? getWinningSize(r.winningNumber);
                  return (
                    <tr key={`${r.mode}_${r.periodId}`} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-6 font-mono text-slate-200">{r.periodId}</td>
                      <td className="py-3 px-4 font-mono font-bold text-sm text-white">
                        #{r.winningNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {r.winningColors.map((c) => c.toUpperCase()).join(' + ')} ·{' '}
                        <span
                          className={
                            sizeVal === 'big'
                              ? 'text-amber-300 font-semibold'
                              : 'text-cyan-300 font-semibold'
                          }
                        >
                          {sizeVal.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-200">
                        {r.totalPool.toFixed(2)} CR ({r.betsCount})
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300">
                        {r.totalPayout.toFixed(2)} CR
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold ${
                          r.houseNet >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {r.houseNet >= 0 ? '+' : ''}
                        {r.houseNet.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {r.resolutionSource === 'AUTO_OPTIMIZE' ? (
                          <span className="text-emerald-400 font-medium">Auto-Opt</span>
                        ) : r.resolutionSource === 'MANUAL_OVERRIDE' ? (
                          <span className="text-amber-400 font-semibold">Manual</span>
                        ) : (
                          <span className="text-sky-400 font-medium">RNG</span>
                        )}
                      </td>
                      <td className="py-3 px-6 text-right font-mono text-slate-400">
                        {new Date(r.settledAt).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
