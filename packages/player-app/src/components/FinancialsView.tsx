import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Gift,
  QrCode,
  RefreshCw,
  Ticket,
  Users,
  XCircle,
} from 'lucide-react';
import {
  BetRecord,
  DEFAULT_TURNOVER_MULTIPLIER,
  DEPOSIT_MAX_AMOUNT,
  DEPOSIT_MIN_AMOUNT,
  DEPOSIT_PRESETS,
  DepositRequest,
  PAYOUT_RULES,
  REFERRAL_HIGH_TIER_DEPOSIT,
  REFERRAL_MAX_CUMULATIVE_EARNINGS,
  REFERRAL_MIN_QUALIFYING_DEPOSIT,
  REFERRAL_REWARD_BASE,
  REFERRAL_REWARD_TIER2,
  ReferralRecord,
  SettledRound,
  UPI_ROTATION_IDS,
  UserPublic,
  WalletTransaction,
  WithdrawalEligibility,
  WithdrawalRequest,
  getActiveUpiRotation,
  getWinningSize,
} from '../types/game';
import { apiUrl } from '../lib/api';

type FinancialsSubTab = 'deposit' | 'withdraw' | 'payouts' | 'referrals' | 'redeem';

interface FinancialsViewProps {
  user: UserPublic;
  token: string;
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  transactions: WalletTransaction[];
  userBets?: BetRecord[];
  recentSettled?: SettledRound[];
  referrals?: ReferralRecord[];
  activeSubTab?: FinancialsSubTab;
  onSubTabChange?: (tab: FinancialsSubTab) => void;
  onDepositUpdated: (deposit: DepositRequest) => void;
  onWithdrawalCreated: (
    withdrawal: WithdrawalRequest,
    updatedUser: UserPublic,
    tx: WalletTransaction,
  ) => void;
  onRedeemClaimed?: (updatedUser: UserPublic, tx: WalletTransaction) => void;
}

function formatRotationTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function isSafeUpiUri(uri: string): boolean {
  return typeof uri === 'string' && uri.startsWith('upi://pay?');
}

export const FinancialsView: React.FC<FinancialsViewProps> = ({
  user,
  token,
  deposits,
  withdrawals,
  transactions,
  userBets = [],
  recentSettled = [],
  referrals = [],
  activeSubTab,
  onSubTabChange,
  onDepositUpdated,
  onWithdrawalCreated,
  onRedeemClaimed,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<FinancialsSubTab>('deposit');
  const subTab = activeSubTab ?? internalSubTab;
  const setSubTab = (tab: FinancialsSubTab) => {
    setInternalSubTab(tab);
    onSubTabChange?.(tab);
  };

  const [ledgerTab, setLedgerTab] = useState<'wallet' | 'deposits' | 'withdrawals' | 'bets'>('wallet');

  // Synchronized 2-minute UPI rotation state
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [rotation, setRotation] = useState(() => getActiveUpiRotation(Date.now()));

  // Deposit flow state
  const [depositAmount, setDepositAmount] = useState<string>('500');
  const [depositSubmitting, setDepositSubmitting] = useState(false);
  const [depositFeedback, setDepositFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [activeDeposit, setActiveDeposit] = useState<DepositRequest | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'upi' | 'ref' | 'refLink' | 'refCode' | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [utrSubmitting, setUtrSubmitting] = useState(false);

  // Withdraw flow state
  const [amount, setAmount] = useState<string>('100');
  const [method, setMethod] = useState<WithdrawalRequest['method']>('UPI');
  const [destination, setDestination] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [withdrawalNotice, setWithdrawalNotice] = useState<{
    id: string;
    status: 'APPROVED' | 'REJECTED';
    text: string;
  } | null>(null);
  const [highlightedWithdrawalIds, setHighlightedWithdrawalIds] = useState<string[]>([]);
  const prevWithdrawalStatusRef = useRef<Map<string, WithdrawalRequest['status']> | null>(null);

  useEffect(() => {
    const prevMap = prevWithdrawalStatusRef.current;
    const nextMap = new Map<string, WithdrawalRequest['status']>();
    for (const w of withdrawals) {
      nextMap.set(w.id, w.status);
    }

    if (prevMap === null) {
      prevWithdrawalStatusRef.current = nextMap;
      return;
    }

    const transitioned: WithdrawalRequest[] = [];
    for (const w of withdrawals) {
      const previous = prevMap.get(w.id);
      if (previous === 'PENDING' && (w.status === 'APPROVED' || w.status === 'REJECTED')) {
        transitioned.push(w);
      }
    }
    prevWithdrawalStatusRef.current = nextMap;

    if (transitioned.length > 0) {
      const latest = transitioned[0];
      setWithdrawalNotice({
        id: latest.id,
        status: latest.status as 'APPROVED' | 'REJECTED',
        text:
          latest.status === 'APPROVED'
            ? `Withdrawal of ${latest.amount.toFixed(2)} CR (${latest.method}) was approved.`
            : `Withdrawal of ${latest.amount.toFixed(2)} CR (${latest.method}) was rejected and refunded to your wallet.`,
      });
      const ids = transitioned.map((item) => item.id);
      setHighlightedWithdrawalIds((prev) => Array.from(new Set([...prev, ...ids])));
      const timer = window.setTimeout(() => {
        setHighlightedWithdrawalIds((prev) => prev.filter((id) => !ids.includes(id)));
      }, 4500);
      return () => window.clearTimeout(timer);
    }
  }, [withdrawals]);

  // Redeem code state
  const [redeemInput, setRedeemInput] = useState('');
  const [redeemSubmitting, setRedeemSubmitting] = useState(false);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    fetch(apiUrl('/api/upi/active'))
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.serverTime === 'number') {
          setClockOffsetMs(data.serverTime - Date.now());
        }
        if (data.rotation) {
          setRotation(data.rotation);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setRotation(getActiveUpiRotation(Date.now() + clockOffsetMs));
    }, 1000);
    return () => window.clearInterval(id);
  }, [clockOffsetMs]);

  useEffect(() => {
    if (!activeDeposit) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(activeDeposit.upiIntentUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#0E0B1F', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDeposit]);

  async function handleCopy(text: string, key: 'upi' | 'ref' | 'refLink' | 'refCode') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard error
    }
  }

  async function handleGenerateDeposit(e: React.FormEvent) {
    e.preventDefault();
    setDepositFeedback(null);

    const numAmt = Number(depositAmount);
    if (!Number.isFinite(numAmt) || numAmt < DEPOSIT_MIN_AMOUNT) {
      setDepositFeedback({
        type: 'err',
        text: `Minimum deposit is ${DEPOSIT_MIN_AMOUNT} CR (₹${DEPOSIT_MIN_AMOUNT}).`,
      });
      return;
    }
    if (numAmt > DEPOSIT_MAX_AMOUNT) {
      setDepositFeedback({
        type: 'err',
        text: `Maximum deposit is ${DEPOSIT_MAX_AMOUNT.toLocaleString()} CR (₹${DEPOSIT_MAX_AMOUNT.toLocaleString()}).`,
      });
      return;
    }

    setDepositSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/deposits'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount: numAmt }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDepositFeedback({ type: 'err', text: data.error || 'Could not initiate deposit.' });
        return;
      }
      if (data.rotation) setRotation(data.rotation);
      setActiveDeposit(data.deposit);
      setUtrInput('');
      onDepositUpdated(data.deposit);
      setDepositFeedback({
        type: 'ok',
        text: `UPI payment generated for ₹${data.deposit.amount.toFixed(2)}. Pay to the active UPI ID and submit your UTR below.`,
      });
    } catch {
      setDepositFeedback({ type: 'err', text: 'Network error while generating UPI payment.' });
    } finally {
      setDepositSubmitting(false);
    }
  }

  async function handleSubmitUtr(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDeposit) return;
    setDepositFeedback(null);

    const clean = utrInput.trim();
    if (!/^[a-zA-Z0-9_-]{6,36}$/.test(clean)) {
      setDepositFeedback({
        type: 'err',
        text: 'Enter a valid 6–36 character UTR / UPI Transaction Reference ID.',
      });
      return;
    }

    setUtrSubmitting(true);
    try {
      const res = await fetch(apiUrl(`/api/deposits/${activeDeposit.id}/utr`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ utr: clean }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDepositFeedback({ type: 'err', text: data.error || 'Could not submit UTR.' });
        return;
      }
      setActiveDeposit(data.deposit);
      onDepositUpdated(data.deposit);
      setUtrInput('');
      setDepositFeedback({
        type: 'ok',
        text: `UTR ${data.deposit.utr} submitted. Credits will be added once verified by Admin.`,
      });
    } catch {
      setDepositFeedback({ type: 'err', text: 'Network error while submitting UTR.' });
    } finally {
      setUtrSubmitting(false);
    }
  }

  const eligibility: WithdrawalEligibility = React.useMemo(() => {
    if (user.withdrawalEligibility) {
      return user.withdrawalEligibility;
    }
    const approvedDeposits = deposits.filter((d) => d.status === 'APPROVED');
    const totalApprovedDeposits =
      Math.round(approvedDeposits.reduce((sum, d) => sum + d.amount, 0) * 100) / 100;
    const requiredTurnover =
      Math.round(totalApprovedDeposits * DEFAULT_TURNOVER_MULTIPLIER * 100) / 100;
    if (approvedDeposits.length === 0 || requiredTurnover <= 0) {
      return {
        turnoverMultiplier: DEFAULT_TURNOVER_MULTIPLIER,
        totalApprovedDeposits,
        requiredTurnover: 0,
        completedTurnover: user.totalWagered ?? 0,
        remainingTurnover: 0,
        eligible: true,
      };
    }
    const earliestAt = Math.min(...approvedDeposits.map((d) => d.processedAt ?? d.createdAt));
    const completedTurnover =
      Math.round(
        userBets
          .filter((b) => b.createdAt >= earliestAt)
          .reduce((sum, b) => sum + b.amount, 0) * 100,
      ) / 100;
    const remainingTurnover =
      Math.round(Math.max(0, requiredTurnover - completedTurnover) * 100) / 100;
    return {
      turnoverMultiplier: DEFAULT_TURNOVER_MULTIPLIER,
      totalApprovedDeposits,
      requiredTurnover,
      completedTurnover,
      remainingTurnover,
      eligible: remainingTurnover <= 0,
    };
  }, [user, deposits, userBets]);

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!eligibility.eligible) {
      setFeedback({
        type: 'err',
        text: `Mandatory wagering requirement not met. Bet ${eligibility.remainingTurnover.toFixed(
          2,
        )} CR more (${eligibility.completedTurnover.toFixed(
          2,
        )} / ${eligibility.requiredTurnover.toFixed(2)} CR at ${
          eligibility.turnoverMultiplier
        }x deposit turnover).`,
      });
      return;
    }
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt < 10) {
      setFeedback({ type: 'err', text: 'Minimum withdrawal amount is 10.00 CR.' });
      return;
    }
    if (numAmt > user.balance) {
      setFeedback({ type: 'err', text: 'Amount exceeds available wallet balance.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/withdrawals'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amount: numAmt,
          method,
          destination,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Unable to submit withdrawal.' });
        return;
      }
      onWithdrawalCreated(data.withdrawal, data.user, data.transaction);
      setDestination('');
      setFeedback({
        type: 'ok',
        text: `Withdrawal request for ${numAmt.toFixed(2)} CR submitted for admin review.`,
      });
    } catch {
      setFeedback({ type: 'err', text: 'Network error while submitting withdrawal.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClaimRedeemCode(e: React.FormEvent) {
    e.preventDefault();
    setRedeemFeedback(null);

    const normalized = redeemInput.trim().toUpperCase();
    if (!normalized) {
      setRedeemFeedback({ type: 'err', text: 'Please enter a redeem code.' });
      return;
    }
    if (!/^[A-Z0-9_-]{4,24}$/.test(normalized)) {
      setRedeemFeedback({
        type: 'err',
        text: 'Code must be 4–24 characters using letters, numbers, hyphens, or underscores.',
      });
      return;
    }

    setRedeemSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/redeem'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: normalized }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRedeemFeedback({ type: 'err', text: data.error || 'Could not claim redeem code.' });
        return;
      }
      setRedeemInput('');
      if (data.user && data.transaction) {
        onRedeemClaimed?.(data.user, data.transaction);
      }
      setRedeemFeedback({
        type: 'ok',
        text: `Code ${data.redeemCode.code} claimed! +${data.redeemCode.amount.toFixed(2)} CR added to your wallet.`,
      });
    } catch {
      setRedeemFeedback({ type: 'err', text: 'Network error while claiming redeem code.' });
    } finally {
      setRedeemSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Sub-navigation for Financials */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Financials sections"
          className="flex items-center gap-1.5 p-1.5 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl shadow-[0_12px_28px_rgba(6,4,18,0.38)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'deposit'}
            onClick={() => setSubTab('deposit')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
              subTab === 'deposit'
                ? 'bg-gradient-to-r from-emerald-400 to-teal-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_6px_16px_rgba(16,185,129,0.28)]'
                : 'text-indigo-200/75 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            Deposit (UPI)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'withdraw'}
            onClick={() => setSubTab('withdraw')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
              subTab === 'withdraw'
                ? 'bg-gradient-to-r from-orange-500 to-rose-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_6px_16px_rgba(244,63,94,0.28)]'
                : 'text-indigo-200/75 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            Withdraw
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'payouts'}
            onClick={() => setSubTab('payouts')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
              subTab === 'payouts'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_16px_rgba(109,40,217,0.35)]'
                : 'text-indigo-200/75 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            Payout Rules
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'referrals'}
            onClick={() => setSubTab('referrals')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              subTab === 'referrals'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_16px_rgba(109,40,217,0.35)]'
                : 'text-indigo-200/75 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            <span>Refer &amp; Earn</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'redeem'}
            onClick={() => setSubTab('redeem')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              subTab === 'redeem'
                ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_16px_rgba(245,158,11,0.28)]'
                : 'text-indigo-200/75 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Ticket className="w-3.5 h-3.5" />
            <span>Redeem Code</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-right">
          <div>
            <span className="text-xs text-indigo-200/75">Spent Tokens · </span>
            <span className="font-mono text-sm font-semibold text-amber-300">
              {(user.totalSpent ?? 0).toFixed(2)} CR
            </span>
          </div>
          <div>
            <span className="text-xs text-indigo-200/75">Available Balance · </span>
            <span className="font-mono text-base font-bold text-emerald-400">
              {user.balance.toFixed(2)} CR
            </span>
          </div>
        </div>
      </div>

      {/* TAB 1: UPI DEPOSIT SYSTEM */}
      {subTab === 'deposit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left: Amount Entry & 2-Min Active UPI Window */}
          <section className="lg:col-span-6 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-6 space-y-6 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-indigo-300/[0.12]">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Deposit via UPI
                </h2>
                <p className="text-xs text-indigo-200/70 mt-0.5">
                  Limits: ₹100 (100 CR) – ₹50,000 (50,000 CR)
                </p>
              </div>
              <div className="text-right">
                <div className="flex items-center justify-end gap-1.5 text-xs text-indigo-200/75">
                  <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                  <span>2-Min Rotation</span>
                </div>
                <div className="font-mono text-sm font-semibold text-amber-300 mt-0.5">
                  Rotates in {formatRotationTimer(rotation.remainingSec)}
                </div>
              </div>
            </div>

            {/* Active 2-Minute UPI ID Box */}
            <div className="rounded-xl bg-[#100C24] border border-indigo-300/[0.14] p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-indigo-200/75">
                <span>
                  Active UPI ID (Slot #{rotation.slotId.slice(-4)} · Channel {rotation.activeIndex + 1}/
                  {UPI_ROTATION_IDS.length})
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(rotation.activeUpiId, 'upi')}
                  className="text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'upi' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'upi' ? 'Copied' : 'Copy ID'}</span>
                </button>
              </div>
              <div className="font-mono text-sm sm:text-base font-bold text-white break-all">
                {rotation.activeUpiId}
              </div>
            </div>

            {depositFeedback && (
              <div
                role="alert"
                className={`px-3.5 py-2.5 rounded-xl text-xs border flex items-center gap-2 ${
                  depositFeedback.type === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                }`}
              >
                {depositFeedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{depositFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleGenerateDeposit} className="space-y-4">
              <div>
                <label
                  htmlFor="dep-amount"
                  className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                >
                  Deposit Amount (₹100 – ₹50,000)
                </label>
                <input
                  id="dep-amount"
                  type="number"
                  step="1"
                  required
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] font-mono text-sm text-white focus:outline-none focus:border-violet-400"
                />
              </div>

              <div className="grid grid-cols-5 gap-2">
                {DEPOSIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setDepositAmount(String(preset));
                      setDepositFeedback(null);
                    }}
                    className={`h-9 rounded-xl font-mono text-xs font-semibold border transition-all cursor-pointer ${
                      Number(depositAmount) === preset
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.22)]'
                        : 'bg-[#100C24] border-indigo-300/[0.14] text-indigo-200/80 hover:border-indigo-300/35 hover:text-white'
                    }`}
                  >
                    ₹{preset.toLocaleString()}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={depositSubmitting}
                className="w-full h-11 px-5 rounded-xl bg-gradient-to-b from-emerald-400 to-teal-600 hover:from-emerald-300 hover:to-teal-500 disabled:opacity-50 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_10px_22px_rgba(16,185,129,0.28)] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>
                  {depositSubmitting ? 'Generating UPI Payment...' : 'Deposit & Generate UPI QR'}
                </span>
              </button>
            </form>
          </section>

          {/* Right: Generated QR, UPI Intent Link & UTR Verification */}
          <section className="lg:col-span-6 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-6 space-y-5 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
            {!activeDeposit ? (
              <div className="py-12 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#100C24] border border-indigo-300/[0.14] mx-auto flex items-center justify-center text-indigo-300">
                  <QrCode className="w-6 h-6" />
                </div>
                <h3 className="font-display text-base font-semibold text-white">
                  Ready for UPI Payment
                </h3>
                <p className="text-xs text-indigo-200/70 max-w-sm mx-auto leading-relaxed">
                  Enter an amount between ₹100 and ₹50,000 and click Deposit to generate your UPI payment link, QR code, and reference token.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between pb-4 border-b border-indigo-300/[0.12]">
                  <div>
                    <div className="text-xs text-indigo-200/75">
                      Reference · <span className="font-mono text-white">{activeDeposit.referenceToken}</span>
                    </div>
                    <div className="font-mono text-2xl font-bold text-white mt-0.5">
                      ₹{activeDeposit.amount.toFixed(2)}
                    </div>
                  </div>
                  <div className="text-right text-xs">
                    <div className="text-indigo-200/70">Status</div>
                    <div
                      className={`font-semibold mt-0.5 ${
                        activeDeposit.status === 'APPROVED'
                          ? 'text-emerald-400'
                          : activeDeposit.status === 'REJECTED'
                            ? 'text-rose-400'
                            : activeDeposit.status === 'PENDING_VERIFICATION'
                              ? 'text-amber-300'
                              : 'text-sky-300'
                      }`}
                    >
                      {activeDeposit.status === 'AWAITING_UTR'
                        ? 'Awaiting UTR'
                        : activeDeposit.status === 'PENDING_VERIFICATION'
                          ? 'Pending Admin Verification'
                          : activeDeposit.status === 'APPROVED'
                            ? 'Approved & Credited'
                            : 'Rejected'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  <div className="sm:col-span-5 flex justify-center">
                    {qrDataUrl ? (
                      <div className="p-2.5 bg-white rounded-2xl shadow-[0_10px_25px_rgba(0,0,0,0.35)]">
                        <img
                          src={qrDataUrl}
                          alt={`UPI QR for ${activeDeposit.upiId}`}
                          className="w-40 h-40 block"
                        />
                      </div>
                    ) : (
                      <div className="w-44 h-44 rounded-2xl bg-[#100C24] border border-indigo-300/[0.14] flex items-center justify-center text-xs text-indigo-200/60">
                        Generating QR...
                      </div>
                    )}
                  </div>

                  <div className="sm:col-span-7 space-y-3">
                    <div>
                      <div className="text-xs text-indigo-200/75">Pay To UPI ID (Locked for Slot)</div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="font-mono text-xs sm:text-sm font-semibold text-white break-all">
                          {activeDeposit.upiId}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(activeDeposit.upiId, 'upi')}
                          className="px-2.5 py-1 rounded-lg bg-[#100C24] border border-indigo-300/[0.16] text-xs text-indigo-100 hover:text-white shrink-0 cursor-pointer"
                        >
                          {copiedKey === 'upi' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-indigo-200/75">Period / Ref Token</div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="font-mono text-xs text-indigo-100">
                          {activeDeposit.referenceToken}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(activeDeposit.referenceToken, 'ref')}
                          className="px-2.5 py-1 rounded-lg bg-[#100C24] border border-indigo-300/[0.16] text-xs text-indigo-100 hover:text-white shrink-0 cursor-pointer"
                        >
                          {copiedKey === 'ref' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    {isSafeUpiUri(activeDeposit.upiIntentUrl) && (
                      <a
                        href={activeDeposit.upiIntentUrl}
                        className="w-full h-10 px-4 rounded-xl bg-gradient-to-b from-sky-400 to-indigo-600 hover:from-sky-300 hover:to-indigo-500 text-white text-xs font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                      >
                        <span>Open UPI App to Pay</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* UTR Submission Form */}
                {activeDeposit.status === 'AWAITING_UTR' && (
                  <form
                    onSubmit={handleSubmitUtr}
                    className="pt-4 border-t border-indigo-300/[0.12] space-y-3"
                  >
                    <label
                      htmlFor="utr-input"
                      className="block text-xs font-medium text-indigo-100/85"
                    >
                      Already paid? Submit 12-Digit UTR / Transaction Reference ID
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="utr-input"
                        type="text"
                        required
                        minLength={6}
                        maxLength={36}
                        value={utrInput}
                        onChange={(e) => setUtrInput(e.target.value)}
                        placeholder="e.g. 434812904512"
                        className="flex-1 h-10 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] font-mono text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400"
                      />
                      <button
                        type="submit"
                        disabled={utrSubmitting}
                        className="h-10 px-4 rounded-xl bg-gradient-to-b from-emerald-400 to-teal-600 hover:from-emerald-300 hover:to-teal-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                      >
                        {utrSubmitting ? 'Submitting...' : 'Submit UTR'}
                      </button>
                    </div>
                  </form>
                )}

                {activeDeposit.status === 'PENDING_VERIFICATION' && (
                  <div className="pt-4 border-t border-indigo-300/[0.12] flex items-center gap-2 text-xs text-amber-300">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>
                      UTR <span className="font-mono font-semibold">{activeDeposit.utr}</span> is queued for Admin verification.
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: WITHDRAW */}
      {subTab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          <section className="lg:col-span-6 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-6 space-y-5 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
            <div className="flex items-center justify-between pb-4 border-b border-indigo-300/[0.12]">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Request Withdrawal
                </h2>
                <p className="text-xs text-indigo-200/70 mt-0.5">
                  Funds are held immediately and processed by Admin.
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs text-indigo-200/70 block">Available</span>
                <span className="font-mono text-base font-bold text-emerald-400">
                  {user.balance.toFixed(2)} CR
                </span>
              </div>
            </div>

            {(() => {
              const pct =
                eligibility.requiredTurnover > 0
                  ? Math.min(
                      100,
                      Math.round(
                        (eligibility.completedTurnover / eligibility.requiredTurnover) * 100,
                      ),
                    )
                  : 100;
              return (
                <div className="rounded-xl bg-[#100C24] border border-indigo-300/[0.14] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Wagering Requirement ({eligibility.turnoverMultiplier}x Deposit Turnover)
                      </div>
                      <div className="text-[11px] text-indigo-200/70 mt-0.5">
                        Approved Deposits: ₹{eligibility.totalApprovedDeposits.toFixed(2)} CR
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                        eligibility.eligible
                          ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                          : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                      }`}
                    >
                      {eligibility.eligible ? 'Turnover Met' : `${pct}% Complete`}
                    </span>
                  </div>

                  {eligibility.requiredTurnover > 0 ? (
                    <>
                      <div className="w-full h-2 rounded-full bg-[#1A1536] border border-indigo-300/[0.12] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            eligibility.eligible
                              ? 'bg-gradient-to-r from-emerald-400 to-teal-500'
                              : 'bg-gradient-to-r from-amber-400 to-orange-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <div className="text-indigo-200/60">Required</div>
                          <div className="font-mono font-semibold text-white">
                            {eligibility.requiredTurnover.toFixed(2)} CR
                          </div>
                        </div>
                        <div>
                          <div className="text-indigo-200/60">Wagered</div>
                          <div className="font-mono font-semibold text-emerald-400">
                            {eligibility.completedTurnover.toFixed(2)} CR
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-indigo-200/60">Remaining</div>
                          <div
                            className={`font-mono font-semibold ${
                              eligibility.remainingTurnover > 0
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }`}
                          >
                            {eligibility.remainingTurnover.toFixed(2)} CR
                          </div>
                        </div>
                      </div>
                      {!eligibility.eligible && (
                        <p className="text-[11px] text-amber-200/90 leading-relaxed pt-1 border-t border-indigo-300/[0.1]">
                          Withdrawals unlock once your bet history reaches{' '}
                          <span className="font-mono font-semibold text-white">
                            {eligibility.requiredTurnover.toFixed(2)} CR
                          </span>{' '}
                          after deposits. Place{' '}
                          <span className="font-mono font-semibold text-amber-300">
                            {eligibility.remainingTurnover.toFixed(2)} CR
                          </span>{' '}
                          more in predictions to withdraw.
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-[11px] text-indigo-200/70">
                      No deposit turnover pending. Withdrawals are unlocked for eligible balances.
                    </p>
                  )}
                </div>
              );
            })()}

            {feedback && (
              <div
                className={`px-3.5 py-2.5 rounded-xl text-xs border flex items-center gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <form onSubmit={handleWithdraw} className="space-y-4">
              <div>
                <label
                  htmlFor="wd-amount"
                  className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                >
                  Withdrawal Amount (Min 10 CR)
                </label>
                <input
                  id="wd-amount"
                  type="number"
                  min={10}
                  step={0.01}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] font-mono text-sm text-white focus:outline-none focus:border-violet-400"
                />
              </div>

              <div>
                <label
                  htmlFor="wd-method"
                  className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                >
                  Payout Method
                </label>
                <select
                  id="wd-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as WithdrawalRequest['method'])}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] text-sm text-white focus:outline-none focus:border-violet-400"
                >
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="USDT (TRC20)">USDT (TRC20)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="wd-dest"
                  className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                >
                  Destination Account / Handle
                </label>
                <input
                  id="wd-dest"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder={
                    method === 'UPI'
                      ? 'name@upi'
                      : method === 'Bank Transfer'
                        ? 'Account No. & IFSC'
                        : 'TRC20 wallet address'
                  }
                  className="w-full h-11 px-3.5 rounded-xl bg-[#100C24] border border-indigo-300/[0.16] text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !eligibility.eligible}
                className="w-full h-11 px-5 rounded-xl bg-gradient-to-b from-orange-500 to-rose-600 hover:from-orange-400 hover:to-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_10px_22px_rgba(244,63,94,0.28)] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Submitting...'
                    : !eligibility.eligible
                      ? `Complete Turnover (${eligibility.remainingTurnover.toFixed(2)} CR left)`
                      : 'Submit Withdrawal Request'}
                </span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-6 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
            <div className="px-6 py-4 border-b border-indigo-300/[0.12] flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-white">
                Withdrawal Requests
              </h3>
              {withdrawals.some((w) => w.status === 'PENDING') && (
                <span className="text-[11px] font-medium text-amber-300">
                  {withdrawals.filter((w) => w.status === 'PENDING').length} Pending
                </span>
              )}
            </div>
            {withdrawalNotice && (
              <div
                role="status"
                className={`mx-6 mt-4 px-3.5 py-2.5 rounded-xl text-xs border flex items-center justify-between gap-2 ${
                  withdrawalNotice.status === 'APPROVED'
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {withdrawalNotice.status === 'APPROVED' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{withdrawalNotice.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setWithdrawalNotice(null)}
                  className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}
            {withdrawals.length === 0 ? (
              <div className="px-6 py-8 text-xs text-indigo-200/70">
                No withdrawal requests submitted yet.
              </div>
            ) : (
              <div className="divide-y divide-indigo-300/[0.1]">
                {withdrawals.map((w) => {
                  const isHighlighted = highlightedWithdrawalIds.includes(w.id);
                  return (
                    <div
                      key={w.id}
                      className={`px-6 py-3.5 flex items-center justify-between gap-4 transition-colors duration-500 ${
                        isHighlighted
                          ? w.status === 'APPROVED'
                            ? 'bg-emerald-500/[0.12]'
                            : 'bg-rose-500/[0.12]'
                          : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">
                          {w.method} · {w.destination}
                        </div>
                        <div className="text-xs text-indigo-200/65 mt-0.5">
                          {new Date(w.createdAt).toLocaleString()}
                          {w.processedAt ? ` · Processed ${new Date(w.processedAt).toLocaleTimeString()}` : ''}
                          {w.adminNote ? ` · ${w.adminNote}` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-semibold text-white">
                          {w.amount.toFixed(2)} CR
                        </div>
                        <div
                          className={`text-xs font-semibold ${
                            w.status === 'APPROVED'
                              ? 'text-emerald-400'
                              : w.status === 'REJECTED'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {w.status === 'APPROVED'
                            ? 'Approved'
                            : w.status === 'REJECTED'
                              ? 'Rejected'
                              : 'Pending'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: PAYOUT RULES */}
      {subTab === 'payouts' && (
        <section className="bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
          <div className="px-6 py-5 border-b border-indigo-300/[0.12]">
            <h2 className="font-display text-lg font-semibold text-white">
              Payout Structure
            </h2>
            <p className="text-xs text-indigo-200/70 mt-1">
              Transparent return multipliers across colors, split outcomes (0 and 5), and exact numbers.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-indigo-300/[0.12] text-xs font-medium text-indigo-200/70">
                  <th className="py-3.5 px-6">Selection</th>
                  <th className="py-3.5 px-4">Winning Condition</th>
                  <th className="py-3.5 px-4 text-right">Multiplier</th>
                  <th className="py-3.5 px-6 text-right">100 CR Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-indigo-300/[0.08] text-sm">
                {PAYOUT_RULES.map((row) => (
                  <tr key={row.selection} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-3.5 px-6 font-medium text-white">{row.selection}</td>
                    <td className="py-3.5 px-4 text-xs text-indigo-200/75">{row.condition}</td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-emerald-400">
                      {row.multiplier}
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono text-indigo-100">
                      {row.exampleReturn.toFixed(2)} CR
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: REFER & EARN */}
      {subTab === 'referrals' && (() => {
        const referralLink = `${window.location.origin}/?ref=${user.referralCode}`;
        const earned = user.referralEarnings ?? 0;
        const pct = Math.min(100, Math.round((earned / REFERRAL_MAX_CUMULATIVE_EARNINGS) * 100));
        const qualifiedCount = referrals.filter((r) => r.firstDepositAmount !== undefined).length;
        const capReached = earned >= REFERRAL_MAX_CUMULATIVE_EARNINGS;

        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              {/* Unique Referral Link & Code Card */}
              <section className="lg:col-span-6 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-6 space-y-5 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-indigo-300/[0.12]">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      Your Referral Link
                    </h2>
                    <p className="text-xs text-indigo-200/70 mt-0.5">
                      Invite friends and earn rewards on their first qualifying deposit.
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center text-violet-300 shrink-0">
                    <Gift className="w-5 h-5" />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl bg-[#100C24] border border-indigo-300/[0.14] p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-indigo-200/75">
                      <span>Unique Invite URL</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(referralLink, 'refLink')}
                        className="text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === 'refLink' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === 'refLink' ? 'Copied Link' : 'Copy Link'}</span>
                      </button>
                    </div>
                    <div className="font-mono text-xs sm:text-sm text-white break-all select-all">
                      {referralLink}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#100C24] border border-indigo-300/[0.14] p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-indigo-200/75">Referral Code</div>
                      <div className="font-mono text-lg font-bold text-violet-300 mt-0.5">
                        {user.referralCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(user.referralCode, 'refCode')}
                      className="h-9 px-3.5 rounded-xl bg-[#251E4A] hover:bg-[#312861] border border-indigo-300/[0.18] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedKey === 'refCode' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-indigo-200" />
                      )}
                      <span>{copiedKey === 'refCode' ? 'Copied' : 'Copy Code'}</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#100C24]/70 border border-indigo-300/[0.1] p-4 space-y-2 text-xs text-indigo-200/80 leading-relaxed">
                  <div className="font-semibold text-white">Qualification Rules</div>
                  <ul className="space-y-1 list-disc list-inside text-indigo-200/75">
                    <li>
                      First approved deposit of{' '}
                      <span className="font-mono text-white">
                        ₹{REFERRAL_MIN_QUALIFYING_DEPOSIT}–₹{REFERRAL_HIGH_TIER_DEPOSIT - 1}
                      </span>{' '}
                      credits <span className="font-mono text-emerald-400">+₹{REFERRAL_REWARD_BASE} CR</span>.
                    </li>
                    <li>
                      First approved deposit of{' '}
                      <span className="font-mono text-white">₹{REFERRAL_HIGH_TIER_DEPOSIT}+</span>{' '}
                      credits <span className="font-mono text-emerald-400">+₹{REFERRAL_REWARD_TIER2} CR</span>.
                    </li>
                    <li>
                      Registrations or logins without a qualifying deposit earn{' '}
                      <span className="text-white font-medium">₹0</span>.
                    </li>
                    <li>
                      Cumulative limit:{' '}
                      <span className="font-mono text-amber-300">
                        ₹{REFERRAL_MAX_CUMULATIVE_EARNINGS.toLocaleString()} CR
                      </span>{' '}
                      maximum per user.
                    </li>
                  </ul>
                </div>
              </section>

              {/* Earnings Progress & KPI Summary Card */}
              <section className="lg:col-span-6 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-6 space-y-5 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-indigo-300/[0.12]">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      Referral Earnings
                    </h2>
                    <p className="text-xs text-indigo-200/70 mt-0.5">
                      Cumulative bonus cap: ₹{REFERRAL_MAX_CUMULATIVE_EARNINGS.toLocaleString()} CR
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                      capReached
                        ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                        : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                    }`}
                  >
                    {capReached ? 'Cap Reached' : 'Active'}
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-3xl font-bold text-emerald-400">
                      ₹{earned.toFixed(2)}
                    </span>
                    <span className="font-mono text-xs text-indigo-200/75">
                      of ₹{REFERRAL_MAX_CUMULATIVE_EARNINGS.toLocaleString()}.00 limit ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-[#100C24] border border-indigo-300/[0.12] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-400 to-violet-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-xs text-indigo-200/65">
                    Remaining referral allowance:{' '}
                    <span className="font-mono text-white">
                      ₹{Math.max(0, REFERRAL_MAX_CUMULATIVE_EARNINGS - earned).toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="rounded-xl bg-[#100C24] border border-indigo-300/[0.12] p-4">
                    <div className="flex items-center gap-2 text-xs text-indigo-200/75">
                      <Users className="w-3.5 h-3.5 text-violet-300" />
                      <span>Registered Sign-Ups</span>
                    </div>
                    <div className="font-mono text-2xl font-bold text-white mt-1">
                      {referrals.length}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#100C24] border border-indigo-300/[0.12] p-4">
                    <div className="flex items-center gap-2 text-xs text-indigo-200/75">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Qualified Deposits</span>
                    </div>
                    <div className="font-mono text-2xl font-bold text-emerald-400 mt-1">
                      {qualifiedCount}
                    </div>
                  </div>
                </div>
              </section>
            </div>

            {/* Referred Users Tracking Table */}
            <section className="bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
              <div className="px-6 py-4 border-b border-indigo-300/[0.12] flex flex-wrap items-center justify-between gap-4">
                <h3 className="font-display text-base font-semibold text-white">
                  Referred Users ({referrals.length})
                </h3>
                <span className="text-xs text-indigo-200/65">
                  Rewards credit automatically once a friend&apos;s first deposit is approved
                </span>
              </div>
              {referrals.length === 0 ? (
                <div className="px-6 py-10 text-center text-xs text-indigo-200/70">
                  No referred registrations yet. Share your unique invite link above to get started.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-indigo-300/[0.12] text-xs font-medium text-indigo-200/70">
                        <th className="py-3.5 px-6">Referred User</th>
                        <th className="py-3.5 px-4">Registered</th>
                        <th className="py-3.5 px-4 text-right">First Deposit</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-6 text-right">Reward</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-indigo-300/[0.08] text-xs">
                      {referrals.map((r) => (
                        <tr key={r.id} className="hover:bg-white/[0.03] transition-colors">
                          <td className="py-3.5 px-6 font-medium text-white">
                            {r.referredUsername}
                          </td>
                          <td className="py-3.5 px-4 text-indigo-200/70 font-mono">
                            {new Date(r.registeredAt).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-indigo-100">
                            {r.firstDepositAmount !== undefined
                              ? `₹${r.firstDepositAmount.toFixed(2)}`
                              : 'No deposit yet'}
                          </td>
                          <td className="py-3.5 px-4 font-semibold">
                            {r.status === 'QUALIFIED_REWARDED' ? (
                              <span className="text-emerald-400">Rewarded</span>
                            ) : r.status === 'CAP_REACHED' ? (
                              <span className="text-amber-300">Cap Reached</span>
                            ) : (
                              <span className="text-indigo-200/70">Registered · Pending Deposit</span>
                            )}
                          </td>
                          <td className="py-3.5 px-6 text-right font-mono font-semibold">
                            {r.rewardAmount > 0 ? (
                              <span className="text-emerald-400">+₹{r.rewardAmount.toFixed(2)} CR</span>
                            ) : (
                              <span className="text-indigo-300/55">₹0.00</span>
                            )}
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
      })()}

      {/* TAB 5: REDEEM CODE */}
      {subTab === 'redeem' && (() => {
        const redeemedTxs = transactions.filter((t) => t.type === 'REDEEM_CODE');
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <section className="lg:col-span-6 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl p-6 space-y-5 shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-indigo-300/[0.12]">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    Claim Redeem Code
                  </h2>
                  <p className="text-xs text-indigo-200/70 mt-0.5">
                    Enter an official gift or promo code to instantly credit your wallet.
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                  <Ticket className="w-5 h-5" />
                </div>
              </div>

              {redeemFeedback && (
                <div
                  role="alert"
                  className={`px-3.5 py-2.5 rounded-xl text-xs border flex items-center gap-2 ${
                    redeemFeedback.type === 'ok'
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                  }`}
                >
                  {redeemFeedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{redeemFeedback.text}</span>
                </div>
              )}

              <form onSubmit={handleClaimRedeemCode} className="space-y-4">
                <div>
                  <label
                    htmlFor="redeem-code-input"
                    className="block text-xs font-medium text-indigo-100/85 mb-1.5"
                  >
                    Redeem Code
                  </label>
                  <input
                    id="redeem-code-input"
                    type="text"
                    required
                    maxLength={24}
                    value={redeemInput}
                    onChange={(e) => {
                      setRedeemInput(e.target.value.toUpperCase());
                      if (redeemFeedback) setRedeemFeedback(null);
                    }}
                    placeholder="e.g. WZ-A1B2C3D4"
                    className="w-full h-12 px-4 rounded-xl bg-[#100C24] border border-indigo-300/[0.18] font-mono text-base font-semibold tracking-wider text-white uppercase placeholder:text-indigo-200/35 placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-amber-400"
                  />
                </div>

                <button
                  type="submit"
                  disabled={redeemSubmitting}
                  className="w-full h-11 px-5 rounded-xl bg-gradient-to-b from-amber-400 to-orange-600 hover:from-amber-300 hover:to-orange-500 disabled:opacity-50 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_10px_22px_rgba(245,158,11,0.28)] transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Ticket className="w-4 h-4" />
                  <span>{redeemSubmitting ? 'Validating...' : 'Claim'}</span>
                </button>
              </form>

              <div className="rounded-xl bg-[#100C24]/70 border border-indigo-300/[0.1] p-4 text-xs text-indigo-200/75 space-y-1">
                <div className="font-semibold text-white">Redemption Rules</div>
                <p>
                  Each code is verified against the server for validity, expiration time, and single-use status before crediting your wallet balance.
                </p>
              </div>
            </section>

            <section className="lg:col-span-6 bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
              <div className="px-6 py-4 border-b border-indigo-300/[0.12] flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-white">
                  Claimed Code Credits ({redeemedTxs.length})
                </h3>
                <span className="text-xs text-indigo-200/65">Instant wallet credits</span>
              </div>
              {redeemedTxs.length === 0 ? (
                <div className="px-6 py-10 text-center text-xs text-indigo-200/70">
                  You haven&apos;t claimed any redeem codes yet.
                </div>
              ) : (
                <div className="divide-y divide-indigo-300/[0.08]">
                  {redeemedTxs.slice(0, 20).map((t) => (
                    <div
                      key={t.id}
                      className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02]"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">
                          {t.description}
                        </div>
                        <div className="text-xs text-indigo-200/60 mt-0.5">
                          {new Date(t.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-semibold text-emerald-400">
                          +{t.amount.toFixed(2)} CR
                        </div>
                        <div className="font-mono text-[11px] text-indigo-200/60">
                          Bal: {t.balanceAfter.toFixed(2)} CR
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {/* Unified History & Ledger Tabs: Wallet History, Deposit History, Withdrawal History, Game/Bet History */}
      <section className="bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
        <div className="px-6 py-4 border-b border-indigo-300/[0.12] flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Account history and ledgers"
            className="flex flex-wrap items-center gap-1.5 p-1 bg-[#100C24] border border-indigo-300/[0.12] rounded-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={ledgerTab === 'wallet'}
              onClick={() => setLedgerTab('wallet')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                ledgerTab === 'wallet'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_4px_12px_rgba(109,40,217,0.35)]'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              Wallet History ({transactions.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ledgerTab === 'deposits'}
              onClick={() => setLedgerTab('deposits')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                ledgerTab === 'deposits'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_4px_12px_rgba(109,40,217,0.35)]'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              Deposit History ({deposits.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ledgerTab === 'withdrawals'}
              onClick={() => setLedgerTab('withdrawals')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                ledgerTab === 'withdrawals'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_4px_12px_rgba(109,40,217,0.35)]'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              Withdrawal History ({withdrawals.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ledgerTab === 'bets'}
              onClick={() => setLedgerTab('bets')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                ledgerTab === 'bets'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_4px_12px_rgba(109,40,217,0.35)]'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              Game/Bet History ({userBets.length})
            </button>
          </div>
          <span className="text-xs text-indigo-200/65">
            Live account activity &amp; ledger records
          </span>
        </div>

        {ledgerTab === 'wallet' && (
          transactions.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-indigo-200/70">
              No wallet transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-indigo-300/[0.12] text-xs font-medium text-indigo-200/70">
                    <th className="py-3.5 px-6">Description</th>
                    <th className="py-3.5 px-4 text-right">Before</th>
                    <th className="py-3.5 px-4 text-right">Amount</th>
                    <th className="py-3.5 px-6 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-indigo-300/[0.08] text-xs">
                  {transactions.slice(0, 50).map((t) => {
                    const beforeBal =
                      typeof t.balanceBefore === 'number'
                        ? t.balanceBefore
                        : t.balanceAfter - t.amount;
                    return (
                      <tr key={t.id} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-3.5 px-6 text-indigo-100">
                          <div>{t.description}</div>
                          <div className="text-indigo-200/55 mt-0.5">
                            {new Date(t.createdAt).toLocaleString()}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-indigo-200/75">
                          {beforeBal.toFixed(2)} CR
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono font-semibold ${
                            t.amount > 0
                              ? 'text-emerald-400'
                              : t.amount < 0
                                ? 'text-rose-400'
                                : 'text-indigo-200/70'
                          }`}
                        >
                          {t.amount > 0 ? `+${t.amount.toFixed(2)}` : t.amount.toFixed(2)} CR
                        </td>
                        <td className="py-3.5 px-6 text-right font-mono text-indigo-100">
                          {t.balanceAfter.toFixed(2)} CR
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {ledgerTab === 'deposits' && (
          deposits.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-indigo-200/70">
              No UPI deposits initiated yet.
            </div>
          ) : (
            <div className="divide-y divide-indigo-300/[0.08]">
              {deposits.map((d) => (
                <div
                  key={d.id}
                  className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono text-white truncate">
                      {d.referenceToken} · {d.upiId}
                    </div>
                    <div className="text-xs text-indigo-200/65 mt-0.5">
                      {d.utr ? `UTR: ${d.utr}` : 'UTR not submitted yet'} ·{' '}
                      {new Date(d.createdAt).toLocaleTimeString()}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="font-mono text-sm font-semibold text-white">
                      ₹{d.amount.toFixed(2)}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          d.status === 'APPROVED'
                            ? 'text-emerald-400'
                            : d.status === 'REJECTED'
                              ? 'text-rose-400'
                              : d.status === 'PENDING_VERIFICATION'
                                ? 'text-amber-300'
                                : 'text-sky-300'
                        }`}
                      >
                        {d.status === 'AWAITING_UTR'
                          ? 'Awaiting UTR'
                          : d.status === 'PENDING_VERIFICATION'
                            ? 'Pending Review'
                            : d.status === 'APPROVED'
                              ? 'Approved'
                              : 'Rejected'}
                      </span>
                      {d.status === 'AWAITING_UTR' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSubTab('deposit');
                            setActiveDeposit(d);
                          }}
                          className="text-xs text-emerald-400 hover:underline cursor-pointer"
                        >
                          Enter UTR
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {ledgerTab === 'withdrawals' && (
          withdrawals.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-indigo-200/70">
              No withdrawal requests submitted yet.
            </div>
          ) : (
            <div>
              {withdrawalNotice && (
                <div
                  role="status"
                  className={`mx-6 mt-4 px-3.5 py-2.5 rounded-xl text-xs border flex items-center justify-between gap-2 ${
                    withdrawalNotice.status === 'APPROVED'
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {withdrawalNotice.status === 'APPROVED' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{withdrawalNotice.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWithdrawalNotice(null)}
                    className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <div className="divide-y divide-indigo-300/[0.08]">
                {withdrawals.map((w) => {
                  const isHighlighted = highlightedWithdrawalIds.includes(w.id);
                  return (
                    <div
                      key={w.id}
                      className={`px-6 py-4 flex items-center justify-between gap-4 transition-colors duration-500 ${
                        isHighlighted
                          ? w.status === 'APPROVED'
                            ? 'bg-emerald-500/[0.12]'
                            : 'bg-rose-500/[0.12]'
                          : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">
                          {w.method} · {w.destination}
                        </div>
                        <div className="text-xs text-indigo-200/65 mt-0.5">
                          {new Date(w.createdAt).toLocaleString()}
                          {w.processedAt ? ` · Processed ${new Date(w.processedAt).toLocaleTimeString()}` : ''}
                          {w.adminNote ? ` · ${w.adminNote}` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-semibold text-white">
                          {w.amount.toFixed(2)} CR
                        </div>
                        <div
                          className={`text-xs font-semibold ${
                            w.status === 'APPROVED'
                              ? 'text-emerald-400'
                              : w.status === 'REJECTED'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {w.status === 'APPROVED'
                            ? 'Approved'
                            : w.status === 'REJECTED'
                              ? 'Rejected'
                              : 'Pending'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )
        )}

        {ledgerTab === 'bets' && (
          userBets.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-indigo-200/70">
              No predictions placed yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-indigo-300/[0.12] text-xs font-medium text-indigo-200/70">
                    <th className="py-3.5 px-6">Period</th>
                    <th className="py-3.5 px-4">Mode</th>
                    <th className="py-3.5 px-4">Selection</th>
                    <th className="py-3.5 px-4">Outcome</th>
                    <th className="py-3.5 px-4 text-right">Stake</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-6 text-right">Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-indigo-300/[0.08] text-xs">
                  {userBets.slice(0, 30).map((b) => {
                    const settledMatch = recentSettled.find(
                      (r) => r.periodId === b.periodId && r.mode === b.mode,
                    );
                    const outcomeColors = settledMatch
                      ? settledMatch.winningColors
                          .map((c) => c.charAt(0).toUpperCase() + c.slice(1))
                          .join(' + ')
                      : '';
                    const outcomeSize = settledMatch
                      ? (settledMatch.winningSize ?? getWinningSize(settledMatch.winningNumber)) === 'big'
                        ? 'Big'
                        : 'Small'
                      : null;
                    return (
                      <tr key={b.id} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-3.5 px-6 font-mono text-indigo-100">{b.periodId}</td>
                        <td className="py-3.5 px-4 text-indigo-200/70">{b.mode}</td>
                        <td className="py-3.5 px-4 font-medium text-white">
                          {b.betType === 'number'
                            ? `Number ${b.selection}`
                            : b.selection.charAt(0).toUpperCase() + b.selection.slice(1)}
                        </td>
                        <td className="py-3.5 px-4">
                          {settledMatch ? (
                            <span className="text-indigo-100">
                              <span className="font-mono font-semibold text-white">
                                #{settledMatch.winningNumber}
                              </span>{' '}
                              · {outcomeColors} ·{' '}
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
                        <td className="py-3.5 px-4 font-semibold">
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
          )
        )}
      </section>
    </div>
  );
};
