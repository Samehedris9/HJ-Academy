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

describe('Phase 5: Educational Programs, Courses & Lessons Management', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-phase5-test-'));
  const dbPath = path.join(tmpDir, 'phase5.db');

  let db: DatabaseClient;
  let config: ReturnType<typeof loadConfig>;
  let server: http.Server;
  let baseUrl = '';

  let adminCookie = '';
  let adminCsrf = '';
  let teacherCookie = '';
  let teacherCsrf = '';
  let unassignedTeacherCookie = '';
  let unassignedTeacherCsrf = '';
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

    const adminId = insertUser('admin_p5', 'admin.p5@example.com', 'admin', 'AdminPass!2026#');
    const teacherId = insertUser('teacher_p5', 'teacher.p5@example.com', 'teacher', 'TeacherPass!2026#');
    insertUser('teacher_empty', 'empty.p5@example.com', 'teacher', 'TeacherPass!2026#');
    insertUser('student_p5', 'student.p5@example.com', 'student', 'StudentPass!2026#');

    db.setTeacherAssignedGrades(teacherId, ['prep_2'], adminId);

    const app = createExpressApp({ db, config, mailer, serveFrontend: false });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const login = async (username: string, password: string) => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      assert.equal(res.status, 200);
      return {
        cookie: cookieFrom(res, config.sessionCookieName),
        csrf: ((await res.json()) as { csrfToken: string }).csrfToken,
      };
    };

    ({ cookie: adminCookie, csrf: adminCsrf } = await login('admin_p5', 'AdminPass!2026#'));
    ({ cookie: teacherCookie, csrf: teacherCsrf } = await login('teacher_p5', 'TeacherPass!2026#'));
    ({ cookie: unassignedTeacherCookie, csrf: unassignedTeacherCsrf } = await login('teacher_empty', 'TeacherPass!2026#'));
    ({ cookie: studentCookie } = await login('student_p5', 'StudentPass!2026#'));
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('upgrades schema to 5.0.0 with lessons summary & duration_minutes columns', () => {
    assert.equal(db.getHealth().schemaVersion, '8.0.0');
    const cols = db.sqlite
      .prepare("PRAGMA table_info('lessons')")
      .all()
      .map((c) => (c as { name: string }).name);
    assert.ok(cols.includes('summary'));
    assert.ok(cols.includes('duration_minutes'));
  });

  it('enforces auth, RBAC, and grade scoping on curriculum endpoints', async () => {
    const unauth = await fetch(`${baseUrl}/api/curriculum/programs`);
    assert.equal(unauth.status, 401);

    const studentDenied = await fetch(`${baseUrl}/api/curriculum/programs`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentDenied.status, 403);

    // Teacher with zero assigned grades sees empty list and cannot create
    const emptyRead = await fetch(`${baseUrl}/api/curriculum/programs`, {
      headers: { Cookie: unassignedTeacherCookie },
    });
    assert.equal(emptyRead.status, 200);
    assert.deepEqual(((await emptyRead.json()) as { items: unknown[] }).items, []);

    const emptyWrite = await fetch(`${baseUrl}/api/curriculum/programs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: unassignedTeacherCookie,
        'X-CSRF-Token': unassignedTeacherCsrf,
      },
      body: JSON.stringify({
        titleAr: 'برنامج',
        titleEn: 'Program',
        academicGrade: 'prep_2',
        status: 'draft',
      }),
    });
    assert.equal(emptyWrite.status, 403);
    assert.equal(((await emptyWrite.json()) as { error: string }).error, 'no_assigned_grades');

    // Assigned teacher cannot create program in unassigned grade sec_1
    const outOfScopeCreate = await fetch(`${baseUrl}/api/curriculum/programs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        titleAr: 'برنامج ثانوي',
        titleEn: 'Sec1 Program',
        academicGrade: 'sec_1',
        status: 'draft',
      }),
    });
    assert.equal(outOfScopeCreate.status, 403);
    assert.equal(((await outOfScopeCreate.json()) as { error: string }).error, 'grade_out_of_scope');
  });

  it('runs complete CRUD, grade inheritance, lesson reordering, teacher scoping, and cascade delete', async () => {
    // Admin creates a sec_1 program (must stay hidden from prep_2 teacher)
    const sec1ProgRes = await fetch(`${baseUrl}/api/curriculum/programs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({
        titleAr: 'ذكاء اصطناعي ثانوي',
        titleEn: 'Secondary AI',
        academicGrade: 'sec_1',
        status: 'published',
      }),
    });
    assert.equal(sec1ProgRes.status, 201);
    const sec1ProgId = ((await sec1ProgRes.json()) as { program: { id: number } }).program.id;

    // Prep_2 teacher creates program -> course -> 3 lessons
    const pRes = await fetch(`${baseUrl}/api/curriculum/programs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        titleAr: 'مغامرات البرمجة ببايثون',
        titleEn: 'Python Coding Adventures',
        description: 'Learn Python step by step.',
        academicGrade: 'prep_2',
        status: 'draft',
      }),
    });
    assert.equal(pRes.status, 201);
    const pId = ((await pRes.json()) as { program: { id: number } }).program.id;

    // Verify teacher sees only prep_2 program, not sec_1
    const tList = await fetch(`${baseUrl}/api/curriculum/programs`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(tList.status, 200);
    assert.deepEqual(
      ((await tList.json()) as { items: Array<{ id: number }> }).items.map((i) => i.id),
      [pId],
    );

    // Teacher blocked from editing/deleting sec_1 program (IDOR check)
    const idorPatch = await fetch(`${baseUrl}/api/curriculum/programs/${sec1ProgId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ status: 'archived' }),
    });
    assert.equal(idorPatch.status, 403);

    // Create course under prep_2 program (ignores tampered academicGrade)
    const cRes = await fetch(`${baseUrl}/api/curriculum/courses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        programId: pId,
        titleAr: 'المستوى الأول',
        titleEn: 'Level 1',
        academicGrade: 'sec_3',
        status: 'published',
      }),
    });
    assert.equal(cRes.status, 201);
    const createdCourse = ((await cRes.json()) as { course: { id: number; academicGrade: string } }).course;
    assert.equal(createdCourse.academicGrade, 'prep_2', 'Course must inherit parent program grade');

    // Create 3 lessons
    const makeLesson = async (titleAr: string, titleEn: string, durationMinutes: number) => {
      const res = await fetch(`${baseUrl}/api/curriculum/lessons`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: teacherCookie,
          'X-CSRF-Token': teacherCsrf,
        },
        body: JSON.stringify({
          courseId: createdCourse.id,
          titleAr,
          titleEn,
          summary: `Summary for ${titleEn}`,
          durationMinutes,
          status: 'draft',
        }),
      });
      assert.equal(res.status, 201);
      return ((await res.json()) as { lesson: { id: number; lessonOrder: number } }).lesson;
    };

    const l1 = await makeLesson('الدرس الأول', 'Intro', 20);
    const l2 = await makeLesson('الدرس الثاني', 'Variables', 35);
    const l3 = await makeLesson('الدرس الثالث', 'Loops', 45);
    assert.deepEqual([l1.lessonOrder, l2.lessonOrder, l3.lessonOrder], [1, 2, 3]);

    // Reject invalid duration
    const badDur = await fetch(`${baseUrl}/api/curriculum/lessons`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        courseId: createdCourse.id,
        titleAr: 'درس خاطئ',
        titleEn: 'Bad Lesson',
        durationMinutes: 999,
      }),
    });
    assert.equal(badDur.status, 400);

    // Reject partial reorder mismatch
    const badReorder = await fetch(`${baseUrl}/api/curriculum/courses/${createdCourse.id}/lessons/reorder`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ lessonIds: [l3.id, l1.id] }),
    });
    assert.equal(badReorder.status, 400);

    // Valid reorder: [l3, l1, l2]
    const reorderRes = await fetch(`${baseUrl}/api/curriculum/courses/${createdCourse.id}/lessons/reorder`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ lessonIds: [l3.id, l1.id, l2.id] }),
    });
    assert.equal(reorderRes.status, 200);
    const reordered = ((await reorderRes.json()) as { items: Array<{ id: number; lessonOrder: number }> }).items;
    assert.deepEqual(reordered.map((r) => [r.id, r.lessonOrder]), [
      [l3.id, 1],
      [l1.id, 2],
      [l2.id, 3],
    ]);

    // Publish program & verify Teacher Dashboard counts reflect live curriculum
    const pubRes = await fetch(`${baseUrl}/api/curriculum/programs/${pId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ status: 'published' }),
    });
    assert.equal(pubRes.status, 200);

    const dash = await fetch(`${baseUrl}/api/teacher/dashboard`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(dash.status, 200);
    const counts = ((await dash.json()) as { counts: Record<string, number> }).counts;
    assert.equal(counts.programs, 1);
    assert.equal(counts.courses, 1);
    assert.equal(counts.lessons, 3);

    // Delete program cascades courses & lessons
    const delRes = await fetch(`${baseUrl}/api/curriculum/programs/${pId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherCookie, 'X-CSRF-Token': teacherCsrf },
    });
    assert.equal(delRes.status, 200);
    assert.equal(db.getCourseById(createdCourse.id), undefined);
    assert.equal(db.listLessonsByCourse(createdCourse.id).length, 0);
  });
});
