import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Lock,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import {
  BetRecord,
  BetSelection,
  BetType,
  GAME_MODES,
  GameMode,
  RoundPublic,
  SettledRound,
  UserPublic,
  WinColor,
  getDisplayMultiplier,
  getWinningColors,
  getWinningSize,
  roundCurrency,
} from '../types/game';
import { apiUrl } from '../lib/api';
import { playTone } from '../utils/audio';

interface GameArenaProps {
  user: UserPublic;
  token: string;
  activeMode: GameMode;
  onModeChange: (mode: GameMode) => void;
  activeRounds: RoundPublic[];
  recentSettled: SettledRound[];
  userBets: BetRecord[];
  lastSettledBanner: SettledRound | null;
  onDismissBanner: () => void;
  onBetPlaced: (bet: BetRecord, updatedUser: UserPublic) => void;
  muted: boolean;
  onToggleMute: () => void;
}

const FLOATING_PRESET_STAKES = [10, 100, 1000];
const FLOATING_MULTIPLIERS = [1, 2, 5];

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatColorsText(colors: WinColor[]): string {
  return colors.map((c) => c.charAt(0).toUpperCase() + c.slice(1)).join(' + ');
}

function getNumberSurfaceClass(num: number, selected: boolean): string {
  const base =
    'relative h-16 sm:h-[72px] rounded-2xl border font-mono text-lg sm:text-xl font-bold transition-all flex flex-col items-center justify-center cursor-pointer select-none shadow-[inset_0_1px_0_rgba(255,255,255,0.34),inset_0_-3px_0_rgba(0,0,0,0.3),0_8px_18px_rgba(8,5,24,0.4)] hover:-translate-y-0.5 active:translate-y-0';
  const ring = selected
    ? 'ring-2 ring-white border-white scale-[1.03] shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_0_24px_rgba(167,139,250,0.45)]'
    : 'border-white/20 opacity-95 hover:opacity-100';

  if (num === 0) {
    return `${base} ${ring} bg-gradient-to-br from-rose-500 via-fuchsia-600 to-violet-600 text-white`;
  }
  if (num === 5) {
    return `${base} ${ring} bg-gradient-to-br from-emerald-400 via-teal-500 to-violet-600 text-white`;
  }
  if (num === 1 || num === 3 || num === 7 || num === 9) {
    return `${base} ${ring} bg-gradient-to-b from-emerald-400 to-teal-600 text-white`;
  }
  return `${base} ${ring} bg-gradient-to-b from-rose-500 to-red-600 text-white`;
}

export const GameArena: React.FC<GameArenaProps> = ({
  user,
  token,
  activeMode,
  onModeChange,
  activeRounds,
  recentSettled,
  userBets,
  lastSettledBanner,
  onDismissBanner,
  onBetPlaced,
  muted,
  onToggleMute,
}) => {
  const [selectedBet, setSelectedBet] = useState<{
    betType: BetType;
    selection: BetSelection;
  } | null>(null);
  const [floatingSlipOpen, setFloatingSlipOpen] = useState(false);
  const slipOpenedPeriodRef = useRef<{ mode: GameMode; periodId: string } | null>(null);
  const [baseStake, setBaseStake] = useState<number>(100);
  const [stakeMult, setStakeMult] = useState<number>(1);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [historyTab, setHistoryTab] = useState<'outcomes' | 'mybets'>('outcomes');

  const currentRound = useMemo(
    () => activeRounds.find((r) => r.mode === activeMode) ?? activeRounds[0],
    [activeRounds, activeMode],
  );

  function closeFloatingSlip() {
    setFloatingSlipOpen(false);
    setSelectedBet(null);
    slipOpenedPeriodRef.current = null;
  }

  // Auto-dismiss floating confirmation popup when the betting period expires, locks, or changes
  useEffect(() => {
    if (!floatingSlipOpen) return;
    const openedFor = slipOpenedPeriodRef.current;
    const roundExpiredOrLocked =
      !currentRound ||
      currentRound.locked ||
      currentRound.remainingSec <= 0 ||
      currentRound.mode !== activeMode ||
      (openedFor !== null &&
        (openedFor.periodId !== currentRound.periodId || openedFor.mode !== activeMode));

    if (roundExpiredOrLocked) {
      closeFloatingSlip();
    }
  }, [floatingSlipOpen, currentRound, activeMode]);

  useEffect(() => {
    if (!floatingSlipOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeFloatingSlip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [floatingSlipOpen]);

  const modeHistory = useMemo(
    () => recentSettled.filter((r) => r.mode === activeMode).slice(0, 20),
    [recentSettled, activeMode],
  );

  const currentRoundMyBets = useMemo(
    () =>
      currentRound
        ? userBets.filter((b) => b.periodId === currentRound.periodId && b.mode === activeMode)
        : [],
    [userBets, currentRound, activeMode],
  );

  const totalStake = roundCurrency(Math.max(0, baseStake) * stakeMult);
  const selectedMultiplier = selectedBet
    ? getDisplayMultiplier(selectedBet.betType, selectedBet.selection)
    : 0;
  const potentialReturn = roundCurrency(totalStake * selectedMultiplier);

  function handleSelectPrediction(betType: BetType, selection: BetSelection) {
    if (!currentRound || currentRound.locked || currentRound.remainingSec <= 0) return;
    setSelectedBet({ betType, selection });
    setFeedback(null);
    if (!FLOATING_MULTIPLIERS.includes(stakeMult)) {
      setStakeMult(1);
    }
    slipOpenedPeriodRef.current = {
      mode: activeMode,
      periodId: currentRound.periodId,
    };
    setFloatingSlipOpen(true);
  }

  async function handlePlacePrediction() {
    if (!selectedBet || !currentRound) return;
    setFeedback(null);

    if (currentRound.locked || currentRound.remainingSec <= 0) {
      closeFloatingSlip();
      setFeedback({ type: 'err', text: 'Round is locked while settling results.' });
      return;
    }
    if (totalStake < 1) {
      setFeedback({ type: 'err', text: 'Minimum prediction stake is 1 CR.' });
      return;
    }
    if (totalStake > user.balance) {
      setFeedback({ type: 'err', text: 'Insufficient wallet balance.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/bets'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode: activeMode,
          betType: selectedBet.betType,
          selection: selectedBet.selection,
          amount: totalStake,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not place prediction.' });
        return;
      }
      playTone('bet', muted);
      onBetPlaced(data.bet, data.user);
      setFeedback({
        type: 'ok',
        text: `Placed ${totalStake.toFixed(2)} CR on ${
          selectedBet.betType === 'number'
            ? `Number ${selectedBet.selection}`
            : selectedBet.selection.toUpperCase()
        }.`,
      });
      closeFloatingSlip();
    } catch {
      setFeedback({ type: 'err', text: 'Connection error while placing prediction.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Mode Selection Segmented Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Prediction round duration"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl w-full lg:w-auto shadow-[0_12px_28px_rgba(6,4,18,0.38)]"
        >
          {GAME_MODES.map((cfg) => {
            const round = activeRounds.find((r) => r.mode === cfg.mode);
            const active = activeMode === cfg.mode;
            return (
              <button
                key={cfg.mode}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onModeChange(cfg.mode);
                  setFeedback(null);
                }}
                className={`px-4 py-2.5 rounded-xl text-left transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-between gap-4 ${
                  active
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_16px_rgba(109,40,217,0.38)]'
                    : 'text-indigo-200/70 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <span className="text-sm font-semibold">{cfg.label}</span>
                <span
                  className={`font-mono text-xs ${
                    active ? 'text-indigo-100' : 'text-indigo-300/60'
                  }`}
                >
                  {round ? formatCountdown(round.remainingSec) : '--:--'}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          className="h-10 px-4 rounded-xl bg-[#1A1536]/95 border border-indigo-300/[0.14] text-xs font-medium text-indigo-100 hover:text-white hover:border-indigo-300/30 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_8px_20px_rgba(6,4,18,0.32)]"
        >
          {muted ? (
            <VolumeX className="w-4 h-4 text-indigo-300/70" />
          ) : (
            <Volume2 className="w-4 h-4 text-emerald-400" />
          )}
          <span>{muted ? 'Sound Off' : 'Sound On'}</span>
        </button>
      </div>

      {/* Live Round Result Notification */}
      {lastSettledBanner && lastSettledBanner.mode === activeMode && (
        <div className="px-5 py-3.5 rounded-2xl bg-[#1A1536]/95 border border-emerald-400/35 shadow-[0_12px_28px_rgba(6,4,18,0.4)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-sm">
            <span className="text-indigo-200/75">Latest Result</span>
            <span className="font-mono text-white">{lastSettledBanner.periodId}</span>
            <span className="text-indigo-300/40" aria-hidden="true">·</span>
            <span className="font-mono text-base font-bold text-white">
              #{lastSettledBanner.winningNumber}
            </span>
            <span className="text-emerald-300 font-medium">
              {formatColorsText(lastSettledBanner.winningColors)}
            </span>
            <span className="text-indigo-300/40" aria-hidden="true">·</span>
            <span
              className={`font-semibold ${
                (lastSettledBanner.winningSize ??
                  getWinningSize(lastSettledBanner.winningNumber)) === 'big'
                  ? 'text-amber-300'
                  : 'text-cyan-300'
              }`}
            >
              {(lastSettledBanner.winningSize ??
                getWinningSize(lastSettledBanner.winningNumber)) === 'big'
                ? 'Big'
                : 'Small'}
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissBanner}
            className="text-xs font-medium text-indigo-200/70 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Arena: Focal Countdown + Betting Board + Current Period Bets */}
      <div className="space-y-6">
          {/* Active Period & Live Countdown Card (Dominant Focal Anchor) */}
          <section className="bg-gradient-to-br from-[#211A46] via-[#1A1536] to-[#15112E] border border-indigo-300/[0.16] rounded-2xl p-6 sm:p-7 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs text-indigo-200/75">
                  <span>Active Period</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-violet-300 font-semibold">{activeMode} Arena</span>
                </div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  {currentRound ? currentRound.periodId : 'Synchronizing...'}
                </div>
                <div className="flex items-center gap-2 text-xs pt-0.5">
                  {currentRound?.locked ? (
                    <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                      <Lock className="w-3.5 h-3.5" />
                      Locked for Result Settlement
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                      <Clock className="w-3.5 h-3.5" />
                      Betting Open
                    </span>
                  )}
                  <span className="text-indigo-300/35" aria-hidden="true">·</span>
                  <span className="text-indigo-200/70 font-mono">
                    Locks at {currentRound?.lockThresholdSec ?? 5}s
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:items-end justify-center">
                <span className="text-xs text-indigo-200/75 mb-1.5">Time Remaining</span>
                <div
                  className={`font-mono text-4xl sm:text-5xl font-bold tracking-tight px-5 py-3 rounded-2xl bg-[#100C24] border shadow-[inset_0_2px_8px_rgba(0,0,0,0.45)] ${
                    currentRound?.locked
                      ? 'border-amber-400/45 text-amber-300'
                      : 'border-violet-400/30 text-white'
                  }`}
                >
                  {currentRound ? formatCountdown(currentRound.remainingSec) : '00:00'}
                </div>
              </div>
            </div>
          </section>

          {/* Betting Board: Colors & Numbers 0-9 */}
          <section className="bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-6 sm:p-7 space-y-6 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-white">
                Select Prediction
              </h2>
              <span className="text-xs text-indigo-200/70">
                Tap a Color, Number (0–9), or Big / Small to open quick slip
              </span>
            </div>

            {feedback && !floatingSlipOpen && (
              <div
                className={`px-3.5 py-2.5 rounded-xl text-xs border flex items-center justify-between gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                }`}
              >
                <span className="flex items-center gap-2">
                  {feedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  className="text-current/80 hover:text-white cursor-pointer"
                  aria-label="Dismiss notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Color Options */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              <button
                type="button"
                disabled={currentRound?.locked}
                onClick={() => handleSelectPrediction('color', 'green')}
                className={`h-14 sm:h-16 px-4 sm:px-5 rounded-full border font-semibold transition-all flex items-center justify-between cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,0.38),inset_0_-3px_0_rgba(0,0,0,0.28),0_10px_22px_rgba(16,185,129,0.26)] hover:-translate-y-0.5 active:translate-y-0 ${
                  selectedBet?.betType === 'color' && selectedBet.selection === 'green'
                    ? 'bg-gradient-to-b from-emerald-400 to-teal-600 border-white ring-2 ring-white/90 text-white'
                    : 'bg-gradient-to-b from-emerald-500/90 to-teal-700/95 border-emerald-300/35 text-white hover:from-emerald-400 hover:to-teal-600'
                }`}
              >
                <span className="text-sm sm:text-base font-bold">Green</span>
                <span className="font-mono text-xs sm:text-sm font-semibold text-emerald-50">
                  2.00x
                </span>
              </button>

              <button
                type="button"
                disabled={currentRound?.locked}
                onClick={() => handleSelectPrediction('color', 'purple')}
                className={`h-14 sm:h-16 px-4 sm:px-5 rounded-full border font-semibold transition-all flex items-center justify-between cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,0.38),inset_0_-3px_0_rgba(0,0,0,0.28),0_10px_22px_rgba(139,92,246,0.28)] hover:-translate-y-0.5 active:translate-y-0 ${
                  selectedBet?.betType === 'color' && selectedBet.selection === 'purple'
                    ? 'bg-gradient-to-b from-violet-400 to-purple-700 border-white ring-2 ring-white/90 text-white'
                    : 'bg-gradient-to-b from-violet-500/90 to-purple-800/95 border-violet-300/35 text-white hover:from-violet-400 hover:to-purple-700'
                }`}
              >
                <span className="text-sm sm:text-base font-bold">Purple</span>
                <span className="font-mono text-xs sm:text-sm font-semibold text-violet-50">
                  4.50x
                </span>
              </button>

              <button
                type="button"
                disabled={currentRound?.locked}
                onClick={() => handleSelectPrediction('color', 'red')}
                className={`h-14 sm:h-16 px-4 sm:px-5 rounded-full border font-semibold transition-all flex items-center justify-between cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,0.38),inset_0_-3px_0_rgba(0,0,0,0.28),0_10px_22px_rgba(244,63,94,0.28)] hover:-translate-y-0.5 active:translate-y-0 ${
                  selectedBet?.betType === 'color' && selectedBet.selection === 'red'
                    ? 'bg-gradient-to-b from-rose-500 to-red-600 border-white ring-2 ring-white/90 text-white'
                    : 'bg-gradient-to-b from-rose-500/90 to-red-700/95 border-rose-300/35 text-white hover:from-rose-400 hover:to-red-600'
                }`}
              >
                <span className="text-sm sm:text-base font-bold">Red</span>
                <span className="font-mono text-xs sm:text-sm font-semibold text-rose-50">
                  2.00x
                </span>
              </button>
            </div>

            {/* Number Grid 0-9 */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-indigo-200/75">
                <span>Exact Number</span>
                <span className="font-mono text-violet-200">9.00x Payout</span>
              </div>
              <div className="grid grid-cols-5 gap-2.5 sm:gap-3.5">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
                  const selStr = String(num) as BetSelection;
                  const isSelected =
                    selectedBet?.betType === 'number' && selectedBet.selection === selStr;
                  const colors = getWinningColors(num);
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={currentRound?.locked}
                      onClick={() => handleSelectPrediction('number', selStr)}
                      className={`${getNumberSurfaceClass(num, isSelected)} disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      <span className="leading-none">{num}</span>
                      <span className="text-[10px] font-sans font-semibold text-white/85 mt-1 leading-none">
                        {colors.length > 1
                          ? 'Split'
                          : colors[0].charAt(0).toUpperCase() + colors[0].slice(1)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {/* Big / Small Options */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-indigo-200/75">
                <span>Big / Small (5–9 Big · 0–4 Small)</span>
                <span className="font-mono text-violet-200">2.00x Payout</span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <button
                  type="button"
                  disabled={currentRound?.locked}
                  onClick={() => handleSelectPrediction('size', 'big')}
                  className={`h-14 sm:h-16 px-5 rounded-full border font-semibold transition-all flex items-center justify-between cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,0.38),inset_0_-3px_0_rgba(0,0,0,0.28),0_10px_22px_rgba(245,158,11,0.28)] hover:-translate-y-0.5 active:translate-y-0 ${
                    selectedBet?.betType === 'size' && selectedBet.selection === 'big'
                      ? 'bg-gradient-to-r from-amber-400 to-orange-600 border-white ring-2 ring-white/90 text-white'
                      : 'bg-gradient-to-r from-amber-500/95 to-orange-600/95 border-amber-200/35 text-white hover:from-amber-400 hover:to-orange-500'
                  }`}
                >
                  <span className="text-sm sm:text-base font-bold whitespace-nowrap">Big</span>
                  <span className="font-mono text-xs sm:text-sm font-semibold text-amber-50 whitespace-nowrap">
                    2.00x
                  </span>
                </button>

                <button
                  type="button"
                  disabled={currentRound?.locked}
                  onClick={() => handleSelectPrediction('size', 'small')}
                  className={`h-14 sm:h-16 px-5 rounded-full border font-semibold transition-all flex items-center justify-between cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,0.38),inset_0_-3px_0_rgba(0,0,0,0.28),0_10px_22px_rgba(14,165,233,0.28)] hover:-translate-y-0.5 active:translate-y-0 ${
                    selectedBet?.betType === 'size' && selectedBet.selection === 'small'
                      ? 'bg-gradient-to-r from-cyan-400 to-sky-600 border-white ring-2 ring-white/90 text-white'
                      : 'bg-gradient-to-r from-cyan-500/95 to-sky-600/95 border-cyan-200/35 text-white hover:from-cyan-400 hover:to-sky-500'
                  }`}
                >
                  <span className="text-sm sm:text-base font-bold whitespace-nowrap">Small</span>
                  <span className="font-mono text-xs sm:text-sm font-semibold text-cyan-50 whitespace-nowrap">
                    2.00x
                  </span>
                </button>
              </div>
            </div>
          </section>
        {/* Active Bets in Current Period */}
        <section className="bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-5 sm:p-6 space-y-3 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">
              Current Period Bets
            </h3>
            <span className="font-mono text-xs text-indigo-200/70">
              {currentRoundMyBets.length} active
            </span>
          </div>

          {currentRoundMyBets.length === 0 ? (
            <p className="text-xs text-indigo-200/55 py-1">
              No active predictions in this period yet. Tap any Color, Number, or Big / Small button above to place a bet.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {currentRoundMyBets.map((bet) => (
                <div
                  key={bet.id}
                  className="px-3.5 py-2.5 rounded-xl bg-[#100C24]/90 border border-indigo-300/[0.12] flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">
                      {bet.betType === 'number'
                        ? `#${bet.selection}`
                        : bet.selection.toUpperCase()}
                    </span>
                    <span className="text-indigo-200/60 font-mono">
                      {bet.multiplier.toFixed(2)}x
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-indigo-100">
                    {bet.amount.toFixed(2)} CR
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Result History & My Predictions */}
      <section className="bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
        <div className="px-6 py-4 border-b border-indigo-300/[0.12] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 p-1 bg-[#100C24] border border-indigo-300/[0.12] rounded-full">
            <button
              type="button"
              onClick={() => setHistoryTab('outcomes')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                historyTab === 'outcomes'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_4px_12px_rgba(109,40,217,0.35)]'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              Result History ({activeMode})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('mybets')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                historyTab === 'mybets'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_4px_12px_rgba(109,40,217,0.35)]'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              My Predictions ({userBets.length})
            </button>
          </div>
          <span className="text-xs text-indigo-200/70">
            Showing latest settled outcomes
          </span>
        </div>

        {historyTab === 'outcomes' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-indigo-300/[0.12] text-xs font-medium text-indigo-200/70">
                  <th className="py-3.5 px-6">Period</th>
                  <th className="py-3.5 px-4">Number</th>
                  <th className="py-3.5 px-4">Outcome Color</th>
                  <th className="py-3.5 px-4">Big / Small</th>
                  <th className="py-3.5 px-6 text-right">Settled Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-indigo-300/[0.08] text-sm">
                {modeHistory.map((item) => {
                  const primaryColor = item.winningColors[0];
                  const sizeVal = item.winningSize ?? getWinningSize(item.winningNumber);
                  return (
                    <tr key={item.periodId} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3.5 px-6 font-mono text-xs text-indigo-100">
                        {item.periodId}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-white">
                        {item.winningNumber}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            primaryColor === 'green'
                              ? 'text-emerald-400'
                              : primaryColor === 'red'
                                ? 'text-rose-400'
                                : 'text-violet-300'
                          }`}
                        >
                          {formatColorsText(item.winningColors)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            sizeVal === 'big' ? 'text-amber-300' : 'text-cyan-300'
                          }`}
                        >
                          {sizeVal === 'big' ? 'Big' : 'Small'}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono text-xs text-indigo-200/65">
                        {new Date(item.settledAt).toLocaleTimeString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : userBets.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-indigo-200/70">
            You have not placed any predictions yet. Pick a color, number, or Big / Small above to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-indigo-300/[0.12] text-xs font-medium text-indigo-200/70">
                  <th className="py-3.5 px-6">Period</th>
                  <th className="py-3.5 px-4">Mode</th>
                  <th className="py-3.5 px-4">Selection</th>
                  <th className="py-3.5 px-4">Result</th>
                  <th className="py-3.5 px-4 text-right">Stake</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-6 text-right">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-indigo-300/[0.08] text-sm">
                {userBets.slice(0, 30).map((b) => {
                  const settledMatch = recentSettled.find(
                    (r) => r.periodId === b.periodId && r.mode === b.mode,
                  );
                  const outcomeSize = settledMatch
                    ? (settledMatch.winningSize ?? getWinningSize(settledMatch.winningNumber)) === 'big'
                      ? 'Big'
                      : 'Small'
                    : null;
                  return (
                    <tr key={b.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3.5 px-6 font-mono text-xs text-indigo-100">{b.periodId}</td>
                      <td className="py-3.5 px-4 text-xs text-indigo-200/70">{b.mode}</td>
                      <td className="py-3.5 px-4 font-medium text-white">
                        {b.betType === 'number'
                          ? `Number ${b.selection}`
                          : b.selection.charAt(0).toUpperCase() + b.selection.slice(1)}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {settledMatch ? (
                          <span className="text-indigo-100">
                            <span className="font-mono font-semibold text-white">
                              #{settledMatch.winningNumber}
                            </span>{' '}
                            · {formatColorsText(settledMatch.winningColors)} ·{' '}
                            <span
                              className={
                                outcomeSize === 'Big'
                                  ? 'font-semibold text-amber-300'
                                  : 'font-semibold text-cyan-300'
                              }
                            >
                              {outcomeSize}
                            </span>
                          </span>
                        ) : (
                          <span className="text-indigo-200/50">
                            {b.status === 'PENDING' ? 'Open' : 'Settled'}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-indigo-100">
                        {b.amount.toFixed(2)} CR
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold">
                        {b.status === 'WON' && <span className="text-emerald-400">Won</span>}
                        {b.status === 'LOST' && <span className="text-indigo-300/55">Lost</span>}
                        {b.status === 'PENDING' && <span className="text-amber-300">Pending</span>}
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono font-semibold">
                        {b.status === 'WON' ? (
                          <span className="text-emerald-400">+{b.payout.toFixed(2)} CR</span>
                        ) : b.status === 'PENDING' ? (
                          <span className="text-indigo-200/70">...</span>
                        ) : (
                          <span className="text-indigo-300/55">0.00 CR</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Compact Floating Overlay Popup for Stake Selection & Confirmation */}
      <AnimatePresence>
        {floatingSlipOpen && selectedBet && currentRound && !currentRound.locked && (
          <motion.div
            key="floating-overlay-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                closeFloatingSlip();
              }
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 pb-20 sm:p-4 bg-[#070414]/65 backdrop-blur-[3px]"
          >
            <motion.div
              key="floating-mini-slip"
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label="Prediction stake and confirmation popup"
              className="w-full max-w-md rounded-2xl bg-[#191336]/98 backdrop-blur-xl border border-violet-400/35 p-5 shadow-[0_24px_60px_-8px_rgba(5,2,18,0.92)] space-y-4"
            >
              {/* Header: Selected Bet + Live Round Countdown + Close */}
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-indigo-300/[0.14]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold text-white whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] ${
                      selectedBet.betType === 'color'
                        ? selectedBet.selection === 'green'
                          ? 'bg-gradient-to-b from-emerald-400 to-teal-600'
                          : selectedBet.selection === 'purple'
                            ? 'bg-gradient-to-b from-violet-400 to-purple-700'
                            : 'bg-gradient-to-b from-rose-500 to-red-600'
                        : selectedBet.betType === 'size'
                          ? selectedBet.selection === 'big'
                            ? 'bg-gradient-to-r from-amber-400 to-orange-600'
                            : 'bg-gradient-to-r from-cyan-400 to-sky-600'
                          : 'bg-gradient-to-r from-violet-500 to-indigo-600'
                    }`}
                  >
                    {selectedBet.betType === 'number'
                      ? `Number #${selectedBet.selection}`
                      : selectedBet.selection.toUpperCase()}
                  </span>
                  <span className="font-mono text-xs font-semibold text-emerald-400 whitespace-nowrap">
                    {selectedMultiplier.toFixed(2)}x
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-indigo-100 bg-[#100C24] border border-indigo-300/[0.16] px-2.5 py-1 rounded-lg">
                    <Clock className="w-3 h-3 text-emerald-400" />
                    {formatCountdown(currentRound.remainingSec)}
                  </span>
                  <button
                    type="button"
                    onClick={closeFloatingSlip}
                    aria-label="Close prediction popup"
                    className="p-1.5 rounded-lg text-indigo-200/70 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Direct Amount Presets (10, 100, 1000) + Custom Input */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-indigo-200/75">
                  <span>Stake Amount (CR)</span>
                  <span className="font-mono text-indigo-100">
                    Avail: {user.balance.toFixed(2)} CR
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {FLOATING_PRESET_STAKES.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setBaseStake(amt);
                        setFeedback(null);
                      }}
                      className={`h-10 rounded-xl font-mono text-xs font-bold border transition-all cursor-pointer ${
                        baseStake === amt
                          ? 'bg-violet-600/35 border-violet-300 text-white shadow-[0_0_14px_rgba(139,92,246,0.35)]'
                          : 'bg-[#100C24] border-indigo-300/[0.16] text-indigo-200/85 hover:border-indigo-300/40 hover:text-white'
                      }`}
                    >
                      {amt} CR
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  value={baseStake}
                  onChange={(e) => {
                    setBaseStake(Math.max(0, Number(e.target.value)));
                    setFeedback(null);
                  }}
                  aria-label="Custom stake amount"
                  placeholder="Enter custom stake (CR)"
                  className="w-full h-9 px-3 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] font-mono text-xs text-white placeholder:text-indigo-300/40 focus:outline-none focus:border-violet-400"
                />
              </div>

              {/* Multiplier Buttons (x1, x2, x5) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-indigo-200/75">
                  <span>Multiplier</span>
                  <span className="font-mono text-[11px] text-indigo-300/70">
                    Period #{currentRound.periodId.slice(-4)} · {activeMode}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {FLOATING_MULTIPLIERS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setStakeMult(m);
                        setFeedback(null);
                      }}
                      className={`h-10 rounded-xl font-mono text-xs font-bold border transition-all cursor-pointer ${
                        stakeMult === m
                          ? 'bg-gradient-to-b from-violet-500 to-indigo-600 border-violet-300/70 text-white shadow-[0_6px_16px_rgba(109,40,217,0.35)]'
                          : 'bg-[#100C24] border-indigo-300/[0.16] text-indigo-200/85 hover:border-indigo-300/40 hover:text-white'
                      }`}
                    >
                      x{m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clear Total Stake Calculation */}
              <div className="rounded-xl bg-[#100C24]/95 border border-indigo-300/[0.14] px-3.5 py-2.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-indigo-200/75">
                    Total Stake ({baseStake} × x{stakeMult})
                  </span>
                  <span className="font-mono text-sm font-bold text-white">
                    {totalStake.toFixed(2)} CR
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-indigo-200/75">
                    Est. Payout ({selectedMultiplier.toFixed(2)}x)
                  </span>
                  <span className="font-mono font-semibold text-emerald-400">
                    {potentialReturn.toFixed(2)} CR
                  </span>
                </div>
              </div>

              {feedback && feedback.type === 'err' && (
                <div className="px-3 py-2 rounded-xl text-xs border bg-rose-500/15 border-rose-400/35 text-rose-200 flex items-center gap-2">
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Cancel / Confirm Actions */}
              <div className="grid grid-cols-3 gap-2.5 pt-0.5">
                <button
                  type="button"
                  onClick={closeFloatingSlip}
                  className="h-11 rounded-xl bg-[#100C24] hover:bg-[#241D48] border border-indigo-300/[0.18] text-xs font-semibold text-indigo-200 hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting || Boolean(currentRound.locked) || totalStake < 1}
                  onClick={handlePlacePrediction}
                  className="col-span-2 h-11 px-4 rounded-xl bg-gradient-to-b from-emerald-400 to-teal-600 hover:from-emerald-300 hover:to-teal-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_10px_22px_rgba(16,185,129,0.28)] transition-all cursor-pointer disabled:cursor-not-allowed disabled:shadow-none"
                >
                  {submitting
                    ? 'Placing Bet...'
                    : `Confirm · ${totalStake.toFixed(2)} CR`}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
