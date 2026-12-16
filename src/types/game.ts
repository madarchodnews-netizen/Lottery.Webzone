export type GameMode = '30s' | '1Min' | '3Min' | '5Min';

export type WinColor = 'green' | 'red' | 'purple';

export type WinSize = 'big' | 'small';

export type BetType = 'color' | 'number' | 'size';

export type BetSelection =
  | 'green'
  | 'red'
  | 'purple'
  | 'big'
  | 'small'
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9';

export type RoundResolutionMode = 'AUTO_OPTIMIZE' | 'FAIR_RNG' | 'MANUAL_OVERRIDE';

export interface GameModeConfig {
  mode: GameMode;
  label: string;
  durationSec: number;
  lockThresholdSec: number;
  code: string;
}

export const GAME_MODES: GameModeConfig[] = [
  { mode: '30s', label: '30 Sec', durationSec: 30, lockThresholdSec: 5, code: '01' },
  { mode: '1Min', label: '1 Min', durationSec: 60, lockThresholdSec: 5, code: '02' },
  { mode: '3Min', label: '3 Min', durationSec: 180, lockThresholdSec: 10, code: '03' },
  { mode: '5Min', label: '5 Min', durationSec: 300, lockThresholdSec: 10, code: '05' },
];

export function getModeConfig(mode: GameMode): GameModeConfig {
  return GAME_MODES.find((m) => m.mode === mode) ?? GAME_MODES[0];
}

export function getWinningColors(num: number): WinColor[] {
  if (num === 0) return ['red', 'purple'];
  if (num === 5) return ['green', 'purple'];
  if (num === 1 || num === 3 || num === 7 || num === 9) return ['green'];
  return ['red'];
}

export function getWinningSize(num: number): WinSize {
  return num >= 5 ? 'big' : 'small';
}

export function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getDisplayMultiplier(betType: BetType, selection: BetSelection): number {
  if (betType === 'number') return 9;
  if (betType === 'size') return 2;
  if (selection === 'purple') return 4.5;
  return 2;
}

export function calculateBetPayout(
  betType: BetType,
  selection: BetSelection,
  stake: number,
  winningNumber: number,
): number {
  if (betType === 'number') {
    return Number(selection) === winningNumber ? roundCurrency(stake * 9) : 0;
  }
  if (betType === 'size') {
    return selection === getWinningSize(winningNumber) ? roundCurrency(stake * 2) : 0;
  }
  if (selection === 'green') {
    if (winningNumber === 1 || winningNumber === 3 || winningNumber === 7 || winningNumber === 9) {
      return roundCurrency(stake * 2);
    }
    if (winningNumber === 5) {
      return roundCurrency(stake * 1.5);
    }
    return 0;
  }
  if (selection === 'red') {
    if (winningNumber === 2 || winningNumber === 4 || winningNumber === 6 || winningNumber === 8) {
      return roundCurrency(stake * 2);
    }
    if (winningNumber === 0) {
      return roundCurrency(stake * 1.5);
    }
    return 0;
  }
  if (selection === 'purple') {
    if (winningNumber === 0 || winningNumber === 5) {
      return roundCurrency(stake * 4.5);
    }
    return 0;
  }
  return 0;
}

export const DEFAULT_TURNOVER_MULTIPLIER = 1;

export interface WithdrawalEligibility {
  turnoverMultiplier: number;
  totalApprovedDeposits: number;
  requiredTurnover: number;
  completedTurnover: number;
  remainingTurnover: number;
  eligible: boolean;
}

export interface UserPublic {
  id: string;
  username: string;
  email: string;
  balance: number;
  totalWagered: number;
  totalSpent?: number;
  totalWon: number;
  status: 'active' | 'suspended';
  isGuest?: boolean;
  referralCode: string;
  referralEarnings: number;
  referredByCode?: string;
  withdrawalEligibility?: WithdrawalEligibility;
  createdAt: number;
}

export interface LivePlayerSession {
  userId: string;
  username: string;
  balance: number;
  currentMode: GameMode;
  currentView: 'arena' | 'history' | 'financials';
  connectionCount: number;
  connectedAt: number;
  lastActiveAt: number;
  activeRoundStakes: number;
  activeBetsCount: number;
  activeModesPlaying: GameMode[];
}

export interface AdminLiveStats {
  activePlayersCount: number;
  activeBettingPlayersCount: number;
  totalOngoingStakes: number;
  totalOngoingBetsCount: number;
  totalUserLiquidity: number;
  modeBreakdown: Record<
    GameMode,
    { onlineCount: number; ongoingStakes: number; betsCount: number }
  >;
  liveSessions: LivePlayerSession[];
  updatedAt: number;
}

export interface RoundPublic {
  periodId: string;
  mode: GameMode;
  durationSec: number;
  lockThresholdSec: number;
  startTime: number;
  endTime: number;
  remainingSec: number;
  locked: boolean;
  totalBetsCount: number;
  totalPool: number;
  status: 'ACTIVE' | 'SETTLED';
}

export interface SettledRound {
  periodId: string;
  mode: GameMode;
  winningNumber: number;
  winningColors: WinColor[];
  winningSize?: WinSize;
  totalPool: number;
  totalPayout: number;
  houseNet: number;
  betsCount: number;
  resolutionSource: RoundResolutionMode;
  settledAt: number;
}

export interface BetRecord {
  id: string;
  periodId: string;
  mode: GameMode;
  userId: string;
  username: string;
  betType: BetType;
  selection: BetSelection;
  amount: number;
  multiplier: number;
  potentialPayout: number;
  payout: number;
  status: 'PENDING' | 'WON' | 'LOST';
  createdAt: number;
  settledAt?: number;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  username: string;
  amount: number;
  method: 'UPI' | 'Bank Transfer' | 'USDT (TRC20)';
  destination: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote?: string;
  createdAt: number;
  processedAt?: number;
}

export const UPI_ROTATION_IDS = [
  'Rakeshrishi61292@okhdfcbank',
  '999696ra@finobank',
] as const;

export const UPI_ROTATION_INTERVAL_MS = 120_000;
export const DEPOSIT_MIN_AMOUNT = 100;
export const DEPOSIT_MAX_AMOUNT = 50_000;
export const DEPOSIT_PRESETS = [100, 500, 1000, 5000, 50000] as const;

export interface UpiRotationState {
  activeUpiId: string;
  activeIndex: number;
  slotId: string;
  remainingSec: number;
  nextRotationAt: number;
}

export function getActiveUpiRotation(nowMs: number = Date.now()): UpiRotationState {
  const slotIndex = Math.floor(nowMs / UPI_ROTATION_INTERVAL_MS);
  const activeIndex = ((slotIndex % UPI_ROTATION_IDS.length) + UPI_ROTATION_IDS.length) % UPI_ROTATION_IDS.length;
  const nextRotationAt = (slotIndex + 1) * UPI_ROTATION_INTERVAL_MS;
  const remainingSec = Math.max(0, Math.ceil((nextRotationAt - nowMs) / 1000));
  return {
    activeUpiId: UPI_ROTATION_IDS[activeIndex],
    activeIndex,
    slotId: String(slotIndex),
    remainingSec,
    nextRotationAt,
  };
}

export type DepositStatus =
  | 'AWAITING_UTR'
  | 'PENDING_VERIFICATION'
  | 'APPROVED'
  | 'REJECTED';

export interface DepositRequest {
  id: string;
  userId: string;
  username: string;
  amount: number;
  upiId: string;
  rotationSlot: string;
  referenceToken: string;
  upiIntentUrl: string;
  utr?: string;
  status: DepositStatus;
  adminNote?: string;
  createdAt: number;
  utrSubmittedAt?: number;
  processedAt?: number;
}

export type TransactionType =
  | 'SIGNUP_BONUS'
  | 'DEPOSIT_APPROVED'
  | 'REFERRAL_BONUS'
  | 'REDEEM_CODE'
  | 'BET_PLACED'
  | 'BET_WON'
  | 'WITHDRAWAL_HOLD'
  | 'WITHDRAWAL_APPROVED'
  | 'WITHDRAWAL_REFUND'
  | 'ADMIN_CREDIT'
  | 'ADMIN_DEBIT';

export type RedeemCodeStatus = 'ACTIVE' | 'CLAIMED' | 'EXPIRED';

export interface RedeemCodeRecord {
  id: string;
  code: string;
  amount: number;
  expiresAt: number;
  createdAt: number;
  claimedByUserId?: string;
  claimedByUsername?: string;
  claimedAt?: number;
}

export const REFERRAL_MIN_QUALIFYING_DEPOSIT = 100;
export const REFERRAL_HIGH_TIER_DEPOSIT = 200;
export const REFERRAL_REWARD_BASE = 50;
export const REFERRAL_REWARD_TIER2 = 100;
export const REFERRAL_MAX_CUMULATIVE_EARNINGS = 1000;

export type ReferralStatus = 'REGISTERED' | 'QUALIFIED_REWARDED' | 'CAP_REACHED';

export interface ReferralRecord {
  id: string;
  referrerId: string;
  referrerUsername: string;
  referredUserId: string;
  referredUsername: string;
  referralCode: string;
  status: ReferralStatus;
  firstDepositId?: string;
  firstDepositAmount?: number;
  rewardAmount: number;
  registeredAt: number;
  qualifiedAt?: number;
  note?: string;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  username: string;
  type: TransactionType;
  amount: number;
  balanceBefore?: number;
  balanceAfter: number;
  spentTokensDelta?: number;
  totalSpentAfter?: number;
  description: string;
  createdAt: number;
}

export interface OutcomeExposure {
  number: number;
  colors: WinColor[];
  projectedPayout: number;
  houseNet: number;
  directNumberWager: number;
}

export interface AdminExposureSnapshot {
  mode: GameMode;
  periodId: string;
  remainingSec: number;
  locked: boolean;
  resolutionMode: 'AUTO_OPTIMIZE' | 'FAIR_RNG';
  manualOverrideNumber: number | null;
  totalPool: number;
  totalBetsCount: number;
  recommendedNumber: number;
  colorPools: {
    green: number;
    red: number;
    purple: number;
  };
  sizePools?: {
    big: number;
    small: number;
  };
  outcomes: OutcomeExposure[];
}

export interface RoundOutcomeNotice {
  id: string;
  periodId: string;
  mode: GameMode;
  winningNumber: number;
  winningColors: WinColor[];
  winningSize?: WinSize;
  outcome: 'WON' | 'LOST';
  totalStaked: number;
  totalPayout: number;
  betsCount: number;
  settledAt: number;
}

export interface PayoutRuleRow {
  selection: string;
  condition: string;
  multiplier: string;
  exampleStake: number;
  exampleReturn: number;
}

export const PAYOUT_RULES: PayoutRuleRow[] = [
  {
    selection: 'Green',
    condition: 'Outcome is 1, 3, 7, or 9',
    multiplier: '2.00x',
    exampleStake: 100,
    exampleReturn: 200,
  },
  {
    selection: 'Green (Split)',
    condition: 'Outcome is 5 (Green + Purple)',
    multiplier: '1.50x',
    exampleStake: 100,
    exampleReturn: 150,
  },
  {
    selection: 'Red',
    condition: 'Outcome is 2, 4, 6, or 8',
    multiplier: '2.00x',
    exampleStake: 100,
    exampleReturn: 200,
  },
  {
    selection: 'Red (Split)',
    condition: 'Outcome is 0 (Red + Purple)',
    multiplier: '1.50x',
    exampleStake: 100,
    exampleReturn: 150,
  },
  {
    selection: 'Purple',
    condition: 'Outcome is 0 or 5',
    multiplier: '4.50x',
    exampleStake: 100,
    exampleReturn: 450,
  },
  {
    selection: 'Big',
    condition: 'Outcome is 5, 6, 7, 8, or 9',
    multiplier: '2.00x',
    exampleStake: 100,
    exampleReturn: 200,
  },
  {
    selection: 'Small',
    condition: 'Outcome is 0, 1, 2, 3, or 4',
    multiplier: '2.00x',
    exampleStake: 100,
    exampleReturn: 200,
  },
  {
    selection: 'Number (0–9)',
    condition: 'Exact number matches winning outcome',
    multiplier: '9.00x',
    exampleStake: 100,
    exampleReturn: 900,
  },
];

export interface LoginBannerConfig {
  imageDataUrl: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  altText?: string;
  active: boolean;
  startsAt: number | null;
  endsAt: number | null;
  updatedAt: number;
}

export function isLoginBannerVisible(
  banner: LoginBannerConfig | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!banner || !banner.active || !banner.imageDataUrl) return false;
  if (typeof banner.startsAt === 'number' && Number.isFinite(banner.startsAt) && nowMs < banner.startsAt) {
    return false;
  }
  if (typeof banner.endsAt === 'number' && Number.isFinite(banner.endsAt) && nowMs > banner.endsAt) {
    return false;
  }
  return true;
}

