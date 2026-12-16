import { useEffect, useRef, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { apiUrl, getPlayerAppUrl, getWsUrl } from './lib/api';
import {
  AdminExposureSnapshot,
  AdminLiveStats,
  GameMode,
  LoginBannerConfig,
  RoundPublic,
  SettledRound,
  WithdrawalRequest,
} from './types/game';

export default function App() {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [activeRounds, setActiveRounds] = useState<RoundPublic[]>([]);
  const [recentSettled, setRecentSettled] = useState<SettledRound[]>([]);
  const [liveStats, setLiveStats] = useState<AdminLiveStats | null>(null);
  const [liveWithdrawals, setLiveWithdrawals] = useState<WithdrawalRequest[] | null>(null);
  const [liveLoginBanner, setLiveLoginBanner] = useState<LoginBannerConfig | null>(null);
  const [liveExposureOverride, setLiveExposureOverride] = useState<
    Record<GameMode, AdminExposureSnapshot | undefined>
  >({
    '30s': undefined,
    '1Min': undefined,
    '3Min': undefined,
    '5Min': undefined,
  });
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    fetch(apiUrl('/api/rounds/state'))
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.activeRounds)) setActiveRounds(d.activeRounds);
        if (Array.isArray(d.recentSettled)) setRecentSettled(d.recentSettled);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    function connect() {
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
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
          } else if (msg.type === 'ROUND_TICK') {
            if (Array.isArray(msg.rounds)) setActiveRounds(msg.rounds);
          } else if (msg.type === 'ROUND_SETTLED') {
            if (Array.isArray(msg.recentSettled)) setRecentSettled(msg.recentSettled);
          } else if (msg.type === 'ADMIN_EXPOSURE_UPDATED' && msg.exposure) {
            setLiveExposureOverride((prev) => ({
              ...prev,
              [msg.exposure.mode]: msg.exposure,
            }));
          } else if (msg.type === 'ADMIN_LIVE_STATS' && msg.liveStats) {
            setLiveStats(msg.liveStats);
          } else if (msg.type === 'ADMIN_WITHDRAWALS_UPDATED' && Array.isArray(msg.withdrawals)) {
            setLiveWithdrawals(msg.withdrawals);
          } else if (msg.type === 'ADMIN_LOGIN_BANNER_UPDATED' && msg.loginBanner) {
            setLiveLoginBanner(msg.loginBanner);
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
  }, [adminToken]);

  const playerUrl = getPlayerAppUrl();

  return (
    <AdminPanel
      adminToken={adminToken}
      onAdminTokenChange={setAdminToken}
      activeRounds={activeRounds}
      recentSettled={recentSettled}
      liveExposureOverride={liveExposureOverride}
      liveStats={liveStats}
      liveWithdrawals={liveWithdrawals}
      liveLoginBanner={liveLoginBanner}
      onBackToApp={
        playerUrl
          ? () => {
              window.location.assign(playerUrl);
            }
          : undefined
      }
    />
  );
}
