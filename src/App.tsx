import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Gift, Ticket, Wallet } from 'lucide-react';
import {
  AdminExposureSnapshot,
  AdminLiveStats,
  BetRecord,
  DepositRequest,
  GameMode,
  LoginBannerConfig,
  ReferralRecord,
  RoundOutcomeNotice,
  RoundPublic,
  SettledRound,
  UserPublic,
  WalletTransaction,
  WithdrawalRequest,
  getWinningSize,
} from './types/game';
import { AuthScreen } from './components/AuthScreen';
import { GameArena } from './components/GameArena';
import { FinancialsView } from './components/FinancialsView';
import { HelpButton } from './components/HelpButton';
import { RoundResultPopup } from './components/RoundResultPopup';
import { AdminPanel } from './components/AdminPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { playTone } from './utils/audio';

type UserTab = 'arena' | 'history' | 'financials';
type InterfaceRoute = 'user' | 'admin';

const LOGIN_TIMESTAMP_KEY = 'webzone_login_ts';
const SESSION_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function isWithinSixHours(): boolean {
  try {
    const raw = window.localStorage.getItem(LOGIN_TIMESTAMP_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 && ts <= Date.now() + 60_000 && Date.now() - ts < SESSION_MAX_AGE_MS;
  } catch {
    return false;
  }
}

export default function App() {
  const [route, setRoute] = useState<InterfaceRoute>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'user',
  );
  const [userTab, setUserTab] = useState<UserTab>('arena');
  const [financialsSubTab, setFinancialsSubTab] = useState<
    'deposit' | 'withdraw' | 'payouts' | 'referrals' | 'redeem'
  >('deposit');

  // Tokens stored strictly in React memory (never localStorage/sessionStorage)
  const [userToken, setUserToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [restoringSession, setRestoringSession] = useState<boolean>(() => isWithinSixHours());

  const [user, setUser] = useState<UserPublic | null>(null);
  const [userBets, setUserBets] = useState<BetRecord[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);

  const [activeMode, setActiveMode] = useState<GameMode>('30s');
  const [activeRounds, setActiveRounds] = useState<RoundPublic[]>([]);
  const [recentSettled, setRecentSettled] = useState<SettledRound[]>([]);
  const [lastSettledBanner, setLastSettledBanner] = useState<SettledRound | null>(null);
  const [roundPopup, setRoundPopup] = useState<RoundOutcomeNotice | null>(null);
  const lastPopupIdRef = useRef<string | null>(null);
  const [liveExposureOverride, setLiveExposureOverride] = useState<
    Record<GameMode, AdminExposureSnapshot | undefined>
  >({
    '30s': undefined,
    '1Min': undefined,
    '3Min': undefined,
    '5Min': undefined,
  });
  const [liveAdminStats, setLiveAdminStats] = useState<AdminLiveStats | null>(null);
  const [liveAdminWithdrawals, setLiveAdminWithdrawals] = useState<WithdrawalRequest[] | null>(
    null,
  );
  const [liveAdminLoginBanner, setLiveAdminLoginBanner] = useState<LoginBannerConfig | null>(
    null,
  );

  const [loginBanner, setLoginBanner] = useState<LoginBannerConfig | null>(null);
  const [telegramUrl, setTelegramUrl] = useState<string>('https://t.me/LotteryWebzone');
  const [muted, setMuted] = useState<boolean>(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const activeModeRef = useRef(activeMode);
  activeModeRef.current = activeMode;
  const userTabRef = useRef(userTab);
  userTabRef.current = userTab;
  const wsRef = useRef<WebSocket | null>(null);

  const navigateRoute = useCallback((next: InterfaceRoute) => {
    setRoute(next);
    const targetPath = next === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname.startsWith('/admin') ? 'admin' : 'user');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.telegramSupportUrl === 'string') {
          setTelegramUrl(d.telegramSupportUrl);
        }
      })
      .catch(() => {});

    fetch('/api/rounds/state')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.activeRounds)) setActiveRounds(d.activeRounds);
        if (Array.isArray(d.recentSettled)) setRecentSettled(d.recentSettled);
      })
      .catch(() => {});

    fetch('/api/login-banner')
      .then((r) => r.json())
      .then((d) => {
        if (d && 'banner' in d) {
          setLoginBanner(d.banner ?? null);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!isWithinSixHours()) {
      try {
        window.localStorage.removeItem(LOGIN_TIMESTAMP_KEY);
      } catch {
        // ignore storage restrictions
      }
      fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
      setRestoringSession(false);
      return;
    }

    fetch('/api/auth/me', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Session expired');
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data?.user && typeof data?.token === 'string') {
          setUserToken(data.token);
          setUser(data.user);
          if (Array.isArray(data.bets)) setUserBets(data.bets);
          if (Array.isArray(data.deposits)) setDeposits(data.deposits);
          if (Array.isArray(data.withdrawals)) setWithdrawals(data.withdrawals);
          if (Array.isArray(data.transactions)) setTransactions(data.transactions);
          if (Array.isArray(data.referrals)) setReferrals(data.referrals);
        } else {
          window.localStorage.removeItem(LOGIN_TIMESTAMP_KEY);
        }
      })
      .catch(() => {
        if (cancelled) return;
        try {
          window.localStorage.removeItem(LOGIN_TIMESTAMP_KEY);
        } catch {
          // ignore
        }
      })
      .finally(() => {
        if (!cancelled) setRestoringSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const fetchUserActivity = useCallback(async (token: string) => {
    try {
      const [meRes, walletRes] = await Promise.all([
        fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
        }),
        fetch('/api/wallet', {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
        }),
      ]);
      if (meRes.ok) {
        const data = await meRes.json();
        if (data.user) setUser(data.user);
        if (Array.isArray(data.bets)) setUserBets(data.bets);
        if (Array.isArray(data.deposits)) setDeposits(data.deposits);
        if (Array.isArray(data.withdrawals)) setWithdrawals(data.withdrawals);
        if (Array.isArray(data.transactions)) setTransactions(data.transactions);
        if (Array.isArray(data.referrals)) setReferrals(data.referrals);
      }
      if (walletRes.ok) {
        const walletData = await walletRes.json();
        if (walletData.user) setUser(walletData.user);
        if (Array.isArray(walletData.transactions)) setTransactions(walletData.transactions);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (userToken) {
      fetchUserActivity(userToken);
    }
  }, [userToken, fetchUserActivity]);

  // Real-time WebSocket Connection with Reconnect & State Sync
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    function connect() {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        if (userToken) {
          ws.send(JSON.stringify({ type: 'AUTH', token: userToken }));
          ws.send(
            JSON.stringify({
              type: 'SESSION_HEARTBEAT',
              mode: activeModeRef.current,
              tab: userTabRef.current,
            }),
          );
        }
        if (adminToken) {
          ws.send(JSON.stringify({ type: 'AUTH', token: adminToken }));
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'INIT') {
            if (Array.isArray(msg.rounds)) setActiveRounds(msg.rounds);
            if (Array.isArray(msg.recentSettled)) setRecentSettled(msg.recentSettled);
            if ('loginBanner' in msg) setLoginBanner(msg.loginBanner ?? null);
          } else if (msg.type === 'LOGIN_BANNER_UPDATED') {
            setLoginBanner(msg.banner ?? null);
          } else if (msg.type === 'ROUND_TICK') {
            if (Array.isArray(msg.rounds)) setActiveRounds(msg.rounds);
          } else if (msg.type === 'ROUND_SETTLED') {
            if (Array.isArray(msg.recentSettled)) setRecentSettled(msg.recentSettled);
            if (msg.settled) {
              setLastSettledBanner(msg.settled);
              if (msg.settled.mode === activeModeRef.current) {
                playTone('settle', mutedRef.current);
              }
            }
          } else if (msg.type === 'USER_STATE_UPDATED') {
            if (msg.user) setUser(msg.user);
            if (Array.isArray(msg.bets)) setUserBets(msg.bets);
            if (Array.isArray(msg.deposits)) setDeposits(msg.deposits);
            if (Array.isArray(msg.withdrawals)) setWithdrawals(msg.withdrawals);
            if (Array.isArray(msg.transactions)) setTransactions(msg.transactions);
            if (Array.isArray(msg.referrals)) setReferrals(msg.referrals);
            if (msg.roundOutcome && msg.roundOutcome.id !== lastPopupIdRef.current) {
              lastPopupIdRef.current = msg.roundOutcome.id;
              setRoundPopup(msg.roundOutcome);
              if (msg.roundOutcome.outcome === 'WON') {
                playTone('win', mutedRef.current);
              }
            }
          } else if (msg.type === 'WITHDRAWAL_UPDATED') {
            if (Array.isArray(msg.withdrawals)) {
              setWithdrawals(msg.withdrawals);
            } else if (msg.withdrawal && typeof msg.withdrawal.id === 'string') {
              setWithdrawals((prev) => {
                const exists = prev.some((item) => item.id === msg.withdrawal.id);
                return exists
                  ? prev.map((item) => (item.id === msg.withdrawal.id ? msg.withdrawal : item))
                  : [msg.withdrawal, ...prev];
              });
            }
          } else if (msg.type === 'ADMIN_EXPOSURE_UPDATED' && msg.exposure) {
            setLiveExposureOverride((prev) => ({
              ...prev,
              [msg.exposure.mode]: msg.exposure,
            }));
          } else if (msg.type === 'ADMIN_LIVE_STATS' && msg.liveStats) {
            setLiveAdminStats(msg.liveStats);
          } else if (msg.type === 'ADMIN_WITHDRAWALS_UPDATED' && Array.isArray(msg.withdrawals)) {
            setLiveAdminWithdrawals(msg.withdrawals);
          } else if (msg.type === 'ADMIN_LOGIN_BANNER_UPDATED' && msg.loginBanner) {
            setLiveAdminLoginBanner(msg.loginBanner);
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (closedByCleanup) return;
        const delay = Math.min(5000, 500 * Math.pow(1.5, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    }

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [userToken, adminToken]);

  useEffect(() => {
    if (!userToken || route !== 'user') return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'SESSION_HEARTBEAT',
          mode: activeMode,
          tab: userTab,
        }),
      );
    }
  }, [userToken, route, activeMode, userTab]);

  function handleUserAuthenticated(token: string, authedUser: UserPublic) {
    try {
      window.localStorage.setItem(LOGIN_TIMESTAMP_KEY, String(Date.now()));
    } catch {
      // ignore storage restrictions
    }
    setUserToken(token);
    setUser(authedUser);
    setUserTab('arena');
  }

  function handleSignOut() {
    try {
      window.localStorage.removeItem(LOGIN_TIMESTAMP_KEY);
    } catch {
      // ignore
    }
    fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    setUserToken(null);
    setUser(null);
    setUserBets([]);
    setDeposits([]);
    setWithdrawals([]);
    setTransactions([]);
    setReferrals([]);
    setRoundPopup(null);
    lastPopupIdRef.current = null;
  }

  if (route === 'admin') {
    return (
      <AdminPanel
        adminToken={adminToken}
        onAdminTokenChange={setAdminToken}
        activeRounds={activeRounds}
        recentSettled={recentSettled}
        liveExposureOverride={liveExposureOverride}
        liveStats={liveAdminStats}
        liveWithdrawals={liveAdminWithdrawals}
        liveLoginBanner={liveAdminLoginBanner}
        onBackToApp={() => navigateRoute('user')}
      />
    );
  }

  if (restoringSession) {
    return (
      <div className="min-h-screen text-indigo-100 flex items-center justify-center px-6">
        <div className="text-center space-y-2">
          <div className="font-display text-xl font-bold text-white">Web Zone</div>
          <p className="text-xs text-indigo-200/70">Restoring active session...</p>
        </div>
      </div>
    );
  }

  if (!userToken || !user) {
    return (
      <>
        <AuthScreen
          loginBanner={loginBanner}
          onAuthenticated={handleUserAuthenticated}
          onOpenAdmin={() => navigateRoute('admin')}
        />
        <OfflineIndicator />
        <HelpButton telegramUrl={telegramUrl} />
      </>
    );
  }

  const formatColorsText = (colors: SettledRound['winningColors']) =>
    colors.map((c) => c.charAt(0).toUpperCase() + c.slice(1)).join(' + ');

  return (
    <div className="min-h-screen text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="w-full border-b border-indigo-300/[0.12] bg-[#120E28]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setUserTab('arena')}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Web Zone
          </button>

          {/* Zone 2: Clean single-line nav links */}
          <nav className="flex items-center gap-4 sm:gap-6 text-sm font-medium overflow-x-auto">
            <button
              type="button"
              onClick={() => setUserTab('arena')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                userTab === 'arena'
                  ? 'text-white border-b-2 border-violet-400'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              Arena
            </button>
            <button
              type="button"
              onClick={() => setUserTab('history')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                userTab === 'history'
                  ? 'text-white border-b-2 border-violet-400'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              History
            </button>
            <button
              type="button"
              onClick={() => setUserTab('financials')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                userTab === 'financials'
                  ? 'text-white border-b-2 border-violet-400'
                  : 'text-indigo-200/70 hover:text-white'
              }`}
            >
              Financials
            </button>
            <button
              type="button"
              onClick={() => navigateRoute('admin')}
              className="py-1 text-indigo-200/70 hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: Wallet Balance & Sign Out */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFinancialsSubTab('deposit');
                setUserTab('financials');
              }}
              title="Open Deposit & Financials"
              className="text-right hover:opacity-85 transition-opacity cursor-pointer"
            >
              <div className="text-[11px] text-indigo-200/70 leading-none hidden sm:block">
                {user.username} · Wallet
              </div>
              <div className="font-mono text-sm sm:text-base font-bold text-emerald-400 whitespace-nowrap">
                {user.balance.toFixed(2)} CR
              </div>
            </button>
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleSignOut}
              className="h-9 px-3.5 rounded-xl bg-[#251E4A] hover:bg-[#312861] border border-indigo-300/[0.16] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 space-y-6">
        {/* Elevated Wallet Balance Card with Quick Withdraw & Deposit */}
        <section className="bg-gradient-to-r from-[#1E1840] via-[#261E50] to-[#1A1536] border border-indigo-300/[0.18] rounded-2xl p-5 sm:p-6 shadow-[0_18px_40px_rgba(6,4,18,0.48)] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#100C24] border border-indigo-300/[0.18] flex items-center justify-center text-violet-300 shrink-0 shadow-[inset_0_2px_6px_rgba(0,0,0,0.4)]">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-medium text-indigo-200/75">
                Wallet Balance · {user.username}
              </div>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 mt-0.5">
                <div className="font-mono text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  {user.balance.toFixed(2)} <span className="text-base font-semibold text-emerald-400">CR</span>
                </div>
                <div className="text-xs text-indigo-200/70 font-mono">
                  Spent:{' '}
                  <span className="text-amber-300 font-semibold">
                    {(user.totalSpent ?? 0).toFixed(2)} CR
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFinancialsSubTab('redeem');
                setUserTab('financials');
              }}
              className="h-11 px-4 rounded-xl bg-[#251E4A] hover:bg-[#312861] border border-amber-400/35 text-sm font-semibold text-amber-100 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Ticket className="w-4 h-4 text-amber-300" />
              <span>Redeem Code</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFinancialsSubTab('referrals');
                setUserTab('financials');
              }}
              className="h-11 px-4 rounded-xl bg-[#251E4A] hover:bg-[#312861] border border-violet-400/30 text-sm font-semibold text-violet-100 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Gift className="w-4 h-4 text-violet-300" />
              <span>Refer &amp; Earn</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFinancialsSubTab('withdraw');
                setUserTab('financials');
              }}
              className="flex-1 sm:flex-initial h-11 px-5 rounded-xl bg-gradient-to-b from-orange-500 to-rose-600 hover:from-orange-400 hover:to-rose-500 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_10px_22px_rgba(244,63,94,0.28)] transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>Withdraw</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFinancialsSubTab('deposit');
                setUserTab('financials');
              }}
              className="flex-1 sm:flex-initial h-11 px-5 rounded-xl bg-gradient-to-b from-emerald-400 to-teal-600 hover:from-emerald-300 hover:to-teal-500 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_10px_22px_rgba(16,185,129,0.28)] transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>Deposit</span>
            </button>
          </div>
        </section>

        {userTab === 'arena' && (
          <GameArena
            user={user}
            token={userToken}
            activeMode={activeMode}
            onModeChange={setActiveMode}
            activeRounds={activeRounds}
            recentSettled={recentSettled}
            userBets={userBets}
            lastSettledBanner={lastSettledBanner}
            onDismissBanner={() => setLastSettledBanner(null)}
            onBetPlaced={(bet, updatedUser) => {
              setUser(updatedUser);
              setUserBets((prev) => [bet, ...prev]);
              fetchUserActivity(userToken);
            }}
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
          />
        )}

        {userTab === 'history' && (
          <div className="space-y-8">
            <section className="bg-[#1A1536]/95 border border-indigo-300/[0.14] rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(6,4,18,0.48)]">
              <div className="px-6 py-5 border-b border-indigo-300/[0.12] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-xl font-semibold text-white">
                    Global Round Results
                  </h1>
                  <p className="text-xs text-indigo-200/70 mt-0.5">
                    Verified winning outcomes across all Web Zone prediction modes.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 p-1 bg-[#100C24] border border-indigo-300/[0.12] rounded-full">
                  {(['30s', '1Min', '3Min', '5Min'] as GameMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setActiveMode(m)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                        activeMode === m
                          ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_4px_12px_rgba(109,40,217,0.35)]'
                          : 'text-indigo-200/70 hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-indigo-300/[0.12] text-xs font-medium text-indigo-200/70">
                      <th className="py-3.5 px-6">Period</th>
                      <th className="py-3.5 px-4">Mode</th>
                      <th className="py-3.5 px-4">Number</th>
                      <th className="py-3.5 px-4">Color Outcome</th>
                      <th className="py-3.5 px-4">Big / Small</th>
                      <th className="py-3.5 px-6 text-right">Settled Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-indigo-300/[0.08] text-sm">
                    {recentSettled
                      .filter((r) => r.mode === activeMode)
                      .slice(0, 30)
                      .map((r) => {
                        const sizeVal = r.winningSize ?? getWinningSize(r.winningNumber);
                        return (
                          <tr key={r.periodId} className="hover:bg-white/[0.03] transition-colors">
                            <td className="py-3.5 px-6 font-mono text-xs text-indigo-100">
                              {r.periodId}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-indigo-200/70">{r.mode}</td>
                            <td className="py-3.5 px-4 font-mono font-bold text-white">
                              {r.winningNumber}
                            </td>
                            <td className="py-3.5 px-4 text-xs font-medium text-indigo-100">
                              {formatColorsText(r.winningColors)}
                            </td>
                            <td className="py-3.5 px-4 text-xs font-semibold">
                              <span
                                className={sizeVal === 'big' ? 'text-amber-300' : 'text-cyan-300'}
                              >
                                {sizeVal === 'big' ? 'Big' : 'Small'}
                              </span>
                            </td>
                            <td className="py-3.5 px-6 text-right font-mono text-xs text-indigo-200/65">
                              {new Date(r.settledAt).toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {userTab === 'financials' && (
          <FinancialsView
            user={user}
            token={userToken}
            deposits={deposits}
            withdrawals={withdrawals}
            transactions={transactions}
            userBets={userBets}
            recentSettled={recentSettled}
            referrals={referrals}
            activeSubTab={financialsSubTab}
            onSubTabChange={setFinancialsSubTab}
            onDepositUpdated={(dep) => {
              setDeposits((prev) => {
                const exists = prev.some((item) => item.id === dep.id);
                return exists
                  ? prev.map((item) => (item.id === dep.id ? dep : item))
                  : [dep, ...prev];
              });
            }}
            onWithdrawalCreated={(wd, updatedUser, tx) => {
              setUser(updatedUser);
              setWithdrawals((prev) =>
                prev.some((item) => item.id === wd.id)
                  ? prev.map((item) => (item.id === wd.id ? wd : item))
                  : [wd, ...prev],
              );
              setTransactions((prev) =>
                prev.some((item) => item.id === tx.id) ? prev : [tx, ...prev],
              );
            }}
            onRedeemClaimed={(updatedUser, tx) => {
              setUser(updatedUser);
              setTransactions((prev) =>
                prev.some((item) => item.id === tx.id) ? prev : [tx, ...prev],
              );
            }}
          />
        )}
      </main>

      <RoundResultPopup notice={roundPopup} onClose={() => setRoundPopup(null)} />
      <OfflineIndicator />
      <HelpButton telegramUrl={telegramUrl} />
    </div>
  );
}
