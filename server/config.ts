import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const inMemorySessionSecret = crypto.randomBytes(32).toString('hex');
const inMemoryOtpSecret = crypto.randomBytes(32).toString('hex');

export type SmtpModeSetting = 'auto' | 'smtp' | 'mock';

export interface SmtpConfig {
  configured: boolean;
  requestedMode: SmtpModeSetting;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProd: boolean;
  trustProxy: number | boolean;
  databasePath: string;
  privateStorageDir: string;
  backupDir: string;
  adminBootstrapUsername: string;
  adminBootstrapPassword: string;
  sessionSecret: string;
  otpHmacSecret: string;
  usingEphemeralSessionSecret: boolean;
  usingEphemeralOtpSecret: boolean;
  sessionCookieName: string;
  sessionTtlMs: number;
  otpTtlMs: number;
  otpCooldownMs: number;
  otpMaxAttempts: number;
  otpMaxResendsPerHour: number;
  loginMaxFailures: number;
  loginLockoutMs: number;
  smtp: SmtpConfig;
}

export interface ConfigValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function isPathInside(candidatePath: string, parentDir: string): boolean {
  const resolvedCandidate = path.resolve(candidatePath);
  const resolvedParent = path.resolve(parentDir);
  return (
    resolvedCandidate === resolvedParent ||
    resolvedCandidate.startsWith(resolvedParent + path.sep)
  );
}

function parseSmtpMode(raw: string | undefined): SmtpModeSetting {
  const value = (raw ?? 'auto').trim().toLowerCase();
  if (value === 'mock') return 'mock';
  if (value === 'smtp') return 'smtp';
  return 'auto';
}

function parseTrustProxy(raw: string | undefined): number | boolean {
  const value = (raw ?? '1').trim().toLowerCase();
  if (value === 'true') return true;
  if (value === 'false' || value === '0') return false;
  const num = Number.parseInt(value, 10);
  return Number.isFinite(num) && num >= 0 ? num : 1;
}

function resolveSmtpFrom(rawFrom: string, smtpUser: string): string {
  const from = rawFrom.trim();
  const user = smtpUser.trim();
  if (!from) return user;
  if (from.includes('@')) return from;
  if (user.includes('@')) {
    const safeName = from.replace(/["<>\\]/g, '').trim();
    return safeName ? `"${safeName}" <${user}>` : user;
  }
  return '';
}

function looksLikePlaceholder(value: string): boolean {
  const lower = value.trim().toLowerCase();
  if (!lower) return false;
  return (
    lower.includes('replace_with') ||
    lower.includes('changethis') ||
    lower.includes('change_this') ||
    lower.includes('your_password') ||
    lower.includes('example')
  );
}

export type LoadConfigOverrides = Omit<Partial<AppConfig>, 'smtp'> & {
  smtp?: Partial<SmtpConfig>;
};

export function loadConfig(overrides: LoadConfigOverrides = {}): AppConfig {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';

  const smtpHost = (process.env.SMTP_HOST ?? '').trim();
  const smtpPort = Number.parseInt(process.env.SMTP_PORT ?? '587', 10);
  const smtpSecure =
    (process.env.SMTP_SECURE ?? '').trim().toLowerCase() === 'true' || smtpPort === 465;
  const smtpUser = (process.env.SMTP_USER ?? '').trim();
  const smtpPass = process.env.SMTP_PASS ?? '';
  const smtpFrom = resolveSmtpFrom(process.env.SMTP_FROM ?? '', smtpUser);
  const requestedMode = parseSmtpMode(process.env.SMTP_MODE);

  const smtpConfigured = Boolean(
    smtpHost &&
      Number.isFinite(smtpPort) &&
      smtpPort > 0 &&
      smtpFrom.includes('@') &&
      (!smtpHost.toLowerCase().includes('gmail') || (smtpUser && smtpPass)),
  );

  const rawDbPath = (
    overrides.databasePath ??
    process.env.DATABASE_PATH ??
    './data/hj_academy.db'
  ).trim();
  const databasePath =
    rawDbPath === ':memory:' ? ':memory:' : path.resolve(process.cwd(), rawDbPath);

  const rawPrivateStorage = (
    overrides.privateStorageDir ??
    process.env.PRIVATE_STORAGE_DIR ??
    './storage/private'
  ).trim();
  const privateStorageDir = path.resolve(process.cwd(), rawPrivateStorage);

  const rawBackupDir = (
    overrides.backupDir ??
    process.env.BACKUP_DIR ??
    './backups'
  ).trim();
  const backupDir = path.resolve(process.cwd(), rawBackupDir);

  const envSessionSecret = (process.env.SESSION_SECRET ?? '').trim();
  const envOtpSecret = (process.env.OTP_HMAC_SECRET ?? '').trim();

  const base: AppConfig = {
    port: Number.parseInt(process.env.PORT ?? '3000', 10) || 3000,
    nodeEnv,
    isProd,
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
    databasePath,
    privateStorageDir,
    backupDir,
    adminBootstrapUsername: 'Supersameh',
    adminBootstrapPassword: process.env.ADMIN_BOOTSTRAP_PASSWORD ?? '',
    sessionSecret: envSessionSecret || inMemorySessionSecret,
    otpHmacSecret: envOtpSecret || inMemoryOtpSecret,
    usingEphemeralSessionSecret: envSessionSecret.length === 0 && !overrides.sessionSecret,
    usingEphemeralOtpSecret: envOtpSecret.length === 0 && !overrides.otpHmacSecret,
    sessionCookieName: 'hj_academy_sid',
    sessionTtlMs: 1000 * 60 * 60 * 12, // 12 hours
    otpTtlMs: 1000 * 60 * 10, // 10 minutes
    otpCooldownMs: 1000 * 60, // 60 seconds resend cooldown
    otpMaxAttempts: 5,
    otpMaxResendsPerHour: 5,
    loginMaxFailures: 5,
    loginLockoutMs: 1000 * 60 * 15, // 15 minutes
    smtp: {
      configured: smtpConfigured,
      requestedMode,
      host: smtpHost,
      port: Number.isFinite(smtpPort) && smtpPort > 0 ? smtpPort : 587,
      secure: smtpSecure,
      user: smtpUser,
      pass: smtpPass,
      from: smtpFrom,
    },
  };

  const { smtp: smtpOverride, ...restOverrides } = overrides;
  return {
    ...base,
    ...restOverrides,
    smtp: {
      ...base.smtp,
      ...(smtpOverride ?? {}),
    },
  };
}

export function ensurePersistentDirectories(config: AppConfig): void {
  const dirs = new Set<string>([config.privateStorageDir, config.backupDir]);
  if (config.databasePath !== ':memory:') {
    dirs.add(path.dirname(config.databasePath));
  }
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

export function validateRuntimeConfig(
  config: AppConfig,
  options: { checkWritable?: boolean } = {},
): ConfigValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const cwd = process.cwd();
  const publicDir = path.resolve(cwd, 'public');
  const distDir = path.resolve(cwd, 'dist');

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    errors.push('PORT must be an integer between 1 and 65535.');
  }

  // Keep SQLite DB, backups, and private uploads strictly outside public/ and dist/
  if (config.databasePath !== ':memory:') {
    if (isPathInside(config.databasePath, publicDir) || isPathInside(config.databasePath, distDir)) {
      errors.push('DATABASE_PATH must be located outside public/ and dist/.');
    }
  }
  if (
    isPathInside(config.privateStorageDir, publicDir) ||
    isPathInside(config.privateStorageDir, distDir)
  ) {
    errors.push('PRIVATE_STORAGE_DIR must be located outside public/ and dist/.');
  }
  if (isPathInside(config.backupDir, publicDir) || isPathInside(config.backupDir, distDir)) {
    errors.push('BACKUP_DIR must be located outside public/ and dist/.');
  }

  if (config.isProd) {
    if (
      config.usingEphemeralSessionSecret ||
      config.sessionSecret.length < 32 ||
      looksLikePlaceholder(config.sessionSecret)
    ) {
      errors.push('SESSION_SECRET must be set to at least 32 random characters in production.');
    }
    if (
      config.usingEphemeralOtpSecret ||
      config.otpHmacSecret.length < 32 ||
      looksLikePlaceholder(config.otpHmacSecret)
    ) {
      errors.push('OTP_HMAC_SECRET must be set to at least 32 random characters in production.');
    }
    if (looksLikePlaceholder(config.adminBootstrapPassword)) {
      errors.push('ADMIN_BOOTSTRAP_PASSWORD must not use a placeholder value in production.');
    }
    if (config.smtp.requestedMode === 'mock') {
      errors.push('SMTP_MODE=mock is not allowed in production.');
    }
    if (!config.smtp.configured) {
      warnings.push('SMTP credentials are incomplete; live verification and reset emails will return 503.');
    }
  } else {
    if (config.usingEphemeralSessionSecret) {
      warnings.push('SESSION_SECRET is unset; using an ephemeral in-memory key for development.');
    } else if (looksLikePlaceholder(config.sessionSecret)) {
      warnings.push('SESSION_SECRET appears to be a placeholder. Replace it with a random 32-byte hex value.');
    }
    if (config.usingEphemeralOtpSecret) {
      warnings.push('OTP_HMAC_SECRET is unset; using an ephemeral in-memory key for development.');
    } else if (looksLikePlaceholder(config.otpHmacSecret)) {
      warnings.push('OTP_HMAC_SECRET appears to be a placeholder. Replace it with a random 32-byte hex value.');
    }
    if (config.smtp.requestedMode === 'mock') {
      warnings.push('SMTP_MODE=mock is active (development testing only — no real emails sent).');
    } else if (!config.smtp.configured) {
      warnings.push('SMTP is not configured. Set SMTP_* variables or SMTP_MODE=mock for local testing.');
    }
  }

  if (!config.adminBootstrapPassword.trim()) {
    warnings.push(
      'ADMIN_BOOTSTRAP_PASSWORD is not set. Set it in .env or host Secrets before deploying.',
    );
  } else if (!config.isProd && looksLikePlaceholder(config.adminBootstrapPassword)) {
    warnings.push(
      'ADMIN_BOOTSTRAP_PASSWORD appears to be a placeholder. Replace it before sharing or deploying.',
    );
  }

  if (options.checkWritable) {
    const dirsToCheck = new Set<string>([config.privateStorageDir, config.backupDir]);
    if (config.databasePath !== ':memory:') {
      dirsToCheck.add(path.dirname(config.databasePath));
    }
    for (const dir of dirsToCheck) {
      try {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.accessSync(dir, fs.constants.R_OK | fs.constants.W_OK);
      } catch {
        errors.push(`Persistent directory is not writable: ${path.relative(cwd, dir) || dir}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}
