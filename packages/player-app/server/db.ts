import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'webzone.db');

if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database file path outside data directory.');
}

export class WebZoneDatabase {
  public readonly db: DatabaseSync;
  private txDepth = 0;
  private savepointSeq = 0;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    this.db = new DatabaseSync(DB_FILE);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        email TEXT NOT NULL,
        passwordHash TEXT NOT NULL,
        balance REAL NOT NULL DEFAULT 0 CHECK (balance >= 0),
        totalWagered REAL NOT NULL DEFAULT 0 CHECK (totalWagered >= 0),
        totalSpent REAL NOT NULL DEFAULT 0 CHECK (totalSpent >= 0),
        totalWon REAL NOT NULL DEFAULT 0 CHECK (totalWon >= 0),
        status TEXT NOT NULL DEFAULT 'active',
        isGuest INTEGER NOT NULL DEFAULT 0,
        referralCode TEXT NOT NULL,
        referralEarnings REAL NOT NULL DEFAULT 0,
        referredByCode TEXT,
        referredByUserId TEXT,
        depositTurnoverWagered REAL NOT NULL DEFAULT 0,
        createdAt INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_users_username ON users(LOWER(username));
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(LOWER(email));
      CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(UPPER(referralCode));

      CREATE TABLE IF NOT EXISTS wallet_transactions (
        id TEXT PRIMARY KEY,
        userId TEXT NOT NULL,
        username TEXT NOT NULL,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        balanceBefore REAL NOT NULL,
        balanceAfter REAL NOT NULL,
        spentTokensDelta REAL NOT NULL DEFAULT 0,
        totalSpentAfter REAL NOT NULL DEFAULT 0,
        description TEXT NOT NULL,
        createdAt INTEGER NOT NULL,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_time ON wallet_transactions(userId, createdAt DESC);
      CREATE INDEX IF NOT EXISTS idx_wallet_tx_time ON wallet_transactions(createdAt DESC);

      CREATE TABLE IF NOT EXISTS bets (
        id TEXT PRIMARY KEY,
        periodId TEXT NOT NULL,
        mode TEXT NOT NULL,
        userId TEXT NOT NULL,
        username TEXT NOT NULL,
        betType TEXT NOT NULL,
        selection TEXT NOT NULL,
        amount REAL NOT NULL,
        multiplier REAL NOT NULL,
        potentialPayout REAL NOT NULL,
        payout REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        createdAt INTEGER NOT NULL,
        settledAt INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_bets_period_mode ON bets(periodId, mode);
      CREATE INDEX IF NOT EXISTS idx_bets_user_time ON bets(userId, createdAt DESC);

      CREATE TABLE IF NOT EXISTS deposits (
        id TEXT PRIMARY KEY,
        userId TEXT NOT NULL,
        username TEXT NOT NULL,
        amount REAL NOT NULL,
        upiId TEXT NOT NULL,
        rotationSlot TEXT NOT NULL,
        referenceToken TEXT NOT NULL,
        upiIntentUrl TEXT NOT NULL,
        utr TEXT,
        status TEXT NOT NULL,
        adminNote TEXT,
        createdAt INTEGER NOT NULL,
        utrSubmittedAt INTEGER,
        processedAt INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_deposits_user_time ON deposits(userId, createdAt DESC);

      CREATE TABLE IF NOT EXISTS withdrawals (
        id TEXT PRIMARY KEY,
        userId TEXT NOT NULL,
        username TEXT NOT NULL,
        amount REAL NOT NULL,
        method TEXT NOT NULL,
        destination TEXT NOT NULL,
        status TEXT NOT NULL,
        adminNote TEXT,
        createdAt INTEGER NOT NULL,
        processedAt INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_withdrawals_user_time ON withdrawals(userId, createdAt DESC);

      CREATE TABLE IF NOT EXISTS referrals (
        id TEXT PRIMARY KEY,
        referrerId TEXT NOT NULL,
        referrerUsername TEXT NOT NULL,
        referredUserId TEXT NOT NULL,
        referredUsername TEXT NOT NULL,
        referralCode TEXT NOT NULL,
        status TEXT NOT NULL,
        firstDepositId TEXT,
        firstDepositAmount REAL,
        rewardAmount REAL NOT NULL DEFAULT 0,
        registeredAt INTEGER NOT NULL,
        qualifiedAt INTEGER,
        note TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrerId, registeredAt DESC);

      CREATE TABLE IF NOT EXISTS redeem_codes (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        amount REAL NOT NULL,
        expiresAt INTEGER NOT NULL,
        createdAt INTEGER NOT NULL,
        claimedByUserId TEXT,
        claimedByUsername TEXT,
        claimedAt INTEGER
      );

      CREATE TABLE IF NOT EXISTS settled_rounds (
        id TEXT PRIMARY KEY,
        periodId TEXT NOT NULL,
        mode TEXT NOT NULL,
        winningNumber INTEGER NOT NULL,
        winningColors TEXT NOT NULL,
        winningSize TEXT,
        totalPool REAL NOT NULL,
        totalPayout REAL NOT NULL,
        houseNet REAL NOT NULL,
        betsCount INTEGER NOT NULL,
        resolutionSource TEXT NOT NULL,
        settledAt INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_settled_mode_time ON settled_rounds(mode, settledAt DESC);

      CREATE TABLE IF NOT EXISTS login_banner (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        imageDataUrl TEXT,
        imageWidth INTEGER,
        imageHeight INTEGER,
        altText TEXT,
        active INTEGER NOT NULL DEFAULT 0,
        startsAt INTEGER,
        endsAt INTEGER,
        updatedAt INTEGER NOT NULL DEFAULT 0
      );
    `);
  }

  public runTransaction<T>(fn: () => T): T {
    if (this.txDepth === 0) {
      this.db.exec('BEGIN IMMEDIATE;');
      this.txDepth = 1;
      try {
        const result = fn();
        this.db.exec('COMMIT;');
        this.txDepth = 0;
        return result;
      } catch (err) {
        try {
          this.db.exec('ROLLBACK;');
        } catch {
          // ignore rollback errors
        }
        this.txDepth = 0;
        throw err;
      }
    }

    const spName = `sp_${++this.savepointSeq}`;
    this.db.exec(`SAVEPOINT ${spName};`);
    this.txDepth += 1;
    try {
      const result = fn();
      this.db.exec(`RELEASE SAVEPOINT ${spName};`);
      this.txDepth -= 1;
      return result;
    } catch (err) {
      try {
        this.db.exec(`ROLLBACK TO SAVEPOINT ${spName};`);
        this.db.exec(`RELEASE SAVEPOINT ${spName};`);
      } catch {
        // ignore savepoint rollback errors
      }
      this.txDepth -= 1;
      throw err;
    }
  }
}
