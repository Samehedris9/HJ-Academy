import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createExpressApp } from '../server/app.ts';
import {
  ensurePersistentDirectories,
  isPathInside,
  loadConfig,
  validateRuntimeConfig,
} from '../server/config.ts';
import { DatabaseClient } from '../server/db.ts';
import { Mailer } from '../server/mailer.ts';

describe('Environment Configuration & Deployment Readiness', () => {
  it('keeps .env.example free of real credentials and includes required keys', () => {
    const raw = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    const map = new Map<string, string>();
    for (const line of lines) {
      const idx = line.indexOf('=');
      assert.ok(idx > 0, `Malformed env line: ${line}`);
      map.set(line.slice(0, idx), line.slice(idx + 1));
    }

    const secretKeys = [
      'ADMIN_BOOTSTRAP_PASSWORD',
      'SESSION_SECRET',
      'OTP_HMAC_SECRET',
      'SMTP_USER',
      'SMTP_PASS',
      'SMTP_FROM',
      'SMTP_HOST',
      'APP_URL',
    ];
    for (const key of secretKeys) {
      assert.ok(map.has(key), `Missing key ${key} in .env.example`);
      assert.equal(map.get(key), '', `${key} must be blank in .env.example`);
    }

    assert.equal(map.get('NODE_ENV'), 'development');
    assert.equal(map.get('PORT'), '3000');
    assert.equal(map.get('DATABASE_PATH'), './data/hj_academy.db');
    assert.equal(map.get('PRIVATE_STORAGE_DIR'), './storage/private');
    assert.equal(map.get('BACKUP_DIR'), './backups');
    assert.equal(map.get('SMTP_PORT'), '587');
    assert.equal(map.get('SMTP_SECURE'), 'false');
    assert.equal(map.get('SMTP_MODE'), 'auto');
  });

  it('excludes .env, database, backups, and private storage in .gitignore', () => {
    const lines = fs
      .readFileSync(path.resolve(process.cwd(), '.gitignore'), 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim());

    for (const entry of ['.env*', '!.env.example', 'data/', 'backups/', 'storage/', '*.db', '*.db-wal', '*.db-shm', 'server.js']) {
      assert.ok(lines.includes(entry), `Missing .gitignore entry: ${entry}`);
    }
  });

  it('validates development configuration safely and allows mock SMTP in dev', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-env-dev-'));
    try {
      const cfg = loadConfig({
        nodeEnv: 'development',
        databasePath: path.join(tmpDir, 'data', 'hj.db'),
        privateStorageDir: path.join(tmpDir, 'storage', 'private'),
        backupDir: path.join(tmpDir, 'backups'),
        smtp: { requestedMode: 'mock', configured: false },
      });

      const validation = validateRuntimeConfig(cfg, { checkWritable: true });
      assert.equal(validation.ok, true);
      assert.ok(validation.warnings.some((w) => w.includes('SMTP_MODE=mock')));

      ensurePersistentDirectories(cfg);
      assert.equal(fs.existsSync(cfg.privateStorageDir), true);
      assert.equal(fs.existsSync(cfg.backupDir), true);
      assert.equal(fs.existsSync(path.dirname(cfg.databasePath)), true);

      const mockMailer = new Mailer(cfg.smtp, undefined, { allowMock: !cfg.isProd });
      assert.equal(mockMailer.getMode(), 'mock');
      assert.equal(mockMailer.isConfigured(), true);
      const sent = await mockMailer.send({
        to: 'dev@example.com',
        subject: 'Mock test',
        text: 'Hello mock',
        html: '<p>Hello mock</p>',
      });
      assert.equal(sent.sent, true);
      assert.equal(sent.mode, 'mock');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces strict production guards and forbids mock SMTP and public storage paths', async () => {
    const cwd = process.cwd();
    const badProd = loadConfig({
      nodeEnv: 'production',
      databasePath: path.join(cwd, 'public', 'leak.db'),
      privateStorageDir: path.join(cwd, 'dist', 'uploads'),
      backupDir: path.join(cwd, 'public', 'backups'),
      usingEphemeralSessionSecret: true,
      usingEphemeralOtpSecret: true,
      smtp: { requestedMode: 'mock', configured: false },
    });

    const result = validateRuntimeConfig(badProd, { checkWritable: false });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('DATABASE_PATH')));
    assert.ok(result.errors.some((e) => e.includes('PRIVATE_STORAGE_DIR')));
    assert.ok(result.errors.some((e) => e.includes('BACKUP_DIR')));
    assert.ok(result.errors.some((e) => e.includes('SESSION_SECRET')));
    assert.ok(result.errors.some((e) => e.includes('OTP_HMAC_SECRET')));
    assert.ok(result.errors.some((e) => e.includes('SMTP_MODE=mock')));

    // Mailer must refuse mock transport when allowMock is false (production)
    const prodMailer = new Mailer(badProd.smtp, undefined, { allowMock: false });
    assert.equal(prodMailer.getMode(), 'unconfigured');
    assert.equal(prodMailer.isConfigured(), false);
    const sendAttempt = await prodMailer.send({
      to: 'prod@example.com',
      subject: 'Should not send',
      text: 'Blocked',
      html: '<p>Blocked</p>',
    });
    assert.equal(sendAttempt.sent, false);
    assert.equal(sendAttempt.mode, 'unconfigured');

    // Valid production config passes
    const goodProd = loadConfig({
      nodeEnv: 'production',
      databasePath: path.resolve(os.tmpdir(), 'hj-prod-check.db'),
      privateStorageDir: path.resolve(os.tmpdir(), 'hj-prod-private'),
      backupDir: path.resolve(os.tmpdir(), 'hj-prod-backups'),
      sessionSecret: 'a'.repeat(48),
      otpHmacSecret: 'b'.repeat(48),
      usingEphemeralSessionSecret: false,
      usingEphemeralOtpSecret: false,
      smtp: {
        requestedMode: 'smtp',
        configured: true,
        host: 'smtp.example.com',
        port: 587,
        secure: false,
        user: 'noreply@example.com',
        pass: 'placeholder-test-only',
        from: 'noreply@example.com',
      },
    });
    assert.equal(validateRuntimeConfig(goodProd, { checkWritable: false }).ok, true);
  });

  it('prevents prefix collision bugs in isPathInside helper', () => {
    const base = path.resolve(process.cwd(), 'public');
    assert.equal(isPathInside(path.join(base, 'file.pdf'), base), true);
    assert.equal(isPathInside(path.resolve(process.cwd(), 'public_private', 'file.pdf'), base), false);
  });

  it('emits HSTS on secure production requests and blocks /storage and /backups', async () => {
    const cfg = loadConfig({
      nodeEnv: 'production',
      databasePath: ':memory:',
      sessionSecret: 'x'.repeat(48),
      otpHmacSecret: 'y'.repeat(48),
      usingEphemeralSessionSecret: false,
      usingEphemeralOtpSecret: false,
    });
    const db = new DatabaseClient(':memory:');
    const mailer = new Mailer(cfg.smtp, undefined, { allowMock: false });
    const app = createExpressApp({ db, config: cfg, mailer, serveFrontend: false });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const url = `http://127.0.0.1:${addr.port}`;

      const healthHttps = await fetch(`${url}/api/health`, {
        headers: { 'X-Forwarded-Proto': 'https' },
      });
      assert.equal(healthHttps.status, 200);
      assert.match(
        healthHttps.headers.get('strict-transport-security') ?? '',
        /max-age=15552000/,
      );

      for (const blocked of ['/storage/private/file.pdf', '/backups/hj.db', '/data/hj_academy.db']) {
        const res = await fetch(`${url}${blocked}`);
        assert.equal(res.status, 404, `${blocked} must be blocked`);
      }
    } finally {
      await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
      db.close();
    }
  });

  it('formats display-name-only SMTP_FROM with SMTP_USER and rejects placeholder secrets in prod', () => {
    const prevHost = process.env.SMTP_HOST;
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASS;
    const prevFrom = process.env.SMTP_FROM;
    try {
      process.env.SMTP_HOST = 'smtp.gmail.com';
      process.env.SMTP_USER = 'academy@gmail.com';
      process.env.SMTP_PASS = 'app-password-placeholder';
      process.env.SMTP_FROM = 'HJ Academy';

      const cfg = loadConfig({ nodeEnv: 'development' });
      assert.equal(cfg.smtp.from, '"HJ Academy" <academy@gmail.com>');
      assert.equal(cfg.smtp.configured, true);

      // Missing Gmail credentials must not report configured
      process.env.SMTP_USER = '';
      process.env.SMTP_PASS = '';
      const cfgMissing = loadConfig({ nodeEnv: 'development' });
      assert.equal(cfgMissing.smtp.from, '');
      assert.equal(cfgMissing.smtp.configured, false);
    } finally {
      if (prevHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevHost;
      if (prevUser === undefined) delete process.env.SMTP_USER;
      else process.env.SMTP_USER = prevUser;
      if (prevPass === undefined) delete process.env.SMTP_PASS;
      else process.env.SMTP_PASS = prevPass;
      if (prevFrom === undefined) delete process.env.SMTP_FROM;
      else process.env.SMTP_FROM = prevFrom;
    }

    const placeholderProd = loadConfig({
      nodeEnv: 'production',
      sessionSecret: 'REPLACE_WITH_RANDOM_SECRET_123456789012',
      otpHmacSecret: 'REPLACE_WITH_ANOTHER_RANDOM_SECRET_123456',
      adminBootstrapPassword: 'ChangeThis_Admin_Password_2026!',
      usingEphemeralSessionSecret: false,
      usingEphemeralOtpSecret: false,
      databasePath: path.resolve(os.tmpdir(), 'hj-placeholder-check.db'),
      privateStorageDir: path.resolve(os.tmpdir(), 'hj-placeholder-private'),
      backupDir: path.resolve(os.tmpdir(), 'hj-placeholder-backups'),
    });
    const res = validateRuntimeConfig(placeholderProd, { checkWritable: false });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('SESSION_SECRET')));
    assert.ok(res.errors.some((e) => e.includes('OTP_HMAC_SECRET')));
    assert.ok(res.errors.some((e) => e.includes('ADMIN_BOOTSTRAP_PASSWORD')));
  });
});
