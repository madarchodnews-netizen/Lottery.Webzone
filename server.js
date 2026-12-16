// server.ts
import "dotenv/config";
import crypto3 from "node:crypto";
import fs2 from "node:fs";
import http from "node:http";
import path2 from "node:path";
import express from "express";
import { createServer as createViteServer } from "vite";
import { WebSocket, WebSocketServer } from "ws";

// server/gameEngine.ts
import crypto2 from "node:crypto";

// src/types/game.ts
var GAME_MODES = [
  { mode: "30s", label: "30 Sec", durationSec: 30, lockThresholdSec: 5, code: "01" },
  { mode: "1Min", label: "1 Min", durationSec: 60, lockThresholdSec: 5, code: "02" },
  { mode: "3Min", label: "3 Min", durationSec: 180, lockThresholdSec: 10, code: "03" },
  { mode: "5Min", label: "5 Min", durationSec: 300, lockThresholdSec: 10, code: "05" }
];
function getModeConfig(mode) {
  return GAME_MODES.find((m) => m.mode === mode) ?? GAME_MODES[0];
}
function getWinningColors(num) {
  if (num === 0) return ["red", "purple"];
  if (num === 5) return ["green", "purple"];
  if (num === 1 || num === 3 || num === 7 || num === 9) return ["green"];
  return ["red"];
}
function getWinningSize(num) {
  return num >= 5 ? "big" : "small";
}
function roundCurrency(value) {
  return Math.round(value * 100) / 100;
}
function getDisplayMultiplier(betType, selection) {
  if (betType === "number") return 9;
  if (betType === "size") return 2;
  if (selection === "purple") return 4.5;
  return 2;
}
function calculateBetPayout(betType, selection, stake, winningNumber) {
  if (betType === "number") {
    return Number(selection) === winningNumber ? roundCurrency(stake * 9) : 0;
  }
  if (betType === "size") {
    return selection === getWinningSize(winningNumber) ? roundCurrency(stake * 2) : 0;
  }
  if (selection === "green") {
    if (winningNumber === 1 || winningNumber === 3 || winningNumber === 7 || winningNumber === 9) {
      return roundCurrency(stake * 2);
    }
    if (winningNumber === 5) {
      return roundCurrency(stake * 1.5);
    }
    return 0;
  }
  if (selection === "red") {
    if (winningNumber === 2 || winningNumber === 4 || winningNumber === 6 || winningNumber === 8) {
      return roundCurrency(stake * 2);
    }
    if (winningNumber === 0) {
      return roundCurrency(stake * 1.5);
    }
    return 0;
  }
  if (selection === "purple") {
    if (winningNumber === 0 || winningNumber === 5) {
      return roundCurrency(stake * 4.5);
    }
    return 0;
  }
  return 0;
}
var DEFAULT_TURNOVER_MULTIPLIER = 1;
var UPI_ROTATION_IDS = [
  "Rakeshrishi61292@okhdfcbank",
  "999696ra@finobank"
];
var UPI_ROTATION_INTERVAL_MS = 12e4;
var DEPOSIT_MIN_AMOUNT = 100;
var DEPOSIT_MAX_AMOUNT = 5e4;
function getActiveUpiRotation(nowMs = Date.now()) {
  const slotIndex = Math.floor(nowMs / UPI_ROTATION_INTERVAL_MS);
  const activeIndex = (slotIndex % UPI_ROTATION_IDS.length + UPI_ROTATION_IDS.length) % UPI_ROTATION_IDS.length;
  const nextRotationAt = (slotIndex + 1) * UPI_ROTATION_INTERVAL_MS;
  const remainingSec = Math.max(0, Math.ceil((nextRotationAt - nowMs) / 1e3));
  return {
    activeUpiId: UPI_ROTATION_IDS[activeIndex],
    activeIndex,
    slotId: String(slotIndex),
    remainingSec,
    nextRotationAt
  };
}
var REFERRAL_MIN_QUALIFYING_DEPOSIT = 100;
var REFERRAL_HIGH_TIER_DEPOSIT = 200;
var REFERRAL_REWARD_BASE = 50;
var REFERRAL_REWARD_TIER2 = 100;
var REFERRAL_MAX_CUMULATIVE_EARNINGS = 1e3;

// server/store.ts
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
function generateUniqueReferralCode(existingUsers) {
  const used = new Set(
    existingUsers.map((u) => typeof u.referralCode === "string" ? u.referralCode.toUpperCase() : "").filter(Boolean)
  );
  for (let i = 0; i < 32; i++) {
    const candidate = `WZ${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `WZ${Date.now().toString(36).toUpperCase().slice(-6)}`;
}
function generateUniqueRedeemCode(existingCodes) {
  const used = new Set(
    existingCodes.map((c) => typeof c.code === "string" ? c.code.toUpperCase() : "").filter(Boolean)
  );
  for (let i = 0; i < 32; i++) {
    const candidate = `WZ-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `WZ-${Date.now().toString(36).toUpperCase().slice(-8)}`;
}
var DATA_DIR = path.resolve(process.cwd(), "data");
var STORE_FILE = path.resolve(DATA_DIR, "webzone-store.json");
if (!STORE_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error("Invalid store file path outside data directory.");
}
function createInitialSettledRounds() {
  const now = Date.now();
  const seeded = [];
  const sampleNums = [3, 8, 5, 1, 4, 0, 7, 2, 9, 6];
  const d = new Date(now);
  const dateStr = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
  for (const cfg of GAME_MODES) {
    for (let i = 1; i <= 10; i++) {
      const num = sampleNums[(i + cfg.code.charCodeAt(1)) % sampleNums.length];
      const periodId = `${dateStr}${cfg.code}${String(i).padStart(4, "0")}`;
      seeded.push({
        periodId,
        mode: cfg.mode,
        winningNumber: num,
        winningColors: getWinningColors(num),
        totalPool: 0,
        totalPayout: 0,
        houseNet: 0,
        betsCount: 0,
        resolutionSource: "AUTO_OPTIMIZE",
        settledAt: now - (11 - i) * cfg.durationSec * 1e3
      });
    }
  }
  return seeded.sort((a, b) => b.settledAt - a.settledAt);
}
function createDefaultState() {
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
      "30s": 10,
      "1Min": 10,
      "3Min": 10,
      "5Min": 10
    },
    modeControls: {
      "30s": { resolutionMode: "AUTO_OPTIMIZE", manualOverrideNumber: null },
      "1Min": { resolutionMode: "AUTO_OPTIMIZE", manualOverrideNumber: null },
      "3Min": { resolutionMode: "AUTO_OPTIMIZE", manualOverrideNumber: null },
      "5Min": { resolutionMode: "AUTO_OPTIMIZE", manualOverrideNumber: null }
    },
    turnoverMultiplier: DEFAULT_TURNOVER_MULTIPLIER
  };
}
var PersistentStore = class {
  constructor() {
    this.writePending = false;
    this.writeScheduled = false;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    this.state = this.load();
  }
  load() {
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, "utf8");
        const parsed = JSON.parse(raw);
        const def = createDefaultState();
        const users = Array.isArray(parsed.users) ? parsed.users : def.users;
        const loadedDeposits = Array.isArray(parsed.deposits) ? parsed.deposits : def.deposits;
        const loadedBets = Array.isArray(parsed.bets) ? parsed.bets : def.bets;
        let mutated = false;
        for (const u of users) {
          if (typeof u.referralCode !== "string" || !u.referralCode.trim()) {
            u.referralCode = generateUniqueReferralCode(users);
            mutated = true;
          }
          if (typeof u.referralEarnings !== "number" || !Number.isFinite(u.referralEarnings)) {
            u.referralEarnings = 0;
            mutated = true;
          }
          if (typeof u.depositTurnoverWagered !== "number" || !Number.isFinite(u.depositTurnoverWagered)) {
            const approvedForUser = loadedDeposits.filter(
              (d) => d.userId === u.id && d.status === "APPROVED"
            );
            if (approvedForUser.length > 0) {
              const earliestAt = Math.min(
                ...approvedForUser.map((d) => d.processedAt ?? d.createdAt)
              );
              u.depositTurnoverWagered = roundCurrency(
                loadedBets.filter((b) => b.userId === u.id && b.createdAt >= earliestAt).reduce((sum, b) => sum + b.amount, 0)
              );
            } else {
              u.depositTurnoverWagered = 0;
            }
            mutated = true;
          }
        }
        const loadedMultiplier = typeof parsed.turnoverMultiplier === "number" && Number.isFinite(parsed.turnoverMultiplier) && parsed.turnoverMultiplier >= 0 && parsed.turnoverMultiplier <= 20 ? roundCurrency(parsed.turnoverMultiplier) : def.turnoverMultiplier;
        const normalizedPeriodCounters = { ...def.periodCounters, ...parsed.periodCounters ?? {} };
        const normalizedModeControls = { ...def.modeControls };
        for (const cfg of GAME_MODES) {
          const existing = parsed.modeControls?.[cfg.mode];
          normalizedModeControls[cfg.mode] = {
            resolutionMode: existing?.resolutionMode === "FAIR_RNG" || existing?.resolutionMode === "AUTO_OPTIMIZE" ? existing.resolutionMode : "AUTO_OPTIMIZE",
            manualOverrideNumber: typeof existing?.manualOverrideNumber === "number" && Number.isInteger(existing.manualOverrideNumber) && existing.manualOverrideNumber >= 0 && existing.manualOverrideNumber <= 9 ? existing.manualOverrideNumber : null
          };
          if (typeof normalizedPeriodCounters[cfg.mode] !== "number" || !Number.isFinite(normalizedPeriodCounters[cfg.mode])) {
            normalizedPeriodCounters[cfg.mode] = 10;
          }
        }
        const loaded = {
          adminPasscodeHash: typeof parsed.adminPasscodeHash === "string" ? parsed.adminPasscodeHash : null,
          users,
          referrals: Array.isArray(parsed.referrals) ? parsed.referrals : def.referrals,
          redeemCodes: Array.isArray(parsed.redeemCodes) ? parsed.redeemCodes : def.redeemCodes,
          bets: loadedBets,
          settledRounds: Array.isArray(parsed.settledRounds) && parsed.settledRounds.length > 0 ? parsed.settledRounds : def.settledRounds,
          withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : def.withdrawals,
          deposits: loadedDeposits,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : def.transactions,
          periodCounters: normalizedPeriodCounters,
          modeControls: normalizedModeControls,
          turnoverMultiplier: loadedMultiplier
        };
        if (mutated) {
          this.writeSync(loaded);
        }
        return loaded;
      }
    } catch (err) {
      console.error("Failed to read store file, initializing clean state:", err);
    }
    const fresh = createDefaultState();
    this.writeSync(fresh);
    return fresh;
  }
  writeSync(data) {
    const tmpFile = path.resolve(DATA_DIR, `webzone-store.${crypto.randomBytes(6).toString("hex")}.tmp`);
    fs.writeFileSync(tmpFile, JSON.stringify(data), "utf8");
    fs.renameSync(tmpFile, STORE_FILE);
  }
  save() {
    if (this.writePending) {
      this.writeScheduled = true;
      return;
    }
    this.writePending = true;
    try {
      this.writeSync(this.state);
    } catch (err) {
      console.error("Failed to persist store:", err);
    } finally {
      this.writePending = false;
      if (this.writeScheduled) {
        this.writeScheduled = false;
        this.save();
      }
    }
  }
  trimHistory() {
    if (this.state.settledRounds.length > 400) {
      const perModeCounts = {
        "30s": 0,
        "1Min": 0,
        "3Min": 0,
        "5Min": 0
      };
      this.state.settledRounds = this.state.settledRounds.filter((r) => {
        const count = perModeCounts[r.mode] ?? 0;
        if (count >= 100) return false;
        perModeCounts[r.mode] = count + 1;
        return true;
      });
    }
    if (this.state.bets.length > 1e3) {
      this.state.bets = this.state.bets.slice(0, 1e3);
    }
    if (this.state.transactions.length > 1e3) {
      this.state.transactions = this.state.transactions.slice(0, 1e3);
    }
  }
};
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}
function computeWithdrawalEligibility(state, user) {
  const multiplier = typeof state.turnoverMultiplier === "number" && Number.isFinite(state.turnoverMultiplier) && state.turnoverMultiplier >= 0 ? roundCurrency(state.turnoverMultiplier) : DEFAULT_TURNOVER_MULTIPLIER;
  const approvedDeposits = state.deposits.filter(
    (d) => d.userId === user.id && d.status === "APPROVED"
  );
  const totalApprovedDeposits = roundCurrency(
    approvedDeposits.reduce((sum, d) => sum + d.amount, 0)
  );
  const requiredTurnover = roundCurrency(totalApprovedDeposits * multiplier);
  if (approvedDeposits.length === 0 || requiredTurnover <= 0) {
    return {
      turnoverMultiplier: multiplier,
      totalApprovedDeposits,
      requiredTurnover: 0,
      completedTurnover: roundCurrency(user.totalWagered ?? 0),
      remainingTurnover: 0,
      eligible: true
    };
  }
  const earliestDepositAt = Math.min(
    ...approvedDeposits.map((d) => d.processedAt ?? d.createdAt)
  );
  const betsAfterDeposit = roundCurrency(
    state.bets.filter((b) => b.userId === user.id && b.createdAt >= earliestDepositAt).reduce((sum, b) => sum + b.amount, 0)
  );
  const completedTurnover = roundCurrency(
    Math.max(user.depositTurnoverWagered ?? 0, betsAfterDeposit)
  );
  const remainingTurnover = roundCurrency(Math.max(0, requiredTurnover - completedTurnover));
  return {
    turnoverMultiplier: multiplier,
    totalApprovedDeposits,
    requiredTurnover,
    completedTurnover,
    remainingTurnover,
    eligible: remainingTurnover <= 0
  };
}
function toPublicUser(u, state) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    balance: u.balance,
    totalWagered: u.totalWagered,
    totalWon: u.totalWon,
    status: u.status,
    isGuest: u.isGuest,
    referralCode: u.referralCode,
    referralEarnings: u.referralEarnings ?? 0,
    referredByCode: u.referredByCode,
    withdrawalEligibility: state ? computeWithdrawalEligibility(state, u) : void 0,
    createdAt: u.createdAt
  };
}

// server/gameEngine.ts
var WinGoEngine = class {
  constructor(store, callbacks) {
    this.store = store;
    this.callbacks = callbacks;
    this.activeRounds = /* @__PURE__ */ new Map();
    this.timer = null;
    this.lastTickSecond = -1;
    for (const cfg of GAME_MODES) {
      this.activeRounds.set(cfg.mode, this.createNextRound(cfg.mode));
    }
  }
  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.loop();
    }, 250);
  }
  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
  buildPeriodId(mode, seq) {
    const cfg = getModeConfig(mode);
    const d = /* @__PURE__ */ new Date();
    const datePart = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(
      d.getUTCDate()
    ).padStart(2, "0")}`;
    return `${datePart}${cfg.code}${String(seq).padStart(4, "0")}`;
  }
  createNextRound(mode) {
    const cfg = getModeConfig(mode);
    const nextSeq = (this.store.state.periodCounters[mode] ?? 0) + 1;
    this.store.state.periodCounters[mode] = nextSeq;
    const now = Date.now();
    return {
      periodId: this.buildPeriodId(mode, nextSeq),
      mode,
      durationSec: cfg.durationSec,
      lockThresholdSec: cfg.lockThresholdSec,
      startTime: now,
      endTime: now + cfg.durationSec * 1e3
    };
  }
  loop() {
    const now = Date.now();
    let anySettled = false;
    for (const cfg of GAME_MODES) {
      const round = this.activeRounds.get(cfg.mode);
      if (!round) continue;
      if (now >= round.endTime) {
        this.settleRound(cfg.mode);
        anySettled = true;
      }
    }
    const currentSec = Math.floor(now / 1e3);
    if (anySettled || currentSec !== this.lastTickSecond) {
      this.lastTickSecond = currentSec;
      this.callbacks.onTick(this.getActiveRoundsPublic());
    }
  }
  getActiveRoundsPublic() {
    const now = Date.now();
    return GAME_MODES.map((cfg) => {
      const r = this.activeRounds.get(cfg.mode);
      const remainingMs = Math.max(0, r.endTime - now);
      const remainingSec = Math.ceil(remainingMs / 1e3);
      const roundBets = this.store.state.bets.filter(
        (b) => b.periodId === r.periodId && b.mode === r.mode
      );
      const totalPool = roundCurrency(roundBets.reduce((sum, b) => sum + b.amount, 0));
      return {
        periodId: r.periodId,
        mode: r.mode,
        durationSec: r.durationSec,
        lockThresholdSec: r.lockThresholdSec,
        startTime: r.startTime,
        endTime: r.endTime,
        remainingSec,
        locked: remainingSec <= r.lockThresholdSec,
        totalBetsCount: roundBets.length,
        totalPool,
        status: "ACTIVE"
      };
    });
  }
  getRoundPublic(mode) {
    return this.getActiveRoundsPublic().find((r) => r.mode === mode);
  }
  placeBet(userId, mode, betType, selection, rawAmount) {
    const user = this.store.state.users.find((u) => u.id === userId);
    if (!user) {
      throw new Error("User account not found.");
    }
    if (user.status !== "active") {
      throw new Error("This account is currently suspended.");
    }
    const round = this.getRoundPublic(mode);
    if (round.locked || round.remainingSec <= 0) {
      throw new Error(`Betting is locked for the final ${round.lockThresholdSec}s of this round.`);
    }
    const amount = roundCurrency(rawAmount);
    if (!Number.isFinite(amount) || amount < 1 || amount > 1e5) {
      throw new Error("Bet stake must be between 1 and 100,000 credits.");
    }
    if (user.balance < amount) {
      throw new Error("Insufficient wallet balance for this prediction.");
    }
    const multiplier = getDisplayMultiplier(betType, selection);
    const potentialPayout = roundCurrency(amount * multiplier);
    const now = Date.now();
    user.balance = roundCurrency(user.balance - amount);
    user.totalWagered = roundCurrency(user.totalWagered + amount);
    const hasApprovedDeposit = this.store.state.deposits.some(
      (d) => d.userId === user.id && d.status === "APPROVED"
    );
    if (hasApprovedDeposit) {
      user.depositTurnoverWagered = roundCurrency((user.depositTurnoverWagered ?? 0) + amount);
    }
    const bet = {
      id: `bet_${crypto2.randomUUID()}`,
      periodId: round.periodId,
      mode,
      userId: user.id,
      username: user.username,
      betType,
      selection,
      amount,
      multiplier,
      potentialPayout,
      payout: 0,
      status: "PENDING",
      createdAt: now
    };
    this.store.state.bets.unshift(bet);
    this.store.state.transactions.unshift({
      id: `tx_${crypto2.randomUUID()}`,
      userId: user.id,
      username: user.username,
      type: "BET_PLACED",
      amount: -amount,
      balanceAfter: user.balance,
      description: `${mode} #${round.periodId.slice(-4)} \xB7 ${betType === "number" ? `#${selection}` : selection.toUpperCase()}`,
      createdAt: now
    });
    this.store.save();
    this.callbacks.onExposureChanged(mode);
    return { bet, user: toPublicUser(user, this.store.state) };
  }
  computeExposure(mode) {
    const round = this.getRoundPublic(mode);
    const control = this.store.state.modeControls[mode];
    const activeBets = this.store.state.bets.filter(
      (b) => b.periodId === round.periodId && b.mode === mode && b.status === "PENDING"
    );
    const totalPool = roundCurrency(activeBets.reduce((sum, b) => sum + b.amount, 0));
    const colorPools = {
      green: roundCurrency(
        activeBets.filter((b) => b.betType === "color" && b.selection === "green").reduce((s, b) => s + b.amount, 0)
      ),
      red: roundCurrency(
        activeBets.filter((b) => b.betType === "color" && b.selection === "red").reduce((s, b) => s + b.amount, 0)
      ),
      purple: roundCurrency(
        activeBets.filter((b) => b.betType === "color" && b.selection === "purple").reduce((s, b) => s + b.amount, 0)
      )
    };
    const sizePools = {
      big: roundCurrency(
        activeBets.filter((b) => b.betType === "size" && b.selection === "big").reduce((s, b) => s + b.amount, 0)
      ),
      small: roundCurrency(
        activeBets.filter((b) => b.betType === "size" && b.selection === "small").reduce((s, b) => s + b.amount, 0)
      )
    };
    const outcomes = [];
    for (let num = 0; num <= 9; num++) {
      let projectedPayout = 0;
      let directNumberWager = 0;
      for (const bet of activeBets) {
        projectedPayout += calculateBetPayout(bet.betType, bet.selection, bet.amount, num);
        if (bet.betType === "number" && Number(bet.selection) === num) {
          directNumberWager += bet.amount;
        }
      }
      projectedPayout = roundCurrency(projectedPayout);
      outcomes.push({
        number: num,
        colors: getWinningColors(num),
        projectedPayout,
        houseNet: roundCurrency(totalPool - projectedPayout),
        directNumberWager: roundCurrency(directNumberWager)
      });
    }
    let recommendedNumber = 0;
    if (control.manualOverrideNumber !== null) {
      recommendedNumber = control.manualOverrideNumber;
    } else if (outcomes.length > 0) {
      const minPayout = Math.min(...outcomes.map((o) => o.projectedPayout));
      const lowest = outcomes.filter((o) => Math.abs(o.projectedPayout - minPayout) < 1e-3);
      recommendedNumber = lowest[0]?.number ?? 0;
    }
    return {
      mode,
      periodId: round.periodId,
      remainingSec: round.remainingSec,
      locked: round.locked,
      resolutionMode: control.resolutionMode,
      manualOverrideNumber: control.manualOverrideNumber,
      totalPool,
      totalBetsCount: activeBets.length,
      recommendedNumber,
      colorPools,
      sizePools,
      outcomes
    };
  }
  setModeControl(mode, updates) {
    const control = this.store.state.modeControls[mode];
    if (updates.resolutionMode === "AUTO_OPTIMIZE" || updates.resolutionMode === "FAIR_RNG") {
      control.resolutionMode = updates.resolutionMode;
    }
    if (updates.manualOverrideNumber !== void 0) {
      if (updates.manualOverrideNumber === null) {
        control.manualOverrideNumber = null;
      } else {
        const n = Number(updates.manualOverrideNumber);
        if (!Number.isInteger(n) || n < 0 || n > 9) {
          throw new Error("Manual override number must be an integer between 0 and 9.");
        }
        control.manualOverrideNumber = n;
      }
    }
    this.store.save();
    this.callbacks.onExposureChanged(mode);
    return this.computeExposure(mode);
  }
  settleRound(mode, forcedNumber) {
    const activeRound = this.activeRounds.get(mode);
    const control = this.store.state.modeControls[mode];
    const exposure = this.computeExposure(mode);
    let winningNumber;
    let resolutionSource;
    if (typeof forcedNumber === "number") {
      if (!Number.isInteger(forcedNumber) || forcedNumber < 0 || forcedNumber > 9) {
        throw new Error("Forced winning number must be an integer between 0 and 9.");
      }
      winningNumber = forcedNumber;
      resolutionSource = "MANUAL_OVERRIDE";
    } else if (control.manualOverrideNumber !== null) {
      winningNumber = control.manualOverrideNumber;
      resolutionSource = "MANUAL_OVERRIDE";
    } else if (control.resolutionMode === "AUTO_OPTIMIZE") {
      resolutionSource = "AUTO_OPTIMIZE";
      if (exposure.totalBetsCount === 0) {
        winningNumber = crypto2.randomInt(0, 10);
      } else {
        const minPayout = Math.min(...exposure.outcomes.map((o) => o.projectedPayout));
        const tiedLowest = exposure.outcomes.filter(
          (o) => Math.abs(o.projectedPayout - minPayout) < 1e-3
        );
        const chosen = tiedLowest[crypto2.randomInt(0, tiedLowest.length)];
        winningNumber = chosen.number;
      }
    } else {
      resolutionSource = "FAIR_RNG";
      winningNumber = crypto2.randomInt(0, 10);
    }
    const roundBets = this.store.state.bets.filter(
      (b) => b.periodId === activeRound.periodId && b.mode === mode && b.status === "PENDING"
    );
    const now = Date.now();
    let totalPool = 0;
    let totalPayout = 0;
    const affectedUserSet = /* @__PURE__ */ new Set();
    for (const bet of roundBets) {
      totalPool += bet.amount;
      const payout = calculateBetPayout(bet.betType, bet.selection, bet.amount, winningNumber);
      bet.payout = payout;
      bet.settledAt = now;
      affectedUserSet.add(bet.userId);
      if (payout > 0) {
        bet.status = "WON";
        totalPayout += payout;
        const user = this.store.state.users.find((u) => u.id === bet.userId);
        if (user) {
          user.balance = roundCurrency(user.balance + payout);
          user.totalWon = roundCurrency(user.totalWon + payout);
          this.store.state.transactions.unshift({
            id: `tx_${crypto2.randomUUID()}`,
            userId: user.id,
            username: user.username,
            type: "BET_WON",
            amount: payout,
            balanceAfter: user.balance,
            description: `Won ${mode} #${activeRound.periodId.slice(-4)} (Outcome #${winningNumber})`,
            createdAt: now
          });
        }
      } else {
        bet.status = "LOST";
      }
    }
    totalPool = roundCurrency(totalPool);
    totalPayout = roundCurrency(totalPayout);
    const settled = {
      periodId: activeRound.periodId,
      mode,
      winningNumber,
      winningColors: getWinningColors(winningNumber),
      winningSize: getWinningSize(winningNumber),
      totalPool,
      totalPayout,
      houseNet: roundCurrency(totalPool - totalPayout),
      betsCount: roundBets.length,
      resolutionSource,
      settledAt: now
    };
    this.store.state.settledRounds.unshift(settled);
    control.manualOverrideNumber = null;
    this.activeRounds.set(mode, this.createNextRound(mode));
    this.store.trimHistory();
    this.store.save();
    const affectedUserIds = Array.from(affectedUserSet);
    this.callbacks.onRoundSettled(settled, affectedUserIds);
    this.callbacks.onExposureChanged(mode);
    return { settled, affectedUserIds };
  }
};

// server.ts
var PORT = 3e3;
var SESSION_SECRET = process.env.SESSION_SECRET || crypto3.randomBytes(32).toString("hex");
function getSafeTelegramUrl() {
  const raw = (process.env.TELEGRAM_SUPPORT_URL || "https://t.me/LotteryWebzone").trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "tg:") {
      return parsed.toString();
    }
  } catch {
  }
  return "https://t.me/LotteryWebzone";
}
function signToken(sub, role, ttlMs = 1e3 * 60 * 60 * 24 * 7) {
  const payload = { sub, role, exp: Date.now() + ttlMs };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = crypto3.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
  return `${payloadB64}.${sigB64}`;
}
function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  const expectedSig = crypto3.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
  const sigBuf = Buffer.from(sigB64, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto3.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.sub !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    if (parsed.role !== "user" && parsed.role !== "admin") return null;
    return parsed;
  } catch {
    return null;
  }
}
var USER_SESSION_TTL_MS = 6 * 60 * 60 * 1e3;
var USER_SESSION_TTL_SEC = 6 * 60 * 60;
function getBearerToken(req) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) return null;
  return auth.slice(7).trim();
}
function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}
function setSessionCookie(res, token) {
  res.setHeader(
    "Set-Cookie",
    `wz_session=${encodeURIComponent(token)}; Path=/; Max-Age=${USER_SESSION_TTL_SEC}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}
function clearSessionCookie(res) {
  res.setHeader(
    "Set-Cookie",
    "wz_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned"
  );
}
function hasValidCsrfCheck(req) {
  if (req.headers["x-requested-with"] === "XMLHttpRequest") return true;
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host.split(",")[0].trim();
  } catch {
    return false;
  }
}
function constantTimeEquals(a, b) {
  const ha = crypto3.createHash("sha256").update(a).digest();
  const hb = crypto3.createHash("sha256").update(b).digest();
  return crypto3.timingSafeEqual(ha, hb);
}
function isValidMode(mode) {
  return typeof mode === "string" && GAME_MODES.some((m) => m.mode === mode);
}
var VALID_COLORS = /* @__PURE__ */ new Set(["green", "red", "purple"]);
var VALID_SIZES = /* @__PURE__ */ new Set(["big", "small"]);
var VALID_NUMBERS = /* @__PURE__ */ new Set(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
var VALID_WITHDRAW_METHODS = /* @__PURE__ */ new Set(["UPI", "Bank Transfer", "USDT (TRC20)"]);
var VALID_USER_TABS = /* @__PURE__ */ new Set(["arena", "history", "financials"]);
async function startServer() {
  const app = express();
  app.use(express.json({ limit: "256kb" }));
  const configuredAllowedOrigins = [
    process.env.ADMIN_ORIGIN || "",
    process.env.PLAYER_ORIGIN || "",
    process.env.CORS_ORIGINS || ""
  ].join(",").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const normalized = origin.trim().replace(/\/+$/, "");
      let allowed = configuredAllowedOrigins.includes(normalized);
      if (!allowed) {
        try {
          const parsed = new URL(normalized);
          allowed = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
        } catch {
          allowed = false;
        }
      }
      if (allowed) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Requested-With");
      }
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  const store = new PersistentStore();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });
  const clients = /* @__PURE__ */ new Set();
  function broadcastJson(payload, filter) {
    const encoded = JSON.stringify(payload);
    for (const client of clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (filter && !filter(client)) continue;
      client.send(encoded);
    }
  }
  let broadcastLiveTimer = null;
  function scheduleBroadcastAdminLiveStats() {
    if (broadcastLiveTimer) return;
    broadcastLiveTimer = setTimeout(() => {
      broadcastLiveTimer = null;
      const hasAdmin = Array.from(clients).some(
        (c) => c.readyState === WebSocket.OPEN && c.isAdmin === true
      );
      if (!hasAdmin) return;
      broadcastJson(
        { type: "ADMIN_LIVE_STATS", liveStats: computeAdminLiveStats() },
        (client) => client.isAdmin === true
      );
    }, 120);
  }
  function emitUserStateSync(userId, extra) {
    const user = store.state.users.find((u) => u.id === userId);
    if (!user) return;
    const payload = JSON.stringify({
      type: "USER_STATE_UPDATED",
      user: toPublicUser(user, store.state),
      bets: store.state.bets.filter((b) => b.userId === user.id).slice(0, 60),
      deposits: store.state.deposits.filter((d) => d.userId === user.id).slice(0, 40),
      withdrawals: store.state.withdrawals.filter((w) => w.userId === user.id).slice(0, 40),
      transactions: store.state.transactions.filter((t) => t.userId === user.id).slice(0, 60),
      referrals: store.state.referrals.filter((r) => r.referrerId === user.id).slice(0, 100),
      ...extra ?? {}
    });
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN && client.userId === user.id) {
        client.send(payload);
      }
    }
  }
  function emitWithdrawalSync(userId, withdrawal) {
    const userWithdrawals = store.state.withdrawals.filter((w) => w.userId === userId).slice(0, 40);
    broadcastJson(
      {
        type: "WITHDRAWAL_UPDATED",
        withdrawal,
        withdrawals: userWithdrawals
      },
      (client) => client.userId === userId
    );
    broadcastJson(
      {
        type: "ADMIN_WITHDRAWALS_UPDATED",
        withdrawals: store.state.withdrawals.slice(0, 100)
      },
      (client) => client.isAdmin === true
    );
  }
  function getBalancedRecentSettled(perModeLimit = 25) {
    const picked = /* @__PURE__ */ new Map();
    for (const cfg of GAME_MODES) {
      let count = 0;
      for (const r of store.state.settledRounds) {
        if (r.mode === cfg.mode) {
          picked.set(`${r.mode}_${r.periodId}`, r);
          count += 1;
          if (count >= perModeLimit) break;
        }
      }
    }
    return Array.from(picked.values()).sort((a, b) => b.settledAt - a.settledAt);
  }
  const engine = new WinGoEngine(store, {
    onTick: (rounds) => {
      broadcastJson({ type: "ROUND_TICK", rounds });
    },
    onRoundSettled: (settled, affectedUserIds) => {
      broadcastJson({
        type: "ROUND_SETTLED",
        settled,
        recentSettled: getBalancedRecentSettled(25)
      });
      const affectedSet = new Set(affectedUserIds);
      for (const client of clients) {
        if (client.readyState !== WebSocket.OPEN || !client.userId) continue;
        if (affectedSet.has(client.userId)) {
          const user = store.state.users.find((u) => u.id === client.userId);
          if (user) {
            const roundUserBets = store.state.bets.filter(
              (b) => b.userId === user.id && b.periodId === settled.periodId && b.mode === settled.mode
            );
            const totalStaked = roundCurrency(
              roundUserBets.reduce((sum, b) => sum + b.amount, 0)
            );
            const totalPayout = roundCurrency(
              roundUserBets.reduce((sum, b) => sum + b.payout, 0)
            );
            const roundOutcome = roundUserBets.length > 0 ? {
              id: `${settled.periodId}_${user.id}`,
              periodId: settled.periodId,
              mode: settled.mode,
              winningNumber: settled.winningNumber,
              winningColors: settled.winningColors,
              winningSize: settled.winningSize ?? getWinningSize(settled.winningNumber),
              outcome: totalPayout > 0 ? "WON" : "LOST",
              totalStaked,
              totalPayout,
              betsCount: roundUserBets.length,
              settledAt: settled.settledAt
            } : void 0;
            client.send(
              JSON.stringify({
                type: "USER_STATE_UPDATED",
                user: toPublicUser(user, store.state),
                bets: store.state.bets.filter((b) => b.userId === user.id).slice(0, 60),
                deposits: store.state.deposits.filter((d) => d.userId === user.id).slice(0, 40),
                withdrawals: store.state.withdrawals.filter((w) => w.userId === user.id).slice(0, 40),
                transactions: store.state.transactions.filter((t) => t.userId === user.id).slice(0, 60),
                roundOutcome
              })
            );
          }
        }
      }
      scheduleBroadcastAdminLiveStats();
    },
    onExposureChanged: (mode) => {
      const exposure = engine.computeExposure(mode);
      broadcastJson(
        { type: "ADMIN_EXPOSURE_UPDATED", exposure },
        (client) => client.isAdmin === true
      );
      scheduleBroadcastAdminLiveStats();
    }
  });
  function computeAdminLiveStats() {
    const activeRounds = engine.getActiveRoundsPublic();
    const activePeriodMap = /* @__PURE__ */ new Map();
    for (const r of activeRounds) {
      activePeriodMap.set(r.mode, r.periodId);
    }
    const modeBreakdown = {
      "30s": { onlineCount: 0, ongoingStakes: 0, betsCount: 0 },
      "1Min": { onlineCount: 0, ongoingStakes: 0, betsCount: 0 },
      "3Min": { onlineCount: 0, ongoingStakes: 0, betsCount: 0 },
      "5Min": { onlineCount: 0, ongoingStakes: 0, betsCount: 0 }
    };
    const userBetAgg = /* @__PURE__ */ new Map();
    let totalOngoingStakes = 0;
    let totalOngoingBetsCount = 0;
    for (const b of store.state.bets) {
      if (b.status !== "PENDING") continue;
      if (activePeriodMap.get(b.mode) !== b.periodId) continue;
      totalOngoingStakes = roundCurrency(totalOngoingStakes + b.amount);
      totalOngoingBetsCount += 1;
      modeBreakdown[b.mode].ongoingStakes = roundCurrency(
        modeBreakdown[b.mode].ongoingStakes + b.amount
      );
      modeBreakdown[b.mode].betsCount += 1;
      let agg = userBetAgg.get(b.userId);
      if (!agg) {
        agg = { stakes: 0, count: 0, modes: /* @__PURE__ */ new Set() };
        userBetAgg.set(b.userId, agg);
      }
      agg.stakes = roundCurrency(agg.stakes + b.amount);
      agg.count += 1;
      agg.modes.add(b.mode);
    }
    const sessionMap = /* @__PURE__ */ new Map();
    for (const client of clients) {
      if (client.readyState !== WebSocket.OPEN || !client.userId || client.isAdmin) continue;
      const existing = sessionMap.get(client.userId);
      const cAt = client.connectedAt ?? Date.now();
      const lAt = client.lastActiveAt ?? cAt;
      const cMode = client.activeMode ?? "30s";
      const cView = client.activeTab ?? "arena";
      if (!existing) {
        sessionMap.set(client.userId, {
          connectionCount: 1,
          connectedAt: cAt,
          lastActiveAt: lAt,
          currentMode: cMode,
          currentView: cView
        });
      } else {
        existing.connectionCount += 1;
        existing.connectedAt = Math.min(existing.connectedAt, cAt);
        if (lAt >= existing.lastActiveAt) {
          existing.lastActiveAt = lAt;
          existing.currentMode = cMode;
          existing.currentView = cView;
        }
      }
    }
    const liveSessions = [];
    for (const [uid, sess] of sessionMap.entries()) {
      const user = store.state.users.find((u) => u.id === uid);
      if (!user) continue;
      modeBreakdown[sess.currentMode].onlineCount += 1;
      const betStats = userBetAgg.get(uid);
      liveSessions.push({
        userId: user.id,
        username: user.username,
        balance: user.balance,
        currentMode: sess.currentMode,
        currentView: sess.currentView,
        connectionCount: sess.connectionCount,
        connectedAt: sess.connectedAt,
        lastActiveAt: sess.lastActiveAt,
        activeRoundStakes: betStats?.stakes ?? 0,
        activeBetsCount: betStats?.count ?? 0,
        activeModesPlaying: betStats ? Array.from(betStats.modes) : []
      });
    }
    liveSessions.sort(
      (a, b) => b.activeRoundStakes - a.activeRoundStakes || b.lastActiveAt - a.lastActiveAt
    );
    const totalUserLiquidity = roundCurrency(
      store.state.users.reduce((sum, u) => sum + u.balance, 0)
    );
    return {
      activePlayersCount: liveSessions.length,
      activeBettingPlayersCount: userBetAgg.size,
      totalOngoingStakes,
      totalOngoingBetsCount,
      totalUserLiquidity,
      modeBreakdown,
      liveSessions,
      updatedAt: Date.now()
    };
  }
  wss.on("connection", (ws) => {
    clients.add(ws);
    ws.send(
      JSON.stringify({
        type: "INIT",
        rounds: engine.getActiveRoundsPublic(),
        recentSettled: getBalancedRecentSettled(25)
      })
    );
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "AUTH" && typeof msg.token === "string") {
          const decoded = verifyToken(msg.token);
          if (decoded?.role === "user") {
            ws.userId = decoded.sub;
            ws.connectedAt = ws.connectedAt || Date.now();
            ws.lastActiveAt = Date.now();
            ws.activeMode = ws.activeMode || "30s";
            ws.activeTab = ws.activeTab || "arena";
            emitUserStateSync(decoded.sub);
            scheduleBroadcastAdminLiveStats();
          } else if (decoded?.role === "admin") {
            ws.isAdmin = true;
            ws.send(
              JSON.stringify({
                type: "ADMIN_LIVE_STATS",
                liveStats: computeAdminLiveStats()
              })
            );
            ws.send(
              JSON.stringify({
                type: "ADMIN_WITHDRAWALS_UPDATED",
                withdrawals: store.state.withdrawals.slice(0, 100)
              })
            );
          }
        } else if (msg.type === "SESSION_HEARTBEAT" && ws.userId) {
          if (isValidMode(msg.mode)) {
            ws.activeMode = msg.mode;
          }
          if (typeof msg.tab === "string" && VALID_USER_TABS.has(msg.tab)) {
            ws.activeTab = msg.tab;
          }
          ws.lastActiveAt = Date.now();
          scheduleBroadcastAdminLiveStats();
        }
      } catch {
      }
    });
    ws.on("close", () => {
      const hadUser = Boolean(ws.userId);
      clients.delete(ws);
      if (hadUser) {
        scheduleBroadcastAdminLiveStats();
      }
    });
  });
  engine.start();
  function requireUser(req, res, next) {
    const bearer = getBearerToken(req);
    const cookieToken = !bearer ? parseCookies(req.headers.cookie).wz_session : void 0;
    const token = bearer || cookieToken || null;
    const usedCookie = !bearer && Boolean(cookieToken);
    if (usedCookie && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase()) && !hasValidCsrfCheck(req)) {
      res.status(403).json({ error: "Cross-site request validation failed." });
      return;
    }
    const decoded = token ? verifyToken(token) : null;
    if (!decoded || decoded.role !== "user" || !token) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const user = store.state.users.find((u) => u.id === decoded.sub);
    if (!user) {
      res.status(401).json({ error: "Account no longer exists." });
      return;
    }
    if (user.status !== "active") {
      res.status(403).json({ error: "This account is suspended." });
      return;
    }
    req.userId = user.id;
    req.userToken = token;
    next();
  }
  function requireAdmin(req, res, next) {
    const token = getBearerToken(req);
    const decoded = token ? verifyToken(token) : null;
    if (!decoded || decoded.role !== "admin") {
      res.status(401).json({ error: "Admin authentication required." });
      return;
    }
    next();
  }
  app.get("/api/config", (_req, res) => {
    res.json({
      brandName: "Web Zone",
      telegramSupportUrl: getSafeTelegramUrl()
    });
  });
  app.post("/api/auth/register", (req, res) => {
    const { username, email, password, referralCode } = req.body ?? {};
    if (typeof username !== "string" || typeof email !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "Username, email, and password are required." });
      return;
    }
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername)) {
      res.status(400).json({
        error: "Username must be 3\u201324 characters using letters, numbers, or underscores."
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 100) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 6 and 128 characters." });
      return;
    }
    let referrer;
    if (referralCode !== void 0 && referralCode !== null && String(referralCode).trim().length > 0) {
      const cleanRef = String(referralCode).trim().toUpperCase();
      if (!/^[A-Z0-9]{4,16}$/.test(cleanRef)) {
        res.status(400).json({ error: "Invalid referral code format." });
        return;
      }
      referrer = store.state.users.find(
        (u) => u.referralCode.toUpperCase() === cleanRef && u.status === "active"
      );
      if (!referrer) {
        res.status(400).json({ error: "Referral code not found or inactive." });
        return;
      }
    }
    const exists = store.state.users.some(
      (u) => u.username.toLowerCase() === cleanUsername.toLowerCase() || u.email.toLowerCase() === cleanEmail
    );
    if (exists) {
      res.status(409).json({ error: "Username or email is already registered." });
      return;
    }
    const now = Date.now();
    const userId = `usr_${crypto3.randomUUID()}`;
    const starterCredits = 1e3;
    const ownReferralCode = generateUniqueReferralCode(store.state.users);
    const newUser = {
      id: userId,
      username: cleanUsername,
      email: cleanEmail,
      passwordHash: hashPassword(password),
      balance: starterCredits,
      totalWagered: 0,
      totalWon: 0,
      status: "active",
      isGuest: false,
      referralCode: ownReferralCode,
      referralEarnings: 0,
      referredByUserId: referrer?.id,
      referredByCode: referrer?.referralCode,
      createdAt: now
    };
    store.state.users.unshift(newUser);
    store.state.transactions.unshift({
      id: `tx_${crypto3.randomUUID()}`,
      userId,
      username: cleanUsername,
      type: "SIGNUP_BONUS",
      amount: starterCredits,
      balanceAfter: starterCredits,
      description: "Welcome starter wallet balance",
      createdAt: now
    });
    if (referrer) {
      const referralRecord = {
        id: `ref_${crypto3.randomUUID()}`,
        referrerId: referrer.id,
        referrerUsername: referrer.username,
        referredUserId: userId,
        referredUsername: cleanUsername,
        referralCode: referrer.referralCode,
        status: "REGISTERED",
        rewardAmount: 0,
        registeredAt: now,
        note: "Awaiting qualifying first deposit (min \u20B9100)"
      };
      store.state.referrals.unshift(referralRecord);
    }
    store.save();
    const token = signToken(userId, "user", USER_SESSION_TTL_MS);
    setSessionCookie(res, token);
    res.status(201).json({ token, user: toPublicUser(newUser, store.state) });
  });
  app.post("/api/auth/login", (req, res) => {
    const { identifier, password } = req.body ?? {};
    if (typeof identifier !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "Username/email and password are required." });
      return;
    }
    const needle = identifier.trim().toLowerCase();
    const user = store.state.users.find(
      (u) => u.username.toLowerCase() === needle || u.email.toLowerCase() === needle
    );
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: "Invalid credentials. Please check and try again." });
      return;
    }
    if (user.status !== "active") {
      res.status(403).json({ error: "Your account is suspended. Contact support." });
      return;
    }
    const token = signToken(user.id, "user", USER_SESSION_TTL_MS);
    setSessionCookie(res, token);
    res.json({ token, user: toPublicUser(user, store.state) });
  });
  app.post("/api/auth/guest", (_req, res) => {
    const suffix = crypto3.randomBytes(3).toString("hex").toUpperCase();
    const username = `Player_${suffix}`;
    const now = Date.now();
    const userId = `usr_${crypto3.randomUUID()}`;
    const starterCredits = 1e3;
    const guestUser = {
      id: userId,
      username,
      email: `${username.toLowerCase()}@guest.webzone.local`,
      passwordHash: hashPassword(crypto3.randomBytes(24).toString("hex")),
      balance: starterCredits,
      totalWagered: 0,
      totalWon: 0,
      status: "active",
      isGuest: true,
      referralCode: generateUniqueReferralCode(store.state.users),
      referralEarnings: 0,
      createdAt: now
    };
    store.state.users.unshift(guestUser);
    store.state.transactions.unshift({
      id: `tx_${crypto3.randomUUID()}`,
      userId,
      username,
      type: "SIGNUP_BONUS",
      amount: starterCredits,
      balanceAfter: starterCredits,
      description: "Quick play starter wallet balance",
      createdAt: now
    });
    store.save();
    const token = signToken(userId, "user", USER_SESSION_TTL_MS);
    setSessionCookie(res, token);
    res.status(201).json({ token, user: toPublicUser(guestUser, store.state) });
  });
  app.post("/api/auth/logout", (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });
  app.get("/api/auth/me", requireUser, (req, res) => {
    const user = store.state.users.find((u) => u.id === req.userId);
    res.json({
      token: req.userToken,
      user: toPublicUser(user, store.state),
      bets: store.state.bets.filter((b) => b.userId === user.id).slice(0, 60),
      deposits: store.state.deposits.filter((d) => d.userId === user.id).slice(0, 40),
      withdrawals: store.state.withdrawals.filter((w) => w.userId === user.id).slice(0, 40),
      transactions: store.state.transactions.filter((t) => t.userId === user.id).slice(0, 60),
      referrals: store.state.referrals.filter((r) => r.referrerId === user.id).slice(0, 100)
    });
  });
  app.get("/api/upi/active", (_req, res) => {
    const now = Date.now();
    res.json({
      serverTime: now,
      rotation: getActiveUpiRotation(now)
    });
  });
  app.get("/api/rounds/state", (req, res) => {
    const mode = req.query.mode;
    const recentSettled = isValidMode(mode) ? store.state.settledRounds.filter((r) => r.mode === mode).slice(0, 40) : getBalancedRecentSettled(25);
    res.json({
      activeRounds: engine.getActiveRoundsPublic(),
      recentSettled
    });
  });
  app.post("/api/bets", requireUser, (req, res) => {
    const { mode, betType, selection, amount } = req.body ?? {};
    if (!isValidMode(mode)) {
      res.status(400).json({ error: "Invalid game mode selected." });
      return;
    }
    if (betType !== "color" && betType !== "number" && betType !== "size") {
      res.status(400).json({ error: "Invalid prediction type." });
      return;
    }
    const selStr = String(selection);
    if (betType === "color" && !VALID_COLORS.has(selStr)) {
      res.status(400).json({ error: "Invalid color selection." });
      return;
    }
    if (betType === "size" && !VALID_SIZES.has(selStr)) {
      res.status(400).json({ error: "Size selection must be big or small." });
      return;
    }
    if (betType === "number" && !VALID_NUMBERS.has(selStr)) {
      res.status(400).json({ error: "Number selection must be between 0 and 9." });
      return;
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount)) {
      res.status(400).json({ error: "Invalid bet amount." });
      return;
    }
    try {
      const result = engine.placeBet(
        req.userId,
        mode,
        betType,
        selStr,
        numAmount
      );
      for (const client of clients) {
        if (client.readyState === WebSocket.OPEN && client.userId === req.userId) {
          client.lastActiveAt = Date.now();
          client.activeMode = mode;
        }
      }
      scheduleBroadcastAdminLiveStats();
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Unable to place bet." });
    }
  });
  app.get("/api/user/activity", requireUser, (req, res) => {
    const uid = req.userId;
    res.json({
      bets: store.state.bets.filter((b) => b.userId === uid).slice(0, 80),
      deposits: store.state.deposits.filter((d) => d.userId === uid).slice(0, 40),
      withdrawals: store.state.withdrawals.filter((w) => w.userId === uid).slice(0, 40),
      transactions: store.state.transactions.filter((t) => t.userId === uid).slice(0, 80),
      referrals: store.state.referrals.filter((r) => r.referrerId === uid).slice(0, 100)
    });
  });
  app.post("/api/deposits", requireUser, (req, res) => {
    const user = store.state.users.find((u) => u.id === req.userId);
    const { amount } = req.body ?? {};
    const cleanAmount = roundCurrency(Number(amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount < DEPOSIT_MIN_AMOUNT) {
      res.status(400).json({
        error: `Minimum deposit amount is ${DEPOSIT_MIN_AMOUNT} CR (\u20B9${DEPOSIT_MIN_AMOUNT}).`
      });
      return;
    }
    if (cleanAmount > DEPOSIT_MAX_AMOUNT) {
      res.status(400).json({
        error: `Maximum deposit amount is ${DEPOSIT_MAX_AMOUNT.toLocaleString()} CR (\u20B9${DEPOSIT_MAX_AMOUNT.toLocaleString()}).`
      });
      return;
    }
    const now = Date.now();
    const rotation = getActiveUpiRotation(now);
    const refHex = crypto3.randomBytes(3).toString("hex").toUpperCase();
    const referenceToken = `WZ${rotation.slotId.slice(-4)}${refHex}`;
    const upiIntentUrl = `upi://pay?pa=${encodeURIComponent(rotation.activeUpiId)}&pn=${encodeURIComponent(
      "Web Zone"
    )}&am=${cleanAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(referenceToken)}`;
    const deposit = {
      id: `dep_${crypto3.randomUUID()}`,
      userId: user.id,
      username: user.username,
      amount: cleanAmount,
      upiId: rotation.activeUpiId,
      rotationSlot: rotation.slotId,
      referenceToken,
      upiIntentUrl,
      status: "AWAITING_UTR",
      createdAt: now
    };
    store.state.deposits.unshift(deposit);
    store.save();
    res.status(201).json({ deposit, rotation });
  });
  app.post("/api/deposits/:id/utr", requireUser, (req, res) => {
    const deposit = store.state.deposits.find(
      (d) => d.id === req.params.id && d.userId === req.userId
    );
    if (!deposit) {
      res.status(404).json({ error: "Deposit record not found." });
      return;
    }
    if (deposit.status === "APPROVED" || deposit.status === "REJECTED") {
      res.status(400).json({ error: "This deposit has already been processed." });
      return;
    }
    const { utr } = req.body ?? {};
    if (typeof utr !== "string") {
      res.status(400).json({ error: "UTR / Transaction Reference ID is required." });
      return;
    }
    const cleanUtr = utr.trim();
    if (!/^[a-zA-Z0-9_-]{6,36}$/.test(cleanUtr)) {
      res.status(400).json({
        error: "Enter a valid 6\u201336 character UTR / Transaction Reference ID."
      });
      return;
    }
    const duplicate = store.state.deposits.some(
      (d) => d.id !== deposit.id && d.utr?.toLowerCase() === cleanUtr.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({
        error: "This UTR / Transaction Reference ID has already been submitted."
      });
      return;
    }
    deposit.utr = cleanUtr;
    deposit.status = "PENDING_VERIFICATION";
    deposit.utrSubmittedAt = Date.now();
    store.save();
    res.json({ deposit });
  });
  app.post("/api/withdrawals", requireUser, (req, res) => {
    const user = store.state.users.find((u) => u.id === req.userId);
    const { amount, method, destination } = req.body ?? {};
    const cleanAmount = roundCurrency(Number(amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount < 10 || cleanAmount > 1e6) {
      res.status(400).json({ error: "Withdrawal amount must be between 10 and 1,000,000." });
      return;
    }
    if (typeof method !== "string" || !VALID_WITHDRAW_METHODS.has(method)) {
      res.status(400).json({ error: "Select a valid payout method." });
      return;
    }
    if (typeof destination !== "string" || destination.trim().length < 3 || destination.trim().length > 120) {
      res.status(400).json({ error: "Enter a valid payout destination (3\u2013120 characters)." });
      return;
    }
    if (user.balance < cleanAmount) {
      res.status(400).json({ error: "Insufficient wallet balance for this withdrawal." });
      return;
    }
    const eligibility = computeWithdrawalEligibility(store.state, user);
    if (!eligibility.eligible) {
      res.status(400).json({
        error: `Mandatory wagering requirement not met. Bet ${eligibility.remainingTurnover.toFixed(
          2
        )} CR more (${eligibility.completedTurnover.toFixed(
          2
        )} / ${eligibility.requiredTurnover.toFixed(2)} CR completed at ${eligibility.turnoverMultiplier}x deposit turnover).`,
        eligibility
      });
      return;
    }
    const now = Date.now();
    user.balance = roundCurrency(user.balance - cleanAmount);
    const withdrawal = {
      id: `wd_${crypto3.randomUUID()}`,
      userId: user.id,
      username: user.username,
      amount: cleanAmount,
      method,
      destination: destination.trim(),
      status: "PENDING",
      createdAt: now
    };
    const tx = {
      id: `tx_${crypto3.randomUUID()}`,
      userId: user.id,
      username: user.username,
      type: "WITHDRAWAL_HOLD",
      amount: -cleanAmount,
      balanceAfter: user.balance,
      description: `Withdrawal request (${method})`,
      createdAt: now
    };
    store.state.withdrawals.unshift(withdrawal);
    store.state.transactions.unshift(tx);
    store.save();
    emitUserStateSync(user.id);
    emitWithdrawalSync(user.id, withdrawal);
    scheduleBroadcastAdminLiveStats();
    res.status(201).json({
      withdrawal,
      user: toPublicUser(user, store.state),
      transaction: tx
    });
  });
  app.post("/api/redeem", requireUser, (req, res) => {
    const user = store.state.users.find((u) => u.id === req.userId);
    if (!user) {
      res.status(401).json({ error: "User account not found." });
      return;
    }
    const rawCode = req.body?.code;
    if (typeof rawCode !== "string" || rawCode.trim().length === 0) {
      res.status(400).json({ error: "Please enter a redeem code." });
      return;
    }
    const cleanCode = rawCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,24}$/.test(cleanCode)) {
      res.status(400).json({
        error: "Redeem code must be 4\u201324 characters using letters, numbers, hyphens, or underscores."
      });
      return;
    }
    const record = store.state.redeemCodes.find((c) => c.code.toUpperCase() === cleanCode);
    if (!record) {
      res.status(404).json({ error: "Invalid redeem code. Please check the code and try again." });
      return;
    }
    if (record.claimedAt || record.claimedByUserId) {
      res.status(409).json({ error: "This redeem code has already been claimed." });
      return;
    }
    const now = Date.now();
    if (record.expiresAt <= now) {
      res.status(410).json({ error: "This redeem code has expired." });
      return;
    }
    record.claimedByUserId = user.id;
    record.claimedByUsername = user.username;
    record.claimedAt = now;
    user.balance = roundCurrency(user.balance + record.amount);
    const tx = {
      id: `tx_${crypto3.randomUUID()}`,
      userId: user.id,
      username: user.username,
      type: "REDEEM_CODE",
      amount: record.amount,
      balanceAfter: user.balance,
      description: `Redeem code ${record.code} claimed`,
      createdAt: now
    };
    store.state.transactions.unshift(tx);
    store.trimHistory();
    store.save();
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN && client.userId === user.id) {
        client.send(
          JSON.stringify({
            type: "USER_STATE_UPDATED",
            user: toPublicUser(user, store.state),
            bets: store.state.bets.filter((b) => b.userId === user.id).slice(0, 60),
            deposits: store.state.deposits.filter((d) => d.userId === user.id).slice(0, 40),
            transactions: store.state.transactions.filter((t) => t.userId === user.id).slice(0, 60),
            referrals: store.state.referrals.filter((r) => r.referrerId === user.id).slice(0, 100)
          })
        );
      }
    }
    res.json({
      redeemCode: record,
      user: toPublicUser(user, store.state),
      transaction: tx
    });
  });
  app.get("/api/admin/auth-status", (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
    const envManaged = envPasscode.length > 0;
    const configured = envManaged || Boolean(store.state.adminPasscodeHash);
    const token = getBearerToken(req);
    const decoded = token ? verifyToken(token) : null;
    res.json({
      configured,
      envManaged,
      isAuthenticated: decoded?.role === "admin"
    });
  });
  app.post("/api/admin/claim", (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
    if (envPasscode.length > 0 || store.state.adminPasscodeHash) {
      res.status(409).json({ error: "Admin passcode is already configured." });
      return;
    }
    const { passcode } = req.body ?? {};
    if (typeof passcode !== "string" || passcode.trim().length < 6 || passcode.length > 128) {
      res.status(400).json({ error: "Admin passcode must be at least 6 characters." });
      return;
    }
    store.state.adminPasscodeHash = hashPassword(passcode);
    store.save();
    const token = signToken("admin", "admin");
    res.status(201).json({ token });
  });
  app.post("/api/admin/login", (req, res) => {
    const { passcode } = req.body ?? {};
    if (typeof passcode !== "string" || passcode.length === 0) {
      res.status(400).json({ error: "Passcode is required." });
      return;
    }
    const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
    let valid = false;
    if (envPasscode.length > 0) {
      valid = constantTimeEquals(passcode, envPasscode);
    } else if (store.state.adminPasscodeHash) {
      valid = verifyPassword(passcode, store.state.adminPasscodeHash);
    } else {
      res.status(409).json({ error: "Admin passcode has not been claimed yet." });
      return;
    }
    if (!valid) {
      res.status(401).json({ error: "Incorrect admin passcode." });
      return;
    }
    const token = signToken("admin", "admin");
    res.json({ token });
  });
  app.get("/api/admin/overview", requireAdmin, (_req, res) => {
    const exposures = GAME_MODES.map((cfg) => engine.computeExposure(cfg.mode));
    const users = store.state.users.map((u) => toPublicUser(u, store.state));
    const totalUserBalances = roundCurrency(users.reduce((sum, u) => sum + u.balance, 0));
    const totalHouseNet = roundCurrency(
      store.state.settledRounds.reduce((sum, r) => sum + r.houseNet, 0)
    );
    const totalVolume = roundCurrency(
      store.state.settledRounds.reduce((sum, r) => sum + r.totalPool, 0)
    );
    const pendingWithdrawalsCount = store.state.withdrawals.filter(
      (w) => w.status === "PENDING"
    ).length;
    const pendingDepositsCount = store.state.deposits.filter(
      (d) => d.status === "PENDING_VERIFICATION" || d.status === "AWAITING_UTR"
    ).length;
    const totalReferralRewards = roundCurrency(
      store.state.referrals.reduce((sum, r) => sum + r.rewardAmount, 0)
    );
    const now = Date.now();
    const activeRedeemCodesCount = store.state.redeemCodes.filter(
      (c) => !c.claimedAt && c.expiresAt > now
    ).length;
    res.json({
      exposures,
      users,
      referrals: store.state.referrals.slice(0, 150),
      redeemCodes: store.state.redeemCodes.slice(0, 200),
      deposits: store.state.deposits.slice(0, 100),
      withdrawals: store.state.withdrawals.slice(0, 100),
      settledRounds: getBalancedRecentSettled(30),
      transactions: store.state.transactions.slice(0, 120),
      recentBets: store.state.bets.slice(0, 80),
      upiRotation: getActiveUpiRotation(now),
      turnoverMultiplier: store.state.turnoverMultiplier,
      liveStats: computeAdminLiveStats(),
      kpis: {
        totalUsers: users.length,
        totalUserBalances,
        totalHouseNet,
        totalVolume,
        pendingWithdrawalsCount,
        pendingDepositsCount,
        totalReferralRewards,
        activeRedeemCodesCount
      }
    });
  });
  app.post("/api/admin/settings/turnover", requireAdmin, (req, res) => {
    const { multiplier } = req.body ?? {};
    const cleanMultiplier = roundCurrency(Number(multiplier));
    if (!Number.isFinite(cleanMultiplier) || cleanMultiplier < 0 || cleanMultiplier > 20) {
      res.status(400).json({ error: "Turnover multiplier must be between 0x and 20x." });
      return;
    }
    store.state.turnoverMultiplier = cleanMultiplier;
    store.save();
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN && client.userId) {
        const u = store.state.users.find((item) => item.id === client.userId);
        if (u) {
          client.send(
            JSON.stringify({
              type: "USER_STATE_UPDATED",
              user: toPublicUser(u, store.state)
            })
          );
        }
      }
    }
    res.json({ turnoverMultiplier: cleanMultiplier });
  });
  app.post("/api/admin/redeem-codes", requireAdmin, (req, res) => {
    const { amount, expiresAt, code } = req.body ?? {};
    const cleanAmount = roundCurrency(Number(amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 1e5) {
      res.status(400).json({ error: "Reward amount must be between 1 and 100,000 CR." });
      return;
    }
    const now = Date.now();
    const expiresAtMs = Number(expiresAt);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now) {
      res.status(400).json({ error: "Expiry timestamp must be in the future." });
      return;
    }
    if (expiresAtMs > now + 730 * 864e5) {
      res.status(400).json({ error: "Expiry timestamp cannot exceed 2 years from now." });
      return;
    }
    let finalCode;
    if (typeof code === "string" && code.trim().length > 0) {
      const normalized = code.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{4,24}$/.test(normalized)) {
        res.status(400).json({
          error: "Custom code must be 4\u201324 characters using letters, numbers, hyphens, or underscores."
        });
        return;
      }
      const duplicate = store.state.redeemCodes.some(
        (c) => c.code.toUpperCase() === normalized
      );
      if (duplicate) {
        res.status(409).json({ error: "A redeem code with this exact code already exists." });
        return;
      }
      finalCode = normalized;
    } else {
      finalCode = generateUniqueRedeemCode(store.state.redeemCodes);
    }
    const redeemCode = {
      id: `rc_${crypto3.randomUUID()}`,
      code: finalCode,
      amount: cleanAmount,
      expiresAt: Math.floor(expiresAtMs),
      createdAt: now
    };
    store.state.redeemCodes.unshift(redeemCode);
    store.save();
    res.status(201).json({ redeemCode });
  });
  app.delete("/api/admin/redeem-codes/:id", requireAdmin, (req, res) => {
    const idx = store.state.redeemCodes.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Redeem code not found." });
      return;
    }
    const target = store.state.redeemCodes[idx];
    if (target.claimedAt || target.claimedByUserId) {
      res.status(400).json({ error: "Claimed redeem codes cannot be deleted." });
      return;
    }
    store.state.redeemCodes.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });
  app.post("/api/admin/deposits/:id/process", requireAdmin, (req, res) => {
    const dep = store.state.deposits.find((d) => d.id === req.params.id);
    if (!dep) {
      res.status(404).json({ error: "Deposit record not found." });
      return;
    }
    if (dep.status === "APPROVED" || dep.status === "REJECTED") {
      res.status(400).json({ error: "This deposit has already been processed." });
      return;
    }
    const { decision, adminNote } = req.body ?? {};
    if (decision !== "APPROVE" && decision !== "REJECT") {
      res.status(400).json({ error: "Decision must be APPROVE or REJECT." });
      return;
    }
    const now = Date.now();
    const user = store.state.users.find((u) => u.id === dep.userId);
    const cleanNote = typeof adminNote === "string" ? adminNote.trim().slice(0, 120) : void 0;
    let creditedReferrer;
    if (decision === "APPROVE") {
      const hadPriorApprovedDeposit = store.state.deposits.some(
        (d) => d.id !== dep.id && d.userId === dep.userId && d.status === "APPROVED"
      );
      dep.status = "APPROVED";
      dep.processedAt = now;
      dep.adminNote = cleanNote || "UTR verified & credited";
      if (user) {
        user.balance = roundCurrency(user.balance + dep.amount);
        store.state.transactions.unshift({
          id: `tx_${crypto3.randomUUID()}`,
          userId: user.id,
          username: user.username,
          type: "DEPOSIT_APPROVED",
          amount: dep.amount,
          balanceAfter: user.balance,
          description: `UPI Deposit ${dep.referenceToken} (${dep.utr || "Verified"})`,
          createdAt: now
        });
        if (!hadPriorApprovedDeposit && dep.amount >= REFERRAL_MIN_QUALIFYING_DEPOSIT) {
          const referral = store.state.referrals.find(
            (r) => r.referredUserId === user.id && r.status === "REGISTERED"
          );
          const referrer = referral ? store.state.users.find((u) => u.id === referral.referrerId) : void 0;
          if (referral && referrer && referrer.id !== user.id && referrer.status === "active") {
            const currentEarnings = roundCurrency(referrer.referralEarnings ?? 0);
            const remainingCap = roundCurrency(
              Math.max(0, REFERRAL_MAX_CUMULATIVE_EARNINGS - currentEarnings)
            );
            const rawReward = dep.amount >= REFERRAL_HIGH_TIER_DEPOSIT ? REFERRAL_REWARD_TIER2 : REFERRAL_REWARD_BASE;
            const creditReward = roundCurrency(Math.min(rawReward, remainingCap));
            referral.firstDepositId = dep.id;
            referral.firstDepositAmount = dep.amount;
            referral.qualifiedAt = now;
            if (creditReward > 0) {
              referrer.balance = roundCurrency(referrer.balance + creditReward);
              referrer.referralEarnings = roundCurrency(currentEarnings + creditReward);
              referral.rewardAmount = creditReward;
              referral.status = "QUALIFIED_REWARDED";
              referral.note = creditReward < rawReward ? `Credited \u20B9${creditReward.toFixed(2)} (capped at \u20B9${REFERRAL_MAX_CUMULATIVE_EARNINGS} limit)` : `First deposit \u20B9${dep.amount.toFixed(2)} verified`;
              store.state.transactions.unshift({
                id: `tx_${crypto3.randomUUID()}`,
                userId: referrer.id,
                username: referrer.username,
                type: "REFERRAL_BONUS",
                amount: creditReward,
                balanceAfter: referrer.balance,
                description: `Referral reward from ${user.username} (first deposit \u20B9${dep.amount.toFixed(2)})`,
                createdAt: now
              });
              creditedReferrer = referrer;
            } else {
              referral.rewardAmount = 0;
              referral.status = "CAP_REACHED";
              referral.note = `Maximum cumulative referral limit of \u20B9${REFERRAL_MAX_CUMULATIVE_EARNINGS.toLocaleString()} reached`;
            }
          }
        }
      }
    } else {
      dep.status = "REJECTED";
      dep.processedAt = now;
      dep.adminNote = cleanNote || "UTR verification failed";
    }
    store.save();
    if (user) {
      emitUserStateSync(user.id);
    }
    if (creditedReferrer) {
      emitUserStateSync(creditedReferrer.id);
    }
    res.json({
      deposit: dep,
      user: user ? toPublicUser(user, store.state) : null
    });
  });
  app.post("/api/admin/mode-control", requireAdmin, (req, res) => {
    const { mode, resolutionMode, manualOverrideNumber } = req.body ?? {};
    if (!isValidMode(mode)) {
      res.status(400).json({ error: "Invalid mode." });
      return;
    }
    try {
      const exposure = engine.setModeControl(mode, {
        resolutionMode,
        manualOverrideNumber
      });
      res.json({ exposure });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Unable to update mode control."
      });
    }
  });
  app.post("/api/admin/trigger-round", requireAdmin, (req, res) => {
    const { mode, forcedNumber } = req.body ?? {};
    if (!isValidMode(mode)) {
      res.status(400).json({ error: "Invalid mode." });
      return;
    }
    try {
      const parsedForced = forcedNumber === void 0 || forcedNumber === null ? void 0 : Number(forcedNumber);
      const { settled } = engine.settleRound(mode, parsedForced);
      res.json({
        settled,
        exposure: engine.computeExposure(mode),
        activeRounds: engine.getActiveRoundsPublic()
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Unable to trigger round result."
      });
    }
  });
  app.post("/api/admin/users/:id/adjust", requireAdmin, (req, res) => {
    const user = store.state.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const { delta, reason, status } = req.body ?? {};
    const now = Date.now();
    if (status === "active" || status === "suspended") {
      user.status = status;
    }
    if (delta !== void 0 && delta !== null && Number(delta) !== 0) {
      const cleanDelta = roundCurrency(Number(delta));
      if (!Number.isFinite(cleanDelta) || Math.abs(cleanDelta) > 1e6) {
        res.status(400).json({ error: "Adjustment amount must be within +/- 1,000,000." });
        return;
      }
      const nextBalance = roundCurrency(user.balance + cleanDelta);
      if (nextBalance < 0) {
        res.status(400).json({ error: "Resulting wallet balance cannot be negative." });
        return;
      }
      user.balance = nextBalance;
      const cleanReason = typeof reason === "string" && reason.trim().length > 0 ? reason.trim().slice(0, 100) : cleanDelta > 0 ? "Admin wallet credit" : "Admin wallet debit";
      store.state.transactions.unshift({
        id: `tx_${crypto3.randomUUID()}`,
        userId: user.id,
        username: user.username,
        type: cleanDelta > 0 ? "ADMIN_CREDIT" : "ADMIN_DEBIT",
        amount: cleanDelta,
        balanceAfter: user.balance,
        description: cleanReason,
        createdAt: now
      });
    }
    store.save();
    emitUserStateSync(user.id);
    res.json({ user: toPublicUser(user, store.state) });
  });
  app.post("/api/admin/withdrawals/:id/process", requireAdmin, (req, res) => {
    const wd = store.state.withdrawals.find((w) => w.id === req.params.id);
    if (!wd) {
      res.status(404).json({ error: "Withdrawal request not found." });
      return;
    }
    if (wd.status !== "PENDING") {
      res.status(400).json({ error: "This withdrawal request has already been processed." });
      return;
    }
    const { decision, adminNote } = req.body ?? {};
    if (decision !== "APPROVE" && decision !== "REJECT") {
      res.status(400).json({ error: "Decision must be APPROVE or REJECT." });
      return;
    }
    const now = Date.now();
    const user = store.state.users.find((u) => u.id === wd.userId);
    const cleanNote = typeof adminNote === "string" ? adminNote.trim().slice(0, 120) : void 0;
    if (decision === "APPROVE") {
      if (user) {
        const eligibility = computeWithdrawalEligibility(store.state, user);
        if (!eligibility.eligible) {
          res.status(400).json({
            error: `Cannot approve: ${user.username} still has ${eligibility.remainingTurnover.toFixed(
              2
            )} CR remaining turnover requirement.`
          });
          return;
        }
      }
      wd.status = "APPROVED";
      wd.processedAt = now;
      wd.adminNote = cleanNote || "Approved & disbursed";
      if (user) {
        store.state.transactions.unshift({
          id: `tx_${crypto3.randomUUID()}`,
          userId: user.id,
          username: user.username,
          type: "WITHDRAWAL_APPROVED",
          amount: 0,
          balanceAfter: user.balance,
          description: `Withdrawal approved (${wd.method}: ${wd.amount})`,
          createdAt: now
        });
      }
    } else {
      wd.status = "REJECTED";
      wd.processedAt = now;
      wd.adminNote = cleanNote || "Rejected & refunded to wallet";
      if (user) {
        user.balance = roundCurrency(user.balance + wd.amount);
        store.state.transactions.unshift({
          id: `tx_${crypto3.randomUUID()}`,
          userId: user.id,
          username: user.username,
          type: "WITHDRAWAL_REFUND",
          amount: wd.amount,
          balanceAfter: user.balance,
          description: `Refund for rejected withdrawal (${wd.amount})`,
          createdAt: now
        });
      }
    }
    store.save();
    if (user) {
      emitUserStateSync(user.id);
    }
    emitWithdrawalSync(wd.userId, wd);
    scheduleBroadcastAdminLiveStats();
    res.json({
      withdrawal: wd,
      user: user ? toPublicUser(user, store.state) : null
    });
  });
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.get(["/admin", "/admin/"], async (req, res, next) => {
      try {
        const adminHtmlPath = path2.resolve(process.cwd(), "admin.html");
        const template = fs2.readFileSync(adminHtmlPath, "utf8");
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ "Content-Type": "text/html" }).end(html);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get(["/admin", "/admin/*"], (_req, res) => {
      res.sendFile(path2.resolve(distDir, "admin.html"));
    });
    app.get("*", (_req, res) => {
      res.sendFile(path2.resolve(distDir, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Web Zone server listening on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start Web Zone server:", err);
  process.exit(1);
});
