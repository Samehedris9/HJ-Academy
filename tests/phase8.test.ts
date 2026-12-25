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
import { seedDemoDatabase } from '../scripts/seed-demo.ts';

function cookieFrom(res: Response, name: string): string {
  for (const h of res.headers.getSetCookie()) {
    const first = h.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  throw new Error(`Missing cookie ${name}`);
}

describe('Phase 8: Student Portal, Progress Tracking, Announcements, Reports & Editable Demo Seed', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-phase8-test-'));
  const dbPath = path.join(tmpDir, 'phase8.db');
  const storageDir = path.join(tmpDir, 'storage');

  let db: DatabaseClient;
  let config: ReturnType<typeof loadConfig>;
  let server: http.Server;
  let baseUrl = '';

  let adminCookie = '';
  let adminCsrf = '';
  let teacherCookie = '';
  let teacherCsrf = '';
  let studentP1Cookie = '';
  let studentP1Csrf = '';
  let studentS1Cookie = '';
  let studentS1Csrf = '';

  let prep1PubLessonId = 0;
  let prep1DraftLessonId = 0;
  let sec1PubLessonId = 0;

  before(async () => {
    config = loadConfig({
      nodeEnv: 'test',
      databasePath: dbPath,
      privateStorageDir: storageDir,
      otpCooldownMs: 300,
    });
    db = new DatabaseClient(dbPath);
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const mailer = new Mailer({ ...config.smtp, configured: true }, transport);

    const now = new Date().toISOString();
    const insertUser = (
      username: string,
      email: string,
      role: 'admin' | 'teacher' | 'student',
      pw: string,
    ) =>
      Number(
        db.sqlite
          .prepare(`
            INSERT INTO users (username, email, full_name, password_hash, role, status, must_verify_email, must_change_password, email_verified_at, password_changed_at)
            VALUES (?, ?, ?, ?, ?, 'active', 0, 0, ?, ?)
          `)
          .run(username, email, username, hashPassword(pw), role, now, now).lastInsertRowid,
      );

    const adminId = insertUser('admin_p8', 'admin.p8@example.com', 'admin', 'AdminPass!2026#');
    const teacherId = insertUser('teacher_p8', 'teacher.p8@example.com', 'teacher', 'TeacherPass!2026#');
    const sp1Id = insertUser('student_p8_p1', 'sp1.p8@example.com', 'student', 'StudentPass!2026#');
    const ss1Id = insertUser('student_p8_s1', 'ss1.p8@example.com', 'student', 'StudentPass!2026#');

    db.setTeacherAssignedGrades(teacherId, ['prep_1'], adminId);
    db.sqlite
      .prepare(`
        INSERT INTO student_profiles (user_id, mobile_phone, academic_grade, approval_status)
        VALUES (?, '01011112222', 'prep_1', 'approved'),
               (?, '01033334444', 'sec_1', 'approved')
      `)
      .run(sp1Id, ss1Id);

    const p1 = db.createProgram({
      titleAr: 'برنامج إعدادي',
      titleEn: 'Prep 1 Program',
      description: 'Test prep 1',
      academicGrade: 'prep_1',
      status: 'published',
      createdByUserId: adminId,
    });
    const c1 = db.createCourse({
      programId: p1.id,
      titleAr: 'مقرر إعدادي',
      titleEn: 'Prep 1 Course',
      description: null,
      academicGrade: 'prep_1',
      status: 'published',
      createdByUserId: adminId,
    });
    prep1PubLessonId = db.createLesson({
      courseId: c1.id,
      titleAr: 'درس منشور',
      titleEn: 'Published Lesson',
      summary: 'Visible to prep_1',
      durationMinutes: 25,
      status: 'published',
      createdByUserId: adminId,
    }).id;
    prep1DraftLessonId = db.createLesson({
      courseId: c1.id,
      titleAr: 'درس مسودة',
      titleEn: 'Draft Lesson',
      summary: 'Hidden',
      durationMinutes: 20,
      status: 'draft',
      createdByUserId: adminId,
    }).id;

    const ps1 = db.createProgram({
      titleAr: 'برنامج ثانوي',
      titleEn: 'Sec 1 Program',
      description: null,
      academicGrade: 'sec_1',
      status: 'published',
      createdByUserId: adminId,
    });
    const cs1 = db.createCourse({
      programId: ps1.id,
      titleAr: 'مقرر ثانوي',
      titleEn: 'Sec 1 Course',
      description: null,
      academicGrade: 'sec_1',
      status: 'published',
      createdByUserId: adminId,
    });
    sec1PubLessonId = db.createLesson({
      courseId: cs1.id,
      titleAr: 'درس ثانوي',
      titleEn: 'Sec 1 Lesson',
      summary: null,
      durationMinutes: 30,
      status: 'published',
      createdByUserId: adminId,
    }).id;

    const app = createExpressApp({ db, config, mailer, serveFrontend: false });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const login = async (username: string, password: string) => {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({ username, password }),
      });
      assert.equal(r.status, 200);
      const data = (await r.json()) as { csrfToken: string };
      return { cookie: cookieFrom(r, config.sessionCookieName), csrf: data.csrfToken };
    };

    ({ cookie: adminCookie, csrf: adminCsrf } = await login('admin_p8', 'AdminPass!2026#'));
    ({ cookie: teacherCookie, csrf: teacherCsrf } = await login('teacher_p8', 'TeacherPass!2026#'));
    ({ cookie: studentP1Cookie, csrf: studentP1Csrf } = await login('student_p8_p1', 'StudentPass!2026#'));
    ({ cookie: studentS1Cookie, csrf: studentS1Csrf } = await login('student_p8_s1', 'StudentPass!2026#'));
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('upgrades schema to 8.0.0 with lesson_progress and announcements tables', () => {
    assert.equal(db.getHealth().schemaVersion, '8.0.0');
    const tables = db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const names = new Set(tables.map((t) => t.name));
    assert.ok(names.has('lesson_progress'));
    assert.ok(names.has('announcements'));
  });

  it('scopes student portal strictly to own grade and published lessons, and tracks lesson progress', async () => {
    // Programs only show prep_1 published lesson (not draft, not sec_1)
    const progRes = await fetch(`${baseUrl}/api/student/programs`, {
      headers: { Cookie: studentP1Cookie },
    });
    assert.equal(progRes.status, 200);
    const progData = (await progRes.json()) as {
      items: Array<{ courses: Array<{ lessons: Array<{ id: number; completed: boolean }> }> }>;
    };
    const lessons = progData.items.flatMap((p) => p.courses.flatMap((c) => c.lessons));
    assert.deepEqual(lessons.map((l) => l.id), [prep1PubLessonId]);
    assert.equal(lessons[0].completed, false);

    // Cannot mark draft lesson or other grade lesson complete
    const badDraft = await fetch(`${baseUrl}/api/student/lessons/${prep1DraftLessonId}/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: studentP1Cookie,
        'X-CSRF-Token': studentP1Csrf,
      },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(badDraft.status, 404);

    const badGrade = await fetch(`${baseUrl}/api/student/lessons/${sec1PubLessonId}/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: studentP1Cookie,
        'X-CSRF-Token': studentP1Csrf,
      },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(badGrade.status, 404);

    // Mark own published lesson complete -> progress becomes 100%
    const okRes = await fetch(`${baseUrl}/api/student/lessons/${prep1PubLessonId}/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: studentP1Cookie,
        'X-CSRF-Token': studentP1Csrf,
      },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(okRes.status, 200);

    const ovRes = await fetch(`${baseUrl}/api/student/overview`, {
      headers: { Cookie: studentP1Cookie },
    });
    assert.equal(ovRes.status, 200);
    const ovData = (await ovRes.json()) as {
      progress: { completedLessons: number; totalLessons: number; progressPercent: number };
    };
    assert.equal(ovData.progress.completedLessons, 1);
    assert.equal(ovData.progress.totalLessons, 1);
    assert.equal(ovData.progress.progressPercent, 100);
  });

  it('allows student to update fullName and mobilePhone only without escalating role/grade/email', async () => {
    const res = await fetch(`${baseUrl}/api/student/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: studentS1Cookie,
        'X-CSRF-Token': studentS1Csrf,
      },
      body: JSON.stringify({
        fullName: 'Updated Student Name',
        mobilePhone: '01299998888',
        role: 'admin',
        academicGrade: 'prep_1',
        email: 'hacked@example.com',
      }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      profile: { fullName: string; mobilePhone: string; academicGrade: string; email: string };
    };
    assert.equal(data.profile.fullName, 'Updated Student Name');
    assert.equal(data.profile.mobilePhone, '01299998888');
    assert.equal(data.profile.academicGrade, 'sec_1');
    assert.equal(data.profile.email, 'ss1.p8@example.com');
  });

  it('enforces RBAC & grade scoping on Announcements and Admin Academic Reports', async () => {
    // Admin creates global announcement
    const gRes = await fetch(`${baseUrl}/api/announcements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({
        academicGrade: null,
        titleAr: 'إعلان عام',
        titleEn: 'Global Notice',
        bodyAr: 'رسالة لجميع طلاب الأكاديمية.',
        bodyEn: 'Message for all students.',
        status: 'published',
      }),
    });
    assert.equal(gRes.status, 201);

    // Teacher CANNOT create global announcement or sec_1 announcement
    const tBadGlobal = await fetch(`${baseUrl}/api/announcements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        academicGrade: null,
        titleAr: 'عام مرفوض',
        titleEn: 'Denied Global',
        bodyAr: 'غير مصرح للمعلم بنشر عام.',
        bodyEn: 'Not allowed.',
        status: 'published',
      }),
    });
    assert.equal(tBadGlobal.status, 403);

    const tBadGrade = await fetch(`${baseUrl}/api/announcements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        academicGrade: 'sec_1',
        titleAr: 'ثانوي مرفوض',
        titleEn: 'Denied Grade',
        bodyAr: 'خارج نطاق المعلم.',
        bodyEn: 'Out of scope.',
        status: 'published',
      }),
    });
    assert.equal(tBadGrade.status, 403);

    // Teacher CAN create prep_1 announcement
    const tOk = await fetch(`${baseUrl}/api/announcements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        academicGrade: 'prep_1',
        titleAr: 'تنبيه للصف الأول الإعدادي',
        titleEn: 'Prep 1 Alert',
        bodyAr: 'راجع الدرس الأول قبل الاختبار.',
        bodyEn: 'Review lesson 1 before the quiz.',
        status: 'published',
      }),
    });
    assert.equal(tOk.status, 201);

    // prep_1 student sees 2 announcements (global + prep_1); sec_1 student sees 1 (global only)
    const p1Ann = await fetch(`${baseUrl}/api/student/announcements`, {
      headers: { Cookie: studentP1Cookie },
    });
    assert.equal(((await p1Ann.json()) as { items: unknown[] }).items.length, 2);

    const s1Ann = await fetch(`${baseUrl}/api/student/announcements`, {
      headers: { Cookie: studentS1Cookie },
    });
    assert.equal(((await s1Ann.json()) as { items: unknown[] }).items.length, 1);

    // Reports RBAC: Student & Teacher forbidden, Admin allowed
    const rStudent = await fetch(`${baseUrl}/api/admin/reports`, {
      headers: { Cookie: studentP1Cookie },
    });
    assert.equal(rStudent.status, 403);

    const rTeacher = await fetch(`${baseUrl}/api/admin/reports`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(rTeacher.status, 403);

    const rAdmin = await fetch(`${baseUrl}/api/admin/reports`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(rAdmin.status, 200);
    const report = (await rAdmin.json()) as {
      summary: { approvedStudents: number; publishedAnnouncements: number };
    };
    assert.equal(report.summary.approvedStudents, 2);
    assert.equal(report.summary.publishedAnnouncements, 2);
  });

  it('seeds editable demo data idempotently with private PDF/TXT files and realistic metrics', async () => {
    const first = await seedDemoDatabase(db, storageDir, 'DemoSeedPass!2026');
    assert.equal(first.createdTeachers, 2);
    assert.equal(first.createdStudents, 6);
    assert.equal(first.createdPrograms, 4);
    assert.ok(first.createdMaterials >= 4);
    assert.equal(first.createdExams, 3);
    assert.ok(first.createdProgressRows >= 5);
    assert.equal(first.createdAnnouncements, 4);

    // Second run must create 0 duplicates
    const second = await seedDemoDatabase(db, storageDir, 'DemoSeedPass!2026');
    assert.equal(second.createdTeachers, 0);
    assert.equal(second.createdStudents, 0);
    assert.equal(second.createdPrograms, 0);
    assert.equal(second.createdCourses, 0);
    assert.equal(second.createdLessons, 0);
    assert.equal(second.createdMaterials, 0);
    assert.equal(second.createdExams, 0);
    assert.equal(second.createdSubmissions, 0);
    assert.equal(second.createdProgressRows, 0);
    assert.equal(second.createdAnnouncements, 0);

    // Report reflects live seeded numbers
    const report = db.getAdminAcademicReport();
    assert.ok(report.summary.pendingApprovals >= 2);
    assert.ok(report.summary.pendingGradingSubmissions >= 1);
    assert.ok(report.summary.gradedSubmissions >= 3);
    assert.notEqual(report.summary.averageScorePercent, null);
    assert.notEqual(report.summary.averageLessonCompletionPercent, null);

    // Private files exist on disk under storageDir/materials
    const matFiles = fs.readdirSync(path.join(storageDir, 'materials'));
    assert.ok(matFiles.length >= 4);
  });
});
