import crypto from 'node:crypto';
import {
  AdminExposureSnapshot,
  BetRecord,
  BetSelection,
  BetType,
  GAME_MODES,
  GameMode,
  OutcomeExposure,
  RoundPublic,
  RoundResolutionMode,
  SettledRound,
  UserPublic,
  calculateBetPayout,
  getDisplayMultiplier,
  getModeConfig,
  getWinningColors,
  getWinningSize,
  roundCurrency,
} from '../src/types/game';
import { PersistentStore, toPublicUser } from './store';

interface ActiveRoundState {
  periodId: string;
  mode: GameMode;
  durationSec: number;
  lockThresholdSec: number;
  startTime: number;
  endTime: number;
}

export interface EngineCallbacks {
  onTick: (rounds: RoundPublic[]) => void;
  onRoundSettled: (settled: SettledRound, affectedUserIds: string[]) => void;
  onExposureChanged: (mode: GameMode) => void;
}

export class WinGoEngine {
  private activeRounds = new Map<GameMode, ActiveRoundState>();
  private timer: NodeJS.Timeout | null = null;
  private lastTickSecond = -1;

  constructor(
    private store: PersistentStore,
    private callbacks: EngineCallbacks,
  ) {
    for (const cfg of GAME_MODES) {
      this.activeRounds.set(cfg.mode, this.createNextRound(cfg.mode));
    }
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.loop();
    }, 250);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private buildPeriodId(mode: GameMode, seq: number): string {
    const cfg = getModeConfig(mode);
    const d = new Date();
    const datePart = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(
      d.getUTCDate(),
    ).padStart(2, '0')}`;
    return `${datePart}${cfg.code}${String(seq).padStart(4, '0')}`;
  }

  private createNextRound(mode: GameMode): ActiveRoundState {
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
      endTime: now + cfg.durationSec * 1000,
    };
  }

  private loop(): void {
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

    const currentSec = Math.floor(now / 1000);
    if (anySettled || currentSec !== this.lastTickSecond) {
      this.lastTickSecond = currentSec;
      this.callbacks.onTick(this.getActiveRoundsPublic());
    }
  }

  public getActiveRoundsPublic(): RoundPublic[] {
    const now = Date.now();
    return GAME_MODES.map((cfg) => {
      const r = this.activeRounds.get(cfg.mode)!;
      const remainingMs = Math.max(0, r.endTime - now);
      const remainingSec = Math.ceil(remainingMs / 1000);
      const roundBets = this.store.state.bets.filter(
        (b) => b.periodId === r.periodId && b.mode === r.mode,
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
        status: 'ACTIVE',
      };
    });
  }

  public getRoundPublic(mode: GameMode): RoundPublic {
    return this.getActiveRoundsPublic().find((r) => r.mode === mode)!;
  }

  public placeBet(
    userId: string,
    mode: GameMode,
    betType: BetType,
    selection: BetSelection,
    rawAmount: number,
  ): { bet: BetRecord; user: UserPublic } {
    const round = this.getRoundPublic(mode);
    if (round.locked || round.remainingSec <= 0) {
      throw new Error(`Betting is locked for the final ${round.lockThresholdSec}s of this round.`);
    }

    const amount = roundCurrency(rawAmount);
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
      throw new Error('Bet stake must be between 1 and 100,000 credits.');
    }

    const { bet, updatedUser } = this.store.runInTransaction(() => {
      const dbUser = this.store.getUserFromDb(userId);
      if (!dbUser) {
        throw new Error('User account not found.');
      }
      if (dbUser.status !== 'active') {
        throw new Error('This account is currently suspended.');
      }
      if (dbUser.balance < amount) {
        throw new Error('Insufficient wallet balance for this prediction.');
      }

      const multiplier = getDisplayMultiplier(betType, selection);
      const potentialPayout = roundCurrency(amount * multiplier);
      const now = Date.now();
      const hasApprovedDeposit = this.store.state.deposits.some(
        (d) => d.userId === dbUser.id && d.status === 'APPROVED',
      );

      const { user: afterTxUser } = this.store.applyWalletTransaction({
        userId: dbUser.id,
        type: 'BET_PLACED',
        amount: -amount,
        wageredDelta: amount,
        turnoverDelta: hasApprovedDeposit ? amount : 0,
        description: `${mode} #${round.periodId.slice(-4)} · ${
          betType === 'number' ? `#${selection}` : selection.toUpperCase()
        }`,
        createdAt: now,
      });

      const newBet: BetRecord = {
        id: `bet_${crypto.randomUUID()}`,
        periodId: round.periodId,
        mode,
        userId: afterTxUser.id,
        username: afterTxUser.username,
        betType,
        selection,
        amount,
        multiplier,
        potentialPayout,
        payout: 0,
        status: 'PENDING',
        createdAt: now,
      };

      this.store.state.bets.unshift(newBet);
      this.store.save();

      return { bet: newBet, updatedUser: afterTxUser };
    });

    this.callbacks.onExposureChanged(mode);

    return { bet, user: toPublicUser(updatedUser, this.store.state) };
  }

  public computeExposure(mode: GameMode): AdminExposureSnapshot {
    const round = this.getRoundPublic(mode);
    const control = this.store.state.modeControls[mode];
    const activeBets = this.store.state.bets.filter(
      (b) => b.periodId === round.periodId && b.mode === mode && b.status === 'PENDING',
    );

    const totalPool = roundCurrency(activeBets.reduce((sum, b) => sum + b.amount, 0));

    const colorPools = {
      green: roundCurrency(
        activeBets
          .filter((b) => b.betType === 'color' && b.selection === 'green')
          .reduce((s, b) => s + b.amount, 0),
      ),
      red: roundCurrency(
        activeBets
          .filter((b) => b.betType === 'color' && b.selection === 'red')
          .reduce((s, b) => s + b.amount, 0),
      ),
      purple: roundCurrency(
        activeBets
          .filter((b) => b.betType === 'color' && b.selection === 'purple')
          .reduce((s, b) => s + b.amount, 0),
      ),
    };

    const sizePools = {
      big: roundCurrency(
        activeBets
          .filter((b) => b.betType === 'size' && b.selection === 'big')
          .reduce((s, b) => s + b.amount, 0),
      ),
      small: roundCurrency(
        activeBets
          .filter((b) => b.betType === 'size' && b.selection === 'small')
          .reduce((s, b) => s + b.amount, 0),
      ),
    };

    const outcomes: OutcomeExposure[] = [];
    for (let num = 0; num <= 9; num++) {
      let projectedPayout = 0;
      let directNumberWager = 0;
      for (const bet of activeBets) {
        projectedPayout += calculateBetPayout(bet.betType, bet.selection, bet.amount, num);
        if (bet.betType === 'number' && Number(bet.selection) === num) {
          directNumberWager += bet.amount;
        }
      }
      projectedPayout = roundCurrency(projectedPayout);
      outcomes.push({
        number: num,
        colors: getWinningColors(num),
        projectedPayout,
        houseNet: roundCurrency(totalPool - projectedPayout),
        directNumberWager: roundCurrency(directNumberWager),
      });
    }

    let recommendedNumber = 0;
    if (control.manualOverrideNumber !== null) {
      recommendedNumber = control.manualOverrideNumber;
    } else if (outcomes.length > 0) {
      const minPayout = Math.min(...outcomes.map((o) => o.projectedPayout));
      const lowest = outcomes.filter((o) => Math.abs(o.projectedPayout - minPayout) < 0.001);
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
      outcomes,
    };
  }

  public setModeControl(
    mode: GameMode,
    updates: { resolutionMode?: 'AUTO_OPTIMIZE' | 'FAIR_RNG'; manualOverrideNumber?: number | null },
  ): AdminExposureSnapshot {
    const control = this.store.state.modeControls[mode];
    if (updates.resolutionMode === 'AUTO_OPTIMIZE' || updates.resolutionMode === 'FAIR_RNG') {
      control.resolutionMode = updates.resolutionMode;
    }
    if (updates.manualOverrideNumber !== undefined) {
      if (updates.manualOverrideNumber === null) {
        control.manualOverrideNumber = null;
      } else {
        const n = Number(updates.manualOverrideNumber);
        if (!Number.isInteger(n) || n < 0 || n > 9) {
          throw new Error('Manual override number must be an integer between 0 and 9.');
        }
        control.manualOverrideNumber = n;
      }
    }
    this.store.save();
    this.callbacks.onExposureChanged(mode);
    return this.computeExposure(mode);
  }

  public settleRound(
    mode: GameMode,
    forcedNumber?: number,
  ): { settled: SettledRound; affectedUserIds: string[] } {
    const activeRound = this.activeRounds.get(mode)!;
    const control = this.store.state.modeControls[mode];
    const exposure = this.computeExposure(mode);

    let winningNumber: number;
    let resolutionSource: RoundResolutionMode;

    if (typeof forcedNumber === 'number') {
      if (!Number.isInteger(forcedNumber) || forcedNumber < 0 || forcedNumber > 9) {
        throw new Error('Forced winning number must be an integer between 0 and 9.');
      }
      winningNumber = forcedNumber;
      resolutionSource = 'MANUAL_OVERRIDE';
    } else if (control.manualOverrideNumber !== null) {
      winningNumber = control.manualOverrideNumber;
      resolutionSource = 'MANUAL_OVERRIDE';
    } else if (control.resolutionMode === 'AUTO_OPTIMIZE') {
      resolutionSource = 'AUTO_OPTIMIZE';
      if (exposure.totalBetsCount === 0) {
        winningNumber = crypto.randomInt(0, 10);
      } else {
        const minPayout = Math.min(...exposure.outcomes.map((o) => o.projectedPayout));
        const tiedLowest = exposure.outcomes.filter(
          (o) => Math.abs(o.projectedPayout - minPayout) < 0.001,
        );
        const chosen = tiedLowest[crypto.randomInt(0, tiedLowest.length)];
        winningNumber = chosen.number;
      }
    } else {
      resolutionSource = 'FAIR_RNG';
      winningNumber = crypto.randomInt(0, 10);
    }

    const roundBets = this.store.state.bets.filter(
      (b) => b.periodId === activeRound.periodId && b.mode === mode && b.status === 'PENDING',
    );

    const now = Date.now();
    const affectedUserSet = new Set<string>();

    const settled = this.store.runInTransaction(() => {
      let totalPool = 0;
      let totalPayout = 0;

      for (const bet of roundBets) {
        totalPool += bet.amount;
        const payout = calculateBetPayout(bet.betType, bet.selection, bet.amount, winningNumber);
        bet.payout = payout;
        bet.settledAt = now;
        affectedUserSet.add(bet.userId);

        if (payout > 0) {
          bet.status = 'WON';
          totalPayout += payout;
          const dbUser = this.store.getUserFromDb(bet.userId);
          if (dbUser) {
            this.store.applyWalletTransaction({
              userId: dbUser.id,
              type: 'BET_WON',
              amount: payout,
              wonDelta: payout,
              description: `Won ${mode} #${activeRound.periodId.slice(-4)} (Outcome #${winningNumber})`,
              createdAt: now,
            });
          }
        } else {
          bet.status = 'LOST';
        }
      }

      totalPool = roundCurrency(totalPool);
      totalPayout = roundCurrency(totalPayout);

      const roundRecord: SettledRound = {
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
        settledAt: now,
      };

      this.store.state.settledRounds.unshift(roundRecord);
      control.manualOverrideNumber = null;
      this.activeRounds.set(mode, this.createNextRound(mode));
      this.store.trimHistory();
      this.store.save();

      return roundRecord;
    });

    const affectedUserIds = Array.from(affectedUserSet);
    this.callbacks.onRoundSettled(settled, affectedUserIds);
    this.callbacks.onExposureChanged(mode);

    return { settled, affectedUserIds };
  }
}
