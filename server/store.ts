import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BetRecord,
  DEFAULT_TURNOVER_MULTIPLIER,
  DepositRequest,
  GameMode,
  GAME_MODES,
  LoginBannerConfig,
  RedeemCodeRecord,
  ReferralRecord,
  SettledRound,
  TransactionType,
  UserPublic,
  WalletTransaction,
  WinColor,
  WinSize,
  WithdrawalEligibility,
  WithdrawalRequest,
  getWinningColors,
  getWinningSize,
  isLoginBannerVisible,
  roundCurrency,
} from '../src/types/game';
import { WebZoneDatabase } from './db';

export interface StoredUser extends UserPublic {
  passwordHash: string;
  referredByUserId?: string;
  depositTurnoverWagered?: number;
}

export interface ModeControlConfig {
  resolutionMode: 'AUTO_OPTIMIZE' | 'FAIR_RNG';
  manualOverrideNumber: number | null;
}

export interface StoreState {
  adminPasscodeHash: string | null;
  users: StoredUser[];
  referrals: ReferralRecord[];
  redeemCodes: RedeemCodeRecord[];
  bets: BetRecord[];
  settledRounds: SettledRound[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  transactions: WalletTransaction[];
  periodCounters: Record<GameMode, number>;
  modeControls: Record<GameMode, ModeControlConfig>;
  turnoverMultiplier: number;
}

export interface ApplyWalletTxParams {
  userId: string;
  type: TransactionType;
  amount: number;
  description: string;
  createdAt?: number;
  wageredDelta?: number;
  wonDelta?: number;
  turnoverDelta?: number;
  referralEarningsDelta?: number;
  txId?: string;
}

export function generateUniqueReferralCode(existingUsers: Pick<StoredUser, 'referralCode'>[]): string {
  const used = new Set(
    existingUsers
      .map((u) => (typeof u.referralCode === 'string' ? u.referralCode.toUpperCase() : ''))
      .filter(Boolean),
  );
  for (let i = 0; i < 32; i++) {
    const candidate = `WZ${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `WZ${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export function generateUniqueRedeemCode(existingCodes: Pick<RedeemCodeRecord, 'code'>[]): string {
  const used = new Set(
    existingCodes
      .map((c) => (typeof c.code === 'string' ? c.code.toUpperCase() : ''))
      .filter(Boolean),
  );
  for (let i = 0; i < 32; i++) {
    const candidate = `WZ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `WZ-${Date.now().toString(36).toUpperCase().slice(-8)}`;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_STORE_FILE = path.resolve(DATA_DIR, 'webzone-store.json');

if (!LEGACY_STORE_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store file path outside data directory.');
}

function createInitialSettledRounds(): SettledRound[] {
  const now = Date.now();
  const seeded: SettledRound[] = [];
  const sampleNums = [3, 8, 5, 1, 4, 0, 7, 2, 9, 6];
  const d = new Date(now);
  const dateStr = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(
    d.getUTCDate(),
  ).padStart(2, '0')}`;

  for (const cfg of GAME_MODES) {
    for (let i = 1; i <= 10; i++) {
      const num = sampleNums[(i + cfg.code.charCodeAt(1)) % sampleNums.length];
      const periodId = `${dateStr}${cfg.code}${String(i).padStart(4, '0')}`;
      seeded.push({
        periodId,
        mode: cfg.mode,
        winningNumber: num,
        winningColors: getWinningColors(num),
        winningSize: getWinningSize(num),
        totalPool: 0,
        totalPayout: 0,
        houseNet: 0,
        betsCount: 0,
        resolutionSource: 'AUTO_OPTIMIZE',
        settledAt: now - (11 - i) * cfg.durationSec * 1000,
      });
    }
  }
  return seeded.sort((a, b) => b.settledAt - a.settledAt);
}

function createDefaultState(): StoreState {
  return {
    adminPasscodeHash: null,
    users: [],
    referrals: [],
    redeemCodes: [],
    bets: [],
    settledRounds: createInitialSettledRounds(),
    deposits: [],
    withdrawals: [],
    transactions: [],
    periodCounters: {
      '30s': 10,
      '1Min': 10,
      '3Min': 10,
      '5Min': 10,
    },
    modeControls: {
      '30s': { resolutionMode: 'AUTO_OPTIMIZE', manualOverrideNumber: null },
      '1Min': { resolutionMode: 'AUTO_OPTIMIZE', manualOverrideNumber: null },
      '3Min': { resolutionMode: 'AUTO_OPTIMIZE', manualOverrideNumber: null },
      '5Min': { resolutionMode: 'AUTO_OPTIMIZE', manualOverrideNumber: null },
    },
    turnoverMultiplier: DEFAULT_TURNOVER_MULTIPLIER,
  };
}

function computeSpentTokensDelta(type: TransactionType, signedAmount: number): number {
  if (type === 'BET_PLACED' || type === 'WITHDRAWAL_HOLD' || type === 'ADMIN_DEBIT') {
    return roundCurrency(Math.abs(signedAmount));
  }
  if (type === 'WITHDRAWAL_REFUND') {
    return -roundCurrency(Math.abs(signedAmount));
  }
  return 0;
}

interface DbRow {
  [key: string]: unknown;
}

function mapUserRow(row: DbRow): StoredUser {
  return {
    id: String(row.id),
    username: String(row.username),
    email: String(row.email),
    passwordHash: String(row.passwordHash),
    balance: roundCurrency(Number(row.balance ?? 0)),
    totalWagered: roundCurrency(Number(row.totalWagered ?? 0)),
    totalSpent: roundCurrency(Number(row.totalSpent ?? 0)),
    totalWon: roundCurrency(Number(row.totalWon ?? 0)),
    status: row.status === 'suspended' ? 'suspended' : 'active',
    isGuest: Number(row.isGuest ?? 0) === 1,
    referralCode: String(row.referralCode),
    referralEarnings: roundCurrency(Number(row.referralEarnings ?? 0)),
    referredByCode: typeof row.referredByCode === 'string' && row.referredByCode ? row.referredByCode : undefined,
    referredByUserId:
      typeof row.referredByUserId === 'string' && row.referredByUserId ? row.referredByUserId : undefined,
    depositTurnoverWagered: roundCurrency(Number(row.depositTurnoverWagered ?? 0)),
    createdAt: Number(row.createdAt ?? Date.now()),
  };
}

function mapTransactionRow(row: DbRow): WalletTransaction {
  return {
    id: String(row.id),
    userId: String(row.userId),
    username: String(row.username),
    type: String(row.type) as TransactionType,
    amount: roundCurrency(Number(row.amount ?? 0)),
    balanceBefore: roundCurrency(Number(row.balanceBefore ?? 0)),
    balanceAfter: roundCurrency(Number(row.balanceAfter ?? 0)),
    spentTokensDelta: roundCurrency(Number(row.spentTokensDelta ?? 0)),
    totalSpentAfter: roundCurrency(Number(row.totalSpentAfter ?? 0)),
    description: String(row.description ?? ''),
    createdAt: Number(row.createdAt ?? Date.now()),
  };
}

export class PersistentStore {
  public readonly database: WebZoneDatabase;
  public state: StoreState;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    this.database = new WebZoneDatabase();
    this.state = this.load();
  }

  public runInTransaction<T>(fn: () => T): T {
    return this.database.runTransaction(fn);
  }

  private normalizeLegacyState(parsed: Partial<StoreState>): StoreState {
    const def = createDefaultState();
    const users: StoredUser[] = Array.isArray(parsed.users) ? parsed.users : [];
    const loadedDeposits = Array.isArray(parsed.deposits) ? parsed.deposits : [];
    const loadedWithdrawals = Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [];
    const loadedBets = Array.isArray(parsed.bets) ? parsed.bets : [];
    const loadedTransactions = Array.isArray(parsed.transactions) ? parsed.transactions : [];

    for (const u of users) {
      if (typeof u.referralCode !== 'string' || !u.referralCode.trim()) {
        u.referralCode = generateUniqueReferralCode(users);
      }
      if (typeof u.referralEarnings !== 'number' || !Number.isFinite(u.referralEarnings)) {
        u.referralEarnings = 0;
      }
      if (typeof u.depositTurnoverWagered !== 'number' || !Number.isFinite(u.depositTurnoverWagered)) {
        const approvedForUser = loadedDeposits.filter(
          (d) => d.userId === u.id && d.status === 'APPROVED',
        );
        if (approvedForUser.length > 0) {
          const earliestAt = Math.min(...approvedForUser.map((d) => d.processedAt ?? d.createdAt));
          u.depositTurnoverWagered = roundCurrency(
            loadedBets
              .filter((b) => b.userId === u.id && b.createdAt >= earliestAt)
              .reduce((sum, b) => sum + b.amount, 0),
          );
        } else {
          u.depositTurnoverWagered = 0;
        }
      }
      if (typeof u.totalSpent !== 'number' || !Number.isFinite(u.totalSpent)) {
        const heldOrApprovedWd = loadedWithdrawals
          .filter((w) => w.userId === u.id && w.status !== 'REJECTED')
          .reduce((sum, w) => sum + w.amount, 0);
        const adminDebits = loadedTransactions
          .filter((t) => t.userId === u.id && t.type === 'ADMIN_DEBIT')
          .reduce((sum, t) => sum + Math.abs(t.amount), 0);
        u.totalSpent = roundCurrency(Math.max(0, (u.totalWagered ?? 0) + heldOrApprovedWd + adminDebits));
      }
    }

    const loadedMultiplier =
      typeof parsed.turnoverMultiplier === 'number' &&
      Number.isFinite(parsed.turnoverMultiplier) &&
      parsed.turnoverMultiplier >= 0 &&
      parsed.turnoverMultiplier <= 20
        ? roundCurrency(parsed.turnoverMultiplier)
        : def.turnoverMultiplier;

    const normalizedPeriodCounters = { ...def.periodCounters, ...(parsed.periodCounters ?? {}) };
    const normalizedModeControls = { ...def.modeControls };
    for (const cfg of GAME_MODES) {
      const existing = parsed.modeControls?.[cfg.mode];
      normalizedModeControls[cfg.mode] = {
        resolutionMode:
          existing?.resolutionMode === 'FAIR_RNG' || existing?.resolutionMode === 'AUTO_OPTIMIZE'
            ? existing.resolutionMode
            : 'AUTO_OPTIMIZE',
        manualOverrideNumber:
          typeof existing?.manualOverrideNumber === 'number' &&
          Number.isInteger(existing.manualOverrideNumber) &&
          existing.manualOverrideNumber >= 0 &&
          existing.manualOverrideNumber <= 9
            ? existing.manualOverrideNumber
            : null,
      };
      if (
        typeof normalizedPeriodCounters[cfg.mode] !== 'number' ||
        !Number.isFinite(normalizedPeriodCounters[cfg.mode])
      ) {
        normalizedPeriodCounters[cfg.mode] = 10;
      }
    }

    // Backfill balanceBefore & spentTokensDelta for legacy JSON transactions chronologically
    const txAsc = [...loadedTransactions].sort((a, b) => a.createdAt - b.createdAt);
    const runningSpentByUser = new Map<string, number>();
    for (const tx of txAsc) {
      if (typeof tx.balanceBefore !== 'number' || !Number.isFinite(tx.balanceBefore)) {
        tx.balanceBefore = roundCurrency(tx.balanceAfter - tx.amount);
      }
      const spentDelta =
        typeof tx.spentTokensDelta === 'number' && Number.isFinite(tx.spentTokensDelta)
          ? roundCurrency(tx.spentTokensDelta)
          : computeSpentTokensDelta(tx.type, tx.amount);
      tx.spentTokensDelta = spentDelta;
      const prevSpent = runningSpentByUser.get(tx.userId) ?? 0;
      const nextSpent = roundCurrency(Math.max(0, prevSpent + spentDelta));
      runningSpentByUser.set(tx.userId, nextSpent);
      if (typeof tx.totalSpentAfter !== 'number' || !Number.isFinite(tx.totalSpentAfter)) {
        tx.totalSpentAfter = nextSpent;
      }
    }

    return {
      adminPasscodeHash: typeof parsed.adminPasscodeHash === 'string' ? parsed.adminPasscodeHash : null,
      users,
      referrals: Array.isArray(parsed.referrals) ? parsed.referrals : [],
      redeemCodes: Array.isArray(parsed.redeemCodes) ? parsed.redeemCodes : [],
      bets: loadedBets,
      settledRounds:
        Array.isArray(parsed.settledRounds) && parsed.settledRounds.length > 0
          ? parsed.settledRounds
          : def.settledRounds,
      withdrawals: loadedWithdrawals,
      deposits: loadedDeposits,
      transactions: loadedTransactions.sort((a, b) => b.createdAt - a.createdAt),
      periodCounters: normalizedPeriodCounters,
      modeControls: normalizedModeControls,
      turnoverMultiplier: loadedMultiplier,
    };
  }

  private load(): StoreState {
    const db = this.database.db;
    const settingsCountRow = db
      .prepare('SELECT COUNT(*) as cnt FROM app_settings')
      .get() as { cnt: number } | undefined;
    const usersCountRow = db
      .prepare('SELECT COUNT(*) as cnt FROM users')
      .get() as { cnt: number } | undefined;

    const isFreshDb = (settingsCountRow?.cnt ?? 0) === 0 && (usersCountRow?.cnt ?? 0) === 0;

    if (isFreshDb) {
      let initialState = createDefaultState();
      if (fs.existsSync(LEGACY_STORE_FILE)) {
        try {
          const raw = fs.readFileSync(LEGACY_STORE_FILE, 'utf8');
          const parsed = JSON.parse(raw) as Partial<StoreState>;
          initialState = this.normalizeLegacyState(parsed);
        } catch (err) {
          console.error('Failed to migrate legacy JSON store, starting clean SQLite DB:', err);
        }
      }
      this.writeStateToDb(initialState, true);
      return initialState;
    }

    const def = createDefaultState();
    const settingsRows = db.prepare('SELECT key, value FROM app_settings').all() as DbRow[];
    const settingsMap = new Map<string, string>();
    for (const r of settingsRows) {
      settingsMap.set(String(r.key), String(r.value));
    }

    let adminPasscodeHash: string | null = null;
    const rawPass = settingsMap.get('adminPasscodeHash');
    if (rawPass && rawPass !== 'null') {
      try {
        const parsedPass = JSON.parse(rawPass) as unknown;
        adminPasscodeHash = typeof parsedPass === 'string' ? parsedPass : null;
      } catch {
        adminPasscodeHash = rawPass;
      }
    }

    let turnoverMultiplier = def.turnoverMultiplier;
    const rawMult = settingsMap.get('turnoverMultiplier');
    if (rawMult) {
      const parsedMult = Number(rawMult);
      if (Number.isFinite(parsedMult) && parsedMult >= 0 && parsedMult <= 20) {
        turnoverMultiplier = roundCurrency(parsedMult);
      }
    }

    let periodCounters = { ...def.periodCounters };
    const rawCounters = settingsMap.get('periodCounters');
    if (rawCounters) {
      try {
        periodCounters = { ...def.periodCounters, ...(JSON.parse(rawCounters) as Partial<Record<GameMode, number>>) };
      } catch {
        // keep defaults
      }
    }

    const modeControls = { ...def.modeControls };
    const rawControls = settingsMap.get('modeControls');
    if (rawControls) {
      try {
        const parsedCtrl = JSON.parse(rawControls) as Partial<Record<GameMode, ModeControlConfig>>;
        for (const cfg of GAME_MODES) {
          const existing = parsedCtrl?.[cfg.mode];
          modeControls[cfg.mode] = {
            resolutionMode:
              existing?.resolutionMode === 'FAIR_RNG' || existing?.resolutionMode === 'AUTO_OPTIMIZE'
                ? existing.resolutionMode
                : 'AUTO_OPTIMIZE',
            manualOverrideNumber:
              typeof existing?.manualOverrideNumber === 'number' &&
              Number.isInteger(existing.manualOverrideNumber) &&
              existing.manualOverrideNumber >= 0 &&
              existing.manualOverrideNumber <= 9
                ? existing.manualOverrideNumber
                : null,
          };
        }
      } catch {
        // keep defaults
      }
    }

    const users = (db.prepare('SELECT * FROM users ORDER BY createdAt DESC').all() as DbRow[]).map(
      mapUserRow,
    );

    const referrals = (
      db.prepare('SELECT * FROM referrals ORDER BY registeredAt DESC').all() as DbRow[]
    ).map(
      (r): ReferralRecord => ({
        id: String(r.id),
        referrerId: String(r.referrerId),
        referrerUsername: String(r.referrerUsername),
        referredUserId: String(r.referredUserId),
        referredUsername: String(r.referredUsername),
        referralCode: String(r.referralCode),
        status: String(r.status) as ReferralRecord['status'],
        firstDepositId: typeof r.firstDepositId === 'string' && r.firstDepositId ? r.firstDepositId : undefined,
        firstDepositAmount:
          r.firstDepositAmount !== null && r.firstDepositAmount !== undefined
            ? roundCurrency(Number(r.firstDepositAmount))
            : undefined,
        rewardAmount: roundCurrency(Number(r.rewardAmount ?? 0)),
        registeredAt: Number(r.registeredAt),
        qualifiedAt:
          r.qualifiedAt !== null && r.qualifiedAt !== undefined ? Number(r.qualifiedAt) : undefined,
        note: typeof r.note === 'string' && r.note ? r.note : undefined,
      }),
    );

    const redeemCodes = (
      db.prepare('SELECT * FROM redeem_codes ORDER BY createdAt DESC').all() as DbRow[]
    ).map(
      (c): RedeemCodeRecord => ({
        id: String(c.id),
        code: String(c.code),
        amount: roundCurrency(Number(c.amount ?? 0)),
        expiresAt: Number(c.expiresAt),
        createdAt: Number(c.createdAt),
        claimedByUserId:
          typeof c.claimedByUserId === 'string' && c.claimedByUserId ? c.claimedByUserId : undefined,
        claimedByUsername:
          typeof c.claimedByUsername === 'string' && c.claimedByUsername ? c.claimedByUsername : undefined,
        claimedAt:
          c.claimedAt !== null && c.claimedAt !== undefined ? Number(c.claimedAt) : undefined,
      }),
    );

    const bets = (db.prepare('SELECT * FROM bets ORDER BY createdAt DESC LIMIT 1000').all() as DbRow[]).map(
      (b): BetRecord => ({
        id: String(b.id),
        periodId: String(b.periodId),
        mode: String(b.mode) as GameMode,
        userId: String(b.userId),
        username: String(b.username),
        betType: String(b.betType) as BetRecord['betType'],
        selection: String(b.selection) as BetRecord['selection'],
        amount: roundCurrency(Number(b.amount ?? 0)),
        multiplier: Number(b.multiplier ?? 1),
        potentialPayout: roundCurrency(Number(b.potentialPayout ?? 0)),
        payout: roundCurrency(Number(b.payout ?? 0)),
        status: String(b.status) as BetRecord['status'],
        createdAt: Number(b.createdAt),
        settledAt:
          b.settledAt !== null && b.settledAt !== undefined ? Number(b.settledAt) : undefined,
      }),
    );

    const settledRoundsRows = db
      .prepare('SELECT * FROM settled_rounds ORDER BY settledAt DESC LIMIT 400')
      .all() as DbRow[];
    const settledRounds: SettledRound[] =
      settledRoundsRows.length > 0
        ? settledRoundsRows.map((r) => {
            let colors: WinColor[] = [];
            try {
              colors = JSON.parse(String(r.winningColors)) as WinColor[];
            } catch {
              colors = getWinningColors(Number(r.winningNumber ?? 0));
            }
            const winNum = Number(r.winningNumber ?? 0);
            return {
              periodId: String(r.periodId),
              mode: String(r.mode) as GameMode,
              winningNumber: winNum,
              winningColors: colors,
              winningSize:
                typeof r.winningSize === 'string' && r.winningSize
                  ? (r.winningSize as WinSize)
                  : getWinningSize(winNum),
              totalPool: roundCurrency(Number(r.totalPool ?? 0)),
              totalPayout: roundCurrency(Number(r.totalPayout ?? 0)),
              houseNet: roundCurrency(Number(r.houseNet ?? 0)),
              betsCount: Number(r.betsCount ?? 0),
              resolutionSource: String(r.resolutionSource) as SettledRound['resolutionSource'],
              settledAt: Number(r.settledAt),
            };
          })
        : def.settledRounds;

    const deposits = (
      db.prepare('SELECT * FROM deposits ORDER BY createdAt DESC LIMIT 500').all() as DbRow[]
    ).map(
      (d): DepositRequest => ({
        id: String(d.id),
        userId: String(d.userId),
        username: String(d.username),
        amount: roundCurrency(Number(d.amount ?? 0)),
        upiId: String(d.upiId),
        rotationSlot: String(d.rotationSlot),
        referenceToken: String(d.referenceToken),
        upiIntentUrl: String(d.upiIntentUrl),
        utr: typeof d.utr === 'string' && d.utr ? d.utr : undefined,
        status: String(d.status) as DepositRequest['status'],
        adminNote: typeof d.adminNote === 'string' && d.adminNote ? d.adminNote : undefined,
        createdAt: Number(d.createdAt),
        utrSubmittedAt:
          d.utrSubmittedAt !== null && d.utrSubmittedAt !== undefined
            ? Number(d.utrSubmittedAt)
            : undefined,
        processedAt:
          d.processedAt !== null && d.processedAt !== undefined ? Number(d.processedAt) : undefined,
      }),
    );

    const withdrawals = (
      db.prepare('SELECT * FROM withdrawals ORDER BY createdAt DESC LIMIT 500').all() as DbRow[]
    ).map(
      (w): WithdrawalRequest => ({
        id: String(w.id),
        userId: String(w.userId),
        username: String(w.username),
        amount: roundCurrency(Number(w.amount ?? 0)),
        method: String(w.method) as WithdrawalRequest['method'],
        destination: String(w.destination),
        status: String(w.status) as WithdrawalRequest['status'],
        adminNote: typeof w.adminNote === 'string' && w.adminNote ? w.adminNote : undefined,
        createdAt: Number(w.createdAt),
        processedAt:
          w.processedAt !== null && w.processedAt !== undefined ? Number(w.processedAt) : undefined,
      }),
    );

    const transactions = (
      db.prepare('SELECT * FROM wallet_transactions ORDER BY createdAt DESC LIMIT 1000').all() as DbRow[]
    ).map(mapTransactionRow);

    return {
      adminPasscodeHash,
      users,
      referrals,
      redeemCodes,
      bets,
      settledRounds,
      deposits,
      withdrawals,
      transactions,
      periodCounters,
      modeControls,
      turnoverMultiplier,
    };
  }

  private writeStateToDb(target: StoreState, isInitialMigration = false): void {
    const db = this.database.db;
    this.database.runTransaction(() => {
      const upsertSetting = db.prepare(
        'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      );
      upsertSetting.run('adminPasscodeHash', JSON.stringify(target.adminPasscodeHash));
      upsertSetting.run('turnoverMultiplier', String(target.turnoverMultiplier));
      upsertSetting.run('periodCounters', JSON.stringify(target.periodCounters));
      upsertSetting.run('modeControls', JSON.stringify(target.modeControls));

      const upsertUser = db.prepare(`
        INSERT INTO users (
          id, username, email, passwordHash, balance, totalWagered, totalSpent, totalWon,
          status, isGuest, referralCode, referralEarnings, referredByCode, referredByUserId,
          depositTurnoverWagered, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          username = excluded.username,
          email = excluded.email,
          passwordHash = excluded.passwordHash,
          balance = excluded.balance,
          totalWagered = excluded.totalWagered,
          totalSpent = excluded.totalSpent,
          totalWon = excluded.totalWon,
          status = excluded.status,
          isGuest = excluded.isGuest,
          referralCode = excluded.referralCode,
          referralEarnings = excluded.referralEarnings,
          referredByCode = excluded.referredByCode,
          referredByUserId = excluded.referredByUserId,
          depositTurnoverWagered = excluded.depositTurnoverWagered
      `);

      for (const u of target.users) {
        upsertUser.run(
          u.id,
          u.username,
          u.email,
          u.passwordHash,
          roundCurrency(u.balance),
          roundCurrency(u.totalWagered ?? 0),
          roundCurrency(u.totalSpent ?? 0),
          roundCurrency(u.totalWon ?? 0),
          u.status,
          u.isGuest ? 1 : 0,
          u.referralCode,
          roundCurrency(u.referralEarnings ?? 0),
          u.referredByCode ?? null,
          u.referredByUserId ?? null,
          roundCurrency(u.depositTurnoverWagered ?? 0),
          u.createdAt,
        );
      }

      const upsertReferral = db.prepare(`
        INSERT INTO referrals (
          id, referrerId, referrerUsername, referredUserId, referredUsername, referralCode,
          status, firstDepositId, firstDepositAmount, rewardAmount, registeredAt, qualifiedAt, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          firstDepositId = excluded.firstDepositId,
          firstDepositAmount = excluded.firstDepositAmount,
          rewardAmount = excluded.rewardAmount,
          qualifiedAt = excluded.qualifiedAt,
          note = excluded.note
      `);

      for (const r of target.referrals) {
        upsertReferral.run(
          r.id,
          r.referrerId,
          r.referrerUsername,
          r.referredUserId,
          r.referredUsername,
          r.referralCode,
          r.status,
          r.firstDepositId ?? null,
          r.firstDepositAmount ?? null,
          roundCurrency(r.rewardAmount ?? 0),
          r.registeredAt,
          r.qualifiedAt ?? null,
          r.note ?? null,
        );
      }

      // Sync redeem codes (allow deletions of unclaimed codes)
      const currentCodeIds = new Set(target.redeemCodes.map((c) => c.id));
      const existingCodeRows = db.prepare('SELECT id FROM redeem_codes').all() as DbRow[];
      const deleteCodeStmt = db.prepare('DELETE FROM redeem_codes WHERE id = ?');
      for (const row of existingCodeRows) {
        const id = String(row.id);
        if (!currentCodeIds.has(id)) {
          deleteCodeStmt.run(id);
        }
      }

      const upsertRedeem = db.prepare(`
        INSERT INTO redeem_codes (
          id, code, amount, expiresAt, createdAt, claimedByUserId, claimedByUsername, claimedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          code = excluded.code,
          amount = excluded.amount,
          expiresAt = excluded.expiresAt,
          claimedByUserId = excluded.claimedByUserId,
          claimedByUsername = excluded.claimedByUsername,
          claimedAt = excluded.claimedAt
      `);

      for (const c of target.redeemCodes) {
        upsertRedeem.run(
          c.id,
          c.code,
          roundCurrency(c.amount),
          c.expiresAt,
          c.createdAt,
          c.claimedByUserId ?? null,
          c.claimedByUsername ?? null,
          c.claimedAt ?? null,
        );
      }

      const upsertBet = db.prepare(`
        INSERT INTO bets (
          id, periodId, mode, userId, username, betType, selection,
          amount, multiplier, potentialPayout, payout, status, createdAt, settledAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          payout = excluded.payout,
          status = excluded.status,
          settledAt = excluded.settledAt
      `);

      for (const b of target.bets) {
        upsertBet.run(
          b.id,
          b.periodId,
          b.mode,
          b.userId,
          b.username,
          b.betType,
          b.selection,
          roundCurrency(b.amount),
          b.multiplier,
          roundCurrency(b.potentialPayout),
          roundCurrency(b.payout),
          b.status,
          b.createdAt,
          b.settledAt ?? null,
        );
      }

      const upsertSettled = db.prepare(`
        INSERT INTO settled_rounds (
          id, periodId, mode, winningNumber, winningColors, winningSize,
          totalPool, totalPayout, houseNet, betsCount, resolutionSource, settledAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          winningNumber = excluded.winningNumber,
          winningColors = excluded.winningColors,
          winningSize = excluded.winningSize,
          totalPool = excluded.totalPool,
          totalPayout = excluded.totalPayout,
          houseNet = excluded.houseNet,
          betsCount = excluded.betsCount,
          resolutionSource = excluded.resolutionSource,
          settledAt = excluded.settledAt
      `);

      for (const r of target.settledRounds) {
        upsertSettled.run(
          `${r.mode}_${r.periodId}`,
          r.periodId,
          r.mode,
          r.winningNumber,
          JSON.stringify(r.winningColors),
          r.winningSize ?? getWinningSize(r.winningNumber),
          roundCurrency(r.totalPool),
          roundCurrency(r.totalPayout),
          roundCurrency(r.houseNet),
          r.betsCount,
          r.resolutionSource,
          r.settledAt,
        );
      }

      const upsertDeposit = db.prepare(`
        INSERT INTO deposits (
          id, userId, username, amount, upiId, rotationSlot, referenceToken,
          upiIntentUrl, utr, status, adminNote, createdAt, utrSubmittedAt, processedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          utr = excluded.utr,
          status = excluded.status,
          adminNote = excluded.adminNote,
          utrSubmittedAt = excluded.utrSubmittedAt,
          processedAt = excluded.processedAt
      `);

      for (const d of target.deposits) {
        upsertDeposit.run(
          d.id,
          d.userId,
          d.username,
          roundCurrency(d.amount),
          d.upiId,
          d.rotationSlot,
          d.referenceToken,
          d.upiIntentUrl,
          d.utr ?? null,
          d.status,
          d.adminNote ?? null,
          d.createdAt,
          d.utrSubmittedAt ?? null,
          d.processedAt ?? null,
        );
      }

      const upsertWithdrawal = db.prepare(`
        INSERT INTO withdrawals (
          id, userId, username, amount, method, destination, status, adminNote, createdAt, processedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          adminNote = excluded.adminNote,
          processedAt = excluded.processedAt
      `);

      for (const w of target.withdrawals) {
        upsertWithdrawal.run(
          w.id,
          w.userId,
          w.username,
          roundCurrency(w.amount),
          w.method,
          w.destination,
          w.status,
          w.adminNote ?? null,
          w.createdAt,
          w.processedAt ?? null,
        );
      }

      // Append-only transaction insert so historical wallet records are never overwritten or deleted
      const insertTxIgnore = db.prepare(`
        INSERT OR IGNORE INTO wallet_transactions (
          id, userId, username, type, amount, balanceBefore, balanceAfter,
          spentTokensDelta, totalSpentAfter, description, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const userIdsSet = new Set(target.users.map((u) => u.id));
      for (const t of target.transactions) {
        if (!userIdsSet.has(t.userId)) continue;
        const balanceBefore =
          typeof t.balanceBefore === 'number' && Number.isFinite(t.balanceBefore)
            ? roundCurrency(t.balanceBefore)
            : roundCurrency(t.balanceAfter - t.amount);
        const spentDelta =
          typeof t.spentTokensDelta === 'number' && Number.isFinite(t.spentTokensDelta)
            ? roundCurrency(t.spentTokensDelta)
            : computeSpentTokensDelta(t.type, t.amount);
        const totalSpentAfter =
          typeof t.totalSpentAfter === 'number' && Number.isFinite(t.totalSpentAfter)
            ? roundCurrency(t.totalSpentAfter)
            : 0;
        insertTxIgnore.run(
          t.id,
          t.userId,
          t.username,
          t.type,
          roundCurrency(t.amount),
          balanceBefore,
          roundCurrency(t.balanceAfter),
          spentDelta,
          totalSpentAfter,
          t.description,
          t.createdAt,
        );
      }

      if (isInitialMigration) {
        // Ensure settled rounds seed is persisted cleanly
        upsertSetting.run('dbInitializedAt', String(Date.now()));
      }
    });
  }

  public createUserWithWelcomeTx(
    newUser: StoredUser,
    welcomeTx: WalletTransaction,
    referralRecord?: ReferralRecord,
  ): void {
    const db = this.database.db;
    this.database.runTransaction(() => {
      db.prepare(`
        INSERT INTO users (
          id, username, email, passwordHash, balance, totalWagered, totalSpent, totalWon,
          status, isGuest, referralCode, referralEarnings, referredByCode, referredByUserId,
          depositTurnoverWagered, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        newUser.id,
        newUser.username,
        newUser.email,
        newUser.passwordHash,
        roundCurrency(newUser.balance),
        roundCurrency(newUser.totalWagered ?? 0),
        roundCurrency(newUser.totalSpent ?? 0),
        roundCurrency(newUser.totalWon ?? 0),
        newUser.status,
        newUser.isGuest ? 1 : 0,
        newUser.referralCode,
        roundCurrency(newUser.referralEarnings ?? 0),
        newUser.referredByCode ?? null,
        newUser.referredByUserId ?? null,
        roundCurrency(newUser.depositTurnoverWagered ?? 0),
        newUser.createdAt,
      );

      const balanceBefore =
        typeof welcomeTx.balanceBefore === 'number' ? roundCurrency(welcomeTx.balanceBefore) : 0;
      const spentTokensDelta = roundCurrency(welcomeTx.spentTokensDelta ?? 0);
      const totalSpentAfter = roundCurrency(welcomeTx.totalSpentAfter ?? 0);

      db.prepare(`
        INSERT INTO wallet_transactions (
          id, userId, username, type, amount, balanceBefore, balanceAfter,
          spentTokensDelta, totalSpentAfter, description, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        welcomeTx.id,
        welcomeTx.userId,
        welcomeTx.username,
        welcomeTx.type,
        roundCurrency(welcomeTx.amount),
        balanceBefore,
        roundCurrency(welcomeTx.balanceAfter),
        spentTokensDelta,
        totalSpentAfter,
        welcomeTx.description,
        welcomeTx.createdAt,
      );

      this.state.users.unshift(newUser);
      this.state.transactions.unshift({
        ...welcomeTx,
        balanceBefore,
        spentTokensDelta,
        totalSpentAfter,
      });

      if (referralRecord) {
        db.prepare(`
          INSERT INTO referrals (
            id, referrerId, referrerUsername, referredUserId, referredUsername, referralCode,
            status, firstDepositId, firstDepositAmount, rewardAmount, registeredAt, qualifiedAt, note
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          referralRecord.id,
          referralRecord.referrerId,
          referralRecord.referrerUsername,
          referralRecord.referredUserId,
          referralRecord.referredUsername,
          referralRecord.referralCode,
          referralRecord.status,
          referralRecord.firstDepositId ?? null,
          referralRecord.firstDepositAmount ?? null,
          roundCurrency(referralRecord.rewardAmount ?? 0),
          referralRecord.registeredAt,
          referralRecord.qualifiedAt ?? null,
          referralRecord.note ?? null,
        );
        this.state.referrals.unshift(referralRecord);
      }
    });
  }

  public applyWalletTransaction(params: ApplyWalletTxParams): {
    user: StoredUser;
    transaction: WalletTransaction;
  } {
    const db = this.database.db;
    return this.database.runTransaction(() => {
      const row = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(params.userId) as DbRow | undefined;

      if (!row) {
        throw new Error('User account not found.');
      }

      const balanceBefore = roundCurrency(Number(row.balance ?? 0));
      const delta = roundCurrency(params.amount);
      const balanceAfter = roundCurrency(balanceBefore + delta);

      if (balanceAfter < 0) {
        throw new Error('Insufficient wallet balance.');
      }

      const totalSpentBefore = roundCurrency(Number(row.totalSpent ?? 0));
      const spentTokensDelta = computeSpentTokensDelta(params.type, delta);
      const totalSpentAfter = roundCurrency(Math.max(0, totalSpentBefore + spentTokensDelta));

      const nextWagered = roundCurrency(
        Number(row.totalWagered ?? 0) + (params.wageredDelta ?? 0),
      );
      const nextWon = roundCurrency(Number(row.totalWon ?? 0) + (params.wonDelta ?? 0));
      const nextTurnover = roundCurrency(
        Number(row.depositTurnoverWagered ?? 0) + (params.turnoverDelta ?? 0),
      );
      const nextRefEarnings = roundCurrency(
        Number(row.referralEarnings ?? 0) + (params.referralEarningsDelta ?? 0),
      );

      db.prepare(`
        UPDATE users
        SET balance = ?, totalWagered = ?, totalSpent = ?, totalWon = ?,
            depositTurnoverWagered = ?, referralEarnings = ?
        WHERE id = ?
      `).run(
        balanceAfter,
        nextWagered,
        totalSpentAfter,
        nextWon,
        nextTurnover,
        nextRefEarnings,
        params.userId,
      );

      const tx: WalletTransaction = {
        id: params.txId || `tx_${crypto.randomUUID()}`,
        userId: params.userId,
        username: String(row.username),
        type: params.type,
        amount: delta,
        balanceBefore,
        balanceAfter,
        spentTokensDelta,
        totalSpentAfter,
        description: params.description,
        createdAt: params.createdAt ?? Date.now(),
      };

      db.prepare(`
        INSERT INTO wallet_transactions (
          id, userId, username, type, amount, balanceBefore, balanceAfter,
          spentTokensDelta, totalSpentAfter, description, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        tx.id,
        tx.userId,
        tx.username,
        tx.type,
        tx.amount,
        tx.balanceBefore ?? balanceBefore,
        tx.balanceAfter,
        tx.spentTokensDelta ?? spentTokensDelta,
        tx.totalSpentAfter ?? totalSpentAfter,
        tx.description,
        tx.createdAt,
      );

      const updatedUserRow = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(params.userId) as DbRow;
      const updatedUser = mapUserRow(updatedUserRow);

      const memIdx = this.state.users.findIndex((u) => u.id === updatedUser.id);
      if (memIdx !== -1) {
        Object.assign(this.state.users[memIdx], updatedUser);
      } else {
        this.state.users.unshift(updatedUser);
      }

      this.state.transactions.unshift(tx);

      return {
        user: memIdx !== -1 ? this.state.users[memIdx] : updatedUser,
        transaction: tx,
      };
    });
  }

  public getUserFromDb(userId: string): StoredUser | undefined {
    const row = this.database.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as DbRow | undefined;
    if (!row) return undefined;
    const mapped = mapUserRow(row);
    const memIdx = this.state.users.findIndex((u) => u.id === mapped.id);
    if (memIdx !== -1) {
      Object.assign(this.state.users[memIdx], mapped);
      return this.state.users[memIdx];
    }
    this.state.users.unshift(mapped);
    return mapped;
  }

  public getUserTransactionsFromDb(userId: string, limit = 100): WalletTransaction[] {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    const rows = this.database.db
      .prepare('SELECT * FROM wallet_transactions WHERE userId = ? ORDER BY createdAt DESC LIMIT ?')
      .all(userId, safeLimit) as DbRow[];
    return rows.map(mapTransactionRow);
  }

  public getAllTransactionsFromDb(limit = 150): WalletTransaction[] {
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
    const rows = this.database.db
      .prepare('SELECT * FROM wallet_transactions ORDER BY createdAt DESC LIMIT ?')
      .all(safeLimit) as DbRow[];
    return rows.map(mapTransactionRow);
  }

  public getLoginBannerConfig(): LoginBannerConfig {
    const row = this.database.db
      .prepare('SELECT * FROM login_banner WHERE id = 1')
      .get() as DbRow | undefined;
    if (!row) {
      return {
        imageDataUrl: null,
        imageWidth: null,
        imageHeight: null,
        altText: 'Web Zone Login Promotion',
        active: false,
        startsAt: null,
        endsAt: null,
        updatedAt: 0,
      };
    }
    return {
      imageDataUrl: typeof row.imageDataUrl === 'string' && row.imageDataUrl ? row.imageDataUrl : null,
      imageWidth:
        row.imageWidth !== null && row.imageWidth !== undefined ? Number(row.imageWidth) : null,
      imageHeight:
        row.imageHeight !== null && row.imageHeight !== undefined ? Number(row.imageHeight) : null,
      altText:
        typeof row.altText === 'string' && row.altText ? row.altText : 'Web Zone Login Promotion',
      active: Number(row.active ?? 0) === 1,
      startsAt: row.startsAt !== null && row.startsAt !== undefined ? Number(row.startsAt) : null,
      endsAt: row.endsAt !== null && row.endsAt !== undefined ? Number(row.endsAt) : null,
      updatedAt: Number(row.updatedAt ?? 0),
    };
  }

  public getActiveLoginBanner(nowMs: number = Date.now()): LoginBannerConfig | null {
    const config = this.getLoginBannerConfig();
    return isLoginBannerVisible(config, nowMs) ? config : null;
  }

  public saveLoginBannerConfig(input: {
    imageDataUrl: string | null;
    imageWidth?: number | null;
    imageHeight?: number | null;
    altText?: string;
    active: boolean;
    startsAt: number | null;
    endsAt: number | null;
  }): LoginBannerConfig {
    const updatedAt = Date.now();
    const cleanAlt =
      typeof input.altText === 'string' && input.altText.trim().length > 0
        ? input.altText.trim().slice(0, 120)
        : 'Web Zone Login Promotion';
    const widthVal =
      typeof input.imageWidth === 'number' && Number.isFinite(input.imageWidth) && input.imageWidth > 0
        ? Math.round(input.imageWidth)
        : null;
    const heightVal =
      typeof input.imageHeight === 'number' && Number.isFinite(input.imageHeight) && input.imageHeight > 0
        ? Math.round(input.imageHeight)
        : null;

    this.database.db
      .prepare(`
        INSERT INTO login_banner (
          id, imageDataUrl, imageWidth, imageHeight, altText, active, startsAt, endsAt, updatedAt
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          imageDataUrl = excluded.imageDataUrl,
          imageWidth = excluded.imageWidth,
          imageHeight = excluded.imageHeight,
          altText = excluded.altText,
          active = excluded.active,
          startsAt = excluded.startsAt,
          endsAt = excluded.endsAt,
          updatedAt = excluded.updatedAt
      `)
      .run(
        input.imageDataUrl,
        widthVal,
        heightVal,
        cleanAlt,
        input.active ? 1 : 0,
        input.startsAt,
        input.endsAt,
        updatedAt,
      );

    return this.getLoginBannerConfig();
  }

  public save(): void {
    try {
      this.writeStateToDb(this.state, false);
    } catch (err) {
      console.error('Failed to persist store to SQLite:', err);
      throw err;
    }
  }

  public trimHistory(): void {
    // Only bound in-memory caches; SQLite retains 100% of historical wallet transactions permanently.
    if (this.state.settledRounds.length > 400) {
      const perModeCounts: Record<GameMode, number> = {
        '30s': 0,
        '1Min': 0,
        '3Min': 0,
        '5Min': 0,
      };
      this.state.settledRounds = this.state.settledRounds.filter((r) => {
        const count = perModeCounts[r.mode] ?? 0;
        if (count >= 100) return false;
        perModeCounts[r.mode] = count + 1;
        return true;
      });
    }
    if (this.state.bets.length > 1000) {
      this.state.bets = this.state.bets.slice(0, 1000);
    }
    if (this.state.transactions.length > 1000) {
      this.state.transactions = this.state.transactions.slice(0, 1000);
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function computeWithdrawalEligibility(
  state: Pick<StoreState, 'deposits' | 'bets' | 'turnoverMultiplier'>,
  user: StoredUser,
): WithdrawalEligibility {
  const multiplier =
    typeof state.turnoverMultiplier === 'number' &&
    Number.isFinite(state.turnoverMultiplier) &&
    state.turnoverMultiplier >= 0
      ? roundCurrency(state.turnoverMultiplier)
      : DEFAULT_TURNOVER_MULTIPLIER;

  const approvedDeposits = state.deposits.filter(
    (d) => d.userId === user.id && d.status === 'APPROVED',
  );
  const totalApprovedDeposits = roundCurrency(
    approvedDeposits.reduce((sum, d) => sum + d.amount, 0),
  );
  const requiredTurnover = roundCurrency(totalApprovedDeposits * multiplier);

  if (approvedDeposits.length === 0 || requiredTurnover <= 0) {
    return {
      turnoverMultiplier: multiplier,
      totalApprovedDeposits,
      requiredTurnover: 0,
      completedTurnover: roundCurrency(user.totalWagered ?? 0),
      remainingTurnover: 0,
      eligible: true,
    };
  }

  const earliestDepositAt = Math.min(
    ...approvedDeposits.map((d) => d.processedAt ?? d.createdAt),
  );
  const betsAfterDeposit = roundCurrency(
    state.bets
      .filter((b) => b.userId === user.id && b.createdAt >= earliestDepositAt)
      .reduce((sum, b) => sum + b.amount, 0),
  );
  const completedTurnover = roundCurrency(
    Math.max(user.depositTurnoverWagered ?? 0, betsAfterDeposit),
  );
  const remainingTurnover = roundCurrency(Math.max(0, requiredTurnover - completedTurnover));

  return {
    turnoverMultiplier: multiplier,
    totalApprovedDeposits,
    requiredTurnover,
    completedTurnover,
    remainingTurnover,
    eligible: remainingTurnover <= 0,
  };
}

export function toPublicUser(
  u: StoredUser,
  state?: Pick<StoreState, 'deposits' | 'bets' | 'turnoverMultiplier'>,
): UserPublic {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    balance: roundCurrency(u.balance),
    totalWagered: roundCurrency(u.totalWagered ?? 0),
    totalSpent: roundCurrency(u.totalSpent ?? 0),
    totalWon: roundCurrency(u.totalWon ?? 0),
    status: u.status,
    isGuest: u.isGuest,
    referralCode: u.referralCode,
    referralEarnings: roundCurrency(u.referralEarnings ?? 0),
    referredByCode: u.referredByCode,
    withdrawalEligibility: state ? computeWithdrawalEligibility(state, u) : undefined,
    createdAt: u.createdAt,
  };
}
