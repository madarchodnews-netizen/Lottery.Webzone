import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Cpu,
  Gift,
  Image as ImageIcon,
  Radio,
  RefreshCw,
  Ticket,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AdminExposureSnapshot,
  AdminLiveStats,
  GAME_MODES,
  GameMode,
  LoginBannerConfig,
  RedeemCodeStatus,
  RoundPublic,
  SettledRound,
  UserPublic,
  WithdrawalRequest,
  getActiveUpiRotation,
  getModeConfig,
  getWinningColors,
} from '../types/game';
import {
  AdminAuthStatus,
  AdminOverviewData,
  AdminSection,
  QuickOverrideCategory,
  getRedeemCodeStatus,
  toLocalDatetimeInputValue,
} from '../types/admin';
import { apiUrl } from '../lib/api';
import { AdminAuthGate } from './AdminAuthGate';
import { LiveUsersSection } from './LiveUsersSection';
import { RoundsOptimizerSection } from './RoundsOptimizerSection';
import { BalanceAdjustmentModal, UsersSection } from './UsersSection';
import { DepositsSection } from './DepositsSection';
import { WithdrawalsSection } from './WithdrawalsSection';
import { ReferralsSection } from './ReferralsSection';
import { RedeemCodesSection } from './RedeemCodesSection';
import { LoginBannerSection } from './LoginBannerSection';
import { LedgerSection } from './LedgerSection';

interface AdminPanelProps {
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  activeRounds: RoundPublic[];
  recentSettled?: SettledRound[];
  liveExposureOverride: Record<GameMode, AdminExposureSnapshot | undefined>;
  liveStats?: AdminLiveStats | null;
  liveWithdrawals?: WithdrawalRequest[] | null;
  liveLoginBanner?: LoginBannerConfig | null;
  onBackToApp?: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  adminToken,
  onAdminTokenChange,
  activeRounds,
  recentSettled,
  liveExposureOverride,
  liveStats,
  liveWithdrawals,
  liveLoginBanner,
  onBackToApp,
}) => {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus>({
    configured: true,
    envManaged: false,
    loading: true,
  });
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [section, setSection] = useState<AdminSection>('rounds');
  const [selectedMode, setSelectedMode] = useState<GameMode>('30s');
  const [ledgerModeFilter, setLedgerModeFilter] = useState<'ALL' | GameMode>('ALL');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [exposureByMode, setExposureByMode] = useState<
    Partial<Record<GameMode, AdminExposureSnapshot>>
  >({});
  const [quickOverrideGroup, setQuickOverrideGroup] = useState<
    Partial<Record<GameMode, QuickOverrideCategory | null>>
  >({});
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [adjustUser, setAdjustUser] = useState<UserPublic | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<string>('500');
  const [adjustReason, setAdjustReason] = useState<string>('Admin balance adjustment');
  const [userSearch, setUserSearch] = useState('');
  const [depFilter, setDepFilter] = useState<
    'ALL' | 'PENDING_VERIFICATION' | 'AWAITING_UTR' | 'APPROVED' | 'REJECTED'
  >('ALL');
  const [wdFilter, setWdFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [redeemAmount, setRedeemAmount] = useState<string>('100');
  const [redeemExpiryInput, setRedeemExpiryInput] = useState<string>(() =>
    toLocalDatetimeInputValue(Date.now() + 24 * 60 * 60 * 1000),
  );
  const [redeemCustomCode, setRedeemCustomCode] = useState<string>('');
  const [redeemCreating, setRedeemCreating] = useState(false);
  const [redeemFilter, setRedeemFilter] = useState<'ALL' | RedeemCodeStatus>('ALL');
  const [copiedRedeemId, setCopiedRedeemId] = useState<string | null>(null);
  const [turnoverInput, setTurnoverInput] = useState<string>('1');
  const [savingTurnover, setSavingTurnover] = useState(false);
  const [upiRotation, setUpiRotation] = useState(() => getActiveUpiRotation(Date.now()));

  useEffect(() => {
    const id = window.setInterval(() => {
      setUpiRotation(getActiveUpiRotation(Date.now()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const checkAuthStatus = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/admin/auth-status'), {
        headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
      });
      const data = await res.json();
      setAuthStatus({
        configured: Boolean(data.configured),
        envManaged: Boolean(data.envManaged),
        loading: false,
      });
      if (adminToken && !data.isAuthenticated) {
        onAdminTokenChange(null);
      }
    } catch {
      setAuthStatus({ configured: true, envManaged: false, loading: false });
    }
  }, [adminToken, onAdminTokenChange]);

  useEffect(() => {
    setExposureByMode((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const cfg of GAME_MODES) {
        const incoming = liveExposureOverride[cfg.mode];
        if (incoming && incoming !== prev[cfg.mode]) {
          next[cfg.mode] = incoming;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [liveExposureOverride]);

  useEffect(() => {
    if (!Array.isArray(liveWithdrawals)) return;
    setOverview((prev) => {
      if (!prev) return prev;
      const pendingCount = liveWithdrawals.filter((w) => w.status === 'PENDING').length;
      return {
        ...prev,
        withdrawals: liveWithdrawals,
        kpis: {
          ...prev.kpis,
          pendingWithdrawalsCount: pendingCount,
        },
      };
    });
  }, [liveWithdrawals]);

  const fetchOverview = useCallback(async () => {
    if (!adminToken) return;
    setLoadingOverview(true);
    try {
      const res = await fetch(apiUrl('/api/admin/overview'), {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        onAdminTokenChange(null);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as AdminOverviewData;
        setOverview(data);
        setExposureByMode((prev) => {
          const next = { ...prev };
          for (const ex of data.exposures ?? []) {
            next[ex.mode] = ex;
          }
          return next;
        });
        if (typeof data.turnoverMultiplier === 'number') {
          setTurnoverInput(String(data.turnoverMultiplier));
        }
      }
    } finally {
      setLoadingOverview(false);
    }
  }, [adminToken, onAdminTokenChange]);

  useEffect(() => {
    checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    if (adminToken) {
      fetchOverview();
    }
  }, [adminToken, fetchOverview]);

  async function handleAdminAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const endpoint = authStatus.configured ? '/api/admin/login' : '/api/admin/claim';
      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setPasscode('');
      onAdminTokenChange(data.token);
    } catch {
      setAuthError('Network error connecting to Admin server.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleModeControl(updates: {
    resolutionMode?: 'AUTO_OPTIMIZE' | 'FAIR_RNG';
    manualOverrideNumber?: number | null;
  }) {
    if (!adminToken) return;
    setActionMsg(null);
    try {
      const res = await fetch(apiUrl('/api/admin/mode-control'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ mode: selectedMode, ...updates }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Failed to update control.' });
        return;
      }
      if (data.exposure) {
        setExposureByMode((prev) => ({
          ...prev,
          [selectedMode]: data.exposure,
        }));
      }
      setOverview((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          exposures: prev.exposures.map((ex) =>
            ex.mode === selectedMode ? data.exposure : ex,
          ),
        };
      });
      setActionMsg({
        type: 'ok',
        text: `Updated ${getModeConfig(selectedMode).label} (${selectedMode}) round controls.`,
      });
    } catch {
      setActionMsg({ type: 'err', text: 'Failed to communicate with server.' });
    }
  }

  const activeExposure = useMemo(() => {
    const cached = exposureByMode[selectedMode];
    if (cached) return cached;
    return overview?.exposures.find((e) => e.mode === selectedMode);
  }, [exposureByMode, overview, selectedMode]);

  function handleToggleNumberOverride(num: number) {
    const currentOverride = activeExposure?.manualOverrideNumber ?? null;
    setQuickOverrideGroup((prev) => ({ ...prev, [selectedMode]: null }));
    if (currentOverride === num) {
      handleModeControl({ manualOverrideNumber: null });
    } else {
      handleModeControl({ manualOverrideNumber: num });
    }
  }

  function handleToggleCategoryOverride(category: QuickOverrideCategory) {
    const candidateMap: Record<QuickOverrideCategory, number[]> = {
      big: [5, 6, 7, 8, 9],
      small: [0, 1, 2, 3, 4],
      green: [1, 3, 7, 9, 5],
      purple: [0, 5],
      red: [2, 4, 6, 8, 0],
    };
    const candidates = candidateMap[category];
    const currentOverride = activeExposure?.manualOverrideNumber ?? null;
    const activeQuick = quickOverrideGroup[selectedMode] ?? null;

    const shouldToggleOff =
      currentOverride !== null &&
      ((activeQuick === category && candidates.includes(currentOverride)) ||
        (category === 'big' && currentOverride >= 5) ||
        (category === 'small' && currentOverride <= 4) ||
        ((category === 'green' || category === 'purple' || category === 'red') &&
          activeQuick === null &&
          getWinningColors(currentOverride).includes(category)));

    if (shouldToggleOff) {
      setQuickOverrideGroup((prev) => ({ ...prev, [selectedMode]: null }));
      handleModeControl({ manualOverrideNumber: null });
      return;
    }

    const outcomes = activeExposure?.outcomes ?? [];
    let chosenNumber = candidates[0];
    if (outcomes.length > 0) {
      let bestPayout = Number.POSITIVE_INFINITY;
      for (const candidate of candidates) {
        const match = outcomes.find((o) => o.number === candidate);
        if (match && match.projectedPayout < bestPayout) {
          bestPayout = match.projectedPayout;
          chosenNumber = candidate;
        }
      }
    }

    setQuickOverrideGroup((prev) => ({ ...prev, [selectedMode]: category }));
    handleModeControl({ manualOverrideNumber: chosenNumber });
  }

  async function handleTriggerRound(forcedNumber?: number) {
    if (!adminToken) return;
    setActionMsg(null);
    try {
      const res = await fetch(apiUrl('/api/admin/trigger-round'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ mode: selectedMode, forcedNumber }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Failed to settle round.' });
        return;
      }
      setQuickOverrideGroup((prev) => ({ ...prev, [selectedMode]: null }));
      if (data.exposure) {
        setExposureByMode((prev) => ({
          ...prev,
          [selectedMode]: data.exposure,
        }));
      }
      setOverview((prev) => {
        if (!prev) return prev;
        const settledList = data.settled
          ? [
              data.settled,
              ...prev.settledRounds.filter(
                (r) => !(r.mode === data.settled.mode && r.periodId === data.settled.periodId),
              ),
            ]
          : prev.settledRounds;
        return {
          ...prev,
          settledRounds: settledList,
          exposures: data.exposure
            ? prev.exposures.map((ex) => (ex.mode === selectedMode ? data.exposure : ex))
            : prev.exposures,
        };
      });
      setActionMsg({
        type: 'ok',
        text: `Settled ${getModeConfig(selectedMode).label} #${data.settled.periodId.slice(-4)} with outcome #${data.settled.winningNumber} (${data.settled.resolutionSource}).`,
      });
      fetchOverview();
    } catch {
      setActionMsg({ type: 'err', text: 'Failed to settle round.' });
    }
  }

  async function handleUserAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken || !adjustUser) return;
    setActionMsg(null);
    try {
      const res = await fetch(apiUrl(`/api/admin/users/${adjustUser.id}/adjust`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          delta: Number(adjustDelta),
          reason: adjustReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Balance adjustment failed.' });
        return;
      }
      setAdjustUser(null);
      setActionMsg({
        type: 'ok',
        text: `Updated wallet balance for ${data.user.username} to ${data.user.balance.toFixed(2)} CR.`,
      });
      fetchOverview();
    } catch {
      setActionMsg({ type: 'err', text: 'Network error adjusting balance.' });
    }
  }

  async function handleToggleUserStatus(u: UserPublic) {
    if (!adminToken) return;
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    try {
      const res = await fetch(apiUrl(`/api/admin/users/${u.id}/adjust`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setActionMsg({ type: 'ok', text: `${u.username} is now ${nextStatus}.` });
        fetchOverview();
      }
    } catch {
      // ignore
    }
  }

  async function handleProcessWithdrawal(id: string, decision: 'APPROVE' | 'REJECT') {
    if (!adminToken) return;
    setActionMsg(null);
    try {
      const res = await fetch(apiUrl(`/api/admin/withdrawals/${id}/process`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Could not process withdrawal.' });
        return;
      }
      setActionMsg({
        type: 'ok',
        text:
          decision === 'APPROVE'
            ? 'Withdrawal approved.'
            : 'Withdrawal rejected and funds refunded to user wallet.',
      });
      fetchOverview();
    } catch {
      setActionMsg({ type: 'err', text: 'Network error processing withdrawal.' });
    }
  }

  async function handleProcessDeposit(id: string, decision: 'APPROVE' | 'REJECT') {
    if (!adminToken) return;
    setActionMsg(null);
    try {
      const res = await fetch(apiUrl(`/api/admin/deposits/${id}/process`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Could not process deposit.' });
        return;
      }
      setActionMsg({
        type: 'ok',
        text:
          decision === 'APPROVE'
            ? `Deposit ${data.deposit.referenceToken} approved and ₹${data.deposit.amount.toFixed(2)} credited.`
            : `Deposit ${data.deposit.referenceToken} rejected.`,
      });
      fetchOverview();
    } catch {
      setActionMsg({ type: 'err', text: 'Network error processing deposit.' });
    }
  }

  async function handleCreateRedeemCode(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    setActionMsg(null);

    const numAmt = Number(redeemAmount);
    if (!Number.isFinite(numAmt) || numAmt < 1 || numAmt > 100000) {
      setActionMsg({ type: 'err', text: 'Reward amount must be between 1 and 100,000 CR.' });
      return;
    }

    const parsedExpiry = new Date(redeemExpiryInput).getTime();
    if (!Number.isFinite(parsedExpiry) || parsedExpiry <= Date.now()) {
      setActionMsg({ type: 'err', text: 'Expiry timestamp must be in the future.' });
      return;
    }

    setRedeemCreating(true);
    try {
      const res = await fetch(apiUrl('/api/admin/redeem-codes'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          amount: numAmt,
          expiresAt: parsedExpiry,
          code: redeemCustomCode.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Could not generate redeem code.' });
        return;
      }
      setRedeemCustomCode('');
      setActionMsg({
        type: 'ok',
        text: `Generated redeem code ${data.redeemCode.code} for ${data.redeemCode.amount.toFixed(2)} CR.`,
      });
      fetchOverview();
    } catch {
      setActionMsg({ type: 'err', text: 'Network error generating redeem code.' });
    } finally {
      setRedeemCreating(false);
    }
  }

  async function handleDeleteRedeemCode(id: string, code: string) {
    if (!adminToken) return;
    setActionMsg(null);
    try {
      const res = await fetch(apiUrl(`/api/admin/redeem-codes/${id}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Unable to delete redeem code.' });
        return;
      }
      setActionMsg({ type: 'ok', text: `Deleted unclaimed redeem code ${code}.` });
      fetchOverview();
    } catch {
      setActionMsg({ type: 'err', text: 'Network error deleting redeem code.' });
    }
  }

  async function handleCopyRedeemCode(id: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedRedeemId(id);
      window.setTimeout(() => setCopiedRedeemId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleUpdateTurnover(nextMultiplier: number) {
    if (!adminToken) return;
    setActionMsg(null);
    setSavingTurnover(true);
    try {
      const res = await fetch(apiUrl('/api/admin/settings/turnover'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ multiplier: nextMultiplier }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Could not update turnover multiplier.' });
        return;
      }
      setTurnoverInput(String(data.turnoverMultiplier));
      setActionMsg({
        type: 'ok',
        text: `Mandatory deposit turnover updated to ${data.turnoverMultiplier}x.`,
      });
      fetchOverview();
    } catch {
      setActionMsg({ type: 'err', text: 'Network error updating turnover multiplier.' });
    } finally {
      setSavingTurnover(false);
    }
  }

  async function handleSaveLoginBanner(payload: {
    imageDataUrl: string | null;
    imageWidth: number | null;
    imageHeight: number | null;
    altText: string;
    active: boolean;
    startsAt: number | null;
    endsAt: number | null;
  }): Promise<boolean> {
    if (!adminToken) return false;
    setActionMsg(null);
    try {
      const res = await fetch(apiUrl('/api/admin/login-banner'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: 'err', text: data.error || 'Could not save login banner.' });
        return false;
      }
      if (data.loginBanner) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                loginBanner: data.loginBanner,
              }
            : prev,
        );
      }
      setActionMsg({
        type: 'ok',
        text: data.activeBanner
          ? 'Login banner saved and pushed live to all player login screens.'
          : 'Login banner configuration saved (currently hidden from players).',
      });
      return true;
    } catch {
      setActionMsg({ type: 'err', text: 'Network error saving login banner.' });
      return false;
    }
  }

  const allSettledRounds = useMemo(() => {
    const merged = new Map<string, SettledRound>();
    for (const r of overview?.settledRounds ?? []) {
      merged.set(`${r.mode}_${r.periodId}`, r);
    }
    for (const r of recentSettled ?? []) {
      merged.set(`${r.mode}_${r.periodId}`, r);
    }
    return Array.from(merged.values()).sort((a, b) => b.settledAt - a.settledAt);
  }, [overview, recentSettled]);

  const selectedModeSettled = useMemo(
    () => allSettledRounds.filter((r) => r.mode === selectedMode),
    [allSettledRounds, selectedMode],
  );

  const ledgerSettled = useMemo(
    () =>
      ledgerModeFilter === 'ALL'
        ? allSettledRounds
        : allSettledRounds.filter((r) => r.mode === ledgerModeFilter),
    [allSettledRounds, ledgerModeFilter],
  );

  const currentRound = activeRounds.find((r) => r.mode === selectedMode);

  const filteredUsers = useMemo(() => {
    const list = overview?.users ?? [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) => u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    );
  }, [overview, userSearch]);

  const filteredDeposits = useMemo(() => {
    const list = overview?.deposits ?? [];
    if (depFilter === 'ALL') return list;
    return list.filter((d) => d.status === depFilter);
  }, [overview, depFilter]);

  const filteredWithdrawals = useMemo(() => {
    const list = overview?.withdrawals ?? [];
    if (wdFilter === 'ALL') return list;
    return list.filter((w) => w.status === wdFilter);
  }, [overview, wdFilter]);

  const redeemStats = useMemo(() => {
    const list = overview?.redeemCodes ?? [];
    const now = Date.now();
    let active = 0;
    let claimed = 0;
    let expired = 0;
    for (const c of list) {
      const status = getRedeemCodeStatus(c, now);
      if (status === 'ACTIVE') active += 1;
      else if (status === 'CLAIMED') claimed += 1;
      else expired += 1;
    }
    return { total: list.length, active, claimed, expired };
  }, [overview]);

  const filteredRedeemCodes = useMemo(() => {
    const list = overview?.redeemCodes ?? [];
    if (redeemFilter === 'ALL') return list;
    const now = Date.now();
    return list.filter((c) => getRedeemCodeStatus(c, now) === redeemFilter);
  }, [overview, redeemFilter]);

  if (!adminToken) {
    return (
      <AdminAuthGate
        authStatus={authStatus}
        passcode={passcode}
        authError={authError}
        authSubmitting={authSubmitting}
        onPasscodeChange={setPasscode}
        onSubmit={handleAdminAuth}
        onBackToApp={onBackToApp}
      />
    );
  }

  const activeLiveStats = liveStats ?? overview?.liveStats ?? null;

  const sectionLabel =
    section === 'live'
      ? 'Live Users & Gaming Sessions'
      : section === 'rounds'
        ? 'Live Rounds & Payout Optimizer'
        : section === 'users'
          ? 'Users & Balances'
          : section === 'deposits'
            ? 'UPI Deposits & Rotation'
            : section === 'withdrawals'
              ? 'Withdrawals Queue'
              : section === 'referrals'
                ? 'Referral Tracking & Rewards'
                : section === 'redeem'
                  ? 'Redeem Code Manager'
                  : section === 'banner'
                    ? 'Login Banner Manager'
                    : 'Round & Transaction Ledger';

  return (
    <div className="min-h-screen bg-[#0F172A] text-slate-100 flex flex-col lg:flex-row">
      <aside className="w-full lg:w-64 bg-[#111827] border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col justify-between shrink-0">
        <div>
          <div className="h-16 px-6 flex items-center justify-between border-b border-white/[0.08]">
            <span className="font-display text-lg font-bold text-white whitespace-nowrap">
              Web Zone Admin
            </span>
          </div>
          <nav className="p-3 grid grid-cols-2 lg:grid-cols-1 gap-1">
            <button
              type="button"
              onClick={() => setSection('live')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'live'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Radio className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>Live Users</span>
              </span>
              <span className="font-mono text-xs text-emerald-400">
                {activeLiveStats?.activePlayersCount ?? 0}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSection('rounds')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'rounds'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Cpu className="w-4 h-4 shrink-0" />
              <span>Rounds &amp; Optimizer</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('users')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'users'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Users &amp; Balances</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('deposits')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'deposits'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3">
                <ArrowUpRight className="w-4 h-4 shrink-0" />
                <span>UPI Deposits</span>
              </span>
              {(overview?.kpis.pendingDepositsCount ?? 0) > 0 && (
                <span className="font-mono text-xs text-emerald-400">
                  {overview?.kpis.pendingDepositsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSection('withdrawals')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'withdrawals'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Wallet className="w-4 h-4 shrink-0" />
                <span>Withdrawals</span>
              </span>
              {(overview?.kpis.pendingWithdrawalsCount ?? 0) > 0 && (
                <span className="font-mono text-xs text-amber-400">
                  {overview?.kpis.pendingWithdrawalsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSection('referrals')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'referrals'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Gift className="w-4 h-4 shrink-0" />
                <span>Referrals</span>
              </span>
              {(overview?.referrals?.length ?? 0) > 0 && (
                <span className="font-mono text-xs text-violet-300">
                  {overview?.referrals?.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSection('redeem')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'redeem'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Ticket className="w-4 h-4 shrink-0" />
                <span>Redeem Codes</span>
              </span>
              {(overview?.kpis.activeRedeemCodesCount ?? redeemStats.active) > 0 && (
                <span className="font-mono text-xs text-emerald-400">
                  {overview?.kpis.activeRedeemCodesCount ?? redeemStats.active}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSection('banner')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'banner'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3">
                <ImageIcon className="w-4 h-4 shrink-0 text-amber-400" />
                <span>Login Banner</span>
              </span>
              {(liveLoginBanner ?? overview?.loginBanner)?.active && (
                <span className="font-mono text-[11px] text-emerald-400">ON</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSection('ledger')}
              className={`px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'ledger'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Activity className="w-4 h-4 shrink-0" />
              <span>Round &amp; Tx Ledger</span>
            </button>
          </nav>
        </div>

        {onBackToApp && (
          <div className="p-4 border-t border-white/[0.08] space-y-2 hidden lg:block">
            <button
              type="button"
              onClick={onBackToApp}
              className="w-full h-10 px-3.5 rounded-lg bg-[#1E293B] hover:bg-[#27354B] text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Web Zone</span>
            </button>
          </div>
        )}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-6 border-b border-white/[0.08] bg-[#111827] flex items-center justify-between gap-6">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-slate-400 hidden sm:inline">Operations</span>
            <span className="text-slate-600 hidden sm:inline">/</span>
            <span className="font-semibold text-white truncate">{sectionLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {onBackToApp && (
              <button
                type="button"
                onClick={onBackToApp}
                className="lg:hidden h-9 px-3 rounded-lg border border-white/[0.1] text-xs font-medium text-slate-200"
              >
                User App
              </button>
            )}
            <button
              type="button"
              onClick={fetchOverview}
              disabled={loadingOverview}
              className="h-9 px-3.5 rounded-lg border border-white/[0.1] hover:bg-white/[0.04] text-xs font-medium text-slate-200 flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => onAdminTokenChange(null)}
              className="h-9 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              Lock Console
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 space-y-6 max-w-7xl w-full mx-auto">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Live Active Players</span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <div className="font-mono text-2xl font-bold text-emerald-400 mt-1">
                {activeLiveStats?.activePlayersCount ?? 0}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {activeLiveStats?.activeBettingPlayersCount ?? 0} betting now ·{' '}
                {overview?.kpis.totalUsers ?? 0} total
              </div>
            </div>
            <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
              <div className="text-xs text-slate-400">Ongoing Stakes</div>
              <div className="font-mono text-2xl font-bold text-sky-400 mt-1">
                {(activeLiveStats?.totalOngoingStakes ?? 0).toFixed(2)} CR
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {activeLiveStats?.totalOngoingBetsCount ?? 0} open bets across 4 modes
              </div>
            </div>
            <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
              <div className="text-xs text-slate-400">Total Liquidity / Wallets</div>
              <div className="font-mono text-2xl font-bold text-white mt-1">
                {(
                  activeLiveStats?.totalUserLiquidity ??
                  overview?.kpis.totalUserBalances ??
                  0
                ).toFixed(2)}{' '}
                CR
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Volume: {(overview?.kpis.totalVolume ?? 0).toFixed(0)} CR
              </div>
            </div>
            <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
              <div className="text-xs text-slate-400">House Net P&amp;L</div>
              <div
                className={`font-mono text-2xl font-bold mt-1 ${
                  (overview?.kpis.totalHouseNet ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {(overview?.kpis.totalHouseNet ?? 0) >= 0 ? '+' : ''}
                {(overview?.kpis.totalHouseNet ?? 0).toFixed(2)} CR
              </div>
            </div>
            <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
              <div className="text-xs text-slate-400">Pending Withdrawals</div>
              <div className="font-mono text-2xl font-bold text-amber-400 mt-1">
                {overview?.kpis.pendingWithdrawalsCount ?? 0}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Pending Deposits: {overview?.kpis.pendingDepositsCount ?? 0}
              </div>
            </div>
          </div>

          {actionMsg && (
            <div
              className={`px-4 py-3 rounded-lg text-sm border flex items-center justify-between ${
                actionMsg.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              <span>{actionMsg.text}</span>
              <button
                type="button"
                onClick={() => setActionMsg(null)}
                className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {section === 'live' && (
            <LiveUsersSection
              activeRounds={activeRounds}
              activeLiveStats={activeLiveStats}
              onSelectModeForControl={(mode) => {
                setSelectedMode(mode);
                setSection('rounds');
              }}
            />
          )}

          {section === 'rounds' && (
            <RoundsOptimizerSection
              selectedMode={selectedMode}
              onSelectMode={setSelectedMode}
              activeRounds={activeRounds}
              exposureByMode={exposureByMode}
              overviewExposures={overview?.exposures ?? []}
              activeExposure={activeExposure}
              allSettledRounds={allSettledRounds}
              selectedModeSettled={selectedModeSettled}
              currentRound={currentRound}
              onModeControl={handleModeControl}
              onToggleNumberOverride={handleToggleNumberOverride}
              onToggleCategoryOverride={handleToggleCategoryOverride}
              onClearManualOverride={() => {
                setQuickOverrideGroup((prev) => ({ ...prev, [selectedMode]: null }));
                handleModeControl({ manualOverrideNumber: null });
              }}
              onTriggerRound={handleTriggerRound}
            />
          )}

          {section === 'users' && (
            <UsersSection
              users={filteredUsers}
              userSearch={userSearch}
              onUserSearchChange={setUserSearch}
              onOpenAdjustModal={(u) => {
                setAdjustUser(u);
                setAdjustDelta('500');
                setAdjustReason('Admin balance adjustment');
              }}
              onToggleUserStatus={handleToggleUserStatus}
            />
          )}

          {section === 'deposits' && (
            <DepositsSection
              upiRotation={upiRotation}
              depFilter={depFilter}
              onDepFilterChange={setDepFilter}
              deposits={filteredDeposits}
              onProcessDeposit={handleProcessDeposit}
            />
          )}

          {section === 'withdrawals' && (
            <WithdrawalsSection
              currentTurnoverMultiplier={overview?.turnoverMultiplier ?? 1}
              turnoverInput={turnoverInput}
              onTurnoverInputChange={setTurnoverInput}
              savingTurnover={savingTurnover}
              onUpdateTurnover={handleUpdateTurnover}
              wdFilter={wdFilter}
              onWdFilterChange={setWdFilter}
              withdrawals={filteredWithdrawals}
              users={overview?.users ?? []}
              onProcessWithdrawal={handleProcessWithdrawal}
            />
          )}

          {section === 'referrals' && (
            <ReferralsSection
              totalReferralRewards={overview?.kpis.totalReferralRewards ?? 0}
              referrals={overview?.referrals ?? []}
            />
          )}

          {section === 'redeem' && (
            <RedeemCodesSection
              redeemStats={redeemStats}
              redeemAmount={redeemAmount}
              onRedeemAmountChange={setRedeemAmount}
              redeemExpiryInput={redeemExpiryInput}
              onRedeemExpiryInputChange={setRedeemExpiryInput}
              redeemCustomCode={redeemCustomCode}
              onRedeemCustomCodeChange={setRedeemCustomCode}
              redeemCreating={redeemCreating}
              onCreateRedeemCode={handleCreateRedeemCode}
              redeemFilter={redeemFilter}
              onRedeemFilterChange={setRedeemFilter}
              filteredRedeemCodes={filteredRedeemCodes}
              copiedRedeemId={copiedRedeemId}
              onCopyRedeemCode={handleCopyRedeemCode}
              onDeleteRedeemCode={handleDeleteRedeemCode}
            />
          )}

          {section === 'banner' && (
            <LoginBannerSection
              bannerConfig={liveLoginBanner ?? overview?.loginBanner ?? null}
              onSaveBanner={handleSaveLoginBanner}
            />
          )}

          {section === 'ledger' && (
            <LedgerSection
              ledgerModeFilter={ledgerModeFilter}
              onLedgerModeFilterChange={setLedgerModeFilter}
              ledgerSettled={ledgerSettled}
              transactions={overview?.transactions ?? []}
            />
          )}
        </main>
      </div>

      {adjustUser && (
        <BalanceAdjustmentModal
          user={adjustUser}
          delta={adjustDelta}
          reason={adjustReason}
          onDeltaChange={setAdjustDelta}
          onReasonChange={setAdjustReason}
          onClose={() => setAdjustUser(null)}
          onSubmit={handleUserAdjust}
        />
      )}
    </div>
  );
};
