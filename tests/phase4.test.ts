import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import nodemailer from 'nodemailer';
import { createExpressApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { DatabaseClient } from '../server/db.ts';
import { Mailer } from '../server/mailer.ts';
import { hashPassword } from '../server/security.ts';

function cookieFrom(res: Response, name: string): string {
  for (const h of res.headers.getSetCookie()) {
    const first = h.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  throw new Error(`Missing cookie ${name}`);
}

describe('Phase 4: Teacher Dashboard Home, Scoping & Teacher Profile Management', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-phase4-test-'));
  const dbPath = path.join(tmpDir, 'phase4.db');

  let db: DatabaseClient;
  let config: ReturnType<typeof loadConfig>;
  let server: http.Server;
  let baseUrl = '';

  let adminCookie = '';
  let adminCsrf = '';
  let teacherCookie = '';
  let teacherCsrf = '';
  let teacherId = 0;
  let studentCookie = '';

  before(async () => {
    config = loadConfig({
      nodeEnv: 'test',
      databasePath: dbPath,
      otpCooldownMs: 300,
    });
    db = new DatabaseClient(dbPath);
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const mailer = new Mailer({ ...config.smtp, configured: true }, transport);

    const now = new Date().toISOString();
    db.sqlite
      .prepare(`
        INSERT INTO users (username, email, full_name, password_hash, role, status, must_verify_email, must_change_password, email_verified_at, password_changed_at)
        VALUES ('admin_p4', 'admin.p4@example.com', 'Admin P4', ?, 'admin', 'active', 0, 0, ?, ?)
      `)
      .run(hashPassword('AdminPass!2026#'), now, now);

    const app = createExpressApp({ db, config, mailer, serveFrontend: false });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const aLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin_p4', password: 'AdminPass!2026#' }),
    });
    assert.equal(aLogin.status, 200);
    adminCookie = cookieFrom(aLogin, config.sessionCookieName);
    adminCsrf = ((await aLogin.json()) as { csrfToken: string }).csrfToken;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('upgrades database to schema 4.0.0 with all teacher dashboard tables', () => {
    const health = db.getHealth();
    assert.equal(health.schemaVersion, '8.0.0');
    const tables = db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => String((r as { name: string }).name));
    for (const expected of [
      'teacher_profiles',
      'programs',
      'courses',
      'lessons',
      'exams',
      'exam_submissions',
    ]) {
      assert.ok(tables.includes(expected), `Expected table ${expected}`);
    }
  });

  it('enforces RBAC on teacher and admin teacher management endpoints', async () => {
    const unauth = await fetch(`${baseUrl}/api/teacher/dashboard`);
    assert.equal(unauth.status, 401);

    const adminDenied = await fetch(`${baseUrl}/api/teacher/dashboard`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminDenied.status, 403);

    // Admin creates teacher with no assigned grades initially
    const createRes = await fetch(`${baseUrl}/api/admin/teachers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({
        fullName: 'Sameh Teacher',
        username: 'teacher_p4',
        email: 'teacher.p4@example.com',
        password: 'TeacherPass!2026#',
        specialty: 'Computer Science & AI',
        assignedGrades: [],
      }),
    });
    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as {
      teacher: { id: number; username: string; password_hash?: string; assignedGrades: string[] };
    };
    teacherId = createdBody.teacher.id;
    assert.equal(createdBody.teacher.password_hash, undefined, 'Never expose password hashes');
    assert.deepEqual(createdBody.teacher.assignedGrades, []);

    // List teachers returns sanitized records
    const listRes = await fetch(`${baseUrl}/api/admin/teachers`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as { items: Array<Record<string, unknown>> };
    assert.equal(listBody.items.length, 1);
    assert.equal(listBody.items[0].password_hash, undefined);

    // Login teacher
    const tLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'teacher_p4', password: 'TeacherPass!2026#' }),
    });
    assert.equal(tLogin.status, 200);
    teacherCookie = cookieFrom(tLogin, config.sessionCookieName);
    teacherCsrf = ((await tLogin.json()) as { csrfToken: string }).csrfToken;

    // Teacher cannot access admin teacher management
    const teacherAdminDenied = await fetch(`${baseUrl}/api/admin/teachers`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(teacherAdminDenied.status, 403);

    // Fail-closed dashboard when no grades assigned
    const emptyDash = await fetch(`${baseUrl}/api/teacher/dashboard`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(emptyDash.status, 200);
    const emptyBody = (await emptyDash.json()) as {
      assignedGrades: string[];
      counts: Record<string, number>;
      programs: unknown[];
      upcomingExams: unknown[];
    };
    assert.deepEqual(emptyBody.assignedGrades, []);
    assert.equal(emptyBody.counts.students, 0);
    assert.equal(emptyBody.counts.programs, 0);
    assert.equal(emptyBody.programs.length, 0);
    assert.equal(emptyBody.upcomingExams.length, 0);
  });

  it('returns strictly grade-scoped real DB stats, policy-gated approvals, performance summary, and safe profile edits', async () => {
    const now = new Date().toISOString();
    const futureExamIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    // Seed prep_2 (assigned) and sec_1 (unassigned) curriculum & exams
    const pPrep2 = Number(
      db.sqlite
        .prepare(`
          INSERT INTO programs (title_ar, title_en, academic_grade, status, created_by_user_id)
          VALUES ('مغامرات بايثون', 'Python Adventures', 'prep_2', 'published', ?)
        `)
        .run(teacherId).lastInsertRowid,
    );
    const pSec1 = Number(
      db.sqlite
        .prepare(`
          INSERT INTO programs (title_ar, title_en, academic_grade, status, created_by_user_id)
          VALUES ('برنامج ثانوي سري', 'Secret Sec1 Program', 'sec_1', 'published', ?)
        `)
        .run(teacherId).lastInsertRowid,
    );

    const cPrep2 = Number(
      db.sqlite
        .prepare(`
          INSERT INTO courses (program_id, title_ar, title_en, academic_grade, status, created_by_user_id)
          VALUES (?, 'أساسيات بايثون', 'Python Basics', 'prep_2', 'published', ?)
        `)
        .run(pPrep2, teacherId).lastInsertRowid,
    );
    const cSec1 = Number(
      db.sqlite
        .prepare(`
          INSERT INTO courses (program_id, title_ar, title_en, academic_grade, status, created_by_user_id)
          VALUES (?, 'مقرر ثانوي', 'Sec1 Course', 'sec_1', 'published', ?)
        `)
        .run(pSec1, teacherId).lastInsertRowid,
    );

    db.sqlite
      .prepare(`
        INSERT INTO lessons (course_id, title_ar, title_en, lesson_order, status, created_by_user_id)
        VALUES (?, 'المتغيرات', 'Variables', 1, 'published', ?),
               (?, 'الحلقات', 'Loops', 2, 'published', ?)
      `)
      .run(cPrep2, teacherId, cPrep2, teacherId);

    const ePrep2 = Number(
      db.sqlite
        .prepare(`
          INSERT INTO exams (course_id, academic_grade, title_ar, title_en, scheduled_at, duration_minutes, max_score, status, created_by_user_id)
          VALUES (?, 'prep_2', 'اختبار بايثون 1', 'Python Quiz 1', ?, 30, 100, 'scheduled', ?)
        `)
        .run(cPrep2, futureExamIso, teacherId).lastInsertRowid,
    );
    const eSec1 = Number(
      db.sqlite
        .prepare(`
          INSERT INTO exams (course_id, academic_grade, title_ar, title_en, scheduled_at, duration_minutes, max_score, status, created_by_user_id)
          VALUES (?, 'sec_1', 'اختبار ثانوي', 'Sec1 Exam', ?, 60, 100, 'scheduled', ?)
        `)
        .run(cSec1, futureExamIso, teacherId).lastInsertRowid,
    );

    // Seed active & pending students across both grades
    const insertStudent = (
      username: string,
      fullName: string,
      email: string,
      grade: string,
      approvalStatus: 'approved' | 'pending_approval',
    ) => {
      const uid = Number(
        db.sqlite
          .prepare(`
            INSERT INTO users (username, email, full_name, password_hash, role, status, must_verify_email, must_change_password, email_verified_at, password_changed_at)
            VALUES (?, ?, ?, ?, 'student', ?, 0, 0, ?, ?)
          `)
          .run(
            username,
            email,
            fullName,
            hashPassword('StudentPass!2026#'),
            approvalStatus === 'approved' ? 'active' : 'pending_approval',
            now,
            now,
          ).lastInsertRowid,
      );
      db.sqlite
        .prepare(`
          INSERT INTO student_profiles (user_id, mobile_phone, academic_grade, approval_status)
          VALUES (?, '01012345678', ?, ?)
        `)
        .run(uid, grade, approvalStatus);
      return uid;
    };

    const s1 = insertStudent('st_p2_1', 'Omar Prep2', 'st1@example.com', 'prep_2', 'approved');
    const s2 = insertStudent('st_p2_2', 'Mona Prep2', 'st2@example.com', 'prep_2', 'approved');
    insertStudent('st_p2_pending', 'Pending Prep2', 'stp2@example.com', 'prep_2', 'pending_approval');
    const sSec1 = insertStudent('st_sec1', 'Sec1 Student', 'stsec1@example.com', 'sec_1', 'approved');
    insertStudent('st_sec1_pending', 'Pending Sec1', 'stpsec1@example.com', 'sec_1', 'pending_approval');

    // Login active student and verify RBAC blocks /api/teacher/dashboard
    const sLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'st_p2_1', password: 'StudentPass!2026#' }),
    });
    assert.equal(sLogin.status, 200);
    studentCookie = cookieFrom(sLogin, config.sessionCookieName);
    const studentDenied = await fetch(`${baseUrl}/api/teacher/dashboard`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentDenied.status, 403);

    // Seed exam submissions: prep_2 has 80/100 (graded, pass) and 1 pending submission; sec_1 has 10/100 (must NOT leak!)
    db.sqlite
      .prepare(`
        INSERT INTO exam_submissions (exam_id, student_user_id, score, max_score, status, graded_at, graded_by_user_id)
        VALUES (?, ?, 80, 100, 'graded', ?, ?),
               (?, ?, NULL, 100, 'submitted', NULL, NULL),
               (?, ?, 10, 100, 'graded', ?, ?)
      `)
      .run(ePrep2, s1, now, teacherId, ePrep2, s2, eSec1, sSec1, now, teacherId);

    // Assign teacher ONLY to prep_2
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

    // While allow_teacher_approval is FALSE, pendingApprovals must be 0 and preview empty
    const dashDisabled = await fetch(`${baseUrl}/api/teacher/dashboard`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(dashDisabled.status, 200);
    const d1 = (await dashDisabled.json()) as {
      allowTeacherApproval: boolean;
      counts: Record<string, number>;
      programs: Array<{ titleEn: string }>;
      pendingRegistrations: unknown[];
      upcomingExams: Array<{ titleEn: string }>;
      recentSubmissions: Array<{ studentName: string }>;
      performance: { gradedCount: number; averageScorePercent: number; passRatePercent: number };
    };
    assert.equal(d1.allowTeacherApproval, false);
    assert.equal(d1.counts.assignedGrades, 1);
    assert.equal(d1.counts.programs, 1);
    assert.equal(d1.counts.courses, 1);
    assert.equal(d1.counts.lessons, 2);
    assert.equal(d1.counts.students, 2);
    assert.equal(d1.counts.pendingApprovals, 0);
    assert.equal(d1.counts.upcomingExams, 1);
    assert.equal(d1.counts.pendingGrading, 1);
    assert.equal(d1.pendingRegistrations.length, 0);
    assert.deepEqual(d1.programs.map((p) => p.titleEn), ['Python Adventures']);
    assert.deepEqual(d1.upcomingExams.map((e) => e.titleEn), ['Python Quiz 1']);
    assert.ok(!d1.recentSubmissions.some((s) => s.studentName === 'Sec1 Student'));
    assert.equal(d1.performance.gradedCount, 1);
    assert.equal(d1.performance.averageScorePercent, 80);
    assert.equal(d1.performance.passRatePercent, 100);

    // Enable teacher approval policy -> teacher now sees ONLY prep_2 pending registration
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

    const dashEnabled = await fetch(`${baseUrl}/api/teacher/dashboard`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(dashEnabled.status, 200);
    const d2 = (await dashEnabled.json()) as {
      allowTeacherApproval: boolean;
      counts: Record<string, number>;
      pendingRegistrations: Array<{ username: string }>;
    };
    assert.equal(d2.allowTeacherApproval, true);
    assert.equal(d2.counts.pendingApprovals, 1);
    assert.deepEqual(d2.pendingRegistrations.map((r) => r.username), ['st_p2_pending']);

    // Update teacher profile (ignores tampered role/email/assignedGrades)
    const patchRes = await fetch(`${baseUrl}/api/teacher/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        fullName: 'Sameh Edris Teacher',
        titleAr: 'مدرس البرمجة والذكاء الاصطناعي',
        titleEn: 'Programming & AI Instructor',
        specialty: 'Python & AI',
        phone: '01099998888',
        bio: 'Teaching kids and teens practical coding.',
        role: 'admin',
        assignedGrades: ['sec_1', 'sec_2'],
      }),
    });
    assert.equal(patchRes.status, 200);
    const teacherRow = db.getUserById(teacherId)!;
    assert.equal(teacherRow.role, 'teacher', 'Role must never be escalatable via profile update');
    assert.equal(teacherRow.full_name, 'Sameh Edris Teacher');
    assert.deepEqual(db.getTeacherAssignedGrades(teacherId), ['prep_2']);
  });
});
