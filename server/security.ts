import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { AppConfig } from './config.ts';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P })
    .toString('hex');
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const n = Number.parseInt(parts[1], 10);
  const r = Number.parseInt(parts[2], 10);
  const p = Number.parseInt(parts[3], 10);
  const salt = parts[4];
  const expectedHex = parts[5];

  if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }

  const derived = crypto.scryptSync(password, salt, expectedHex.length / 2, { N: n, r, p });
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

// Dummy hash evaluated when username is unknown so response time stays comparable
const DUMMY_PASSWORD_HASH = hashPassword('not-a-real-user-placeholder-value');

export function burnDummyPasswordCheck(candidate: string): void {
  verifyPassword(candidate, DUMMY_PASSWORD_HASH);
}

export interface PasswordPolicyResult {
  valid: boolean;
  errors: string[];
}

export function validatePasswordPolicy(password: string, username?: string): PasswordPolicyResult {
  const errors: string[] = [];
  if (typeof password !== 'string' || password.length < 10) {
    errors.push('password_min_length');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('password_lowercase');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('password_uppercase');
  }
  if (!/[0-9]/.test(password)) {
    errors.push('password_digit');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push('password_symbol');
  }
  if (username && password.toLowerCase().includes(username.trim().toLowerCase())) {
    errors.push('password_contains_username');
  }
  return { valid: errors.length === 0, errors };
}

export function validateEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function validateUsername(username: string): boolean {
  if (typeof username !== 'string') return false;
  const trimmed = username.trim();
  return /^[A-Za-z0-9._-]{3,32}$/.test(trimmed);
}

export function validateMobilePhone(phone: string): boolean {
  if (typeof phone !== 'string') return false;
  const cleaned = phone.trim().replace(/[\s()-]/g, '');
  return /^\+?[0-9]{8,16}$/.test(cleaned);
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashOtp(params: {
  secret: string;
  userId: number;
  purpose: string;
  targetEmail: string;
  code: string;
}): string {
  const payload = `${params.userId}:${params.purpose}:${params.targetEmail.trim().toLowerCase()}:${params.code.trim()}`;
  return crypto.createHmac('sha256', params.secret).update(payload, 'utf8').digest('hex');
}

export function isRequestSecure(req: Request, config: AppConfig): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
  if (forwardedProto === 'https') return true;
  if (req.secure) return true;
  return config.isProd;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function setSessionCookie(
  req: Request,
  res: Response,
  config: AppConfig,
  token: string,
): void {
  const maxAgeSec = Math.floor(config.sessionTtlMs / 1000);
  const secure = isRequestSecure(req, config);
  const parts = [
    `${config.sessionCookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response, config: AppConfig): void {
  const secure = isRequestSecure(req, config);
  const parts = [
    `${config.sessionCookieName}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export function verifySameOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) {
    // Non-browser clients without Origin must still pass CSRF token or X-Requested-With checks
    return true;
  }
  try {
    const parsedOrigin = new URL(String(origin));
    const expectedHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (!expectedHost) return false;
    return parsedOrigin.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}
