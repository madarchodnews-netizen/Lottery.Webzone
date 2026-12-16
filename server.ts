import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { WinGoEngine } from './server/gameEngine';
import {
  PersistentStore,
  StoredUser,
  computeWithdrawalEligibility,
  generateUniqueRedeemCode,
  generateUniqueReferralCode,
  hashPassword,
  toPublicUser,
  verifyPassword,
} from './server/store';
import {
  AdminLiveStats,
  BetSelection,
  BetType,
  DEPOSIT_MAX_AMOUNT,
  DEPOSIT_MIN_AMOUNT,
  DepositRequest,
  GAME_MODES,
  GameMode,
  LivePlayerSession,
  REFERRAL_HIGH_TIER_DEPOSIT,
  REFERRAL_MAX_CUMULATIVE_EARNINGS,
  REFERRAL_MIN_QUALIFYING_DEPOSIT,
  REFERRAL_REWARD_BASE,
  REFERRAL_REWARD_TIER2,
  RedeemCodeRecord,
  ReferralRecord,
  getActiveUpiRotation,
  getWinningSize,
  roundCurrency,
  WithdrawalRequest,
} from './src/types/game';

const PORT = 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function getSafeTelegramUrl(): string {
  const raw = (process.env.TELEGRAM_SUPPORT_URL || 'https://t.me/LotteryWebzone').trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'tg:') {
      return parsed.toString();
    }
  } catch {
    // fallback below
  }
  return 'https://t.me/LotteryWebzone';
}

interface TokenPayload {
  sub: string;
  role: 'user' | 'admin';
  exp: number;
}

function signToken(sub: string, role: 'user' | 'admin', ttlMs = 1000 * 60 * 60 * 24 * 7): string {
  const payload: TokenPayload = { sub, role, exp: Date.now() + ttlMs };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifyToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    if (parsed.role !== 'user' && parsed.role !== 'admin') return null;
    return parsed;
  } catch {
    return null;
  }
}

const USER_SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const USER_SESSION_TTL_SEC = 6 * 60 * 60;

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim();
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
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

function setSessionCookie(res: Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `wz_session=${encodeURIComponent(token)}; Path=/; Max-Age=${USER_SESSION_TTL_SEC}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    'wz_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned',
  );
}

function hasValidCsrfCheck(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host.split(',')[0].trim();
  } catch {
    return false;
  }
}

function constantTimeEquals(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function isValidMode(mode: unknown): mode is GameMode {
  return typeof mode === 'string' && GAME_MODES.some((m) => m.mode === mode);
}

const VALID_COLORS = new Set(['green', 'red', 'purple']);
const VALID_SIZES = new Set(['big', 'small']);
const VALID_NUMBERS = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
const VALID_WITHDRAW_METHODS = new Set(['UPI', 'Bank Transfer', 'USDT (TRC20)']);

const VALID_USER_TABS = new Set(['arena', 'history', 'financials']);

interface AuthedSocket extends WebSocket {
  userId?: string;
  isAdmin?: boolean;
  connectedAt?: number;
  lastActiveAt?: number;
  activeMode?: GameMode;
  activeTab?: 'arena' | 'history' | 'financials';
}

async function startServer() {
  const app = express();
  app.use((req, res, next) => {
    if (req.path === '/api/admin/login-banner') {
      express.json({ limit: '4mb' })(req, res, next);
      return;
    }
    express.json({ limit: '256kb' })(req, res, next);
  });

  const configuredAllowedOrigins = [
    process.env.ADMIN_ORIGIN || '',
    process.env.PLAYER_ORIGIN || '',
    process.env.CORS_ORIGINS || '',
  ]
    .join(',')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const normalized = origin.trim().replace(/\/+$/, '');
      let allowed = configuredAllowedOrigins.includes(normalized);
      if (!allowed) {
        try {
          const parsed = new URL(normalized);
          allowed =
            parsed.hostname === 'localhost' ||
            parsed.hostname === '127.0.0.1';
        } catch {
          allowed = false;
        }
      }
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const store = new PersistentStore();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clients = new Set<AuthedSocket>();

  function broadcastJson(payload: unknown, filter?: (client: AuthedSocket) => boolean): void {
    const encoded = JSON.stringify(payload);
    for (const client of clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (filter && !filter(client)) continue;
      client.send(encoded);
    }
  }

  let broadcastLiveTimer: NodeJS.Timeout | null = null;
  function scheduleBroadcastAdminLiveStats(): void {
    if (broadcastLiveTimer) return;
    broadcastLiveTimer = setTimeout(() => {
      broadcastLiveTimer = null;
      const hasAdmin = Array.from(clients).some(
        (c) => c.readyState === WebSocket.OPEN && c.isAdmin === true,
      );
      if (!hasAdmin) return;
      broadcastJson(
        { type: 'ADMIN_LIVE_STATS', liveStats: computeAdminLiveStats() },
        (client) => client.isAdmin === true,
      );
    }, 120);
  }

  function emitUserStateSync(userId: string, extra?: Record<string, unknown>): void {
    const user = store.getUserFromDb(userId);
    if (!user) return;
    const payload = JSON.stringify({
      type: 'USER_STATE_UPDATED',
      user: toPublicUser(user, store.state),
      bets: store.state.bets.filter((b) => b.userId === user.id).slice(0, 60),
      deposits: store.state.deposits.filter((d) => d.userId === user.id).slice(0, 40),
      withdrawals: store.state.withdrawals.filter((w) => w.userId === user.id).slice(0, 40),
      transactions: store.getUserTransactionsFromDb(user.id, 60),
      referrals: store.state.referrals.filter((r) => r.referrerId === user.id).slice(0, 100),
      ...(extra ?? {}),
    });
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN && client.userId === user.id) {
        client.send(payload);
      }
    }
  }

  function emitWithdrawalSync(userId: string, withdrawal: WithdrawalRequest): void {
    const userWithdrawals = store.state.withdrawals
      .filter((w) => w.userId === userId)
      .slice(0, 40);
    broadcastJson(
      {
        type: 'WITHDRAWAL_UPDATED',
        withdrawal,
        withdrawals: userWithdrawals,
      },
      (client) => client.userId === userId,
    );
    broadcastJson(
      {
        type: 'ADMIN_WITHDRAWALS_UPDATED',
        withdrawals: store.state.withdrawals.slice(0, 100),
      },
      (client) => client.isAdmin === true,
    );
  }

  function getBalancedRecentSettled(perModeLimit = 25) {
    const picked = new Map<string, (typeof store.state.settledRounds)[number]>();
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
      broadcastJson({ type: 'ROUND_TICK', rounds });
    },
    onRoundSettled: (settled, affectedUserIds) => {
      broadcastJson({
        type: 'ROUND_SETTLED',
        settled,
        recentSettled: getBalancedRecentSettled(25),
      });

      const affectedSet = new Set(affectedUserIds);
      for (const client of clients) {
        if (client.readyState !== WebSocket.OPEN || !client.userId) continue;
        if (affectedSet.has(client.userId)) {
          const user = store.getUserFromDb(client.userId);
          if (user) {
            const roundUserBets = store.state.bets.filter(
              (b) =>
                b.userId === user.id &&
                b.periodId === settled.periodId &&
                b.mode === settled.mode,
            );
            const totalStaked = roundCurrency(
              roundUserBets.reduce((sum, b) => sum + b.amount, 0),
            );
            const totalPayout = roundCurrency(
              roundUserBets.reduce((sum, b) => sum + b.payout, 0),
            );
            const roundOutcome =
              roundUserBets.length > 0
                ? {
                    id: `${settled.periodId}_${user.id}`,
                    periodId: settled.periodId,
                    mode: settled.mode,
                    winningNumber: settled.winningNumber,
                    winningColors: settled.winningColors,
                    winningSize: settled.winningSize ?? getWinningSize(settled.winningNumber),
                    outcome: totalPayout > 0 ? 'WON' : 'LOST',
                    totalStaked,
                    totalPayout,
                    betsCount: roundUserBets.length,
                    settledAt: settled.settledAt,
                  }
                : undefined;

            client.send(
              JSON.stringify({
                type: 'USER_STATE_UPDATED',
                user: toPublicUser(user, store.state),
                bets: store.state.bets.filter((b) => b.userId === user.id).slice(0, 60),
                deposits: store.state.deposits.filter((d) => d.userId === user.id).slice(0, 40),
                withdrawals: store.state.withdrawals
                  .filter((w) => w.userId === user.id)
                  .slice(0, 40),
                transactions: store.getUserTransactionsFromDb(user.id, 60),
                roundOutcome,
              }),
            );
          }
        }
      }
      scheduleBroadcastAdminLiveStats();
    },
    onExposureChanged: (mode) => {
      const exposure = engine.computeExposure(mode);
      broadcastJson(
        { type: 'ADMIN_EXPOSURE_UPDATED', exposure },
        (client) => client.isAdmin === true,
      );
      scheduleBroadcastAdminLiveStats();
    },
  });

  function computeAdminLiveStats(): AdminLiveStats {
    const activeRounds = engine.getActiveRoundsPublic();
    const activePeriodMap = new Map<GameMode, string>();
    for (const r of activeRounds) {
      activePeriodMap.set(r.mode, r.periodId);
    }

    const modeBreakdown: AdminLiveStats['modeBreakdown'] = {
      '30s': { onlineCount: 0, ongoingStakes: 0, betsCount: 0 },
      '1Min': { onlineCount: 0, ongoingStakes: 0, betsCount: 0 },
      '3Min': { onlineCount: 0, ongoingStakes: 0, betsCount: 0 },
      '5Min': { onlineCount: 0, ongoingStakes: 0, betsCount: 0 },
    };

    const userBetAgg = new Map<
      string,
      { stakes: number; count: number; modes: Set<GameMode> }
    >();
    let totalOngoingStakes = 0;
    let totalOngoingBetsCount = 0;

    for (const b of store.state.bets) {
      if (b.status !== 'PENDING') continue;
      if (activePeriodMap.get(b.mode) !== b.periodId) continue;

      totalOngoingStakes = roundCurrency(totalOngoingStakes + b.amount);
      totalOngoingBetsCount += 1;

      modeBreakdown[b.mode].ongoingStakes = roundCurrency(
        modeBreakdown[b.mode].ongoingStakes + b.amount,
      );
      modeBreakdown[b.mode].betsCount += 1;

      let agg = userBetAgg.get(b.userId);
      if (!agg) {
        agg = { stakes: 0, count: 0, modes: new Set<GameMode>() };
        userBetAgg.set(b.userId, agg);
      }
      agg.stakes = roundCurrency(agg.stakes + b.amount);
      agg.count += 1;
      agg.modes.add(b.mode);
    }

    const sessionMap = new Map<
      string,
      {
        connectionCount: number;
        connectedAt: number;
        lastActiveAt: number;
        currentMode: GameMode;
        currentView: 'arena' | 'history' | 'financials';
      }
    >();

    for (const client of clients) {
      if (client.readyState !== WebSocket.OPEN || !client.userId || client.isAdmin) continue;
      const existing = sessionMap.get(client.userId);
      const cAt = client.connectedAt ?? Date.now();
      const lAt = client.lastActiveAt ?? cAt;
      const cMode = client.activeMode ?? '30s';
      const cView = client.activeTab ?? 'arena';
      if (!existing) {
        sessionMap.set(client.userId, {
          connectionCount: 1,
          connectedAt: cAt,
          lastActiveAt: lAt,
          currentMode: cMode,
          currentView: cView,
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

    const liveSessions: LivePlayerSession[] = [];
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
        activeModesPlaying: betStats ? Array.from(betStats.modes) : [],
      });
    }

    liveSessions.sort(
      (a, b) => b.activeRoundStakes - a.activeRoundStakes || b.lastActiveAt - a.lastActiveAt,
    );

    const totalUserLiquidity = roundCurrency(
      store.state.users.reduce((sum, u) => sum + u.balance, 0),
    );

    return {
      activePlayersCount: liveSessions.length,
      activeBettingPlayersCount: userBetAgg.size,
      totalOngoingStakes,
      totalOngoingBetsCount,
      totalUserLiquidity,
      modeBreakdown,
      liveSessions,
      updatedAt: Date.now(),
    };
  }

  function getBannerScheduleKey(nowMs: number = Date.now()): string {
    const cfg = store.getLoginBannerConfig();
    const visible = Boolean(store.getActiveLoginBanner(nowMs));
    return `${visible ? '1' : '0'}:${cfg.updatedAt}`;
  }

  let lastBannerScheduleKey = getBannerScheduleKey();

  function emitLoginBannerSync(): void {
    const now = Date.now();
    const activeBanner = store.getActiveLoginBanner(now);
    const fullBanner = store.getLoginBannerConfig();
    lastBannerScheduleKey = `${Boolean(activeBanner) ? '1' : '0'}:${fullBanner.updatedAt}`;
    broadcastJson({
      type: 'LOGIN_BANNER_UPDATED',
      banner: activeBanner,
      serverTime: now,
    });
    broadcastJson(
      {
        type: 'ADMIN_LOGIN_BANNER_UPDATED',
        loginBanner: fullBanner,
      },
      (client) => client.isAdmin === true,
    );
  }

  setInterval(() => {
    const nextKey = getBannerScheduleKey(Date.now());
    if (nextKey !== lastBannerScheduleKey) {
      emitLoginBannerSync();
    }
  }, 1000);

  wss.on('connection', (ws: AuthedSocket) => {
    clients.add(ws);
    ws.send(
      JSON.stringify({
        type: 'INIT',
        rounds: engine.getActiveRoundsPublic(),
        recentSettled: getBalancedRecentSettled(25),
        loginBanner: store.getActiveLoginBanner(),
      }),
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          token?: string;
          mode?: string;
          tab?: string;
        };
        if (msg.type === 'AUTH' && typeof msg.token === 'string') {
          const decoded = verifyToken(msg.token);
          if (decoded?.role === 'user') {
            ws.userId = decoded.sub;
            ws.connectedAt = ws.connectedAt || Date.now();
            ws.lastActiveAt = Date.now();
            ws.activeMode = ws.activeMode || '30s';
            ws.activeTab = ws.activeTab || 'arena';
            emitUserStateSync(decoded.sub);
            scheduleBroadcastAdminLiveStats();
          } else if (decoded?.role === 'admin') {
            ws.isAdmin = true;
            ws.send(
              JSON.stringify({
                type: 'ADMIN_LIVE_STATS',
                liveStats: computeAdminLiveStats(),
              }),
            );
            ws.send(
              JSON.stringify({
                type: 'ADMIN_WITHDRAWALS_UPDATED',
                withdrawals: store.state.withdrawals.slice(0, 100),
              }),
            );
          }
        } else if (msg.type === 'SESSION_HEARTBEAT' && ws.userId) {
          if (isValidMode(msg.mode)) {
            ws.activeMode = msg.mode;
          }
          if (typeof msg.tab === 'string' && VALID_USER_TABS.has(msg.tab)) {
            ws.activeTab = msg.tab as 'arena' | 'history' | 'financials';
          }
          ws.lastActiveAt = Date.now();
          scheduleBroadcastAdminLiveStats();
        }
      } catch {
        // ignore malformed WS frames
      }
    });

    ws.on('close', () => {
      const hadUser = Boolean(ws.userId);
      clients.delete(ws);
      if (hadUser) {
        scheduleBroadcastAdminLiveStats();
      }
    });
  });

  engine.start();

  // Auth Middlewares
  interface AuthedRequest extends Request {
    userId?: string;
    userToken?: string;
  }

  function requireUser(req: AuthedRequest, res: Response, next: NextFunction): void {
    const bearer = getBearerToken(req);
    const cookieToken = !bearer ? parseCookies(req.headers.cookie).wz_session : undefined;
    const token = bearer || cookieToken || null;
    const usedCookie = !bearer && Boolean(cookieToken);

    if (
      usedCookie &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
      !hasValidCsrfCheck(req)
    ) {
      res.status(403).json({ error: 'Cross-site request validation failed.' });
      return;
    }

    const decoded = token ? verifyToken(token) : null;
    if (!decoded || decoded.role !== 'user' || !token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const user = store.state.users.find((u) => u.id === decoded.sub);
    if (!user) {
      res.status(401).json({ error: 'Account no longer exists.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'This account is suspended.' });
      return;
    }
    req.userId = user.id;
    req.userToken = token;
    next();
  }

  function requireAdmin(req: Request, res: Response, next: NextFunction): void {
    const token = getBearerToken(req);
    const decoded = token ? verifyToken(token) : null;
    if (!decoded || decoded.role !== 'admin') {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    next();
  }

  // Public Config
  app.get('/api/config', (_req, res) => {
    res.json({
      brandName: 'Web Zone',
      telegramSupportUrl: getSafeTelegramUrl(),
    });
  });

  app.get('/api/login-banner', (_req, res) => {
    const now = Date.now();
    res.json({
      banner: store.getActiveLoginBanner(now),
      serverTime: now,
    });
  });

  // User Authentication
  app.post('/api/auth/register', (req, res) => {
    const { username, email, password, referralCode } = req.body ?? {};
    if (typeof username !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username, email, and password are required.' });
      return;
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using letters, numbers, or underscores.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 100) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    let referrer: StoredUser | undefined;
    if (referralCode !== undefined && referralCode !== null && String(referralCode).trim().length > 0) {
      const cleanRef = String(referralCode).trim().toUpperCase();
      if (!/^[A-Z0-9]{4,16}$/.test(cleanRef)) {
        res.status(400).json({ error: 'Invalid referral code format.' });
        return;
      }
      referrer = store.state.users.find(
        (u) => u.referralCode.toUpperCase() === cleanRef && u.status === 'active',
      );
      if (!referrer) {
        res.status(400).json({ error: 'Referral code not found or inactive.' });
        return;
      }
    }

    const exists = store.state.users.some(
      (u) =>
        u.username.toLowerCase() === cleanUsername.toLowerCase() ||
        u.email.toLowerCase() === cleanEmail,
    );
    if (exists) {
      res.status(409).json({ error: 'Username or email is already registered.' });
      return;
    }

    const now = Date.now();
    const userId = `usr_${crypto.randomUUID()}`;
    const starterCredits = 1000;
    const ownReferralCode = generateUniqueReferralCode(store.state.users);

    const newUser: StoredUser = {
      id: userId,
      username: cleanUsername,
      email: cleanEmail,
      passwordHash: hashPassword(password),
      balance: starterCredits,
      totalWagered: 0,
      totalSpent: 0,
      totalWon: 0,
      status: 'active',
      isGuest: false,
      referralCode: ownReferralCode,
      referralEarnings: 0,
      referredByUserId: referrer?.id,
      referredByCode: referrer?.referralCode,
      createdAt: now,
    };

    const welcomeTx = {
      id: `tx_${crypto.randomUUID()}`,
      userId,
      username: cleanUsername,
      type: 'SIGNUP_BONUS' as const,
      amount: starterCredits,
      balanceBefore: 0,
      balanceAfter: starterCredits,
      spentTokensDelta: 0,
      totalSpentAfter: 0,
      description: 'Welcome starter wallet balance',
      createdAt: now,
    };

    const referralRecord: ReferralRecord | undefined = referrer
      ? {
          id: `ref_${crypto.randomUUID()}`,
          referrerId: referrer.id,
          referrerUsername: referrer.username,
          referredUserId: userId,
          referredUsername: cleanUsername,
          referralCode: referrer.referralCode,
          status: 'REGISTERED',
          rewardAmount: 0,
          registeredAt: now,
          note: 'Awaiting qualifying first deposit (min ₹100)',
        }
      : undefined;

    store.createUserWithWelcomeTx(newUser, welcomeTx, referralRecord);

    const token = signToken(userId, 'user', USER_SESSION_TTL_MS);
    setSessionCookie(res, token);
    res.status(201).json({ token, user: toPublicUser(newUser, store.state) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body ?? {};
    if (typeof identifier !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username/email and password are required.' });
      return;
    }
    const needle = identifier.trim().toLowerCase();
    const user = store.state.users.find(
      (u) => u.username.toLowerCase() === needle || u.email.toLowerCase() === needle,
    );

    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid credentials. Please check and try again.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Your account is suspended. Contact support.' });
      return;
    }

    const token = signToken(user.id, 'user', USER_SESSION_TTL_MS);
    setSessionCookie(res, token);
    res.json({ token, user: toPublicUser(user, store.state) });
  });

  app.post('/api/auth/guest', (_req, res) => {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const username = `Player_${suffix}`;
    const now = Date.now();
    const userId = `usr_${crypto.randomUUID()}`;
    const starterCredits = 1000;

    const guestUser: StoredUser = {
      id: userId,
      username,
      email: `${username.toLowerCase()}@guest.webzone.local`,
      passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
      balance: starterCredits,
      totalWagered: 0,
      totalSpent: 0,
      totalWon: 0,
      status: 'active',
      isGuest: true,
      referralCode: generateUniqueReferralCode(store.state.users),
      referralEarnings: 0,
      createdAt: now,
    };

    const guestWelcomeTx = {
      id: `tx_${crypto.randomUUID()}`,
      userId,
      username,
      type: 'SIGNUP_BONUS' as const,
      amount: starterCredits,
      balanceBefore: 0,
      balanceAfter: starterCredits,
      spentTokensDelta: 0,
      totalSpentAfter: 0,
      description: 'Quick play starter wallet balance',
      createdAt: now,
    };

    store.createUserWithWelcomeTx(guestUser, guestWelcomeTx);

    const token = signToken(userId, 'user', USER_SESSION_TTL_MS);
    setSessionCookie(res, token);
    res.status(201).json({ token, user: toPublicUser(guestUser, store.state) });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireUser, (req: AuthedRequest, res) => {
    const user = store.getUserFromDb(req.userId!)!;
    res.json({
      token: req.userToken,
      user: toPublicUser(user, store.state),
      bets: store.state.bets.filter((b) => b.userId === user.id).slice(0, 60),
      deposits: store.state.deposits.filter((d) => d.userId === user.id).slice(0, 40),
      withdrawals: store.state.withdrawals.filter((w) => w.userId === user.id).slice(0, 40),
      transactions: store.getUserTransactionsFromDb(user.id, 60),
      referrals: store.state.referrals.filter((r) => r.referrerId === user.id).slice(0, 100),
    });
  });

  app.get('/api/wallet', requireUser, (req: AuthedRequest, res) => {
    const user = store.getUserFromDb(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'Wallet record not found.' });
      return;
    }
    const transactions = store.getUserTransactionsFromDb(user.id, 120);
    res.json({
      user: toPublicUser(user, store.state),
      balance: user.balance,
      totalSpent: user.totalSpent ?? 0,
      totalWagered: user.totalWagered,
      totalWon: user.totalWon,
      transactions,
    });
  });

  app.get('/api/upi/active', (_req, res) => {
    const now = Date.now();
    res.json({
      serverTime: now,
      rotation: getActiveUpiRotation(now),
    });
  });

  // Public Game State
  app.get('/api/rounds/state', (req, res) => {
    const mode = req.query.mode;
    const recentSettled = isValidMode(mode)
      ? store.state.settledRounds.filter((r) => r.mode === mode).slice(0, 40)
      : getBalancedRecentSettled(25);

    res.json({
      activeRounds: engine.getActiveRoundsPublic(),
      recentSettled,
    });
  });

  // User Bets & Financials
  app.post('/api/bets', requireUser, (req: AuthedRequest, res) => {
    const { mode, betType, selection, amount } = req.body ?? {};
    if (!isValidMode(mode)) {
      res.status(400).json({ error: 'Invalid game mode selected.' });
      return;
    }
    if (betType !== 'color' && betType !== 'number' && betType !== 'size') {
      res.status(400).json({ error: 'Invalid prediction type.' });
      return;
    }
    const selStr = String(selection);
    if (betType === 'color' && !VALID_COLORS.has(selStr)) {
      res.status(400).json({ error: 'Invalid color selection.' });
      return;
    }
    if (betType === 'size' && !VALID_SIZES.has(selStr)) {
      res.status(400).json({ error: 'Size selection must be big or small.' });
      return;
    }
    if (betType === 'number' && !VALID_NUMBERS.has(selStr)) {
      res.status(400).json({ error: 'Number selection must be between 0 and 9.' });
      return;
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount)) {
      res.status(400).json({ error: 'Invalid bet amount.' });
      return;
    }

    try {
      const result = engine.placeBet(
        req.userId!,
        mode,
        betType as BetType,
        selStr as BetSelection,
        numAmount,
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
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to place bet.' });
    }
  });

  app.get('/api/user/activity', requireUser, (req: AuthedRequest, res) => {
    const uid = req.userId!;
    const dbUser = store.getUserFromDb(uid);
    res.json({
      user: dbUser ? toPublicUser(dbUser, store.state) : undefined,
      bets: store.state.bets.filter((b) => b.userId === uid).slice(0, 80),
      deposits: store.state.deposits.filter((d) => d.userId === uid).slice(0, 40),
      withdrawals: store.state.withdrawals.filter((w) => w.userId === uid).slice(0, 40),
      transactions: store.getUserTransactionsFromDb(uid, 100),
      referrals: store.state.referrals.filter((r) => r.referrerId === uid).slice(0, 100),
    });
  });

  app.post('/api/deposits', requireUser, (req: AuthedRequest, res) => {
    const user = store.state.users.find((u) => u.id === req.userId)!;
    const { amount } = req.body ?? {};
    const cleanAmount = roundCurrency(Number(amount));

    if (!Number.isFinite(cleanAmount) || cleanAmount < DEPOSIT_MIN_AMOUNT) {
      res.status(400).json({
        error: `Minimum deposit amount is ${DEPOSIT_MIN_AMOUNT} CR (₹${DEPOSIT_MIN_AMOUNT}).`,
      });
      return;
    }
    if (cleanAmount > DEPOSIT_MAX_AMOUNT) {
      res.status(400).json({
        error: `Maximum deposit amount is ${DEPOSIT_MAX_AMOUNT.toLocaleString()} CR (₹${DEPOSIT_MAX_AMOUNT.toLocaleString()}).`,
      });
      return;
    }

    const now = Date.now();
    const rotation = getActiveUpiRotation(now);
    const refHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const referenceToken = `WZ${rotation.slotId.slice(-4)}${refHex}`;
    const upiIntentUrl = `upi://pay?pa=${encodeURIComponent(rotation.activeUpiId)}&pn=${encodeURIComponent(
      'Web Zone',
    )}&am=${cleanAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(referenceToken)}`;

    const deposit: DepositRequest = {
      id: `dep_${crypto.randomUUID()}`,
      userId: user.id,
      username: user.username,
      amount: cleanAmount,
      upiId: rotation.activeUpiId,
      rotationSlot: rotation.slotId,
      referenceToken,
      upiIntentUrl,
      status: 'AWAITING_UTR',
      createdAt: now,
    };

    store.state.deposits.unshift(deposit);
    store.save();

    res.status(201).json({ deposit, rotation });
  });

  app.post('/api/deposits/:id/utr', requireUser, (req: AuthedRequest, res) => {
    const deposit = store.state.deposits.find(
      (d) => d.id === req.params.id && d.userId === req.userId,
    );
    if (!deposit) {
      res.status(404).json({ error: 'Deposit record not found.' });
      return;
    }
    if (deposit.status === 'APPROVED' || deposit.status === 'REJECTED') {
      res.status(400).json({ error: 'This deposit has already been processed.' });
      return;
    }

    const { utr } = req.body ?? {};
    if (typeof utr !== 'string') {
      res.status(400).json({ error: 'UTR / Transaction Reference ID is required.' });
      return;
    }
    const cleanUtr = utr.trim();
    if (!/^[a-zA-Z0-9_-]{6,36}$/.test(cleanUtr)) {
      res.status(400).json({
        error: 'Enter a valid 6–36 character UTR / Transaction Reference ID.',
      });
      return;
    }

    const duplicate = store.state.deposits.some(
      (d) => d.id !== deposit.id && d.utr?.toLowerCase() === cleanUtr.toLowerCase(),
    );
    if (duplicate) {
      res.status(409).json({
        error: 'This UTR / Transaction Reference ID has already been submitted.',
      });
      return;
    }

    deposit.utr = cleanUtr;
    deposit.status = 'PENDING_VERIFICATION';
    deposit.utrSubmittedAt = Date.now();
    store.save();

    res.json({ deposit });
  });

  app.post('/api/withdrawals', requireUser, (req: AuthedRequest, res) => {
    const { amount, method, destination } = req.body ?? {};

    const cleanAmount = roundCurrency(Number(amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount < 10 || cleanAmount > 1000000) {
      res.status(400).json({ error: 'Withdrawal amount must be between 10 and 1,000,000.' });
      return;
    }
    if (typeof method !== 'string' || !VALID_WITHDRAW_METHODS.has(method)) {
      res.status(400).json({ error: 'Select a valid payout method.' });
      return;
    }
    if (typeof destination !== 'string' || destination.trim().length < 3 || destination.trim().length > 120) {
      res.status(400).json({ error: 'Enter a valid payout destination (3–120 characters).' });
      return;
    }

    const dbUserBefore = store.getUserFromDb(req.userId!);
    if (!dbUserBefore) {
      res.status(401).json({ error: 'User account not found.' });
      return;
    }
    if (dbUserBefore.balance < cleanAmount) {
      res.status(400).json({ error: 'Insufficient wallet balance for this withdrawal.' });
      return;
    }

    const eligibility = computeWithdrawalEligibility(store.state, dbUserBefore);
    if (!eligibility.eligible) {
      res.status(400).json({
        error: `Mandatory wagering requirement not met. Bet ${eligibility.remainingTurnover.toFixed(
          2,
        )} CR more (${eligibility.completedTurnover.toFixed(
          2,
        )} / ${eligibility.requiredTurnover.toFixed(2)} CR completed at ${
          eligibility.turnoverMultiplier
        }x deposit turnover).`,
        eligibility,
      });
      return;
    }

    const now = Date.now();
    const { updatedUser, withdrawal, tx } = store.runInTransaction(() => {
      const { user: afterTxUser, transaction } = store.applyWalletTransaction({
        userId: dbUserBefore.id,
        type: 'WITHDRAWAL_HOLD',
        amount: -cleanAmount,
        description: `Withdrawal request (${method})`,
        createdAt: now,
      });

      const wdRecord: WithdrawalRequest = {
        id: `wd_${crypto.randomUUID()}`,
        userId: afterTxUser.id,
        username: afterTxUser.username,
        amount: cleanAmount,
        method: method as WithdrawalRequest['method'],
        destination: destination.trim(),
        status: 'PENDING',
        createdAt: now,
      };

      store.state.withdrawals.unshift(wdRecord);
      store.save();

      return { updatedUser: afterTxUser, withdrawal: wdRecord, tx: transaction };
    });

    emitUserStateSync(updatedUser.id);
    emitWithdrawalSync(updatedUser.id, withdrawal);
    scheduleBroadcastAdminLiveStats();

    res.status(201).json({
      withdrawal,
      user: toPublicUser(updatedUser, store.state),
      transaction: tx,
    });
  });

  app.post('/api/redeem', requireUser, (req: AuthedRequest, res) => {
    const dbUser = store.getUserFromDb(req.userId!);
    if (!dbUser) {
      res.status(401).json({ error: 'User account not found.' });
      return;
    }

    const rawCode = req.body?.code;
    if (typeof rawCode !== 'string' || rawCode.trim().length === 0) {
      res.status(400).json({ error: 'Please enter a redeem code.' });
      return;
    }

    const cleanCode = rawCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,24}$/.test(cleanCode)) {
      res.status(400).json({
        error: 'Redeem code must be 4–24 characters using letters, numbers, hyphens, or underscores.',
      });
      return;
    }

    const record = store.state.redeemCodes.find((c) => c.code.toUpperCase() === cleanCode);
    if (!record) {
      res.status(404).json({ error: 'Invalid redeem code. Please check the code and try again.' });
      return;
    }

    if (record.claimedAt || record.claimedByUserId) {
      res.status(409).json({ error: 'This redeem code has already been claimed.' });
      return;
    }

    const now = Date.now();
    if (record.expiresAt <= now) {
      res.status(410).json({ error: 'This redeem code has expired.' });
      return;
    }

    const { updatedUser, tx } = store.runInTransaction(() => {
      record.claimedByUserId = dbUser.id;
      record.claimedByUsername = dbUser.username;
      record.claimedAt = now;

      const { user: afterTxUser, transaction } = store.applyWalletTransaction({
        userId: dbUser.id,
        type: 'REDEEM_CODE',
        amount: record.amount,
        description: `Redeem code ${record.code} claimed`,
        createdAt: now,
      });

      store.trimHistory();
      store.save();

      return { updatedUser: afterTxUser, tx: transaction };
    });

    emitUserStateSync(updatedUser.id);

    res.json({
      redeemCode: record,
      user: toPublicUser(updatedUser, store.state),
      transaction: tx,
    });
  });

  // Admin Authentication (supports ADMIN_PASSCODE env var or one-time first-run claim)
  app.get('/api/admin/auth-status', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const envManaged = envPasscode.length > 0;
    const configured = envManaged || Boolean(store.state.adminPasscodeHash);
    const token = getBearerToken(req);
    const decoded = token ? verifyToken(token) : null;
    res.json({
      configured,
      envManaged,
      isAuthenticated: decoded?.role === 'admin',
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode.length > 0 || store.state.adminPasscodeHash) {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }
    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.trim().length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Admin passcode must be at least 6 characters.' });
      return;
    }
    store.state.adminPasscodeHash = hashPassword(passcode);
    store.save();

    const token = signToken('admin', 'admin');
    res.status(201).json({ token });
  });

  app.post('/api/admin/login', (req, res) => {
    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.length === 0) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    let valid = false;

    if (envPasscode.length > 0) {
      valid = constantTimeEquals(passcode, envPasscode);
    } else if (store.state.adminPasscodeHash) {
      valid = verifyPassword(passcode, store.state.adminPasscodeHash);
    } else {
      res.status(409).json({ error: 'Admin passcode has not been claimed yet.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }

    const token = signToken('admin', 'admin');
    res.json({ token });
  });

  // Admin Operations Routes
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const exposures = GAME_MODES.map((cfg) => engine.computeExposure(cfg.mode));
    const users = store.state.users.map((u) => toPublicUser(u, store.state));
    const totalUserBalances = roundCurrency(users.reduce((sum, u) => sum + u.balance, 0));
    const totalHouseNet = roundCurrency(
      store.state.settledRounds.reduce((sum, r) => sum + r.houseNet, 0),
    );
    const totalVolume = roundCurrency(
      store.state.settledRounds.reduce((sum, r) => sum + r.totalPool, 0),
    );
    const pendingWithdrawalsCount = store.state.withdrawals.filter(
      (w) => w.status === 'PENDING',
    ).length;
    const pendingDepositsCount = store.state.deposits.filter(
      (d) => d.status === 'PENDING_VERIFICATION' || d.status === 'AWAITING_UTR',
    ).length;

    const totalReferralRewards = roundCurrency(
      store.state.referrals.reduce((sum, r) => sum + r.rewardAmount, 0),
    );
    const now = Date.now();
    const activeRedeemCodesCount = store.state.redeemCodes.filter(
      (c) => !c.claimedAt && c.expiresAt > now,
    ).length;

    res.json({
      exposures,
      users,
      referrals: store.state.referrals.slice(0, 150),
      redeemCodes: store.state.redeemCodes.slice(0, 200),
      deposits: store.state.deposits.slice(0, 100),
      withdrawals: store.state.withdrawals.slice(0, 100),
      settledRounds: getBalancedRecentSettled(30),
      transactions: store.getAllTransactionsFromDb(150),
      recentBets: store.state.bets.slice(0, 80),
      upiRotation: getActiveUpiRotation(now),
      turnoverMultiplier: store.state.turnoverMultiplier,
      liveStats: computeAdminLiveStats(),
      loginBanner: store.getLoginBannerConfig(),
      kpis: {
        totalUsers: users.length,
        totalUserBalances,
        totalHouseNet,
        totalVolume,
        pendingWithdrawalsCount,
        pendingDepositsCount,
        totalReferralRewards,
        activeRedeemCodesCount,
      },
    });
  });

  app.get('/api/admin/login-banner', requireAdmin, (_req, res) => {
    res.json({
      loginBanner: store.getLoginBannerConfig(),
      serverTime: Date.now(),
    });
  });

  app.post('/api/admin/login-banner', requireAdmin, (req, res) => {
    const { imageDataUrl, imageWidth, imageHeight, altText, active, startsAt, endsAt } = req.body ?? {};

    let cleanImageDataUrl: string | null = null;
    if (typeof imageDataUrl === 'string' && imageDataUrl.trim().length > 0) {
      const trimmed = imageDataUrl.trim();
      const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
      if (!match) {
        res.status(400).json({
          error: 'Invalid image format. Please upload a PNG, JPG, or WebP image.',
        });
        return;
      }
      const approxBytes = Buffer.from(match[2], 'base64').byteLength;
      if (approxBytes > 2 * 1024 * 1024) {
        res.status(400).json({
          error: 'Banner image must be 2 MB or smaller.',
        });
        return;
      }
      cleanImageDataUrl = trimmed;
    }

    let cleanStartsAt: number | null = null;
    if (startsAt !== null && startsAt !== undefined && startsAt !== '') {
      const parsedStart = Number(startsAt);
      if (!Number.isFinite(parsedStart) || parsedStart <= 0) {
        res.status(400).json({ error: 'Invalid schedule start time.' });
        return;
      }
      cleanStartsAt = Math.round(parsedStart);
    }

    let cleanEndsAt: number | null = null;
    if (endsAt !== null && endsAt !== undefined && endsAt !== '') {
      const parsedEnd = Number(endsAt);
      if (!Number.isFinite(parsedEnd) || parsedEnd <= 0) {
        res.status(400).json({ error: 'Invalid schedule end time.' });
        return;
      }
      cleanEndsAt = Math.round(parsedEnd);
    }

    if (cleanStartsAt !== null && cleanEndsAt !== null && cleanEndsAt <= cleanStartsAt) {
      res.status(400).json({ error: 'Schedule end time must be after the start time.' });
      return;
    }

    const cleanWidth =
      typeof imageWidth === 'number' && Number.isFinite(imageWidth) && imageWidth > 0 && imageWidth <= 10000
        ? Math.round(imageWidth)
        : null;
    const cleanHeight =
      typeof imageHeight === 'number' && Number.isFinite(imageHeight) && imageHeight > 0 && imageHeight <= 10000
        ? Math.round(imageHeight)
        : null;

    const savedBanner = store.saveLoginBannerConfig({
      imageDataUrl: cleanImageDataUrl,
      imageWidth: cleanWidth,
      imageHeight: cleanHeight,
      altText: typeof altText === 'string' ? altText : undefined,
      active: Boolean(active),
      startsAt: cleanStartsAt,
      endsAt: cleanEndsAt,
    });

    emitLoginBannerSync();

    res.json({
      loginBanner: savedBanner,
      activeBanner: store.getActiveLoginBanner(),
    });
  });

  app.post('/api/admin/settings/turnover', requireAdmin, (req, res) => {
    const { multiplier } = req.body ?? {};
    const cleanMultiplier = roundCurrency(Number(multiplier));
    if (!Number.isFinite(cleanMultiplier) || cleanMultiplier < 0 || cleanMultiplier > 20) {
      res.status(400).json({ error: 'Turnover multiplier must be between 0x and 20x.' });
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
              type: 'USER_STATE_UPDATED',
              user: toPublicUser(u, store.state),
            }),
          );
        }
      }
    }

    res.json({ turnoverMultiplier: cleanMultiplier });
  });

  app.post('/api/admin/redeem-codes', requireAdmin, (req, res) => {
    const { amount, expiresAt, code } = req.body ?? {};
    const cleanAmount = roundCurrency(Number(amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 100000) {
      res.status(400).json({ error: 'Reward amount must be between 1 and 100,000 CR.' });
      return;
    }

    const now = Date.now();
    const expiresAtMs = Number(expiresAt);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now) {
      res.status(400).json({ error: 'Expiry timestamp must be in the future.' });
      return;
    }
    if (expiresAtMs > now + 730 * 86400_000) {
      res.status(400).json({ error: 'Expiry timestamp cannot exceed 2 years from now.' });
      return;
    }

    let finalCode: string;
    if (typeof code === 'string' && code.trim().length > 0) {
      const normalized = code.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{4,24}$/.test(normalized)) {
        res.status(400).json({
          error: 'Custom code must be 4–24 characters using letters, numbers, hyphens, or underscores.',
        });
        return;
      }
      const duplicate = store.state.redeemCodes.some(
        (c) => c.code.toUpperCase() === normalized,
      );
      if (duplicate) {
        res.status(409).json({ error: 'A redeem code with this exact code already exists.' });
        return;
      }
      finalCode = normalized;
    } else {
      finalCode = generateUniqueRedeemCode(store.state.redeemCodes);
    }

    const redeemCode: RedeemCodeRecord = {
      id: `rc_${crypto.randomUUID()}`,
      code: finalCode,
      amount: cleanAmount,
      expiresAt: Math.floor(expiresAtMs),
      createdAt: now,
    };

    store.state.redeemCodes.unshift(redeemCode);
    store.save();

    res.status(201).json({ redeemCode });
  });

  app.delete('/api/admin/redeem-codes/:id', requireAdmin, (req, res) => {
    const idx = store.state.redeemCodes.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Redeem code not found.' });
      return;
    }
    const target = store.state.redeemCodes[idx];
    if (target.claimedAt || target.claimedByUserId) {
      res.status(400).json({ error: 'Claimed redeem codes cannot be deleted.' });
      return;
    }
    store.state.redeemCodes.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/admin/deposits/:id/process', requireAdmin, (req, res) => {
    const dep = store.state.deposits.find((d) => d.id === req.params.id);
    if (!dep) {
      res.status(404).json({ error: 'Deposit record not found.' });
      return;
    }
    if (dep.status === 'APPROVED' || dep.status === 'REJECTED') {
      res.status(400).json({ error: 'This deposit has already been processed.' });
      return;
    }

    const { decision, adminNote } = req.body ?? {};
    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      res.status(400).json({ error: 'Decision must be APPROVE or REJECT.' });
      return;
    }

    const now = Date.now();
    const user = store.getUserFromDb(dep.userId);
    const cleanNote = typeof adminNote === 'string' ? adminNote.trim().slice(0, 120) : undefined;
    let creditedReferrer: StoredUser | undefined;
    let updatedUser: StoredUser | undefined = user;

    store.runInTransaction(() => {
      if (decision === 'APPROVE') {
        const hadPriorApprovedDeposit = store.state.deposits.some(
          (d) => d.id !== dep.id && d.userId === dep.userId && d.status === 'APPROVED',
        );

        dep.status = 'APPROVED';
        dep.processedAt = now;
        dep.adminNote = cleanNote || 'UTR verified & credited';
        if (user) {
          updatedUser = store.applyWalletTransaction({
            userId: user.id,
            type: 'DEPOSIT_APPROVED',
            amount: dep.amount,
            description: `UPI Deposit ${dep.referenceToken} (${dep.utr || 'Verified'})`,
            createdAt: now,
          }).user;

          // First-time qualifying deposit referral reward check (>= ₹100)
          if (!hadPriorApprovedDeposit && dep.amount >= REFERRAL_MIN_QUALIFYING_DEPOSIT) {
            const referral = store.state.referrals.find(
              (r) => r.referredUserId === user.id && r.status === 'REGISTERED',
            );
            const referrer = referral ? store.getUserFromDb(referral.referrerId) : undefined;

            if (referral && referrer && referrer.id !== user.id && referrer.status === 'active') {
              const currentEarnings = roundCurrency(referrer.referralEarnings ?? 0);
              const remainingCap = roundCurrency(
                Math.max(0, REFERRAL_MAX_CUMULATIVE_EARNINGS - currentEarnings),
              );
              const rawReward =
                dep.amount >= REFERRAL_HIGH_TIER_DEPOSIT
                  ? REFERRAL_REWARD_TIER2
                  : REFERRAL_REWARD_BASE;
              const creditReward = roundCurrency(Math.min(rawReward, remainingCap));

              referral.firstDepositId = dep.id;
              referral.firstDepositAmount = dep.amount;
              referral.qualifiedAt = now;

              if (creditReward > 0) {
                referral.rewardAmount = creditReward;
                referral.status = 'QUALIFIED_REWARDED';
                referral.note =
                  creditReward < rawReward
                    ? `Credited ₹${creditReward.toFixed(2)} (capped at ₹${REFERRAL_MAX_CUMULATIVE_EARNINGS} limit)`
                    : `First deposit ₹${dep.amount.toFixed(2)} verified`;

                creditedReferrer = store.applyWalletTransaction({
                  userId: referrer.id,
                  type: 'REFERRAL_BONUS',
                  amount: creditReward,
                  referralEarningsDelta: creditReward,
                  description: `Referral reward from ${user.username} (first deposit ₹${dep.amount.toFixed(2)})`,
                  createdAt: now,
                }).user;
              } else {
                referral.rewardAmount = 0;
                referral.status = 'CAP_REACHED';
                referral.note = `Maximum cumulative referral limit of ₹${REFERRAL_MAX_CUMULATIVE_EARNINGS.toLocaleString()} reached`;
              }
            }
          }
        }
      } else {
        dep.status = 'REJECTED';
        dep.processedAt = now;
        dep.adminNote = cleanNote || 'UTR verification failed';
      }

      store.save();
    });

    if (updatedUser) {
      emitUserStateSync(updatedUser.id);
    }

    if (creditedReferrer) {
      emitUserStateSync(creditedReferrer.id);
    }

    res.json({
      deposit: dep,
      user: updatedUser ? toPublicUser(updatedUser, store.state) : null,
    });
  });

  app.post('/api/admin/mode-control', requireAdmin, (req, res) => {
    const { mode, resolutionMode, manualOverrideNumber } = req.body ?? {};
    if (!isValidMode(mode)) {
      res.status(400).json({ error: 'Invalid mode.' });
      return;
    }
    try {
      const exposure = engine.setModeControl(mode, {
        resolutionMode,
        manualOverrideNumber,
      });
      res.json({ exposure });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to update mode control.',
      });
    }
  });

  app.post('/api/admin/trigger-round', requireAdmin, (req, res) => {
    const { mode, forcedNumber } = req.body ?? {};
    if (!isValidMode(mode)) {
      res.status(400).json({ error: 'Invalid mode.' });
      return;
    }
    try {
      const parsedForced =
        forcedNumber === undefined || forcedNumber === null ? undefined : Number(forcedNumber);
      const { settled } = engine.settleRound(mode, parsedForced);
      res.json({
        settled,
        exposure: engine.computeExposure(mode),
        activeRounds: engine.getActiveRoundsPublic(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to trigger round result.',
      });
    }
  });

  app.post('/api/admin/users/:id/adjust', requireAdmin, (req, res) => {
    const user = store.getUserFromDb(req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const { delta, reason, status } = req.body ?? {};
    const now = Date.now();
    const hasDelta = delta !== undefined && delta !== null && Number(delta) !== 0;
    const cleanDelta = hasDelta ? roundCurrency(Number(delta)) : 0;

    if (hasDelta) {
      if (!Number.isFinite(cleanDelta) || Math.abs(cleanDelta) > 1000000) {
        res.status(400).json({ error: 'Adjustment amount must be within +/- 1,000,000.' });
        return;
      }
      if (roundCurrency(user.balance + cleanDelta) < 0) {
        res.status(400).json({ error: 'Resulting wallet balance cannot be negative.' });
        return;
      }
    }

    const updatedUser = store.runInTransaction(() => {
      if (status === 'active' || status === 'suspended') {
        user.status = status;
      }

      let latestUser = user;
      if (hasDelta) {
        const cleanReason =
          typeof reason === 'string' && reason.trim().length > 0
            ? reason.trim().slice(0, 100)
            : cleanDelta > 0
              ? 'Admin wallet credit'
              : 'Admin wallet debit';

        latestUser = store.applyWalletTransaction({
          userId: user.id,
          type: cleanDelta > 0 ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
          amount: cleanDelta,
          description: cleanReason,
          createdAt: now,
        }).user;

        if (status === 'active' || status === 'suspended') {
          latestUser.status = status;
        }
      }

      store.save();
      return latestUser;
    });

    // Push live balance update to connected user socket
    emitUserStateSync(updatedUser.id);

    res.json({ user: toPublicUser(updatedUser, store.state) });
  });

  app.post('/api/admin/withdrawals/:id/process', requireAdmin, (req, res) => {
    const wd = store.state.withdrawals.find((w) => w.id === req.params.id);
    if (!wd) {
      res.status(404).json({ error: 'Withdrawal request not found.' });
      return;
    }
    if (wd.status !== 'PENDING') {
      res.status(400).json({ error: 'This withdrawal request has already been processed.' });
      return;
    }

    const { decision, adminNote } = req.body ?? {};
    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      res.status(400).json({ error: 'Decision must be APPROVE or REJECT.' });
      return;
    }

    const now = Date.now();
    const user = store.getUserFromDb(wd.userId);
    const cleanNote = typeof adminNote === 'string' ? adminNote.trim().slice(0, 120) : undefined;

    if (decision === 'APPROVE' && user) {
      const eligibility = computeWithdrawalEligibility(store.state, user);
      if (!eligibility.eligible) {
        res.status(400).json({
          error: `Cannot approve: ${user.username} still has ${eligibility.remainingTurnover.toFixed(
            2,
          )} CR remaining turnover requirement.`,
        });
        return;
      }
    }

    const updatedUser = store.runInTransaction(() => {
      let latestUser = user;
      if (decision === 'APPROVE') {
        wd.status = 'APPROVED';
        wd.processedAt = now;
        wd.adminNote = cleanNote || 'Approved & disbursed';
        if (user) {
          latestUser = store.applyWalletTransaction({
            userId: user.id,
            type: 'WITHDRAWAL_APPROVED',
            amount: 0,
            description: `Withdrawal approved (${wd.method}: ${wd.amount})`,
            createdAt: now,
          }).user;
        }
      } else {
        wd.status = 'REJECTED';
        wd.processedAt = now;
        wd.adminNote = cleanNote || 'Rejected & refunded to wallet';
        if (user) {
          latestUser = store.applyWalletTransaction({
            userId: user.id,
            type: 'WITHDRAWAL_REFUND',
            amount: wd.amount,
            description: `Refund for rejected withdrawal (${wd.amount})`,
            createdAt: now,
          }).user;
        }
      }

      store.save();
      return latestUser;
    });

    if (updatedUser) {
      emitUserStateSync(updatedUser.id);
    }
    emitWithdrawalSync(wd.userId, wd);
    scheduleBroadcastAdminLiveStats();

    res.json({
      withdrawal: wd,
      user: updatedUser ? toPublicUser(updatedUser, store.state) : null,
    });
  });

  // Vite / Static Frontend Serving (Standalone Admin Panel at /admin & /admin.html)
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.get(['/admin', '/admin/'], async (req, res, next) => {
      try {
        const adminHtmlPath = path.resolve(process.cwd(), 'admin.html');
        const template = fs.readFileSync(adminHtmlPath, 'utf8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(['/admin', '/admin/*'], (_req, res) => {
      res.sendFile(path.resolve(distDir, 'admin.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Web Zone server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Web Zone server:', err);
  process.exit(1);
});
