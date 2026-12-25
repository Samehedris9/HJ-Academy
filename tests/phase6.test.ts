import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import nodemailer from 'nodemailer';
import { createExpressApp } from '../server/app.ts';
import { isPathInside, loadConfig } from '../server/config.ts';
import { DatabaseClient } from '../server/db.ts';
import { Mailer } from '../server/mailer.ts';
import { getMaterialsDir } from '../server/materialsRoutes.ts';
import { hashPassword } from '../server/security.ts';

function cookieFrom(res: Response, name: string): string {
  for (const h of res.headers.getSetCookie()) {
    const first = h.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  throw new Error(`Missing cookie ${name}`);
}

describe('Phase 6: Learning Materials, Videos & Presentations with Private Storage', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hj-phase6-test-'));
  const dbPath = path.join(tmpDir, 'phase6.db');
  const storageDir = path.join(tmpDir, 'private_uploads');

  let db: DatabaseClient;
  let config: ReturnType<typeof loadConfig>;
  let server: http.Server;
  let baseUrl = '';

  let adminCookie = '';
  let adminCsrf = '';
  let teacherCookie = '';
  let teacherCsrf = '';
  let studentPrep2Cookie = '';
  let studentSec1Cookie = '';

  let prep2ProgramId = 0;
  let prep2CourseId = 0;
  let prep2LessonId = 0;
  let sec1ProgramId = 0;
  let sec1CourseId = 0;
  let sec1LessonId = 0;

  // Minimal valid binary payloads matching server magic-byte validation
  const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'ascii');
  const validPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  ]);
  const validMp4 = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from('ftypmp42', 'ascii'),
    Buffer.from('0123456789abcdef0123456789abcdef', 'ascii'),
  ]);
  const validTxt = Buffer.from('HJ Academy Lesson 1 Study Notes\nVariables and Loops.', 'utf8');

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

    const adminId = insertUser('admin_p6', 'admin.p6@example.com', 'admin', 'AdminPass!2026#');
    const teacherId = insertUser('teacher_p6', 'teacher.p6@example.com', 'teacher', 'TeacherPass!2026#');
    const sPrep2Id = insertUser('student_p6_p2', 'sp2.p6@example.com', 'student', 'StudentPass!2026#');
    const sSec1Id = insertUser('student_p6_s1', 'ss1.p6@example.com', 'student', 'StudentPass!2026#');

    db.setTeacherAssignedGrades(teacherId, ['prep_2'], adminId);

    db.sqlite
      .prepare(`
        INSERT INTO student_profiles (user_id, mobile_phone, academic_grade, approval_status)
        VALUES (?, '01011112222', 'prep_2', 'approved'),
               (?, '01033334444', 'sec_1', 'approved')
      `)
      .run(sPrep2Id, sSec1Id);

    // Seed published hierarchies for prep_2 and sec_1
    const p2 = db.createProgram({
      titleAr: 'برنامج بايثون',
      titleEn: 'Python Program',
      description: null,
      academicGrade: 'prep_2',
      status: 'published',
      createdByUserId: adminId,
    });
    const c2 = db.createCourse({
      programId: p2.id,
      titleAr: 'المقرر الأول',
      titleEn: 'Course One',
      description: null,
      academicGrade: 'prep_2',
      status: 'published',
      createdByUserId: adminId,
    });
    const l2 = db.createLesson({
      courseId: c2.id,
      titleAr: 'الدرس الأول',
      titleEn: 'Lesson One',
      summary: null,
      durationMinutes: 30,
      status: 'published',
      createdByUserId: adminId,
    });
    prep2ProgramId = p2.id;
    prep2CourseId = c2.id;
    prep2LessonId = l2.id;

    const p1 = db.createProgram({
      titleAr: 'برنامج ثانوي',
      titleEn: 'Sec1 Program',
      description: null,
      academicGrade: 'sec_1',
      status: 'published',
      createdByUserId: adminId,
    });
    const c1 = db.createCourse({
      programId: p1.id,
      titleAr: 'مقرر ثانوي',
      titleEn: 'Sec1 Course',
      description: null,
      academicGrade: 'sec_1',
      status: 'published',
      createdByUserId: adminId,
    });
    const l1 = db.createLesson({
      courseId: c1.id,
      titleAr: 'درس ثانوي',
      titleEn: 'Sec1 Lesson',
      summary: null,
      durationMinutes: 45,
      status: 'published',
      createdByUserId: adminId,
    });
    sec1ProgramId = p1.id;
    sec1CourseId = c1.id;
    sec1LessonId = l1.id;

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

    ({ cookie: adminCookie, csrf: adminCsrf } = await login('admin_p6', 'AdminPass!2026#'));
    ({ cookie: teacherCookie, csrf: teacherCsrf } = await login('teacher_p6', 'TeacherPass!2026#'));
    ({ cookie: studentPrep2Cookie } = await login('student_p6_p2', 'StudentPass!2026#'));
    ({ cookie: studentSec1Cookie } = await login('student_p6_s1', 'StudentPass!2026#'));
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const uploadFile = async (params: {
    lessonId: number;
    cookie: string;
    csrf: string;
    filename: string;
    titleAr: string;
    titleEn: string;
    materialType: 'document' | 'video' | 'presentation';
    status: 'draft' | 'published';
    body: Buffer;
  }) => {
    return fetch(`${baseUrl}/api/curriculum/lessons/${params.lessonId}/materials/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        Cookie: params.cookie,
        'X-CSRF-Token': params.csrf,
        'X-File-Name': encodeURIComponent(params.filename),
        'X-Material-Title-Ar': encodeURIComponent(params.titleAr),
        'X-Material-Title-En': encodeURIComponent(params.titleEn),
        'X-Material-Type': encodeURIComponent(params.materialType),
        'X-Material-Status': encodeURIComponent(params.status),
      },
      body: new Uint8Array(params.body),
    });
  };

  it('upgrades database schema to 6.0.0 with lesson_materials table', () => {
    assert.equal(db.getHealth().schemaVersion, '8.0.0');
    const tables = db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => String((r as { name: string }).name));
    assert.ok(tables.includes('lesson_materials'));
  });

  it('uploads valid files into isolated private storage with UUID filenames and rejects unsafe/spoofed uploads and URLs', async () => {
    // 1. Valid PDF upload (published)
    const pdfRes = await uploadFile({
      lessonId: prep2LessonId,
      cookie: teacherCookie,
      csrf: teacherCsrf,
      filename: '../../مذكرة الدرس الأول.pdf',
      titleAr: 'مذكرة الدرس الأول',
      titleEn: 'Lesson 1 Notes PDF',
      materialType: 'document',
      status: 'published',
      body: validPdf,
    });
    assert.equal(pdfRes.status, 201);
    const pdfBody = (await pdfRes.json()) as {
      material: { id: number; originalFilename: string; previewSafe: boolean; downloadUrl: string };
    };
    assert.equal(pdfBody.material.previewSafe, true);
    assert.ok(!pdfBody.material.originalFilename.includes('..'));

    const storedRow = db.getMaterialById(pdfBody.material.id)!;
    assert.ok(storedRow.stored_filename);
    assert.match(storedRow.stored_filename, /^[0-9a-f-]{36}\.pdf$/i);

    const materialsDir = getMaterialsDir(config);
    const diskPath = path.resolve(materialsDir, storedRow.stored_filename);
    assert.ok(fs.existsSync(diskPath), 'Uploaded PDF must exist in private storage');
    assert.ok(isPathInside(diskPath, storageDir));
    assert.ok(!isPathInside(diskPath, path.resolve(process.cwd(), 'public')));
    assert.ok(!isPathInside(diskPath, path.resolve(process.cwd(), 'dist')));

    // 2. Valid PNG upload (draft)
    const pngRes = await uploadFile({
      lessonId: prep2LessonId,
      cookie: teacherCookie,
      csrf: teacherCsrf,
      filename: 'slides.png',
      titleAr: 'شريحة توضيحية',
      titleEn: 'Slide Preview',
      materialType: 'presentation',
      status: 'draft',
      body: validPng,
    });
    assert.equal(pngRes.status, 201);
    const pngId = ((await pngRes.json()) as { material: { id: number } }).material.id;

    // 3. Valid TXT upload (published)
    const txtRes = await uploadFile({
      lessonId: prep2LessonId,
      cookie: teacherCookie,
      csrf: teacherCsrf,
      filename: 'notes.txt',
      titleAr: 'ملخص نصي',
      titleEn: 'Plain Text Notes',
      materialType: 'document',
      status: 'published',
      body: validTxt,
    });
    assert.equal(txtRes.status, 201);
    const txtId = ((await txtRes.json()) as { material: { id: number } }).material.id;

    // 4. Valid MP4 upload (published) for HTTP Range test
    const mp4Res = await uploadFile({
      lessonId: prep2LessonId,
      cookie: teacherCookie,
      csrf: teacherCsrf,
      filename: 'lesson1.mp4',
      titleAr: 'فيديو الشرح',
      titleEn: 'Lesson Video',
      materialType: 'video',
      status: 'published',
      body: validMp4,
    });
    assert.equal(mp4Res.status, 201);
    const mp4Id = ((await mp4Res.json()) as { material: { id: number } }).material.id;

    // 5. Reject spoofed HTML disguised as .pdf
    const spoofPdf = await uploadFile({
      lessonId: prep2LessonId,
      cookie: teacherCookie,
      csrf: teacherCsrf,
      filename: 'evil.pdf',
      titleAr: 'ملف مزيف',
      titleEn: 'Fake PDF',
      materialType: 'document',
      status: 'draft',
      body: Buffer.from('<script>alert(1)</script>', 'utf8'),
    });
    assert.equal(spoofPdf.status, 400);
    assert.equal(((await spoofPdf.json()) as { error: string }).error, 'file_content_mismatch');

    // 6. Reject HTML disguised as .txt
    const spoofTxt = await uploadFile({
      lessonId: prep2LessonId,
      cookie: teacherCookie,
      csrf: teacherCsrf,
      filename: 'page.txt',
      titleAr: 'نص مزيف',
      titleEn: 'Fake TXT',
      materialType: 'document',
      status: 'draft',
      body: Buffer.from('<!doctype html><html><body>xss</body></html>', 'utf8'),
    });
    assert.equal(spoofTxt.status, 400);
    assert.equal(((await spoofTxt.json()) as { error: string }).error, 'file_content_mismatch');

    // 7. Reject unsupported file extensions (.html, .exe)
    for (const badName of ['index.html', 'payload.exe']) {
      const badRes = await uploadFile({
        lessonId: prep2LessonId,
        cookie: teacherCookie,
        csrf: teacherCsrf,
        filename: badName,
        titleAr: 'غير مدعوم',
        titleEn: 'Unsupported',
        materialType: 'document',
        status: 'draft',
        body: Buffer.from('test content', 'utf8'),
      });
      assert.equal(badRes.status, 400);
      assert.equal(((await badRes.json()) as { error: string }).error, 'unsupported_file_type');
    }

    // 8. Reject unsafe external link (javascript:) and allow safe https:
    const badLink = await fetch(`${baseUrl}/api/curriculum/lessons/${prep2LessonId}/materials/link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        titleAr: 'رابط خطير',
        titleEn: 'Bad Link',
        materialType: 'link',
        externalUrl: 'javascript:alert(1)',
        status: 'published',
      }),
    });
    assert.equal(badLink.status, 400);
    assert.equal(((await badLink.json()) as { error: string }).error, 'invalid_external_url');

    const goodLink = await fetch(`${baseUrl}/api/curriculum/lessons/${prep2LessonId}/materials/link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: teacherCookie,
        'X-CSRF-Token': teacherCsrf,
      },
      body: JSON.stringify({
        titleAr: 'عرض تقديمي خارجي',
        titleEn: 'External Slides',
        materialType: 'presentation',
        externalUrl: 'https://example.com/slides/lesson-1',
        status: 'published',
      }),
    });
    assert.equal(goodLink.status, 201);

    // 9. Verify download headers & HTTP Range 206 for MP4
    const dlPdf = await fetch(`${baseUrl}/api/curriculum/materials/${pdfBody.material.id}/download`, {
      headers: { Cookie: studentPrep2Cookie },
    });
    assert.equal(dlPdf.status, 200);
    assert.equal(dlPdf.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(dlPdf.headers.get('cache-control'), 'private, no-store');
    assert.match(String(dlPdf.headers.get('content-disposition')), /^attachment;/);
    const dlBytes = Buffer.from(await dlPdf.arrayBuffer());
    assert.deepEqual(dlBytes, validPdf);

    // Inline preview allowed ONLY on previewSafe types with ?preview=1
    const previewPdf = await fetch(`${baseUrl}/api/curriculum/materials/${pdfBody.material.id}/download?preview=1`, {
      headers: { Cookie: studentPrep2Cookie },
    });
    assert.equal(previewPdf.status, 200);
    assert.match(String(previewPdf.headers.get('content-disposition')), /^inline;/);

    const previewTxt = await fetch(`${baseUrl}/api/curriculum/materials/${txtId}/download?preview=1`, {
      headers: { Cookie: studentPrep2Cookie },
    });
    assert.equal(previewTxt.status, 200);
    assert.match(String(previewTxt.headers.get('content-disposition')), /^attachment;/);

    // HTTP Range 206 for video seeking
    const rangeRes = await fetch(`${baseUrl}/api/curriculum/materials/${mp4Id}/download?preview=1`, {
      headers: { Cookie: studentPrep2Cookie, Range: 'bytes=0-11' },
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-range'), `bytes 0-11/${validMp4.length}`);
    assert.deepEqual(Buffer.from(await rangeRes.arrayBuffer()), validMp4.subarray(0, 12));

    // 10. RBAC & Grade scoping enforcement
    const unauth = await fetch(`${baseUrl}/api/curriculum/lessons/${prep2LessonId}/materials`);
    assert.equal(unauth.status, 401);

    // Student prep_2 sees ONLY published materials (not draft PNG)
    const studentList = await fetch(`${baseUrl}/api/curriculum/lessons/${prep2LessonId}/materials`, {
      headers: { Cookie: studentPrep2Cookie },
    });
    assert.equal(studentList.status, 200);
    const studentIds = ((await studentList.json()) as { items: Array<{ id: number }> }).items.map((i) => i.id);
    assert.ok(studentIds.includes(pdfBody.material.id));
    assert.ok(!studentIds.includes(pngId), 'Draft materials must stay hidden from students');

    // Student prep_2 cannot download draft material
    const draftDl = await fetch(`${baseUrl}/api/curriculum/materials/${pngId}/download`, {
      headers: { Cookie: studentPrep2Cookie },
    });
    assert.equal(draftDl.status, 403);

    // Cross-grade student sec_1 cannot list or download prep_2 materials
    const crossList = await fetch(`${baseUrl}/api/curriculum/lessons/${prep2LessonId}/materials`, {
      headers: { Cookie: studentSec1Cookie },
    });
    assert.equal(crossList.status, 403);
    const crossDl = await fetch(`${baseUrl}/api/curriculum/materials/${pdfBody.material.id}/download`, {
      headers: { Cookie: studentSec1Cookie },
    });
    assert.equal(crossDl.status, 403);

    // Student cannot upload or delete
    const studentUpload = await uploadFile({
      lessonId: prep2LessonId,
      cookie: studentPrep2Cookie,
      csrf: teacherCsrf,
      filename: 'hack.txt',
      titleAr: 'غير مسموح',
      titleEn: 'Forbidden',
      materialType: 'document',
      status: 'draft',
      body: validTxt,
    });
    assert.equal(studentUpload.status, 403);

    // Teacher assigned to prep_2 cannot access or upload to sec_1 lesson
    const teacherCrossList = await fetch(`${baseUrl}/api/curriculum/lessons/${sec1LessonId}/materials`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(teacherCrossList.status, 403);
    const teacherCrossUpload = await uploadFile({
      lessonId: sec1LessonId,
      cookie: teacherCookie,
      csrf: teacherCsrf,
      filename: 'sec1.pdf',
      titleAr: 'خارج النطاق',
      titleEn: 'Out of scope',
      materialType: 'document',
      status: 'draft',
      body: validPdf,
    });
    assert.equal(teacherCrossUpload.status, 403);

    // 11. Deleting a material unlinks its private file from disk
    const pngStoredName = db.getMaterialById(pngId)!.stored_filename!;
    const pngDiskPath = path.resolve(materialsDir, pngStoredName);
    assert.ok(fs.existsSync(pngDiskPath));

    const delMat = await fetch(`${baseUrl}/api/curriculum/materials/${pngId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherCookie, 'X-CSRF-Token': teacherCsrf },
    });
    assert.equal(delMat.status, 200);
    assert.ok(!fs.existsSync(pngDiskPath), 'Deleting material must unlink private file on disk');

    // 12. Deleting parent program/course/lesson cleans up all backing private files
    const sec1Upload = await uploadFile({
      lessonId: sec1LessonId,
      cookie: adminCookie,
      csrf: adminCsrf,
      filename: 'sec1-notes.pdf',
      titleAr: 'مذكرة ثانوي',
      titleEn: 'Sec1 Notes',
      materialType: 'document',
      status: 'published',
      body: validPdf,
    });
    assert.equal(sec1Upload.status, 201);
    const sec1MatId = ((await sec1Upload.json()) as { material: { id: number } }).material.id;
    const sec1DiskPath = path.resolve(materialsDir, db.getMaterialById(sec1MatId)!.stored_filename!);
    assert.ok(fs.existsSync(sec1DiskPath));

    const delProg = await fetch(`${baseUrl}/api/curriculum/programs/${sec1ProgramId}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf },
    });
    assert.equal(delProg.status, 200);
    assert.ok(!fs.existsSync(sec1DiskPath), 'Cascade deleting program must unlink backing private files');
    assert.equal(db.getCourseById(sec1CourseId), undefined);

    // Deleting prep_2 course cleans up its lesson materials on disk
    const mp4DiskPath = path.resolve(materialsDir, db.getMaterialById(mp4Id)!.stored_filename!);
    assert.ok(fs.existsSync(diskPath));
    assert.ok(fs.existsSync(mp4DiskPath));

    const delCourse = await fetch(`${baseUrl}/api/curriculum/courses/${prep2CourseId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherCookie, 'X-CSRF-Token': teacherCsrf },
    });
    assert.equal(delCourse.status, 200);
    assert.ok(!fs.existsSync(diskPath), 'Cascade deleting course must unlink PDF');
    assert.ok(!fs.existsSync(mp4DiskPath), 'Cascade deleting course must unlink MP4');
    assert.ok(db.getProgramById(prep2ProgramId));
  });
});
