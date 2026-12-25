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

describe('Phase 7: Exams Management, Printing, Online Taking & Grading with Audit History', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-phase7-test-'));
  const dbPath = path.join(tmpDir, 'phase7.db');

  let db: DatabaseClient;
  let config: ReturnType<typeof loadConfig>;
  let server: http.Server;
  let baseUrl = '';

  let adminCookie = '';
  let adminCsrf = '';
  let teacherCookie = '';
  let teacherCsrf = '';
  let studentPrep2Cookie = '';
  let studentPrep2Csrf = '';
  let studentSec1Cookie = '';
  let studentSec1Csrf = '';

  let prep2CourseId = 0;
  let sec1CourseId = 0;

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

    const adminId = insertUser('admin_p7', 'admin.p7@example.com', 'admin', 'AdminPass!2026#');
    const teacherId = insertUser('teacher_p7', 'teacher.p7@example.com', 'teacher', 'TeacherPass!2026#');
    const sPrep2Id = insertUser('student_p7_p2', 'sp2.p7@example.com', 'student', 'StudentPass!2026#');
    const sSec1Id = insertUser('student_p7_s1', 'ss1.p7@example.com', 'student', 'StudentPass!2026#');

    db.setTeacherAssignedGrades(teacherId, ['prep_2'], adminId);

    db.sqlite
      .prepare(`
        INSERT INTO student_profiles (user_id, mobile_phone, academic_grade, approval_status)
        VALUES (?, '01011112222', 'prep_2', 'approved'),
               (?, '01033334444', 'sec_1', 'approved')
      `)
      .run(sPrep2Id, sSec1Id);

    const p2 = db.createProgram({
      titleAr: 'برنامج بايثون',
      titleEn: 'Python Program',
      description: null,
      academicGrade: 'prep_2',
      status: 'published',
      createdByUserId: adminId,
    });
    prep2CourseId = db.createCourse({
      programId: p2.id,
      titleAr: 'أساسيات بايثون',
      titleEn: 'Python Basics',
      description: null,
      academicGrade: 'prep_2',
      status: 'published',
      createdByUserId: adminId,
    }).id;

    const p1 = db.createProgram({
      titleAr: 'برنامج ثانوي',
      titleEn: 'Sec1 Program',
      description: null,
      academicGrade: 'sec_1',
      status: 'published',
      createdByUserId: adminId,
    });
    sec1CourseId = db.createCourse({
      programId: p1.id,
      titleAr: 'مقرر ثانوي',
      titleEn: 'Sec1 Course',
      description: null,
      academicGrade: 'sec_1',
      status: 'published',
      createdByUserId: adminId,
    }).id;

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

    ({ cookie: adminCookie, csrf: adminCsrf } = await login('admin_p7', 'AdminPass!2026#'));
    ({ cookie: teacherCookie, csrf: teacherCsrf } = await login('teacher_p7', 'TeacherPass!2026#'));
    ({ cookie: studentPrep2Cookie, csrf: studentPrep2Csrf } = await login('student_p7_p2', 'StudentPass!2026#'));
    ({ cookie: studentSec1Cookie, csrf: studentSec1Csrf } = await login('student_p7_s1', 'StudentPass!2026#'));
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('upgrades database schema to 8.0.0 with exam_questions, exam_answers, and grade_audit_history tables', () => {
    assert.equal(db.getHealth().schemaVersion, '8.0.0');
    const tables = db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => String((r as { name: string }).name));
    for (const expected of ['exam_questions', 'exam_answers', 'grade_audit_history']) {
      assert.ok(tables.includes(expected), `Expected table ${expected}`);
    }
  });

  it('runs complete exam lifecycle: CRUD, print RBAC, no answer leakage, online auto+manual grading, single-attempt & audit history', async () => {
    // 1. Teacher creates exam in assigned prep_2 course (cannot schedule before adding questions)
    const createExamRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        courseId: prep2CourseId,
        academicGrade: 'sec_3', // tampered grade must be ignored
        titleAr: 'اختبار بايثون النصفي',
        titleEn: 'Python Midterm Exam',
        durationMinutes: 30,
        maxScore: 50,
        passScore: 10,
        showAnswersAfterGrading: true,
        status: 'draft',
      }),
    });
    assert.equal(createExamRes.status, 201);
    const exam = ((await createExamRes.json()) as { exam: { id: number; academicGrade: string } }).exam;
    assert.equal(exam.academicGrade, 'prep_2', 'Exam must inherit parent course grade');

    // Teacher blocked from creating exam in unassigned sec_1 course
    const outOfScope = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        courseId: sec1CourseId,
        titleAr: 'خارج النطاق',
        titleEn: 'Out of scope',
        durationMinutes: 30,
        status: 'draft',
      }),
    });
    assert.equal(outOfScope.status, 403);

    // Cannot schedule exam with zero questions
    const emptySchedule = await fetch(`${baseUrl}/api/exams/${exam.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ status: 'scheduled' }),
    });
    assert.equal(emptySchedule.status, 400);
    assert.equal(((await emptySchedule.json()) as { error: string }).error, 'exam_requires_questions');

    // 2. Add 3 questions (MCQ 5pts, True/False 5pts, Essay 10pts => auto maxScore = 20)
    const addQ = async (payload: Record<string, unknown>) => {
      const r = await fetch(`${baseUrl}/api/exams/${exam.id}/questions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: teacherCookie,
          'X-CSRF-Token': teacherCsrf,
        },
        body: JSON.stringify(payload),
      });
      assert.equal(r.status, 201);
      return ((await r.json()) as { question: { id: number }; exam: { maxScore: number } });
    };

    const q1 = await addQ({
      questionType: 'mcq',
      promptAr: 'ما هي دالة الطباعة في بايثون؟',
      promptEn: 'Which function prints output in Python?',
      options: ['echo()', 'print()', 'console.log()'],
      correctOptionIndex: 1,
      points: 5,
    });
    const q2 = await addQ({
      questionType: 'true_false',
      promptAr: 'لغة بايثون مناسبة للمبتدئين.',
      promptEn: 'Python is beginner-friendly.',
      correctBoolean: true,
      points: 5,
    });
    const q3 = await addQ({
      questionType: 'essay',
      promptAr: 'اشرح فائدة الحلقات التكرارية.',
      promptEn: 'Explain why loops are useful.',
      correctAnswerText: 'They repeat actions efficiently.',
      points: 10,
    });
    assert.equal(q3.exam.maxScore, 20);

    // Reorder questions transactionally
    const reorderRes = await fetch(`${baseUrl}/api/exams/${exam.id}/questions/reorder`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ questionIds: [q2.question.id, q1.question.id, q3.question.id] }),
    });
    assert.equal(reorderRes.status, 200);

    // 3. Printable exam: blank omits answer keys, answer_key includes them, students blocked (403)
    const printBlank = await fetch(`${baseUrl}/api/exams/${exam.id}/print?mode=blank`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(printBlank.status, 200);
    const blankBody = (await printBlank.json()) as { questions: Array<Record<string, unknown>> };
    assert.equal(blankBody.questions[0].correctBoolean, undefined);
    assert.equal(blankBody.questions[1].correctOptionIndex, undefined);

    const printKey = await fetch(`${baseUrl}/api/exams/${exam.id}/print?mode=answer_key`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(printKey.status, 200);
    const keyBody = (await printKey.json()) as { questions: Array<Record<string, unknown>> };
    assert.equal(keyBody.questions[0].correctBoolean, true);
    assert.equal(keyBody.questions[1].correctOptionIndex, 1);

    const studentPrintDenied = await fetch(`${baseUrl}/api/exams/${exam.id}/print?mode=answer_key`, {
      headers: { Cookie: studentPrep2Cookie },
    });
    assert.equal(studentPrintDenied.status, 403);

    // 4. Open exam for students
    const openRes = await fetch(`${baseUrl}/api/exams/${exam.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({ status: 'scheduled' }),
    });
    assert.equal(openRes.status, 200);

    // Cross-grade student sec_1 cannot see or start prep_2 exam
    const sec1List = await fetch(`${baseUrl}/api/student/exams`, {
      headers: { Cookie: studentSec1Cookie },
    });
    assert.equal(sec1List.status, 200);
    assert.equal(((await sec1List.json()) as { items: unknown[] }).items.length, 0);

    const sec1StartDenied = await fetch(`${baseUrl}/api/student/exams/${exam.id}/start`, {
      method: 'POST',
      headers: { Cookie: studentSec1Cookie, 'X-CSRF-Token': studentSec1Csrf },
    });
    assert.equal(sec1StartDenied.status, 403);

    // 5. Prep_2 student starts exam -> NEVER receives answer keys
    const startRes = await fetch(`${baseUrl}/api/student/exams/${exam.id}/start`, {
      method: 'POST',
      headers: { Cookie: studentPrep2Cookie, 'X-CSRF-Token': studentPrep2Csrf },
    });
    assert.equal(startRes.status, 200);
    const startBody = (await startRes.json()) as {
      submission: { id: number };
      questions: Array<Record<string, unknown>>;
    };
    const subId = startBody.submission.id;
    for (const q of startBody.questions) {
      assert.equal(q.correctOptionIndex, undefined, 'Must never leak MCQ answer key');
      assert.equal(q.correctBoolean, undefined, 'Must never leak True/False answer key');
      assert.equal(q.correctAnswerText, undefined, 'Must never leak model essay answer');
    }

    // 6. Student submits (MCQ correct=5, T/F wrong=0, Essay text; client tries tampering score)
    const submitRes = await fetch(`${baseUrl}/api/student/exams/${exam.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: studentPrep2Cookie,
        'X-CSRF-Token': studentPrep2Csrf,
      },
      body: JSON.stringify({
        score: 9999, // ignored!
        answers: [
          { questionId: q1.question.id, selectedOptionIndex: 1 },
          { questionId: q2.question.id, selectedBoolean: false },
          { questionId: q3.question.id, answerText: 'Loops avoid repeating code manually.' },
        ],
      }),
    });
    assert.equal(submitRes.status, 200);
    const submitBody = (await submitRes.json()) as {
      submission: { status: string; score: number | null; resultsPublished: boolean };
    };
    assert.equal(submitBody.submission.status, 'submitted', 'Essay keeps submission pending grading');
    assert.equal(submitBody.submission.score, null, 'Unpublished score must stay hidden');
    assert.equal(submitBody.submission.resultsPublished, false);

    // Duplicate submission rejected (single attempt)
    const dupSubmit = await fetch(`${baseUrl}/api/student/exams/${exam.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: studentPrep2Cookie,
        'X-CSRF-Token': studentPrep2Csrf,
      },
      body: JSON.stringify({ answers: [] }),
    });
    assert.equal(dupSubmit.status, 409);

    // Student result before publishing hides score & answer key
    const hiddenResult = await fetch(`${baseUrl}/api/student/exams/${exam.id}/result`, {
      headers: { Cookie: studentPrep2Cookie },
    });
    assert.equal(hiddenResult.status, 200);
    const hiddenBody = (await hiddenResult.json()) as {
      submission: { score: number | null; resultsPublished: boolean };
      questions: Array<Record<string, unknown>>;
    };
    assert.equal(hiddenBody.submission.resultsPublished, false);
    assert.equal(hiddenBody.submission.score, null);
    assert.equal(hiddenBody.questions[0].correctBoolean, undefined);

    // 7. Teacher grades essay (8/10) keeping auto-graded MCQ(5) + T/F(0) => total = 13, publishes results
    const badScore = await fetch(`${baseUrl}/api/exams/${exam.id}/submissions/${subId}/grade`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        answerGrades: [{ questionId: q3.question.id, pointsAwarded: 99 }],
      }),
    });
    assert.equal(badScore.status, 400);

    const gradeRes = await fetch(`${baseUrl}/api/exams/${exam.id}/submissions/${subId}/grade`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        answerGrades: [{ questionId: q3.question.id, pointsAwarded: 8, teacherFeedback: 'Clear answer!' }],
        teacherFeedback: 'Great effort overall.',
        publishResults: true,
        reason: 'Initial essay grading',
      }),
    });
    assert.equal(gradeRes.status, 200);
    assert.equal(((await gradeRes.json()) as { submission: { score: number } }).submission.score, 13);

    // Admin updates grade to 14 -> audit history must have 2 entries
    const regradeRes = await fetch(`${baseUrl}/api/exams/${exam.id}/submissions/${subId}/grade`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({
        answerGrades: [{ questionId: q3.question.id, pointsAwarded: 9 }],
        publishResults: true,
        reason: 'Re-review bonus point',
      }),
    });
    assert.equal(regradeRes.status, 200);

    const detailRes = await fetch(`${baseUrl}/api/exams/${exam.id}/submissions/${subId}`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(detailRes.status, 200);
    const detail = (await detailRes.json()) as {
      submission: { score: number };
      auditHistory: Array<{ previousScore: number | null; newScore: number | null; reason: string | null }>;
    };
    assert.equal(detail.submission.score, 14);
    assert.equal(detail.auditHistory.length, 2);
    assert.equal(detail.auditHistory[0].previousScore, 13);
    assert.equal(detail.auditHistory[0].newScore, 14);

    // 8. Student now sees published score (14/20), feedback, and revealed answer keys
    const pubResult = await fetch(`${baseUrl}/api/student/exams/${exam.id}/result`, {
      headers: { Cookie: studentPrep2Cookie },
    });
    assert.equal(pubResult.status, 200);
    const pubBody = (await pubResult.json()) as {
      submission: { score: number; resultsPublished: boolean; teacherFeedback: string };
      questions: Array<Record<string, unknown>>;
    };
    assert.equal(pubBody.submission.resultsPublished, true);
    assert.equal(pubBody.submission.score, 14);
    assert.equal(pubBody.questions[0].correctBoolean, true);
    assert.equal(pubBody.questions[1].correctOptionIndex, 1);

    // Verify Admin can delete exam cleanly
    const delRes = await fetch(`${baseUrl}/api/exams/${exam.id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf },
    });
    assert.equal(delRes.status, 200);
    assert.equal(db.getExamById(exam.id), undefined);
  });

  it('auto-grades fully objective exams immediately and publishes when showAnswersAfterGrading is enabled', async () => {
    const createRes = await fetch(`${baseUrl}/api/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({
        courseId: prep2CourseId,
        titleAr: 'اختبار سريع',
        titleEn: 'Quick Quiz',
        durationMinutes: 15,
        maxScore: 10,
        passScore: 5,
        showAnswersAfterGrading: true,
        status: 'draft',
      }),
    });
    const examId = ((await createRes.json()) as { exam: { id: number } }).exam.id;

    const qRes = await fetch(`${baseUrl}/api/exams/${examId}/questions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({
        questionType: 'true_false',
        promptAr: '2 + 2 = 4',
        promptEn: '2 + 2 = 4',
        correctBoolean: true,
        points: 10,
      }),
    });
    const qId = ((await qRes.json()) as { question: { id: number } }).question.id;

    await fetch(`${baseUrl}/api/exams/${examId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminCsrf,
      },
      body: JSON.stringify({ status: 'scheduled' }),
    });

    await fetch(`${baseUrl}/api/student/exams/${examId}/start`, {
      method: 'POST',
      headers: { Cookie: studentPrep2Cookie, 'X-CSRF-Token': studentPrep2Csrf },
    });

    const subRes = await fetch(`${baseUrl}/api/student/exams/${examId}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: studentPrep2Cookie,
        'X-CSRF-Token': studentPrep2Csrf,
      },
      body: JSON.stringify({
        answers: [{ questionId: qId, selectedBoolean: true }],
      }),
    });
    assert.equal(subRes.status, 200);
    const body = (await subRes.json()) as {
      submission: { status: string; score: number; resultsPublished: boolean };
    };
    assert.equal(body.submission.status, 'graded');
    assert.equal(body.submission.score, 10);
    assert.equal(body.submission.resultsPublished, true);
  });
});
