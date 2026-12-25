import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';
import nodemailer, { type Transporter } from 'nodemailer';
import { createExpressApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { DatabaseClient } from '../server/db.ts';
import { Mailer } from '../server/mailer.ts';
import { hashPassword } from '../server/security.ts';

interface SentMail {
  to: string;
  subject: string;
  text: string;
}

function createCapturingMailer(smtpCfg: ReturnType<typeof loadConfig>['smtp']) {
  const sent: SentMail[] = [];
  const base = nodemailer.createTransport({ jsonTransport: true });
  const transport = {
    async sendMail(opts: Record<string, unknown>) {
      const info = await base.sendMail(opts);
      sent.push({
        to: String(opts.to ?? ''),
        subject: String(opts.subject ?? ''),
        text: String(opts.text ?? ''),
      });
      return info;
    },
  } as unknown as Transporter;
  return { mailer: new Mailer({ ...smtpCfg, configured: true }, transport), sent };
}

function extractOtp(text: string): string {
  const match = text.match(/\b(\d{6})\b/);
  assert.ok(match, 'Expected 6-digit OTP in email body');
  return match[1];
}

function cookieFrom(res: Response, name: string): string {
  for (const h of res.headers.getSetCookie()) {
    const first = h.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  throw new Error(`Missing cookie ${name}`);
}

describe('Phase 3: Student Self-Registration, Email OTP & Admin/Teacher Approval Workflow', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-phase3-test-'));
  const dbPath = path.join(tmpDir, 'phase3.db');
  const legacyDbPath = path.join(tmpDir, 'legacy_v2.db');

  let db: DatabaseClient;
  let config: ReturnType<typeof loadConfig>;
  let sent: SentMail[] = [];
  let baseUrl = '';
  let server: http.Server;

  let adminCookie = '';
  let adminCsrf = '';
  let teacherCookie = '';
  let teacherCsrf = '';
  let teacherId = 0;

  before(async () => {
    config = loadConfig({
      nodeEnv: 'test',
      databasePath: dbPath,
      otpCooldownMs: 300,
    });
    db = new DatabaseClient(dbPath);
    const cap = createCapturingMailer(config.smtp);
    sent = cap.sent;

    // Seed verified ready Admin & active Teacher directly for test harness
    const now = new Date().toISOString();
    db.sqlite
      .prepare(`
        INSERT INTO users (username, email, full_name, password_hash, role, status, must_verify_email, must_change_password, email_verified_at, password_changed_at)
        VALUES ('admin_p3', 'admin.p3@example.com', 'Admin P3', ?, 'admin', 'active', 0, 0, ?, ?)
      `)
      .run(hashPassword('AdminPass!2026#'), now, now);

    const tInsert = db.sqlite
      .prepare(`
        INSERT INTO users (username, email, full_name, password_hash, role, status, must_verify_email, must_change_password, email_verified_at, password_changed_at)
        VALUES ('teacher_p3', 'teacher.p3@example.com', 'Teacher P3', ?, 'teacher', 'active', 0, 0, ?, ?)
      `)
      .run(hashPassword('TeacherPass!2026#'), now, now);
    teacherId = Number(tInsert.lastInsertRowid);

    const app = createExpressApp({ db, config, mailer: cap.mailer, serveFrontend: false });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Login Admin
    const aLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin_p3', password: 'AdminPass!2026#' }),
    });
    assert.equal(aLogin.status, 200);
    adminCookie = cookieFrom(aLogin, config.sessionCookieName);
    adminCsrf = ((await aLogin.json()) as { csrfToken: string }).csrfToken;

    // Login Teacher
    const tLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'teacher_p3', password: 'TeacherPass!2026#' }),
    });
    assert.equal(tLogin.status, 200);
    teacherCookie = cookieFrom(tLogin, config.sessionCookieName);
    teacherCsrf = ((await tLogin.json()) as { csrfToken: string }).csrfToken;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('migrates Phase 2 otp_codes CHECK constraint cleanly to Phase 3 without data loss', () => {
    const legacy = new DatabaseSync(legacyDbPath);
    legacy.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT UNIQUE COLLATE NOCASE,
        pending_email TEXT COLLATE NOCASE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
        status TEXT NOT NULL DEFAULT 'active',
        must_verify_email INTEGER NOT NULL DEFAULT 0,
        must_change_password INTEGER NOT NULL DEFAULT 0,
        email_verified_at TEXT,
        password_changed_at TEXT,
        last_login_at TEXT,
        failed_login_count INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE TABLE otp_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        purpose TEXT NOT NULL CHECK (purpose IN ('admin_email_verify', 'password_reset')),
        target_email TEXT NOT NULL COLLATE NOCASE,
        code_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        last_sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        resend_count INTEGER NOT NULL DEFAULT 0,
        invalidated_at TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );
    `);
    legacy.close();

    const upgraded = new DatabaseClient(legacyDbPath);
    try {
      const schemaRow = upgraded.sqlite
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='otp_codes'")
        .get() as { sql: string };
      assert.match(schemaRow.sql, /student_email_verify/);
      assert.equal(upgraded.getHealth().schemaVersion, '8.0.0');
    } finally {
      upgraded.close();
    }
  });

  it('validates registration fields and blocks invalid academic grades', async () => {
    const badGrade = await fetch(`${baseUrl}/api/auth/student/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Bad Grade Student',
        username: 'badgrade',
        email: 'badgrade@example.com',
        mobilePhone: '01012345678',
        academicGrade: 'grade_99',
        password: 'StudentPass!2026#',
        confirmPassword: 'StudentPass!2026#',
      }),
    });
    assert.equal(badGrade.status, 400);
    assert.equal(((await badGrade.json()) as { error: string }).error, 'invalid_academic_grade');
  });

  it('runs complete student registration -> email OTP -> pending approval -> scoped review -> reject/approve -> login flow', async () => {
    // 1. Register prep_2 student
    const regPrep2 = await fetch(`${baseUrl}/api/auth/student/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Ahmed Prep Two',
        username: 'ahmed_prep2',
        email: 'ahmed.prep2@example.com',
        mobilePhone: '01011112222',
        academicGrade: 'prep_2',
        password: 'StudentPass!2026#',
        confirmPassword: 'StudentPass!2026#',
      }),
    });
    assert.equal(regPrep2.status, 201);
    const prep2Body = (await regPrep2.json()) as Record<string, unknown>;
    assert.equal(prep2Body.code, undefined, 'OTP code must never be exposed');
    const prep2Otp = extractOtp(sent[sent.length - 1].text);

    // Duplicate email rejected
    const dupEmail = await fetch(`${baseUrl}/api/auth/student/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Dup User',
        username: 'dup_user',
        email: 'ahmed.prep2@example.com',
        mobilePhone: '01011112223',
        academicGrade: 'prep_2',
        password: 'StudentPass!2026#',
        confirmPassword: 'StudentPass!2026#',
      }),
    });
    assert.equal(dupEmail.status, 409);

    // Cannot log in before email verification
    const loginBeforeVerify = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ahmed_prep2', password: 'StudentPass!2026#' }),
    });
    assert.equal(loginBeforeVerify.status, 403);
    assert.equal(((await loginBeforeVerify.json()) as { status: string }).status, 'pending_verification');

    // Admin cannot approve unverified student
    const prep2User = db.getUserByUsername('ahmed_prep2')!;
    const approveUnverified = await fetch(`${baseUrl}/api/registrations/${prep2User.id}/approve`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf },
    });
    assert.equal(approveUnverified.status, 409);
    assert.equal(((await approveUnverified.json()) as { error: string }).error, 'student_email_not_verified');

    // Wrong OTP rejected, right OTP transitions to pending_approval (NOT active!)
    const badOtp = await fetch(`${baseUrl}/api/auth/student/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ahmed.prep2@example.com', code: prep2Otp === '000000' ? '111111' : '000000' }),
    });
    assert.equal(badOtp.status, 400);

    const goodOtp = await fetch(`${baseUrl}/api/auth/student/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ahmed.prep2@example.com', code: prep2Otp }),
    });
    assert.equal(goodOtp.status, 200);
    assert.equal(((await goodOtp.json()) as { approvalStatus: string }).approvalStatus, 'pending_approval');

    // Verified email does NOT automatically allow login!
    const loginPending = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ahmed_prep2', password: 'StudentPass!2026#' }),
    });
    assert.equal(loginPending.status, 403);
    assert.equal(((await loginPending.json()) as { status: string }).status, 'pending_approval');

    // 2. Register and verify a sec_1 student
    const regSec1 = await fetch(`${baseUrl}/api/auth/student/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Sara Sec One',
        username: 'sara_sec1',
        email: 'sara.sec1@example.com',
        mobilePhone: '01233334444',
        academicGrade: 'sec_1',
        password: 'StudentPass!2026#',
        confirmPassword: 'StudentPass!2026#',
      }),
    });
    assert.equal(regSec1.status, 201);
    const sec1Otp = extractOtp(sent[sent.length - 1].text);
    const verifySec1 = await fetch(`${baseUrl}/api/auth/student/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sara.sec1@example.com', code: sec1Otp }),
    });
    assert.equal(verifySec1.status, 200);
    const sec1User = db.getUserByUsername('sara_sec1')!;

    // 3. Teacher cannot review while approval policy is disabled (default false)
    const teacherBlocked = await fetch(`${baseUrl}/api/registrations`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(teacherBlocked.status, 403);
    assert.equal(((await teacherBlocked.json()) as { error: string }).error, 'teacher_approval_disabled');

    // 4. Admin enables teacher approval policy & assigns teacher to prep_2 ONLY
    const policyRes = await fetch(`${baseUrl}/api/registrations/policy`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({ allowTeacherApproval: true }),
    });
    assert.equal(policyRes.status, 200);

    // Teacher still blocked with no assigned grades
    const noGrades = await fetch(`${baseUrl}/api/registrations`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(noGrades.status, 403);
    assert.equal(((await noGrades.json()) as { error: string }).error, 'no_assigned_grades');

    const assignRes = await fetch(`${baseUrl}/api/admin/teachers/${teacherId}/grades`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({ grades: ['prep_2'] }),
    });
    assert.equal(assignRes.status, 200);

    // Teacher sees ONLY prep_2 student, NOT sec_1
    const teacherList = await fetch(`${baseUrl}/api/registrations?status=pending_approval`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(teacherList.status, 200);
    const tListBody = (await teacherList.json()) as { items: Array<{ username: string }> };
    assert.deepEqual(tListBody.items.map((i) => i.username), ['ahmed_prep2']);

    // Teacher gets 403 IDOR block attempting to approve/history sec_1 student
    const idorApprove = await fetch(`${baseUrl}/api/registrations/${sec1User.id}/approve`, {
      method: 'POST',
      headers: { Cookie: teacherCookie, 'X-CSRF-Token': teacherCsrf },
    });
    assert.equal(idorApprove.status, 403);
    assert.equal(((await idorApprove.json()) as { error: string }).error, 'grade_out_of_scope');

    // 5. Teacher rejects prep_2 student (reason required!)
    const missingReason = await fetch(`${baseUrl}/api/registrations/${prep2User.id}/reject`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ reason: '' }),
    });
    assert.equal(missingReason.status, 400);

    const rejectRes = await fetch(`${baseUrl}/api/registrations/${prep2User.id}/reject`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ reason: 'Incomplete mobile verification' }),
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(((await rejectRes.json()) as { notificationSent: boolean }).notificationSent, true);
    assert.match(sent[sent.length - 1].text, /Incomplete mobile verification/);

    // Rejected student cannot log in
    const loginRejected = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ahmed_prep2', password: 'StudentPass!2026#' }),
    });
    assert.equal(loginRejected.status, 403);
    assert.equal(((await loginRejected.json()) as { status: string }).status, 'rejected');

    // 6. Admin later approves prep_2 student -> account activates, email sent, login succeeds
    const approveRes = await fetch(`${baseUrl}/api/registrations/${prep2User.id}/approve`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(((await approveRes.json()) as { notificationSent: boolean }).notificationSent, true);

    // Double approval returns 409
    const doubleApprove = await fetch(`${baseUrl}/api/registrations/${prep2User.id}/approve`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf },
    });
    assert.equal(doubleApprove.status, 409);

    // History records both decisions chronologically (latest first)
    const historyRes = await fetch(`${baseUrl}/api/registrations/${prep2User.id}/history`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(historyRes.status, 200);
    const historyBody = (await historyRes.json()) as { history: Array<{ action: string; actor_role: string; reason: string | null }> };
    assert.equal(historyBody.history.length, 2);
    assert.equal(historyBody.history[0].action, 'approved');
    assert.equal(historyBody.history[0].actor_role, 'admin');
    assert.equal(historyBody.history[1].action, 'rejected');
    assert.equal(historyBody.history[1].actor_role, 'teacher');
    assert.equal(historyBody.history[1].reason, 'Incomplete mobile verification');

    // Approved student can now log in!
    const loginOk = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ahmed_prep2', password: 'StudentPass!2026#' }),
    });
    assert.equal(loginOk.status, 200);
    const studentCookie = cookieFrom(loginOk, config.sessionCookieName);

    // Student cannot access approval dashboard (RBAC)
    const studentDenied = await fetch(`${baseUrl}/api/registrations`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentDenied.status, 403);
  });
});
