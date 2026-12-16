import crypto from 'node:crypto';
import { Request, Response } from 'express';
import { GAME_MODES, GameMode } from '../src/types/game';

export const USER_SESSION_TTL_MS = 6 * 60 * 60 * 1000;
export const USER_SESSION_TTL_SEC = 6 * 60 * 60;

export const VALID_COLORS = new Set(['green', 'red', 'purple']);
export const VALID_SIZES = new Set(['big', 'small']);
export const VALID_NUMBERS = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
export const VALID_WITHDRAW_METHODS = new Set(['UPI', 'Bank Transfer', 'USDT (TRC20)']);
export const VALID_USER_TABS = new Set(['arena', 'history', 'financials']);

export interface TokenPayload {
  sub: string;
  role: 'user' | 'admin';
  exp: number;
}

export function getSafeTelegramUrl(): string {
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

export function signHmacToken(
  sub: string,
  role: 'user' | 'admin',
  sessionSecret: string,
  ttlMs = 1000 * 60 * 60 * 24 * 7,
): string {
  const payload: TokenPayload = { sub, role, exp: Date.now() + ttlMs };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', sessionSecret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifyHmacToken(token: string, sessionSecret: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', sessionSecret)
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

export function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim();
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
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

export function setSessionCookie(res: Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `wz_session=${encodeURIComponent(token)}; Path=/; Max-Age=${USER_SESSION_TTL_SEC}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    'wz_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned',
  );
}

export function parseAllowedOrigins(...values: Array<string | undefined>): string[] {
  const out = new Set<string>();
  for (const raw of values) {
    if (!raw) continue;
    for (const part of raw.split(',')) {
      const cleaned = part.trim().replace(/\/+$/, '');
      if (cleaned) out.add(cleaned);
    }
  }
  return Array.from(out);
}

export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedOrigins.includes(normalized)) return true;
  try {
    const parsed = new URL(normalized);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function hasValidCsrfCheck(req: Request, allowedOrigins: string[] = []): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin, allowedOrigins)) {
    return true;
  }
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host.split(',')[0].trim();
  } catch {
    return false;
  }
}

export function constantTimeEquals(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function isValidMode(mode: unknown): mode is GameMode {
  return typeof mode === 'string' && GAME_MODES.some((m) => m.mode === mode);
}
