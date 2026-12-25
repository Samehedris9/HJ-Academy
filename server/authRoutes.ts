import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import type { AppConfig } from './config.ts';
import type { DatabaseClient, SessionRow, UserRole, UserRow } from './db.ts';
import {
  buildAdminVerificationEmail,
  buildPasswordResetEmail,
  type Mailer,
} from './mailer.ts';
import {
  burnDummyPasswordCheck,
  clearSessionCookie,
  generateOpaqueToken,
  generateOtpCode,
  getClientIp,
  hashOtp,
  hashPassword,
  parseCookies,
  safeEqualHex,
  setSessionCookie,
  sha256Hex,
  validateEmail,
  validatePasswordPolicy,
  verifyPassword,
  verifySameOrigin,
} from './security.ts';

export type SetupStep = 'verify_email' | 'change_password' | 'ready';

export interface AuthContext {
  session: SessionRow;
  user: UserRow;
  rawToken: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function deriveCsrfToken(config: AppConfig, sessionTokenHash: string): string {
  return crypto
    .createHmac('sha256', config.sessionSecret)
    .update(`csrf:${sessionTokenHash}`, 'utf8')
    .digest('base64url');
}

function getNextStep(user: UserRow): SetupStep {
  if (user.must_verify_email === 1) return 'verify_email';
  if (user.must_change_password === 1) return 'change_password';
  return 'ready';
}

function getRolePermissions(user: UserRow): string[] {
  if (getNextStep(user) !== 'ready') {
    return ['auth:complete_setup'];
  }
  switch (user.role) {
    case 'admin':
      return [
        'admin:overview',
        'admin:audit_logs',
        'admin:db_health',
        'admin:manage_users',
        'admin:manage_programs',
      ];
    case 'teacher':
      return ['teacher:dashboard'];
    case 'student':
      return ['student:dashboard'];
    default:
      return [];
  }
}

function serializeUser(user: UserRow) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    email: user.email,
    pendingEmail: user.pending_email,
    role: user.role,
    status: user.status,
    mustVerifyEmail: user.must_verify_email === 1,
    mustChangePassword: user.must_change_password === 1,
    emailVerifiedAt: user.email_verified_at,
    passwordChangedAt: user.password_changed_at,
    lastLoginAt: user.last_login_at,
  };
}

function issueNewSession(
  req: Request,
  res: Response,
  db: DatabaseClient,
  config: AppConfig,
  user: UserRow,
): { csrfToken: string; expiresAt: string; session: SessionRow } {
  const rawToken = generateOpaqueToken();
  const tokenHash = sha256Hex(rawToken);
  const csrfToken = deriveCsrfToken(config, tokenHash);
  const csrfTokenHash = sha256Hex(csrfToken);
  const expiresAt = new Date(Date.now() + config.sessionTtlMs).toISOString();

  const session = db.createSession({
    userId: user.id,
    tokenHash,
    csrfTokenHash,
    ipAddress: getClientIp(req),
    userAgent: req.headers['user-agent'] ?? null,
    expiresAt,
  });

  setSessionCookie(req, res, config, rawToken);
  return { csrfToken, expiresAt, session };
}

export function createAuthRouter(deps: {
  db: DatabaseClient;
  config: AppConfig;
  mailer: Mailer;
}): express.Router {
  const { db, config, mailer } = deps;
  const router = express.Router();

  // Origin check on all state-changing routes under /api
  const enforceOrigin = (req: Request, res: Response, next: NextFunction) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (!verifySameOrigin(req)) {
        res.status(403).json({ error: 'invalid_origin' });
        return;
      }
    }
    next();
  };

  const attachSession = (req: Request, _res: Response, next: NextFunction) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[config.sessionCookieName];
    if (rawToken) {
      const tokenHash = sha256Hex(rawToken);
      const found = db.getActiveSessionByTokenHash(tokenHash);
      if (found) {
        req.auth = { ...found, rawToken };
      }
    }
    next();
  };

  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'unauthenticated' });
      return;
    }
    next();
  };

  const requireCsrf = (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'unauthenticated' });
      return;
    }
    const headerToken = String(req.headers['x-csrf-token'] ?? '').trim();
    if (!headerToken) {
      res.status(403).json({ error: 'csrf_token_missing' });
      return;
    }
    const expectedHash = req.auth.session.csrf_token_hash;
    const providedHash = sha256Hex(headerToken);
    if (!safeEqualHex(providedHash, expectedHash)) {
      res.status(403).json({ error: 'csrf_token_invalid' });
      return;
    }
    next();
  };

  const requireSetupComplete = (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'unauthenticated' });
      return;
    }
    const step = getNextStep(req.auth.user);
    if (step !== 'ready') {
      res.status(403).json({ error: 'setup_incomplete', nextStep: step });
      return;
    }
    next();
  };

  const requireRole = (...roles: UserRole[]) => {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.auth) {
        res.status(401).json({ error: 'unauthenticated' });
        return;
      }
      if (!roles.includes(req.auth.user.role)) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      next();
    };
  };

  router.use(enforceOrigin);
  router.use(attachSession);

  // Public minimal health endpoint
  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // Public auth status (no sensitive internals)
  router.get('/auth/status', (_req: Request, res: Response) => {
    const adminCount = db.countAdmins();
    const envBootstrapConfigured = config.adminBootstrapPassword.trim().length > 0;
    const needsInitialSetup = adminCount === 0 && !envBootstrapConfigured;

    res.json({
      adminBootstrapped: adminCount > 0,
      needsInitialSetup,
      smtpConfigured: mailer.isConfigured(),
      smtpMode: mailer.getMode(),
      defaultLanguage: 'ar',
    });
  });

  // First-run initial setup claim (STRICTLY disabled when ADMIN_BOOTSTRAP_PASSWORD is set or any Admin exists)
  router.post('/auth/bootstrap-claim', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = db.checkAndIncrementRateLimit(`bootstrap:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'rate_limited', retryAfterSec: rate.retryAfterSec });
      return;
    }

    if (config.adminBootstrapPassword.trim().length > 0) {
      res.status(403).json({ error: 'bootstrap_env_configured' });
      return;
    }

    const password = String(req.body?.password ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    if (password !== confirmPassword) {
      res.status(400).json({ error: 'password_mismatch' });
      return;
    }

    const policy = validatePasswordPolicy(password, config.adminBootstrapUsername);
    if (!policy.valid) {
      res.status(400).json({ error: 'weak_password', details: policy.errors });
      return;
    }

    let createdAdmin: UserRow | null = null;
    try {
      createdAdmin = db.transaction(() => {
        if (db.countAdmins() > 0) {
          return null;
        }
        const hash = hashPassword(password);
        const admin = db.createAdminUser({
          username: config.adminBootstrapUsername,
          fullName: 'Sameh Edris (Admin)',
          passwordHash: hash,
          mustVerifyEmail: true,
          mustChangePassword: true,
        });
        db.writeAuditLog({
          actorUserId: admin.id,
          action: 'admin.bootstrap.claimed',
          entityType: 'user',
          entityId: admin.id,
          metadata: { username: admin.username, source: 'first_run_ui' },
          ipAddress: ip,
        });
        return admin;
      });
    } catch {
      res.status(409).json({ error: 'bootstrap_already_completed' });
      return;
    }

    if (!createdAdmin) {
      res.status(409).json({ error: 'bootstrap_already_completed' });
      return;
    }

    const { csrfToken, expiresAt } = issueNewSession(req, res, db, config, createdAdmin);
    res.status(201).json({
      authenticated: true,
      user: serializeUser(createdAdmin),
      nextStep: getNextStep(createdAdmin),
      csrfToken,
      sessionExpiresAt: expiresAt,
      permissions: getRolePermissions(createdAdmin),
      smtpConfigured: mailer.isConfigured(),
      smtpMode: mailer.getMode(),
    });
  });

  // Session login
  router.post('/auth/login', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const identifier = String(req.body?.username ?? req.body?.identifier ?? '').trim();
    const password = String(req.body?.password ?? '');

    if (!identifier || !password || identifier.length > 254 || password.length > 256) {
      res.status(400).json({ error: 'invalid_credentials_payload' });
      return;
    }

    const ipRate = db.checkAndIncrementRateLimit(`login_ip:${ip}`, 20, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      res.status(429).json({ error: 'rate_limited', retryAfterSec: ipRate.retryAfterSec });
      return;
    }

    const userKey = `login_user:${identifier.toLowerCase()}`;
    const userRate = db.checkAndIncrementRateLimit(userKey, 10, 15 * 60 * 1000);
    if (!userRate.allowed) {
      res.status(429).json({ error: 'rate_limited', retryAfterSec: userRate.retryAfterSec });
      return;
    }

    const user = db.getUserByLoginIdentifier(identifier);
    if (!user) {
      burnDummyPasswordCheck(password);
      db.writeAuditLog({
        actorUserId: null,
        action: 'auth.login.failed',
        entityType: 'user',
        metadata: { reason: 'unknown_identifier', identifier: identifier.slice(0, 64) },
        ipAddress: ip,
      });
      res.status(401).json({ error: 'invalid_credentials' });
      return;
    }

    if (user.locked_until && Date.parse(user.locked_until) > Date.now()) {
      const retryAfterSec = Math.ceil((Date.parse(user.locked_until) - Date.now()) / 1000);
      db.writeAuditLog({
        actorUserId: user.id,
        action: 'auth.login.blocked_locked',
        entityType: 'user',
        entityId: user.id,
        ipAddress: ip,
      });
      res.status(423).json({ error: 'account_locked', retryAfterSec });
      return;
    }

    const valid = verifyPassword(password, user.password_hash);
    if (!valid) {
      const outcome = db.recordLoginFailure(
        user.id,
        config.loginMaxFailures,
        config.loginLockoutMs,
      );
      db.writeAuditLog({
        actorUserId: user.id,
        action: 'auth.login.failed',
        entityType: 'user',
        entityId: user.id,
        metadata: { reason: 'bad_password', failedCount: outcome.failedCount, locked: Boolean(outcome.lockedUntil) },
        ipAddress: ip,
      });
      if (outcome.lockedUntil) {
        const retryAfterSec = Math.ceil((Date.parse(outcome.lockedUntil) - Date.now()) / 1000);
        res.status(423).json({ error: 'account_locked', retryAfterSec });
        return;
      }
      res.status(401).json({ error: 'invalid_credentials' });
      return;
    }

    if (user.status !== 'active') {
      res.status(403).json({ error: 'account_not_active', status: user.status });
      return;
    }

    db.recordLoginSuccess(user.id);
    db.clearRateLimit(userKey);
    const freshUser = db.getUserById(user.id)!;
    const { csrfToken, expiresAt } = issueNewSession(req, res, db, config, freshUser);

    db.writeAuditLog({
      actorUserId: freshUser.id,
      action: 'auth.login.succeeded',
      entityType: 'user',
      entityId: freshUser.id,
      metadata: { nextStep: getNextStep(freshUser) },
      ipAddress: ip,
    });

    res.json({
      authenticated: true,
      user: serializeUser(freshUser),
      nextStep: getNextStep(freshUser),
      csrfToken,
      sessionExpiresAt: expiresAt,
      permissions: getRolePermissions(freshUser),
      smtpConfigured: mailer.isConfigured(),
      smtpMode: mailer.getMode(),
    });
  });

  // Current session inspection + CSRF retrieval
  router.get('/auth/me', (req: Request, res: Response) => {
    if (!req.auth) {
      res.json({ authenticated: false });
      return;
    }
    const { session, user } = req.auth;
    const csrfToken = deriveCsrfToken(config, session.token_hash);
    res.json({
      authenticated: true,
      user: serializeUser(user),
      nextStep: getNextStep(user),
      csrfToken,
      sessionExpiresAt: session.expires_at,
      permissions: getRolePermissions(user),
      smtpConfigured: mailer.isConfigured(),
      smtpMode: mailer.getMode(),
    });
  });

  // Logout
  router.post('/auth/logout', requireAuth, requireCsrf, (req: Request, res: Response) => {
    const { session, user } = req.auth!;
    db.revokeSessionById(session.id);
    db.writeAuditLog({
      actorUserId: user.id,
      action: 'auth.logout',
      entityType: 'session',
      entityId: session.id,
      ipAddress: getClientIp(req),
    });
    clearSessionCookie(req, res, config);
    res.json({ ok: true });
  });

  // First-login Admin email OTP request
  router.post(
    '/auth/admin/request-email-otp',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    async (req: Request, res: Response) => {
      const user = req.auth!.user;
      const ip = getClientIp(req);

      if (user.must_verify_email !== 1) {
        res.status(409).json({ error: 'email_already_verified' });
        return;
      }

      const email = String(req.body?.email ?? '').trim().toLowerCase();
      if (!validateEmail(email)) {
        res.status(400).json({ error: 'invalid_email' });
        return;
      }

      const existingOwner = db.getUserByEmail(email);
      if (existingOwner && existingOwner.id !== user.id) {
        res.status(409).json({ error: 'email_in_use' });
        return;
      }

      if (!mailer.isConfigured()) {
        res.status(503).json({
          error: 'smtp_not_configured',
          smtpMode: mailer.getMode(),
        });
        return;
      }

      const ipRate = db.checkAndIncrementRateLimit(`otp_req_ip:${ip}`, 15, 60 * 60 * 1000);
      if (!ipRate.allowed) {
        res.status(429).json({ error: 'rate_limited', retryAfterSec: ipRate.retryAfterSec });
        return;
      }

      const latest = db.getLatestOtp(user.id, 'admin_email_verify');
      if (latest) {
        const elapsedMs = Date.now() - Date.parse(latest.last_sent_at);
        if (elapsedMs < config.otpCooldownMs) {
          const retryAfterSec = Math.ceil((config.otpCooldownMs - elapsedMs) / 1000);
          res.status(429).json({ error: 'otp_cooldown', retryAfterSec });
          return;
        }
      }

      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recentCount = db.countRecentOtpSends(user.id, 'admin_email_verify', oneHourAgo);
      if (recentCount >= config.otpMaxResendsPerHour) {
        res.status(429).json({ error: 'otp_resend_limit', retryAfterSec: 3600 });
        return;
      }

      const code = generateOtpCode();
      const codeHash = hashOtp({
        secret: config.otpHmacSecret,
        userId: user.id,
        purpose: 'admin_email_verify',
        targetEmail: email,
        code,
      });
      const expiresAt = new Date(Date.now() + config.otpTtlMs).toISOString();
      const expiresMinutes = Math.round(config.otpTtlMs / 60000);

      const otpRow = db.issueOtp({
        userId: user.id,
        purpose: 'admin_email_verify',
        targetEmail: email,
        codeHash,
        expiresAt,
        maxAttempts: config.otpMaxAttempts,
        resendCount: recentCount + 1,
      });

      const msg = buildAdminVerificationEmail(code, expiresMinutes);
      msg.to = email;

      try {
        const sendResult = await mailer.send(msg);
        if (!sendResult.sent) {
          db.invalidateOtp(otpRow.id);
          res.status(503).json({ error: 'smtp_not_configured' });
          return;
        }
      } catch {
        // Invalidate unsent OTP without exposing SMTP credentials or OTP code
        db.invalidateOtp(otpRow.id);
        db.writeAuditLog({
          actorUserId: user.id,
          action: 'admin.email_otp.send_failed',
          entityType: 'otp',
          entityId: otpRow.id,
          ipAddress: ip,
        });
        res.status(502).json({ error: 'email_send_failed' });
        return;
      }

      db.writeAuditLog({
        actorUserId: user.id,
        action: 'admin.email_otp.sent',
        entityType: 'otp',
        entityId: otpRow.id,
        metadata: { email, mode: sendResultMode(mailer) },
        ipAddress: ip,
      });

      res.json({
        ok: true,
        targetEmail: email,
        expiresAt,
        cooldownSec: Math.ceil(config.otpCooldownMs / 1000),
        remainingResends: Math.max(0, config.otpMaxResendsPerHour - (recentCount + 1)),
        deliveryMode: mailer.getMode(),
      });
    },
  );

  // First-login Admin email OTP verification
  router.post(
    '/auth/admin/verify-email-otp',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    (req: Request, res: Response) => {
      const user = req.auth!.user;
      const ip = getClientIp(req);

      if (user.must_verify_email !== 1) {
        res.status(409).json({ error: 'email_already_verified' });
        return;
      }

      const code = String(req.body?.code ?? '').trim();
      if (!/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'invalid_otp_format' });
        return;
      }

      const ipRate = db.checkAndIncrementRateLimit(`otp_verify_ip:${ip}`, 25, 15 * 60 * 1000);
      if (!ipRate.allowed) {
        res.status(429).json({ error: 'rate_limited', retryAfterSec: ipRate.retryAfterSec });
        return;
      }

      const otp = db.getLatestOtp(user.id, 'admin_email_verify');
      if (!otp || otp.used_at || otp.invalidated_at) {
        res.status(400).json({ error: 'otp_not_found' });
        return;
      }

      if (Date.parse(otp.expires_at) <= Date.now()) {
        res.status(400).json({ error: 'otp_expired' });
        return;
      }

      if (otp.attempts >= otp.max_attempts) {
        res.status(429).json({ error: 'otp_max_attempts' });
        return;
      }

      const candidateHash = hashOtp({
        secret: config.otpHmacSecret,
        userId: user.id,
        purpose: 'admin_email_verify',
        targetEmail: otp.target_email,
        code,
      });

      if (!safeEqualHex(candidateHash, otp.code_hash)) {
        const result = db.incrementOtpAttempts(otp.id, otp.max_attempts);
        db.writeAuditLog({
          actorUserId: user.id,
          action: 'admin.email_otp.failed',
          entityType: 'otp',
          entityId: otp.id,
          metadata: { attempts: result.attempts, exhausted: result.exhausted },
          ipAddress: ip,
        });
        if (result.exhausted) {
          res.status(429).json({ error: 'otp_max_attempts' });
          return;
        }
        res.status(400).json({
          error: 'otp_invalid',
          attemptsRemaining: Math.max(0, otp.max_attempts - result.attempts),
        });
        return;
      }

      try {
        db.markAdminEmailVerified(user.id, otp.id, otp.target_email);
      } catch {
        res.status(409).json({ error: 'email_in_use' });
        return;
      }

      db.writeAuditLog({
        actorUserId: user.id,
        action: 'admin.email_otp.verified',
        entityType: 'user',
        entityId: user.id,
        metadata: { email: otp.target_email },
        ipAddress: ip,
      });

      const updatedUser = db.getUserById(user.id)!;
      res.json({
        ok: true,
        user: serializeUser(updatedUser),
        nextStep: getNextStep(updatedUser),
        permissions: getRolePermissions(updatedUser),
      });
    },
  );

  // Mandatory first-login (or regular) password change with session rotation
  router.post('/auth/change-password', requireAuth, requireCsrf, (req: Request, res: Response) => {
    const { user, session } = req.auth!;
    const ip = getClientIp(req);

    // Enforce step order for initial Admin setup: email must be verified before password change
    if (user.must_verify_email === 1) {
      res.status(403).json({ error: 'email_verification_required', nextStep: 'verify_email' });
      return;
    }

    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    if (!currentPassword || !newPassword || !confirmPassword) {
      res.status(400).json({ error: 'missing_password_fields' });
      return;
    }

    if (!verifyPassword(currentPassword, user.password_hash)) {
      db.writeAuditLog({
        actorUserId: user.id,
        action: 'auth.password_change.failed',
        entityType: 'user',
        entityId: user.id,
        metadata: { reason: 'wrong_current_password' },
        ipAddress: ip,
      });
      res.status(401).json({ error: 'current_password_incorrect' });
      return;
    }

    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'password_mismatch' });
      return;
    }

    if (verifyPassword(newPassword, user.password_hash)) {
      res.status(400).json({ error: 'password_reuse_not_allowed' });
      return;
    }

    const policy = validatePasswordPolicy(newPassword, user.username);
    if (!policy.valid) {
      res.status(400).json({ error: 'weak_password', details: policy.errors });
      return;
    }

    const newHash = hashPassword(newPassword);
    db.completePasswordChange(user.id, newHash, null);
    // Rotate current session completely (prevents session fixation)
    db.revokeSessionById(session.id);

    const updatedUser = db.getUserById(user.id)!;
    const { csrfToken, expiresAt } = issueNewSession(req, res, db, config, updatedUser);

    db.writeAuditLog({
      actorUserId: updatedUser.id,
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: updatedUser.id,
      metadata: { rotatedSession: true },
      ipAddress: ip,
    });

    res.json({
      ok: true,
      user: serializeUser(updatedUser),
      nextStep: getNextStep(updatedUser),
      csrfToken,
      sessionExpiresAt: expiresAt,
      permissions: getRolePermissions(updatedUser),
    });
  });

  // Password reset request (non-enumerating response)
  router.post('/auth/password-reset/request', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const email = String(req.body?.email ?? '').trim().toLowerCase();

    if (!validateEmail(email)) {
      res.status(400).json({ error: 'invalid_email' });
      return;
    }

    const ipRate = db.checkAndIncrementRateLimit(`pw_reset_ip:${ip}`, 10, 60 * 60 * 1000);
    if (!ipRate.allowed) {
      res.status(429).json({ error: 'rate_limited', retryAfterSec: ipRate.retryAfterSec });
      return;
    }

    if (!mailer.isConfigured()) {
      res.status(503).json({ error: 'smtp_not_configured' });
      return;
    }

    const user = db.getUserByEmail(email);
    if (user && user.status === 'active' && user.email_verified_at) {
      const latest = db.getLatestOtp(user.id, 'password_reset');
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recentCount = db.countRecentOtpSends(user.id, 'password_reset', oneHourAgo);
      const cooldownOk = !latest || Date.now() - Date.parse(latest.last_sent_at) >= config.otpCooldownMs;

      if (cooldownOk && recentCount < config.otpMaxResendsPerHour) {
        const code = generateOtpCode();
        const codeHash = hashOtp({
          secret: config.otpHmacSecret,
          userId: user.id,
          purpose: 'password_reset',
          targetEmail: email,
          code,
        });
        const expiresAt = new Date(Date.now() + config.otpTtlMs).toISOString();
        const otpRow = db.issueOtp({
          userId: user.id,
          purpose: 'password_reset',
          targetEmail: email,
          codeHash,
          expiresAt,
          maxAttempts: config.otpMaxAttempts,
          resendCount: recentCount + 1,
        });

        const msg = buildPasswordResetEmail(code, Math.round(config.otpTtlMs / 60000));
        msg.to = email;
        try {
          await mailer.send(msg);
          db.writeAuditLog({
            actorUserId: user.id,
            action: 'auth.password_reset.otp_sent',
            entityType: 'otp',
            entityId: otpRow.id,
            ipAddress: ip,
          });
        } catch {
          db.invalidateOtp(otpRow.id);
        }
      }
    }

    // Generic response prevents account/email enumeration
    res.json({ ok: true, message: 'if_verified_email_exists_code_sent' });
  });

  // Password reset confirmation
  router.post('/auth/password-reset/confirm', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const code = String(req.body?.code ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    if (!validateEmail(email) || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'invalid_reset_payload' });
      return;
    }

    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'password_mismatch' });
      return;
    }

    const ipRate = db.checkAndIncrementRateLimit(`pw_reset_confirm:${ip}`, 15, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      res.status(429).json({ error: 'rate_limited', retryAfterSec: ipRate.retryAfterSec });
      return;
    }

    const user = db.getUserByEmail(email);
    if (!user || user.status !== 'active' || !user.email_verified_at) {
      res.status(400).json({ error: 'otp_invalid' });
      return;
    }

    const otp = db.getLatestOtp(user.id, 'password_reset');
    if (!otp || otp.used_at || otp.invalidated_at) {
      res.status(400).json({ error: 'otp_not_found' });
      return;
    }

    if (Date.parse(otp.expires_at) <= Date.now()) {
      res.status(400).json({ error: 'otp_expired' });
      return;
    }

    if (otp.attempts >= otp.max_attempts) {
      res.status(429).json({ error: 'otp_max_attempts' });
      return;
    }

    const candidateHash = hashOtp({
      secret: config.otpHmacSecret,
      userId: user.id,
      purpose: 'password_reset',
      targetEmail: email,
      code,
    });

    if (!safeEqualHex(candidateHash, otp.code_hash)) {
      const outcome = db.incrementOtpAttempts(otp.id, otp.max_attempts);
      if (outcome.exhausted) {
        res.status(429).json({ error: 'otp_max_attempts' });
        return;
      }
      res.status(400).json({
        error: 'otp_invalid',
        attemptsRemaining: Math.max(0, otp.max_attempts - outcome.attempts),
      });
      return;
    }

    const policy = validatePasswordPolicy(newPassword, user.username);
    if (!policy.valid) {
      res.status(400).json({ error: 'weak_password', details: policy.errors });
      return;
    }

    const newHash = hashPassword(newPassword);
    db.consumePasswordResetOtp(user.id, otp.id, newHash);
    clearSessionCookie(req, res, config);

    db.writeAuditLog({
      actorUserId: user.id,
      action: 'auth.password_reset.completed',
      entityType: 'user',
      entityId: user.id,
      ipAddress: ip,
    });

    res.json({ ok: true });
  });

  // Protected Admin overview (enforces Auth + Completed Setup + Admin Role)
  router.get(
    '/admin/overview',
    requireAuth,
    requireSetupComplete,
    requireRole('admin'),
    (req: Request, res: Response) => {
      const dbHealth = db.getHealth();
      const recentLogs = db.getAuditLogs(12, 0);
      res.json({
        admin: serializeUser(req.auth!.user),
        database: dbHealth,
        smtp: {
          configured: mailer.isConfigured(),
          mode: mailer.getMode(),
        },
        recentAuditLogs: recentLogs.items,
        auditTotal: recentLogs.total,
      });
    },
  );

  router.get(
    '/admin/audit-logs',
    requireAuth,
    requireSetupComplete,
    requireRole('admin'),
    (req: Request, res: Response) => {
      const limit = Number.parseInt(String(req.query.limit ?? '30'), 10) || 30;
      const offset = Number.parseInt(String(req.query.offset ?? '0'), 10) || 0;
      res.json(db.getAuditLogs(limit, offset));
    },
  );

  router.get(
    '/admin/db-health',
    requireAuth,
    requireSetupComplete,
    requireRole('admin'),
    (_req: Request, res: Response) => {
      res.json(db.getHealth());
    },
  );

  return router;
}

function sendResultMode(mailer: Mailer): string {
  return mailer.getMode();
}
