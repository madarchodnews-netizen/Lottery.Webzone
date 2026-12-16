import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Trophy, X, XCircle } from 'lucide-react';
import { RoundOutcomeNotice, getWinningSize } from '../types/game';

interface RoundResultPopupProps {
  notice: RoundOutcomeNotice | null;
  onClose: () => void;
}

export const RoundResultPopup: React.FC<RoundResultPopupProps> = ({ notice, onClose }) => {
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [notice, onClose]);

  const colorsText = notice
    ? notice.winningColors.map((c) => c.charAt(0).toUpperCase() + c.slice(1)).join(' + ')
    : '';
  const sizeLabel = notice
    ? (notice.winningSize ?? getWinningSize(notice.winningNumber)) === 'big'
      ? 'Big'
      : 'Small'
    : '';

  return (
    <div
      aria-live="polite"
      className="fixed top-20 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      <AnimatePresence mode="wait">
        {notice && (
          <motion.div
            key={notice.id}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            role="status"
            className={`pointer-events-auto rounded-2xl bg-[#1A1536]/95 backdrop-blur-md border p-5 shadow-[0_20px_48px_-12px_rgba(7,4,22,0.85)] ${
              notice.outcome === 'WON'
                ? 'border-emerald-400/50'
                : 'border-rose-400/40'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                    notice.outcome === 'WON'
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                  }`}
                >
                  {notice.outcome === 'WON' ? (
                    <Trophy className="w-5 h-5" />
                  ) : (
                    <XCircle className="w-5 h-5" />
                  )}
                </div>

                <div className="space-y-1">
                  <div className="font-display text-base font-bold text-white">
                    {notice.outcome === 'WON' ? 'You Won!' : 'Bet Lost'}
                  </div>

                  {notice.outcome === 'WON' ? (
                    <div className="font-mono text-2xl font-bold text-emerald-400">
                      +{notice.totalPayout.toFixed(2)} CR
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <div className="text-xs text-indigo-200/80">
                        Your prediction was lost this round.
                      </div>
                      <div className="font-mono text-sm font-semibold text-rose-400">
                        -{notice.totalStaked.toFixed(2)} CR staked
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close round result notification"
                className="p-1 text-indigo-200/60 hover:text-white rounded-md transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 pt-3 border-t border-indigo-300/[0.12] flex items-center justify-between text-xs text-indigo-200/70">
              <span className="font-mono">
                {notice.mode} · #{notice.periodId.slice(-4)}
              </span>
              <span>
                Outcome{' '}
                <span className="font-mono font-semibold text-white">
                  #{notice.winningNumber}
                </span>{' '}
                · {colorsText} ·{' '}
                <span
                  className={
                    sizeLabel === 'Big' ? 'font-semibold text-amber-300' : 'font-semibold text-cyan-300'
                  }
                >
                  {sizeLabel}
                </span>
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
