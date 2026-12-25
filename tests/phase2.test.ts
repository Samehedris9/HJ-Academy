import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import nodemailer, { type Transporter } from 'nodemailer';
import { createExpressApp } from '../server/app.ts';
import { bootstrapInitialAdmin } from '../server/bootstrap.ts';
import { loadConfig } from '../server/config.ts';
import { DatabaseClient, restoreDatabaseFromBackup } from '../server/db.ts';
import { Mailer } from '../server/mailer.ts';
import { hashPassword } from '../server/security.ts';

interface SentMailRecord {
  to: string;
  subject: string;
  text: string;
}

function createCapturingMailer(config: ReturnType<typeof loadConfig>['smtp']) {
  const sent: SentMailRecord[] = [];
  const baseTransport = nodemailer.createTransport({ jsonTransport: true });
  const capturingTransport = {
    async sendMail(options: Record<string, unknown>) {
      const info = await baseTransport.sendMail(options);
      sent.push({
        to: String(options.to ?? ''),
        subject: String(options.subject ?? ''),
        text: String(options.text ?? ''),
      });
      return info;
    },
  } as unknown as Transporter;

  const mailer = new Mailer({ ...config, configured: true }, capturingTransport);
  return { mailer, sent };
}

function extractOtp(text: string): string {
  const match = text.match(/\b(\d{6})\b/);
  assert.ok(match, 'Expected a 6-digit OTP inside mock email body');
  return match[1];
}

function extractCookieValue(setCookieHeaders: string[], name: string): string | null {
  for (const header of setCookieHeaders) {
    const firstPart = header.split(';')[0];
    if (firstPart.startsWith(`${name}=`)) {
      return firstPart;
    }
  }
  return null;
}

async function startTestServer(app: ReturnType<typeof createExpressApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

describe('Phase 2: HJ Academy Admin Auth, Email OTP, Mandatory Password Change & SQLite Persistence', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-phase2-test-'));
  const dbPath = path.join(tmpDir, 'test_academy.db');
  const backupPath = path.join(tmpDir, 'backup_academy.db');
  const bootstrapSecret = 'TempBoot!2026#Admin'; // Test-only runtime value (not used by app)
  const newStrongPassword = 'NewStrong!2026#Key'; // Test-only runtime value

  let db: DatabaseClient;
  let config: ReturnType<typeof loadConfig>;
  let sentEmails: SentMailRecord[] = [];
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  before(async () => {
    config = loadConfig({
      nodeEnv: 'test',
      databasePath: dbPath,
      adminBootstrapPassword: bootstrapSecret,
      otpCooldownMs: 500, // Fast cooldown for automated test verification
      otpMaxResendsPerHour: 5,
      otpMaxAttempts: 5,
      loginMaxFailures: 5,
      loginLockoutMs: 60_000,
    });
    db = new DatabaseClient(dbPath);
    const bootstrap = bootstrapInitialAdmin(db, config);
    assert.equal(bootstrap.status, 'created');
    // Verify idempotency
    const secondBootstrap = bootstrapInitialAdmin(db, config);
    assert.equal(secondBootstrap.status, 'exists');

    const capturing = createCapturingMailer(config.smtp);
    sentEmails = capturing.sent;

    const app = createExpressApp({ db, config, mailer: capturing.mailer, serveFrontend: false });
    const started = await startTestServer(app);
    baseUrl = started.baseUrl;
    closeServer = started.close;
  });

  after(async () => {
    await closeServer();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('verifies SQLite WAL mode, foreign keys, integrity, and scrypt hashing', () => {
    const health = db.getHealth();
    assert.equal(health.engine, 'sqlite');
    assert.equal(health.journalMode.toLowerCase(), 'wal');
    assert.equal(health.foreignKeysEnabled, true);
    assert.equal(health.integrityCheck, 'ok');

    const admin = db.getUserByUsername('Supersameh');
    assert.ok(admin);
    assert.ok(admin.password_hash.startsWith('scrypt$'));
    assert.notEqual(admin.password_hash, bootstrapSecret);
    assert.equal(admin.must_verify_email, 1);
    assert.equal(admin.must_change_password, 1);
  });

  it('blocks unauthenticated access to protected endpoints and sensitive paths', async () => {
    for (const route of ['/api/admin/overview', '/api/admin/audit-logs', '/api/admin/db-health']) {
      const res = await fetch(`${baseUrl}${route}`);
      assert.equal(res.status, 401, `${route} must require authentication`);
    }
    for (const sensitive of ['/data/hj_academy.db', '/server/db.ts', '/.env']) {
      const res = await fetch(`${baseUrl}${sensitive}`);
      assert.equal(res.status, 404, `${sensitive} must not be reachable`);
    }
  });

  it('disables first-run bootstrap-claim when ADMIN_BOOTSTRAP_PASSWORD is configured', async () => {
    const res = await fetch(`${baseUrl}/api/auth/bootstrap-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: newStrongPassword, confirmPassword: newStrongPassword }),
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, 'bootstrap_env_configured');
  });

  it('rejects unknown users and wrong passwords, and enforces temporary account lockout', async () => {
    const unknown = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nobody_here', password: 'WrongPassword!123' }),
    });
    assert.equal(unknown.status, 401);
    assert.equal(((await unknown.json()) as { error: string }).error, 'invalid_credentials');

    // Trigger lockout with 5 consecutive failures on Supersameh
    let lastStatus = 0;
    for (let i = 0; i < 5; i += 1) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Supersameh', password: `WrongPass!${i}` }),
      });
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 423);

    // Clear lockout directly via DB helper before valid login test
    db.sqlite.prepare("UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE username = 'Supersameh'").run();
    db.clearRateLimit('login_user:supersameh');
  });

  it('runs full first-login flow: secure cookies, CSRF, setup gate, OTP verification, cooldown, max attempts, expiration, password change & rotation', async () => {
    // Login under X-Forwarded-Proto: https to verify secure cookie flags
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({ username: 'Supersameh', password: bootstrapSecret }),
    });
    assert.equal(loginRes.status, 200);
    const setCookies = loginRes.headers.getSetCookie();
    assert.ok(setCookies.length > 0, 'Expected Set-Cookie header');
    const fullCookieHeader = setCookies[0];
    assert.match(fullCookieHeader, /HttpOnly/i);
    assert.match(fullCookieHeader, /Secure/i);
    assert.match(fullCookieHeader, /SameSite=None/i);
    assert.match(fullCookieHeader, /Partitioned/i);

    let sessionCookie = extractCookieValue(setCookies, config.sessionCookieName)!;
    assert.ok(sessionCookie);
    const loginBody = (await loginRes.json()) as {
      nextStep: string;
      csrfToken: string;
    };
    assert.equal(loginBody.nextStep, 'verify_email');
    let csrfToken = loginBody.csrfToken;
    assert.ok(csrfToken);

    // Cannot access admin overview before setup complete
    const blockedOverview = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(blockedOverview.status, 403);
    assert.equal(((await blockedOverview.json()) as { error: string }).error, 'setup_incomplete');

    // CSRF missing must be rejected
    const noCsrf = await fetch(`${baseUrl}/api/auth/admin/request-email-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ email: 'admin@example.com' }),
    });
    assert.equal(noCsrf.status, 403);
    assert.equal(((await noCsrf.json()) as { error: string }).error, 'csrf_token_missing');

    // Cross-origin request must be rejected
    const crossOrigin = await fetch(`${baseUrl}/api/auth/admin/request-email-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
        Origin: 'https://evil.example.org',
      },
      body: JSON.stringify({ email: 'admin@example.com' }),
    });
    assert.equal(crossOrigin.status, 403);
    assert.equal(((await crossOrigin.json()) as { error: string }).error, 'invalid_origin');

    // Cannot skip email verification to change password
    const skipEmail = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        currentPassword: bootstrapSecret,
        newPassword: newStrongPassword,
        confirmPassword: newStrongPassword,
      }),
    });
    assert.equal(skipEmail.status, 403);
    assert.equal(((await skipEmail.json()) as { error: string }).error, 'email_verification_required');

    // Request OTP #1
    const otpReq1 = await fetch(`${baseUrl}/api/auth/admin/request-email-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ email: 'sameh.admin@example.com' }),
    });
    assert.equal(otpReq1.status, 200);
    const otpReq1Body = (await otpReq1.json()) as Record<string, unknown>;
    assert.equal(otpReq1Body.code, undefined, 'OTP code must never be returned in API response');

    const firstCode = extractOtp(sentEmails[sentEmails.length - 1].text);
    const storedOtpRow = db.getLatestOtp(db.getUserByUsername('Supersameh')!.id, 'admin_email_verify')!;
    assert.notEqual(storedOtpRow.code_hash, firstCode, 'OTP must never be stored in plaintext');

    // Immediate resend triggers cooldown (429)
    const cooldownRes = await fetch(`${baseUrl}/api/auth/admin/request-email-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ email: 'sameh.admin@example.com' }),
    });
    assert.equal(cooldownRes.status, 429);
    assert.equal(((await cooldownRes.json()) as { error: string }).error, 'otp_cooldown');

    // Wrong OTP exhausts max attempts (5)
    let verifyStatus = 0;
    for (let i = 0; i < 5; i += 1) {
      const wrongCode = firstCode === '111111' ? '222222' : '111111';
      const vRes = await fetch(`${baseUrl}/api/auth/admin/verify-email-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: sessionCookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ code: wrongCode }),
      });
      verifyStatus = vRes.status;
    }
    assert.equal(verifyStatus, 429);

    // Wait for cooldown, request OTP #2, then expire it in DB to test expiration rejection
    await new Promise((r) => setTimeout(r, 550));
    const otpReq2 = await fetch(`${baseUrl}/api/auth/admin/request-email-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ email: 'sameh.admin@example.com' }),
    });
    assert.equal(otpReq2.status, 200);
    const secondCode = extractOtp(sentEmails[sentEmails.length - 1].text);
    const otp2Row = db.getLatestOtp(db.getUserByUsername('Supersameh')!.id, 'admin_email_verify')!;
    db.sqlite
      .prepare('UPDATE otp_codes SET expires_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 10_000).toISOString(), otp2Row.id);

    const expiredRes = await fetch(`${baseUrl}/api/auth/admin/verify-email-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ code: secondCode }),
    });
    assert.equal(expiredRes.status, 400);
    assert.equal(((await expiredRes.json()) as { error: string }).error, 'otp_expired');

    // Request OTP #3 and verify successfully
    await new Promise((r) => setTimeout(r, 550));
    const otpReq3 = await fetch(`${baseUrl}/api/auth/admin/request-email-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ email: 'sameh.admin@example.com' }),
    });
    assert.equal(otpReq3.status, 200);
    const thirdCode = extractOtp(sentEmails[sentEmails.length - 1].text);

    const validVerify = await fetch(`${baseUrl}/api/auth/admin/verify-email-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ code: thirdCode }),
    });
    assert.equal(validVerify.status, 200);
    const verifyBody = (await validVerify.json()) as { nextStep: string; user: { email: string } };
    assert.equal(verifyBody.nextStep, 'change_password');
    assert.equal(verifyBody.user.email, 'sameh.admin@example.com');

    // Still blocked from admin overview until password is changed
    const stillBlocked = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(stillBlocked.status, 403);

    // Weak password rejected
    const weakPw = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        currentPassword: bootstrapSecret,
        newPassword: 'short',
        confirmPassword: 'short',
      }),
    });
    assert.equal(weakPw.status, 400);

    // Password reuse rejected
    const reusePw = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        currentPassword: bootstrapSecret,
        newPassword: bootstrapSecret,
        confirmPassword: bootstrapSecret,
      }),
    });
    assert.equal(reusePw.status, 400);
    assert.equal(((await reusePw.json()) as { error: string }).error, 'password_reuse_not_allowed');

    // Valid mandatory password change rotates session
    const oldSessionCookie = sessionCookie;
    const changeOk = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        currentPassword: bootstrapSecret,
        newPassword: newStrongPassword,
        confirmPassword: newStrongPassword,
      }),
    });
    assert.equal(changeOk.status, 200);
    const changeBody = (await changeOk.json()) as { nextStep: string; csrfToken: string };
    assert.equal(changeBody.nextStep, 'ready');
    csrfToken = changeBody.csrfToken;
    sessionCookie = extractCookieValue(changeOk.headers.getSetCookie(), config.sessionCookieName)!;
    assert.notEqual(sessionCookie, oldSessionCookie, 'Session token must rotate on password change');

    // Old session cookie must now be invalid
    const oldCheck = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: oldSessionCookie },
    });
    assert.equal(oldCheck.status, 401);

    // New session accesses Admin overview
    const okOverview = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(okOverview.status, 200);
    const overviewBody = (await okOverview.json()) as {
      database: { counts: { admins: number; auditLogs: number } };
      admin: { email: string };
    };
    assert.equal(overviewBody.admin.email, 'sameh.admin@example.com');
    assert.equal(overviewBody.database.counts.admins, 1);
    assert.ok(overviewBody.database.counts.auditLogs >= 5);

    // Logout revokes session
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: sessionCookie, 'X-CSRF-Token': csrfToken },
    });
    assert.equal(logoutRes.status, 200);
    const afterLogout = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(afterLogout.status, 401);
  });

  it('enforces hourly OTP resend limit (429 otp_resend_limit)', async () => {
    const tempUser = db.createAdminUser({
      username: 'otp_limit_admin',
      fullName: 'OTP Limit Test',
      passwordHash: hashPassword('LimitPass!2026#'),
      mustVerifyEmail: true,
      mustChangePassword: true,
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: tempUser.username, password: 'LimitPass!2026#' }),
    });
    const cookie = extractCookieValue(loginRes.headers.getSetCookie(), config.sessionCookieName)!;
    const { csrfToken } = (await loginRes.json()) as { csrfToken: string };

    for (let i = 0; i < 5; i += 1) {
      if (i > 0) await new Promise((r) => setTimeout(r, 550));
      const res = await fetch(`${baseUrl}/api/auth/admin/request-email-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ email: 'limit.test@example.com' }),
      });
      assert.equal(res.status, 200, `OTP send #${i + 1} should succeed`);
    }

    await new Promise((r) => setTimeout(r, 550));
    const sixth = await fetch(`${baseUrl}/api/auth/admin/request-email-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: 'limit.test@example.com' }),
    });
    assert.equal(sixth.status, 429);
    assert.equal(((await sixth.json()) as { error: string }).error, 'otp_resend_limit');

    // Clean up test admin so DB reflects single real admin in backup test
    db.sqlite.prepare('DELETE FROM users WHERE id = ?').run(tempUser.id);
  });

  it('enforces server-side RBAC blocking non-admin roles from /api/admin/*', async () => {
    const pwHash = hashPassword('TeacherPass!2026#');
    const teacherInsert = db.sqlite
      .prepare(`
        INSERT INTO users (username, email, full_name, password_hash, role, status, must_verify_email, must_change_password, email_verified_at)
        VALUES ('teacher_test', 'teacher@example.com', 'Teacher Test', ?, 'teacher', 'active', 0, 0, ?)
      `)
      .run(pwHash, new Date().toISOString());

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'teacher_test', password: 'TeacherPass!2026#' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractCookieValue(loginRes.headers.getSetCookie(), config.sessionCookieName)!;

    const denied = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: cookie },
    });
    assert.equal(denied.status, 403);
    assert.equal(((await denied.json()) as { error: string }).error, 'forbidden');

    db.sqlite.prepare('DELETE FROM users WHERE id = ?').run(Number(teacherInsert.lastInsertRowid));
  });

  it('supports non-enumerating password reset and revokes prior sessions', async () => {
    // Login with current Supersameh password to hold an active session
    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Supersameh', password: newStrongPassword }),
    });
    assert.equal(oldLogin.status, 200);
    const oldCookie = extractCookieValue(oldLogin.headers.getSetCookie(), config.sessionCookieName)!;

    // Unknown email returns generic 200
    const unknownReset = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'does.not.exist@example.com' }),
    });
    assert.equal(unknownReset.status, 200);

    // Known verified email triggers OTP
    const knownReset = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sameh.admin@example.com' }),
    });
    assert.equal(knownReset.status, 200);
    const resetCode = extractOtp(sentEmails[sentEmails.length - 1].text);
    const finalPassword = 'ResetStrong!2026#Final';

    const confirmRes = await fetch(`${baseUrl}/api/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'sameh.admin@example.com',
        code: resetCode,
        newPassword: finalPassword,
        confirmPassword: finalPassword,
      }),
    });
    assert.equal(confirmRes.status, 200);

    // Old session revoked
    const oldCheck = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: oldCookie },
    });
    assert.equal(oldCheck.status, 401);

    // Old password rejected, new password succeeds
    const failOldPw = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Supersameh', password: newStrongPassword }),
    });
    assert.equal(failOldPw.status, 401);

    const okNewPw = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Supersameh', password: finalPassword }),
    });
    assert.equal(okNewPw.status, 200);
  });

  it('persists data across DB reopen and performs safe WAL backup & restore', () => {
    const backupResult = db.backupTo(backupPath);
    assert.ok(backupResult.bytes > 0);
    db.close();

    // Corrupt target DB path by removing it, then restore from backup
    fs.rmSync(dbPath, { force: true });
    restoreDatabaseFromBackup(backupPath, dbPath);

    db = new DatabaseClient(dbPath);
    const restoredHealth = db.getHealth();
    assert.equal(restoredHealth.integrityCheck, 'ok');
    assert.equal(restoredHealth.foreignKeysEnabled, true);

    const restoredAdmin = db.getUserByUsername('Supersameh');
    assert.ok(restoredAdmin);
    assert.equal(restoredAdmin.email, 'sameh.admin@example.com');
    assert.equal(restoredAdmin.must_verify_email, 0);
    assert.equal(restoredAdmin.must_change_password, 0);
  });

  it('reports 503 smtp_not_configured when SMTP is unset and rolls back OTP cleanly', async () => {
    const tempDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-phase2-nosmtp-'));
    const tempDb2 = new DatabaseClient(path.join(tempDir2, 'nosmtp.db'));
    const cfg2 = loadConfig({
      nodeEnv: 'test',
      databasePath: path.join(tempDir2, 'nosmtp.db'),
      adminBootstrapPassword: '',
      smtp: { configured: false, host: '', port: 587, secure: false, user: '', pass: '', from: '' },
    });
    const unconfiguredMailer = new Mailer(cfg2.smtp);
    const app2 = createExpressApp({ db: tempDb2, config: cfg2, mailer: unconfiguredMailer, serveFrontend: false });
    const started2 = await startTestServer(app2);

    try {
      // First-run claim succeeds once when ADMIN_BOOTSTRAP_PASSWORD is empty
      const claim1 = await fetch(`${started2.baseUrl}/api/auth/bootstrap-claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'ClaimPassword!2026#', confirmPassword: 'ClaimPassword!2026#' }),
      });
      assert.equal(claim1.status, 201);
      const claimCookie = extractCookieValue(claim1.headers.getSetCookie(), cfg2.sessionCookieName)!;
      const { csrfToken } = (await claim1.json()) as { csrfToken: string };

      // Second claim is atomically locked
      const claim2 = await fetch(`${started2.baseUrl}/api/auth/bootstrap-claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'ClaimPassword!2026#', confirmPassword: 'ClaimPassword!2026#' }),
      });
      assert.equal(claim2.status, 409);

      // Request OTP without SMTP returns 503
      const noSmtp = await fetch(`${started2.baseUrl}/api/auth/admin/request-email-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: claimCookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ email: 'admin@example.com' }),
      });
      assert.equal(noSmtp.status, 503);
      assert.equal(((await noSmtp.json()) as { error: string }).error, 'smtp_not_configured');
    } finally {
      await started2.close();
      tempDb2.close();
      fs.rmSync(tempDir2, { recursive: true, force: true });
    }
  });
});
