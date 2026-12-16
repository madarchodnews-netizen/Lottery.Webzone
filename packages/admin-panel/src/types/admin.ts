import {
  AdminExposureSnapshot,
  AdminLiveStats,
  DepositRequest,
  LoginBannerConfig,
  RedeemCodeRecord,
  RedeemCodeStatus,
  ReferralRecord,
  SettledRound,
  UserPublic,
  WalletTransaction,
  WithdrawalRequest,
} from './game';

export type AdminSection =
  | 'live'
  | 'rounds'
  | 'users'
  | 'deposits'
  | 'withdrawals'
  | 'referrals'
  | 'redeem'
  | 'banner'
  | 'ledger';

export type QuickOverrideCategory = 'big' | 'small' | 'green' | 'purple' | 'red';

export interface AdminAuthStatus {
  configured: boolean;
  envManaged: boolean;
  loading: boolean;
}

export interface AdminOverviewData {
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

export function toLocalDatetimeInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`;
}

export function getRedeemCodeStatus(c: RedeemCodeRecord, nowMs: number = Date.now()): RedeemCodeStatus {
  if (c.claimedAt || c.claimedByUserId) return 'CLAIMED';
  if (c.expiresAt <= nowMs) return 'EXPIRED';
  return 'ACTIVE';
}

export function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
