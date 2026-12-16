import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Cpu,
  Gift,
  Image as ImageIcon,
  KeyRound,
  Lock,
  MonitorSmartphone,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Sliders,
  Ticket,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AdminExposureSnapshot,
  AdminLiveStats,
  DepositRequest,
  GAME_MODES,
  GameMode,
  LoginBannerConfig,
  REFERRAL_MAX_CUMULATIVE_EARNINGS,
  RedeemCodeRecord,
  RedeemCodeStatus,
  ReferralRecord,
  RoundPublic,
  SettledRound,
  UPI_ROTATION_IDS,
  UserPublic,
  WalletTransaction,
  WithdrawalRequest,
  getActiveUpiRotation,
  getModeConfig,
  getWinningColors,
  getWinningSize,
  isLoginBannerVisible,
} from '../types/game';

interface AdminPanelProps {
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  activeRounds: RoundPublic[];
  recentSettled?: SettledRound[];
  liveExposureOverride: Record<GameMode, AdminExposureSnapshot | undefined>;
  liveStats?: AdminLiveStats | null;
  liveWithdrawals?: WithdrawalRequest[] | null;
  liveLoginBanner?: LoginBannerConfig | null;
  onBackToApp: () => void;
}

type AdminSection =
  | 'live'
  | 'rounds'
  | 'users'
  | 'deposits'
  | 'withdrawals'
  | 'referrals'
  | 'redeem'
  | 'banner'
  | 'ledger';

interface AdminOverviewData {
  exposures: AdminExposureSnapshot[];
  users: UserPublic[];
  referrals?: ReferralRecord[];
  redeemCodes?: RedeemCodeRecord[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  settledRounds: SettledRound[];
  transactions: WalletTransaction[];
  turnoverMultiplier?: number;
  liveStats?: AdminLiveStats;
  loginBanner?: LoginBannerConfig;
  kpis: {
    totalUsers: number;
    totalUserBalances: number;
    totalHouseNet: number;
    totalVolume: number;
    pendingWithdrawalsCount: number;
    pendingDepositsCount?: number;
    totalReferralRewards?: number;
    activeRedeemCodesCount?: number;
  };
}

function toLocalDatetimeInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`;
}

function getRedeemCodeStatus(c: RedeemCodeRecord, nowMs: number = Date.now()): RedeemCodeStatus {
  if (c.claimedAt || c.claimedByUserId) return 'CLAIMED';
  if (c.expiresAt <= nowMs) return 'EXPIRED';
  return 'ACTIVE';
}

function formatBannerRemainingTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

function parseBannerDatetimeInputToMs(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed).getTime();
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

const AdminLoginBannerEditor: React.FC<{
  bannerConfig: LoginBannerConfig | null;
  onSaveBanner: (payload: {
    imageDataUrl: string | null;
    imageWidth: number | null;
    imageHeight: number | null;
    altText: string;
    active: boolean;
    startsAt: number | null;
    endsAt: number | null;
  }) => Promise<boolean>;
}> = ({ bannerConfig, onSaveBanner }) => {
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(
    bannerConfig?.imageDataUrl ?? null,
  );
  const [imageWidth, setImageWidth] = useState<number | null>(bannerConfig?.imageWidth ?? null);
  const [imageHeight, setImageHeight] = useState<number | null>(bannerConfig?.imageHeight ?? null);
  const [altText, setAltText] = useState<string>(
    bannerConfig?.altText || 'Web Zone Login Promotion',
  );
  const [active, setActive] = useState<boolean>(Boolean(bannerConfig?.active));
  const [startsAtInput, setStartsAtInput] = useState<string>(() =>
    bannerConfig?.startsAt ? toLocalDatetimeInputValue(bannerConfig.startsAt) : '',
  );
  const [endsAtInput, setEndsAtInput] = useState<string>(() =>
    bannerConfig?.endsAt ? toLocalDatetimeInputValue(bannerConfig.endsAt) : '',
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSyncedTimestampRef = useRef<number>(bannerConfig?.updatedAt ?? 0);

  useEffect(() => {
    if (!bannerConfig) return;
    if (bannerConfig.updatedAt !== lastSyncedTimestampRef.current) {
      lastSyncedTimestampRef.current = bannerConfig.updatedAt;
      setImageDataUrl(bannerConfig.imageDataUrl ?? null);
      setImageWidth(bannerConfig.imageWidth ?? null);
      setImageHeight(bannerConfig.imageHeight ?? null);
      setAltText(bannerConfig.altText || 'Web Zone Login Promotion');
      setActive(Boolean(bannerConfig.active));
      setStartsAtInput(
        bannerConfig.startsAt ? toLocalDatetimeInputValue(bannerConfig.startsAt) : '',
      );
      setEndsAtInput(bannerConfig.endsAt ? toLocalDatetimeInputValue(bannerConfig.endsAt) : '');
    }
  }, [bannerConfig]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setUploadError('Only PNG, JPG, or WebP images are supported.');
      e.target.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setUploadError('Image exceeds the 2 MB upload limit. Please compress or resize it first.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result) {
        setUploadError('Unable to read selected image file.');
        return;
      }
      const probe = new Image();
      probe.onload = () => {
        setImageDataUrl(result);
        setImageWidth(probe.naturalWidth || null);
        setImageHeight(probe.naturalHeight || null);
      };
      probe.onerror = () => {
        setUploadError('Selected file could not be decoded as a valid image.');
      };
      probe.src = result;
    };
    reader.onerror = () => {
      setUploadError('Failed to read image file.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function applyDurationPreset(durationMs: number) {
    const start = Date.now();
    const end = start + durationMs;
    setStartsAtInput(toLocalDatetimeInputValue(start));
    setEndsAtInput(toLocalDatetimeInputValue(end));
    setActive(true);
    setUploadError(null);
  }

  function clearSchedule() {
    setStartsAtInput('');
    setEndsAtInput('');
    setUploadError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setUploadError(null);

    const startsAt = parseBannerDatetimeInputToMs(startsAtInput);
    const endsAt = parseBannerDatetimeInputToMs(endsAtInput);

    if (startsAt !== null && endsAt !== null && endsAt <= startsAt) {
      setUploadError('Schedule end time must be later than the start time.');
      return;
    }

    setSaving(true);
    try {
      await onSaveBanner({
        imageDataUrl,
        imageWidth,
        imageHeight,
        altText: altText.trim() || 'Web Zone Login Promotion',
        active,
        startsAt,
        endsAt,
      });
    } finally {
      setSaving(false);
    }
  }

  const parsedStartsAt = parseBannerDatetimeInputToMs(startsAtInput);
  const parsedEndsAt = parseBannerDatetimeInputToMs(endsAtInput);
  const draftConfig: LoginBannerConfig = {
    imageDataUrl,
    imageWidth,
    imageHeight,
    altText,
    active,
    startsAt: parsedStartsAt,
    endsAt: parsedEndsAt,
    updatedAt: bannerConfig?.updatedAt ?? 0,
  };
  const liveConfigCurrentlyVisible = isLoginBannerVisible(bannerConfig, nowMs);
  const draftRatio =
    imageWidth && imageHeight && imageHeight > 0 ? imageWidth / imageHeight : null;
  const isMobileFriendlyRatio =
    draftRatio !== null && draftRatio >= 2.1 && draftRatio <= 3.8 && (imageWidth ?? 0) >= 640;

  let scheduleStatusText = 'Inactive (Hidden from players)';
  let scheduleStatusClass = 'text-slate-400';
  if (active && !imageDataUrl) {
    scheduleStatusText = 'Upload an image to publish';
    scheduleStatusClass = 'text-amber-400';
  } else if (active && imageDataUrl) {
    if (parsedStartsAt && nowMs < parsedStartsAt) {
      scheduleStatusText = `Scheduled · Starts in ${formatBannerRemainingTime(parsedStartsAt - nowMs)}`;
      scheduleStatusClass = 'text-sky-400';
    } else if (parsedEndsAt && nowMs > parsedEndsAt) {
      scheduleStatusText = 'Expired · Outside scheduled window';
      scheduleStatusClass = 'text-red-400';
    } else if (parsedEndsAt) {
      scheduleStatusText = `Active Now · Ends in ${formatBannerRemainingTime(parsedEndsAt - nowMs)}`;
      scheduleStatusClass = 'text-emerald-400';
    } else {
      scheduleStatusText = 'Active Now · Continuous (No timer expiry)';
      scheduleStatusClass = 'text-emerald-400';
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <section className="xl:col-span-7 bg-[#161F33] border border-white/[0.08] rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Login Banner Management
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Upload a promotional banner displayed directly above the Web Zone logo on the player
              login screen. Updates broadcast live over WebSockets.
            </p>
          </div>
          <span
            className={`text-xs font-mono font-semibold whitespace-nowrap ${
              liveConfigCurrentlyVisible ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            {liveConfigCurrentlyVisible ? 'Live on Player Login' : 'Not Currently Shown'}
          </span>
        </div>

        <div className="bg-[#0F172A] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <MonitorSmartphone className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Mobile-Friendly Dimension Guidance</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
            <div>
              <div className="text-slate-400">Recommended Size</div>
              <div className="font-mono font-semibold text-emerald-400 mt-0.5">1080 × 360 px</div>
              <div className="text-[11px] text-slate-500">3:1 aspect ratio (or 1080 × 450 px)</div>
            </div>
            <div>
              <div className="text-slate-400">Minimum Crisp Width</div>
              <div className="font-mono font-semibold text-white mt-0.5">720 × 240 px</div>
              <div className="text-[11px] text-slate-500">Keep key text centered (48 px margin)</div>
            </div>
            <div>
              <div className="text-slate-400">Format &amp; Max Size</div>
              <div className="font-mono font-semibold text-white mt-0.5">PNG / JPG / WebP</div>
              <div className="text-[11px] text-slate-500">Up to 2 MB file size</div>
            </div>
          </div>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300"
          >
            {uploadError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-300">
              Banner Image Upload
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileSelected}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 text-amber-400" />
                <span>{imageDataUrl ? 'Replace Banner Image' : 'Choose Image File'}</span>
              </button>
              {imageDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setImageDataUrl(null);
                    setImageWidth(null);
                    setImageHeight(null);
                    setActive(false);
                  }}
                  className="h-10 px-3.5 rounded-lg border border-red-500/35 hover:bg-red-500/10 text-xs font-semibold text-red-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
              {imageWidth && imageHeight && (
                <span
                  className={`text-xs font-mono ${
                    isMobileFriendlyRatio ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  Detected: {imageWidth} × {imageHeight} px{' '}
                  {isMobileFriendlyRatio ? '(Mobile Optimal)' : '(Aim for ~3:1 ratio)'}
                </span>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="root-banner-alt"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Accessible Title / Alt Description
            </label>
            <input
              id="root-banner-alt"
              type="text"
              maxLength={120}
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              placeholder="e.g. ₹1,000 Welcome Bonus Promotion"
              className="w-full h-10 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="bg-[#0F172A] border border-white/[0.08] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-white">Banner Visibility Status</div>
              <div className={`text-xs mt-0.5 font-mono ${scheduleStatusClass}`}>
                {scheduleStatusText}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={active}
              onClick={() => setActive((prev) => !prev)}
              className={`h-10 px-4 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300 hover:bg-emerald-600/30'
                  : 'bg-slate-800 border-white/[0.12] text-slate-300 hover:bg-slate-700'
              }`}
            >
              {active ? 'Active (Enabled)' : 'Inactive (Disabled)'}
            </button>
          </div>

          <div className="bg-[#0F172A] border border-white/[0.08] rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Clock className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Timer &amp; Scheduling Options (Optional)</span>
              </div>
              <button
                type="button"
                onClick={clearSchedule}
                className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
              >
                Clear Timer
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applyDurationPreset(60 * 60 * 1000)}
                className="px-3 py-1.5 rounded-lg bg-[#161F33] hover:bg-slate-800 border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Next 1 Hour
              </button>
              <button
                type="button"
                onClick={() => applyDurationPreset(6 * 60 * 60 * 1000)}
                className="px-3 py-1.5 rounded-lg bg-[#161F33] hover:bg-slate-800 border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Next 6 Hours
              </button>
              <button
                type="button"
                onClick={() => applyDurationPreset(24 * 60 * 60 * 1000)}
                className="px-3 py-1.5 rounded-lg bg-[#161F33] hover:bg-slate-800 border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Next 24 Hours
              </button>
              <button
                type="button"
                onClick={() => applyDurationPreset(7 * 24 * 60 * 60 * 1000)}
                className="px-3 py-1.5 rounded-lg bg-[#161F33] hover:bg-slate-800 border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Next 7 Days
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="root-banner-starts-at"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Start Date &amp; Time
                </label>
                <input
                  id="root-banner-starts-at"
                  type="datetime-local"
                  value={startsAtInput}
                  onChange={(e) => setStartsAtInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label
                  htmlFor="root-banner-ends-at"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  End / Expiry Date &amp; Time
                </label>
                <input
                  id="root-banner-ends-at"
                  type="datetime-local"
                  value={endsAtInput}
                  onChange={(e) => setEndsAtInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="h-11 px-6 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Publishing Live...' : 'Save & Publish Banner'}
            </button>
          </div>
        </form>
      </section>

      <section className="xl:col-span-5 bg-[#161F33] border border-white/[0.08] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-white">
            Player Login Mobile Preview
          </h3>
          <span className="text-xs font-mono text-slate-400">Max 448 px container</span>
        </div>

        <div className="rounded-2xl bg-[#0E0B1F] border border-indigo-300/[0.14] p-4 space-y-3">
          {imageDataUrl ? (
            <div className="w-full rounded-xl overflow-hidden border border-indigo-300/[0.18] bg-[#120E28]">
              <img
                src={imageDataUrl}
                alt={altText || 'Login Banner Preview'}
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-40 object-cover block"
              />
            </div>
          ) : (
            <div className="w-full h-28 rounded-xl border border-dashed border-white/[0.16] bg-[#120E28] flex flex-col items-center justify-center text-center px-4">
              <ImageIcon className="w-6 h-6 text-slate-500 mb-1.5" />
              <span className="text-xs text-slate-400">
                No banner uploaded · Space collapses cleanly on login screen
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#161130] border border-amber-400/35 flex items-center justify-center text-xs font-bold text-amber-300">
                WZ
              </div>
              <span className="font-display text-sm font-bold text-white">Web Zone</span>
            </div>
            <span className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-bold">
              अभी साइन इन करें
            </span>
          </div>

          <div className="rounded-xl bg-[#1A1536] border border-indigo-300/[0.12] p-3 text-center text-xs text-indigo-200/70">
            3D Promo Banner &amp; Login Form appear below
          </div>
        </div>

        <div className="text-xs text-slate-400 space-y-1">
          <div>
            Draft visibility right now:{' '}
            <span
              className={
                isLoginBannerVisible(draftConfig, nowMs)
                  ? 'text-emerald-400 font-semibold'
                  : 'text-slate-300 font-semibold'
              }
            >
              {isLoginBannerVisible(draftConfig, nowMs) ? 'Visible' : 'Hidden'}
            </span>
          </div>
          {bannerConfig?.updatedAt ? (
            <div className="text-slate-500">
              Last saved: {new Date(bannerConfig.updatedAt).toLocaleString()}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
};

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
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
  const [authStatus, setAuthStatus] = useState<{
    configured: boolean;
    envManaged: boolean;
    loading: boolean;
  }>({ configured: true, envManaged: false, loading: true });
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
    Partial<Record<GameMode, 'big' | 'small' | 'green' | 'purple' | 'red' | null>>
  >({});
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // User balance adjustment modal state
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
      const res = await fetch('/api/admin/auth-status', {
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
      const res = await fetch('/api/admin/overview', {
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
      const res = await fetch(endpoint, {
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
      const res = await fetch('/api/admin/mode-control', {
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

  function handleToggleNumberOverride(num: number) {
    const currentOverride = activeExposure?.manualOverrideNumber ?? null;
    setQuickOverrideGroup((prev) => ({ ...prev, [selectedMode]: null }));
    if (currentOverride === num) {
      handleModeControl({ manualOverrideNumber: null });
    } else {
      handleModeControl({ manualOverrideNumber: num });
    }
  }

  function handleToggleCategoryOverride(
    category: 'big' | 'small' | 'green' | 'purple' | 'red',
  ) {
    const candidateMap: Record<typeof category, number[]> = {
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
      const res = await fetch('/api/admin/trigger-round', {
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
          ? [data.settled, ...prev.settledRounds.filter((r) => !(r.mode === data.settled.mode && r.periodId === data.settled.periodId))]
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
      const res = await fetch(`/api/admin/users/${adjustUser.id}/adjust`, {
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
      const res = await fetch(`/api/admin/users/${u.id}/adjust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setActionMsg({
          type: 'ok',
          text: `${u.username} is now ${nextStatus}.`,
        });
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
      const res = await fetch(`/api/admin/withdrawals/${id}/process`, {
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
      const res = await fetch(`/api/admin/deposits/${id}/process`, {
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
      const res = await fetch('/api/admin/redeem-codes', {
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
      const res = await fetch(`/api/admin/redeem-codes/${id}`, {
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
      const res = await fetch('/api/admin/settings/turnover', {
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
      const res = await fetch('/api/admin/login-banner', {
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

  const activeExposure = useMemo(() => {
    const cached = exposureByMode[selectedMode];
    if (cached) return cached;
    return overview?.exposures.find((e) => e.mode === selectedMode);
  }, [exposureByMode, overview, selectedMode]);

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
      <div className="min-h-screen bg-[#0F172A] text-slate-100 flex flex-col">
        <header className="border-b border-white/[0.08] bg-[#0F172A]">
          <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
            <span className="font-display text-lg font-bold text-white">
              Web Zone Admin
            </span>
            <button
              type="button"
              onClick={onBackToApp}
              className="text-sm font-medium text-slate-300 hover:text-white flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Web Zone
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-6 py-12">
          <div className="w-full max-w-md bg-[#161F33] border border-white/[0.08] rounded-xl p-8 space-y-6">
            <div className="space-y-2">
              <div className="w-11 h-11 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                {authStatus.configured ? (
                  <Lock className="w-5 h-5" />
                ) : (
                  <KeyRound className="w-5 h-5" />
                )}
              </div>
              <h1 className="font-display text-2xl font-bold text-white">
                {authStatus.loading
                  ? 'Checking Admin Access...'
                  : authStatus.configured
                    ? 'Admin Console Sign In'
                    : 'Claim Admin Passcode'}
              </h1>
              <p className="text-sm text-slate-400">
                {authStatus.configured
                  ? 'Enter your administrator passcode to manage active periods, payout optimization, user wallets, and withdrawals.'
                  : 'First-time setup: create a secure administrator passcode (minimum 6 characters) to lock and protect the Web Zone Admin Console.'}
              </p>
            </div>

            {authError && (
              <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">
                {authError}
              </div>
            )}

            <form onSubmit={handleAdminAuth} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-passcode"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  {authStatus.configured ? 'Admin Passcode' : 'Create Admin Passcode'}
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  minLength={6}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter at least 6 characters"
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting || authStatus.loading}
                className="w-full h-11 px-5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                {authSubmitting
                  ? 'Verifying...'
                  : authStatus.configured
                    ? 'Unlock Admin Console'
                    : 'Claim & Open Admin Console'}
              </button>
            </form>
          </div>
        </main>
      </div>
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
      {/* Left Sidebar */}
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
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-6 border-b border-white/[0.08] bg-[#111827] flex items-center justify-between gap-6">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-slate-400 hidden sm:inline">Operations</span>
            <span className="text-slate-600 hidden sm:inline">/</span>
            <span className="font-semibold text-white truncate">{sectionLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onBackToApp}
              className="lg:hidden h-9 px-3 rounded-lg border border-white/[0.1] text-xs font-medium text-slate-200"
            >
              User App
            </button>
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
          {/* KPI Strip */}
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
                  (overview?.kpis.totalHouseNet ?? 0) >= 0
                    ? 'text-emerald-400'
                    : 'text-red-400'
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

          {/* SECTION 0: LIVE USER TRACKING & GAMING SESSIONS */}
          {section === 'live' && (
            <div className="space-y-6">
              {/* Mode-by-Mode Live Activity */}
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
                          {(mb?.ongoingStakes ?? r?.totalPool ?? 0).toFixed(2)} CR ({mb?.betsCount ?? r?.totalBetsCount ?? 0})
                        </span>
                      </div>
                      <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between">
                        <span className="font-mono text-[11px] text-slate-500">
                          #{r?.periodId.slice(-4) ?? '----'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMode(cfg.mode);
                            setSection('rounds');
                          }}
                          className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                        >
                          Control Outcome →
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Active Player Sessions Table */}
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
                                <span className="font-medium text-sm text-white">
                                  {sess.username}
                                </span>
                                {sess.connectionCount > 1 && (
                                  <span className="text-[11px] font-mono text-slate-400">
                                    ({sess.connectionCount} tabs)
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 capitalize text-slate-300">
                              {sess.currentView}
                            </td>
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
          )}

          {/* SECTION 1: ROUNDS & AUTOMATED PAYOUT OPTIMIZER */}
          {section === 'rounds' && (
            <div className="space-y-6">
              {/* Mode Tabs (30 Sec, 1 Min, 3 Min, 5 Min) */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#161F33] border border-white/[0.08] rounded-lg">
                  {GAME_MODES.map((cfg) => {
                    const r = activeRounds.find((item) => item.mode === cfg.mode);
                    const modeExp =
                      exposureByMode[cfg.mode] ??
                      overview?.exposures.find((e) => e.mode === cfg.mode);
                    const active = selectedMode === cfg.mode;
                    return (
                      <button
                        key={cfg.mode}
                        type="button"
                        onClick={() => setSelectedMode(cfg.mode)}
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
                    onClick={() => handleTriggerRound()}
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
                    exposureByMode[cfg.mode] ??
                    overview?.exposures.find((e) => e.mode === cfg.mode);
                  const latestResult = allSettledRounds.find((sr) => sr.mode === cfg.mode);
                  const isSelected = selectedMode === cfg.mode;
                  return (
                    <button
                      key={cfg.mode}
                      type="button"
                      onClick={() => setSelectedMode(cfg.mode)}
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
                              latestResult.winningSize ??
                              getWinningSize(latestResult.winningNumber)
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

              {/* Algorithm Control & Active Period Summary */}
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
                    <div className="text-xs font-medium text-slate-300">
                      Result Resolution Algorithm
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleModeControl({ resolutionMode: 'AUTO_OPTIMIZE' })}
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
                        onClick={() => handleModeControl({ resolutionMode: 'FAIR_RNG' })}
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
                      Auto-Optimize continuously evaluates live wager volumes across 0–9 and automatically selects the winning outcome with the lowest total payout liability.
                    </p>
                  </div>

                  <div className="pt-4 border-t border-white/[0.08] space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Round Total Pool</span>
                      <span className="font-mono font-semibold text-white">
                        {(activeExposure?.totalPool ?? 0).toFixed(2)} CR ({activeExposure?.totalBetsCount ?? 0} bets)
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
                      {activeExposure?.manualOverrideNumber !== null &&
                      activeExposure?.manualOverrideNumber !== undefined ? (
                        <span className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-amber-400">
                            Locked #{activeExposure.manualOverrideNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setQuickOverrideGroup((prev) => ({ ...prev, [selectedMode]: null }));
                              handleModeControl({ manualOverrideNumber: null });
                            }}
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

                {/* Direct Outcome Selection Grid (Big, Small, Colors, 0-9) */}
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
                    {activeExposure?.manualOverrideNumber !== null &&
                    activeExposure?.manualOverrideNumber !== undefined ? (
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-amber-300">
                          Locked #{activeExposure.manualOverrideNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickOverrideGroup((prev) => ({ ...prev, [selectedMode]: null }));
                            handleModeControl({ manualOverrideNumber: null });
                          }}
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

                  {/* Big / Small Quick Selection */}
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-300">Big / Small</div>
                    <div className="grid grid-cols-2 gap-3">
                      {(() => {
                        const lockedNum = activeExposure?.manualOverrideNumber ?? null;
                        const isBigActive = lockedNum !== null && lockedNum >= 5;
                        const isSmallActive = lockedNum !== null && lockedNum <= 4;
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleCategoryOverride('big')}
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
                              onClick={() => handleToggleCategoryOverride('small')}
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
                          </>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Color Quick Selection */}
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-300">Colors</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {(() => {
                        const lockedNum = activeExposure?.manualOverrideNumber ?? null;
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

                        return colorTiles.map((ct) => {
                          const isColorActive = lockedColors.includes(ct.key);
                          return (
                            <button
                              key={ct.key}
                              type="button"
                              onClick={() => handleToggleCategoryOverride(ct.key)}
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
                        });
                      })()}
                    </div>
                  </div>

                  {/* Numbers 0–9 Direct Selection Grid */}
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
                            onClick={() => handleToggleNumberOverride(num)}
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
                                {isOverridden
                                  ? 'Locked'
                                  : isRecommended
                                    ? 'Optimal'
                                    : sizeLabel}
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

                  {/* Quick Settle Bar for Locked Outcome */}
                  {activeExposure?.manualOverrideNumber !== null &&
                    activeExposure?.manualOverrideNumber !== undefined && (
                      <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-slate-300">
                          Ready to settle {getModeConfig(selectedMode).label} with{' '}
                          <span className="font-mono font-bold text-amber-300">
                            #{activeExposure.manualOverrideNumber}
                          </span>{' '}
                          ({getWinningColors(activeExposure.manualOverrideNumber).map((c) => c.toUpperCase()).join(' + ')} ·{' '}
                          {activeExposure.manualOverrideNumber >= 5 ? 'BIG' : 'SMALL'})
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTriggerRound(activeExposure.manualOverrideNumber!)}
                          className="h-9 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Settle with #{activeExposure.manualOverrideNumber} Now</span>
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
                      Separate settled period history, resolution source, and house P&amp;L for {getModeConfig(selectedMode).label} rounds.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-400">
                    Showing {Math.min(20, selectedModeSettled.length)} of {selectedModeSettled.length} settled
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
                              <td className="py-3 px-6 font-mono text-slate-200">
                                {r.periodId}
                              </td>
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
          )}

          {/* SECTION 2: USERS & BALANCES */}
          {section === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search username or email..."
                    className="w-full h-10 pl-10 pr-3.5 rounded-lg bg-[#161F33] border border-white/[0.08] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
                {filteredUsers.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-slate-400">
                    No matching player accounts found.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                          <th className="py-3 px-6">User</th>
                          <th className="py-3 px-4">Referral Code</th>
                          <th className="py-3 px-4 text-right">Ref. Earned</th>
                          <th className="py-3 px-4 text-right">Balance</th>
                          <th className="py-3 px-4 text-right">Spent</th>
                          <th className="py-3 px-4 text-right">Wagered</th>
                          <th className="py-3 px-4 text-right">Won</th>
                          <th className="py-3 px-4">Turnover</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-6 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {filteredUsers.map((u) => {
                          const elig = u.withdrawalEligibility;
                          return (
                            <tr key={u.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 px-6">
                                <div className="font-medium text-white">{u.username}</div>
                                <div className="text-xs text-slate-400">
                                  {u.email}
                                  {u.referredByCode ? ` · Ref: ${u.referredByCode}` : ''}
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-violet-300">
                                {u.referralCode}
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-xs text-slate-300">
                                ₹{(u.referralEarnings ?? 0).toFixed(0)} / ₹{REFERRAL_MAX_CUMULATIVE_EARNINGS}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold text-white">
                                {u.balance.toFixed(2)} CR
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-amber-300">
                                {(u.totalSpent ?? u.totalWagered ?? 0).toFixed(2)} CR
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-slate-300">
                                {u.totalWagered.toFixed(2)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-emerald-400">
                                {u.totalWon.toFixed(2)}
                              </td>
                              <td className="py-3 px-4 text-xs font-mono">
                                {elig && elig.requiredTurnover > 0 ? (
                                  <span className={elig.eligible ? 'text-emerald-400' : 'text-amber-300'}>
                                    {elig.completedTurnover.toFixed(0)} / {elig.requiredTurnover.toFixed(0)} CR
                                  </span>
                                ) : (
                                  <span className="text-slate-500">No lock</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-xs font-semibold">
                                {u.status === 'active' ? (
                                  <span className="text-emerald-400">Active</span>
                                ) : (
                                  <span className="text-red-400">Suspended</span>
                                )}
                              </td>
                            <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustUser(u);
                                  setAdjustDelta('500');
                                  setAdjustReason('Admin balance adjustment');
                                }}
                                className="px-3 py-1.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.06] text-xs font-medium text-white cursor-pointer"
                              >
                                <Sliders className="w-3.5 h-3.5 inline mr-1" />
                                Adjust
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleUserStatus(u)}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                                  u.status === 'active'
                                    ? 'border-red-500/30 text-red-300 hover:bg-red-500/10'
                                    : 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10'
                                }`}
                              >
                                  {u.status === 'active' ? 'Suspend' : 'Activate'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 2B: UPI DEPOSITS & 2-MINUTE ROTATION */}
          {section === 'deposits' && (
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
                    onClick={() => setDepFilter(f.key)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      depFilter === f.key
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
                {filteredDeposits.length === 0 ? (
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
                        {filteredDeposits.map((d) => (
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
                            <td className="py-3 px-4 font-mono text-xs text-slate-200">
                              {d.utr || '—'}
                            </td>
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
                              {d.status === 'REJECTED' && (
                                <span className="text-red-400">Rejected</span>
                              )}
                            </td>
                            <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                              {d.status === 'PENDING_VERIFICATION' || d.status === 'AWAITING_UTR' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleProcessDeposit(d.id, 'APPROVE')}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    Approve &amp; Credit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleProcessDeposit(d.id, 'REJECT')}
                                    className="px-3 py-1.5 rounded-lg border border-red-500/40 hover:bg-red-500/10 text-xs font-semibold text-red-300 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    Reject
                                  </button>
                                </>
                              ) : (
                                <span className="text-xs text-slate-500">
                                  {d.adminNote || 'Processed'}
                                </span>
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
          )}

          {/* SECTION 3: WITHDRAWALS QUEUE */}
          {section === 'withdrawals' && (
            <div className="space-y-4">
              <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-white">
                    Mandatory Deposit Wagering Requirement (Turnover)
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Players must wager (Approved Deposits × Multiplier) in bet history before requesting withdrawals.
                  </div>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleUpdateTurnover(Number(turnoverInput));
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  {[1, 1.5, 2, 3, 5].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={savingTurnover}
                      onClick={() => handleUpdateTurnover(preset)}
                      className={`h-9 px-3 rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer ${
                        (overview?.turnoverMultiplier ?? 1) === preset
                          ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                          : 'bg-[#0B1120] border-white/[0.1] text-slate-300 hover:text-white'
                      }`}
                    >
                      {preset}x
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={0.5}
                    value={turnoverInput}
                    onChange={(e) => setTurnoverInput(e.target.value)}
                    aria-label="Custom turnover multiplier"
                    className="w-20 h-9 px-2.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="submit"
                    disabled={savingTurnover}
                    className="h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                  >
                    {savingTurnover ? 'Saving...' : 'Save'}
                  </button>
                </form>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#161F33] border border-white/[0.08] rounded-lg w-fit">
                {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setWdFilter(f)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      wdFilter === f
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f === 'ALL'
                      ? 'All'
                      : f.charAt(0) + f.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>

              <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
                {filteredWithdrawals.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-slate-400">
                    No withdrawal requests match the selected filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                          <th className="py-3 px-6">User</th>
                          <th className="py-3 px-4">Method &amp; Destination</th>
                          <th className="py-3 px-4">Turnover Status</th>
                          <th className="py-3 px-4 text-right">Amount</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-6 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {filteredWithdrawals.map((w) => {
                          const wdUser = overview?.users.find((u) => u.id === w.userId);
                          const elig = wdUser?.withdrawalEligibility;
                          return (
                            <tr key={w.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 px-6">
                                <div className="font-medium text-white">{w.username}</div>
                                <div className="text-xs text-slate-400">
                                  {new Date(w.createdAt).toLocaleString()}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-xs">
                                <div className="text-slate-200 font-medium">{w.method}</div>
                                <div className="text-slate-400 font-mono">{w.destination}</div>
                              </td>
                              <td className="py-3 px-4 text-xs font-mono">
                                {elig && elig.requiredTurnover > 0 ? (
                                  <span
                                    className={
                                      elig.eligible ? 'text-emerald-400' : 'text-amber-300'
                                    }
                                  >
                                    {elig.eligible ? 'Met' : `Short ${elig.remainingTurnover.toFixed(2)} CR`} (
                                    {elig.completedTurnover.toFixed(0)}/{elig.requiredTurnover.toFixed(0)})
                                  </span>
                                ) : (
                                  <span className="text-emerald-400">Eligible</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold text-white">
                                {w.amount.toFixed(2)} CR
                              </td>
                              <td className="py-3 px-4 text-xs font-semibold">
                                {w.status === 'PENDING' && (
                                  <span className="text-amber-400">Pending</span>
                                )}
                                {w.status === 'APPROVED' && (
                                  <span className="text-emerald-400">Approved</span>
                                )}
                                {w.status === 'REJECTED' && (
                                  <span className="text-red-400">Rejected</span>
                                )}
                              </td>
                              <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                                {w.status === 'PENDING' ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleProcessWithdrawal(w.id, 'APPROVE')}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleProcessWithdrawal(w.id, 'REJECT')}
                                      className="px-3 py-1.5 rounded-lg border border-red-500/40 hover:bg-red-500/10 text-xs font-semibold text-red-300 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                      Reject &amp; Refund
                                    </button>
                                  </>
                                ) : (
                                  <span className="text-xs text-slate-500">
                                    {w.adminNote || 'Processed'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3B: REFERRAL TRACKING */}
          {section === 'referrals' && (
            <div className="space-y-4">
              <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-400">Total Referral Rewards Paid</div>
                  <div className="font-mono text-2xl font-bold text-emerald-400 mt-0.5">
                    ₹{(overview?.kpis.totalReferralRewards ?? 0).toFixed(2)} CR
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
                {(overview?.referrals ?? []).length === 0 ? (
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
                        {(overview?.referrals ?? []).map((r) => (
                          <tr key={r.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 px-6 font-medium text-white">
                              {r.referrerUsername}
                            </td>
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
          )}

          {/* SECTION 3C: REDEEM CODES */}
          {section === 'redeem' && (
            <div className="space-y-6">
              {/* Status Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
                  <div className="text-xs text-slate-400">Active Redeem Codes</div>
                  <div className="font-mono text-2xl font-bold text-emerald-400 mt-1">
                    {redeemStats.active}
                  </div>
                </div>
                <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
                  <div className="text-xs text-slate-400">Claimed Codes</div>
                  <div className="font-mono text-2xl font-bold text-sky-400 mt-1">
                    {redeemStats.claimed}
                  </div>
                </div>
                <div className="bg-[#161F33] border border-white/[0.08] rounded-xl p-4">
                  <div className="text-xs text-slate-400">Expired Codes</div>
                  <div className="font-mono text-2xl font-bold text-slate-400 mt-1">
                    {redeemStats.expired}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Generator Form */}
                <section className="lg:col-span-4 bg-[#161F33] border border-white/[0.08] rounded-xl p-6 space-y-5">
                  <div className="pb-4 border-b border-white/[0.08]">
                    <h2 className="font-display text-base font-semibold text-white">
                      Generate Redeem Code
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Set a custom credit reward and exact expiry timestamp.
                    </p>
                  </div>

                  <form onSubmit={handleCreateRedeemCode} className="space-y-4">
                    <div>
                      <label
                        htmlFor="rc-amount"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Reward Amount (CR)
                      </label>
                      <input
                        id="rc-amount"
                        type="number"
                        min={1}
                        max={100000}
                        step="0.01"
                        required
                        value={redeemAmount}
                        onChange={(e) => setRedeemAmount(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-sm text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rc-expiry"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Expiry Timestamp
                      </label>
                      <input
                        id="rc-expiry"
                        type="datetime-local"
                        required
                        value={redeemExpiryInput}
                        onChange={(e) => setRedeemExpiryInput(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-xs text-white focus:outline-none focus:border-amber-500"
                      />
                      <div className="grid grid-cols-3 gap-1.5 mt-2">
                        {[
                          { label: '+1 Hour', ms: 60 * 60 * 1000 },
                          { label: '+24 Hours', ms: 24 * 60 * 60 * 1000 },
                          { label: '+7 Days', ms: 7 * 24 * 60 * 60 * 1000 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              setRedeemExpiryInput(toLocalDatetimeInputValue(Date.now() + preset.ms))
                            }
                            className="h-8 rounded-lg bg-[#0F172A] border border-white/[0.08] hover:border-white/[0.2] text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="rc-custom-code"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Custom Code (Optional)
                      </label>
                      <input
                        id="rc-custom-code"
                        type="text"
                        maxLength={24}
                        value={redeemCustomCode}
                        onChange={(e) => setRedeemCustomCode(e.target.value.toUpperCase())}
                        placeholder="Leave blank to auto-generate (e.g. WZ-8A2F...)"
                        className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-sm text-white placeholder:text-slate-500 uppercase focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={redeemCreating}
                      className="w-full h-11 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{redeemCreating ? 'Generating...' : 'Generate Redeem Code'}</span>
                    </button>
                  </form>
                </section>

                {/* Overview Table */}
                <section className="lg:col-span-8 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1 p-1 bg-[#161F33] border border-white/[0.08] rounded-lg">
                      {(['ALL', 'ACTIVE', 'CLAIMED', 'EXPIRED'] as const).map((statusKey) => (
                        <button
                          key={statusKey}
                          type="button"
                          onClick={() => setRedeemFilter(statusKey)}
                          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            redeemFilter === statusKey
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {statusKey === 'ALL'
                            ? `All (${redeemStats.total})`
                            : statusKey === 'ACTIVE'
                              ? `Active (${redeemStats.active})`
                              : statusKey === 'CLAIMED'
                                ? `Claimed (${redeemStats.claimed})`
                                : `Expired (${redeemStats.expired})`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
                    {filteredRedeemCodes.length === 0 ? (
                      <div className="px-6 py-10 text-center text-sm text-slate-400">
                        No redeem codes match the selected filter.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                              <th className="py-3 px-5">Code</th>
                              <th className="py-3 px-4 text-right">Reward</th>
                              <th className="py-3 px-4">Status</th>
                              <th className="py-3 px-4">Expires At</th>
                              <th className="py-3 px-4">Claimed By</th>
                              <th className="py-3 px-5 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.06] text-xs">
                            {filteredRedeemCodes.map((c) => {
                              const status = getRedeemCodeStatus(c);
                              return (
                                <tr key={c.id} className="hover:bg-white/[0.02]">
                                  <td className="py-3 px-5">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono font-semibold text-white">
                                        {c.code}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleCopyRedeemCode(c.id, c.code)}
                                        title="Copy code"
                                        className="text-slate-400 hover:text-white cursor-pointer"
                                      >
                                        {copiedRedeemId === c.id ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400">
                                    {c.amount.toFixed(2)} CR
                                  </td>
                                  <td className="py-3 px-4 font-semibold">
                                    {status === 'ACTIVE' && (
                                      <span className="text-emerald-400">Active</span>
                                    )}
                                    {status === 'CLAIMED' && (
                                      <span className="text-sky-400">Claimed</span>
                                    )}
                                    {status === 'EXPIRED' && (
                                      <span className="text-slate-400">Expired</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 font-mono text-slate-300">
                                    {new Date(c.expiresAt).toLocaleString()}
                                  </td>
                                  <td className="py-3 px-4 text-slate-300">
                                    {c.claimedByUsername ? (
                                      <div>
                                        <span className="text-white font-medium">
                                          {c.claimedByUsername}
                                        </span>
                                        {c.claimedAt && (
                                          <div className="text-[11px] text-slate-500">
                                            {new Date(c.claimedAt).toLocaleString()}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-500">—</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-5 text-right">
                                    {status !== 'CLAIMED' ? (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteRedeemCode(c.id, c.code)}
                                        className="px-2.5 py-1 rounded-md border border-red-500/35 hover:bg-red-500/10 text-red-300 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Delete</span>
                                      </button>
                                    ) : (
                                      <span className="text-slate-500">Locked</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {section === 'banner' && (
            <AdminLoginBannerEditor
              bannerConfig={liveLoginBanner ?? overview?.loginBanner ?? null}
              onSaveBanner={handleSaveLoginBanner}
            />
          )}

          {/* SECTION 4: ROUND & TRANSACTION LEDGER */}
          {section === 'ledger' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <section className="lg:col-span-7 bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-base font-semibold text-white">
                    Settled Rounds History
                  </h2>
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-white/[0.08] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setLedgerModeFilter('ALL')}
                      className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                        ledgerModeFilter === 'ALL'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      All
                    </button>
                    {GAME_MODES.map((cfg) => (
                      <button
                        key={cfg.mode}
                        type="button"
                        onClick={() => setLedgerModeFilter(cfg.mode)}
                        className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          ledgerModeFilter === cfg.mode
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {cfg.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                        <th className="py-2.5 px-5">Period</th>
                        <th className="py-2.5 px-3">Mode</th>
                        <th className="py-2.5 px-3">Win</th>
                        <th className="py-2.5 px-3">Source</th>
                        <th className="py-2.5 px-5 text-right">House Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] text-xs">
                      {ledgerSettled.slice(0, 35).map((r) => (
                        <tr key={`${r.mode}_${r.periodId}`} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 px-5 font-mono text-slate-200">
                            {r.periodId}
                          </td>
                          <td className="py-2.5 px-3 text-slate-400">{r.mode}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-white">
                            #{r.winningNumber}
                          </td>
                          <td className="py-2.5 px-3 text-slate-300">
                            {r.resolutionSource === 'AUTO_OPTIMIZE'
                              ? 'Auto-Opt'
                              : r.resolutionSource === 'MANUAL_OVERRIDE'
                                ? 'Manual'
                                : 'RNG'}
                          </td>
                          <td
                            className={`py-2.5 px-5 text-right font-mono font-semibold ${
                              r.houseNet >= 0 ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {r.houseNet >= 0 ? '+' : ''}
                            {r.houseNet.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="lg:col-span-5 bg-[#161F33] border border-white/[0.08] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-white/[0.08]">
                  <h2 className="font-display text-base font-semibold text-white">
                    Recent Wallet Transactions
                  </h2>
                </div>
                {(overview?.transactions ?? []).length === 0 ? (
                  <div className="px-6 py-8 text-xs text-slate-400">
                    No wallet transactions logged yet.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] max-h-[540px] overflow-y-auto">
                    {(overview?.transactions ?? []).slice(0, 40).map((t) => (
                      <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-white truncate">
                            {t.username} · {t.description}
                          </div>
                          <div className="text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                            <span>{new Date(t.createdAt).toLocaleTimeString()}</span>
                            {typeof t.balanceBefore === 'number' && (
                              <span className="font-mono text-slate-400">
                                {t.balanceBefore.toFixed(2)} → {t.balanceAfter.toFixed(2)} CR
                              </span>
                            )}
                            {typeof t.spentTokensDelta === 'number' && t.spentTokensDelta > 0 && (
                              <span className="font-mono text-amber-400/90">
                                Spent +{t.spentTokensDelta.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div
                          className={`font-mono font-semibold shrink-0 ${
                            t.amount > 0
                              ? 'text-emerald-400'
                              : t.amount < 0
                                ? 'text-red-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {t.amount > 0 ? `+${t.amount.toFixed(2)}` : t.amount.toFixed(2)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Balance Adjustment Modal */}
      {adjustUser && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#161F33] border border-white/[0.12] rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-lg font-semibold text-white">
                  Adjust Balance · {adjustUser.username}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAdjustUser(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-slate-400">
              Current Balance:{' '}
              <span className="font-mono font-semibold text-white">
                {adjustUser.balance.toFixed(2)} CR
              </span>
            </div>

            <form onSubmit={handleUserAdjust} className="space-y-4">
              <div>
                <label
                  htmlFor="adj-delta"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Credit (+) or Debit (-) Amount
                </label>
                <input
                  id="adj-delta"
                  type="number"
                  step="0.01"
                  required
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] font-mono text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label
                  htmlFor="adj-reason"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Audit Note
                </label>
                <input
                  id="adj-reason"
                  type="text"
                  maxLength={100}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustUser(null)}
                  className="h-10 px-4 rounded-lg border border-white/[0.1] text-xs font-medium text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white cursor-pointer"
                >
                  Apply Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
