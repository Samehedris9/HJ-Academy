import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from './config.ts';
import {
  ACADEMIC_GRADES,
  type AcademicGrade,
  type ContentStatus,
  type CourseRow,
  type DatabaseClient,
  type LessonRow,
  type LessonStatus,
  type ProgramRow,
} from './db.ts';
import {
  getClientIp,
  parseCookies,
  safeEqualHex,
  sha256Hex,
  verifySameOrigin,
} from './security.ts';
import { cleanupStoredMaterialFiles } from './materialsRoutes.ts';

function isAcademicGrade(value: string): value is AcademicGrade {
  return (ACADEMIC_GRADES as readonly string[]).includes(value);
}

function isContentStatus(value: string): value is ContentStatus {
  return value === 'draft' || value === 'published' || value === 'archived';
}

function isLessonStatus(value: string): value is LessonStatus {
  return value === 'draft' || value === 'published';
}

function parsePositiveInt(value: unknown): number | null {
  const num = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function normalizeOptionalText(value: unknown, maxLen: number): string | null | 'too_long' {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLen) return 'too_long';
  return trimmed;
}

function serializeProgram(row: ProgramRow) {
  return {
    id: row.id,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    description: row.description,
    academicGrade: row.academic_grade,
    status: row.status,
    createdByUsername: row.created_by_username,
    coursesCount: row.courses_count,
    lessonsCount: row.lessons_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function serializeCourse(row: CourseRow) {
  return {
    id: row.id,
    programId: row.program_id,
    programTitleAr: row.program_title_ar,
    programTitleEn: row.program_title_en,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    description: row.description,
    academicGrade: row.academic_grade,
    status: row.status,
    lessonsCount: row.lessons_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function serializeLesson(row: LessonRow) {
  return {
    id: row.id,
    courseId: row.course_id,
    academicGrade: row.academic_grade,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    summary: row.summary,
    lessonOrder: row.lesson_order,
    durationMinutes: row.duration_minutes,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createCurriculumRouter(deps: {
  db: DatabaseClient;
  config: AppConfig;
}): express.Router {
  const { db, config } = deps;
  const router = express.Router();

  const enforceOrigin = (req: Request, res: Response, next: NextFunction) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !verifySameOrigin(req)) {
      res.status(403).json({ error: 'invalid_origin' });
      return;
    }
    next();
  };

  const attachSession = (req: Request, _res: Response, next: NextFunction) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[config.sessionCookieName];
    if (rawToken) {
      const found = db.getActiveSessionByTokenHash(sha256Hex(rawToken));
      if (found) {
        req.auth = { ...found, rawToken };
      }
    }
    next();
  };

  const requireReadyAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'unauthenticated' });
      return;
    }
    if (req.auth.user.must_verify_email === 1 || req.auth.user.must_change_password === 1) {
      res.status(403).json({ error: 'setup_incomplete' });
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
    if (!safeEqualHex(sha256Hex(headerToken), req.auth.session.csrf_token_hash)) {
      res.status(403).json({ error: 'csrf_token_invalid' });
      return;
    }
    next();
  };

  // Resolve allowed academic grades (null = Admin all grades, array = Teacher assigned grades)
  const resolveEditorScope = (
    req: Request,
    res: Response,
    options?: { requireNonEmptyForWrite?: boolean },
  ): { role: 'admin' | 'teacher'; allowedGrades: AcademicGrade[] | null } | null => {
    const user = req.auth!.user;
    if (user.role === 'admin') {
      return { role: 'admin', allowedGrades: null };
    }
    if (user.role === 'teacher') {
      const assigned = db.getTeacherAssignedGrades(user.id);
      if (options?.requireNonEmptyForWrite && assigned.length === 0) {
        res.status(403).json({ error: 'no_assigned_grades' });
        return null;
      }
      return { role: 'teacher', allowedGrades: assigned };
    }
    res.status(403).json({ error: 'forbidden' });
    return null;
  };

  router.use(enforceOrigin);
  router.use(attachSession);

  // ==================== PROGRAMS ====================

  router.get('/curriculum/programs', requireReadyAuth, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res);
    if (!scope) return;

    const rawGrade = String(req.query.grade ?? '').trim();
    const rawStatus = String(req.query.status ?? '').trim();
    const search = String(req.query.search ?? '').trim();

    let gradeFilter: AcademicGrade | undefined;
    if (rawGrade) {
      if (!isAcademicGrade(rawGrade)) {
        res.status(400).json({ error: 'invalid_academic_grade' });
        return;
      }
      if (scope.allowedGrades && !scope.allowedGrades.includes(rawGrade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      gradeFilter = rawGrade;
    }

    let statusFilter: ContentStatus | undefined;
    if (rawStatus) {
      if (!isContentStatus(rawStatus)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }
      statusFilter = rawStatus;
    }

    const items = db.listPrograms({
      grade: gradeFilter,
      status: statusFilter,
      allowedGrades: scope.allowedGrades ?? undefined,
      search,
    });

    res.json({
      items: items.map(serializeProgram),
      allowedGrades: scope.allowedGrades,
    });
  });

  router.post('/curriculum/programs', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const titleAr = String(req.body?.titleAr ?? '').trim();
    const titleEn = String(req.body?.titleEn ?? '').trim();
    const academicGrade = String(req.body?.academicGrade ?? '').trim();
    const rawStatus = String(req.body?.status ?? 'draft').trim();
    const description = normalizeOptionalText(req.body?.description, 1000);

    if (titleAr.length < 2 || titleAr.length > 150 || titleEn.length < 2 || titleEn.length > 150) {
      res.status(400).json({ error: 'invalid_title' });
      return;
    }
    if (description === 'too_long') {
      res.status(400).json({ error: 'invalid_description' });
      return;
    }
    if (!isAcademicGrade(academicGrade)) {
      res.status(400).json({ error: 'invalid_academic_grade' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(academicGrade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }
    if (!isContentStatus(rawStatus)) {
      res.status(400).json({ error: 'invalid_status' });
      return;
    }

    const created = db.createProgram({
      titleAr,
      titleEn,
      description,
      academicGrade,
      status: rawStatus,
      createdByUserId: req.auth!.user.id,
    });

    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.program.created',
      entityType: 'program',
      entityId: created.id,
      metadata: { academicGrade, status: rawStatus, titleEn },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ ok: true, program: serializeProgram(created) });
  });

  router.patch('/curriculum/programs/:programId', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const programId = parsePositiveInt(req.params.programId);
    if (!programId) {
      res.status(400).json({ error: 'invalid_program_id' });
      return;
    }
    const existing = db.getProgramById(programId);
    if (!existing) {
      res.status(404).json({ error: 'program_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const updates: {
      titleAr?: string;
      titleEn?: string;
      description?: string | null;
      academicGrade?: AcademicGrade;
      status?: ContentStatus;
    } = {};

    if (req.body?.titleAr !== undefined) {
      const v = String(req.body.titleAr ?? '').trim();
      if (v.length < 2 || v.length > 150) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      updates.titleAr = v;
    }
    if (req.body?.titleEn !== undefined) {
      const v = String(req.body.titleEn ?? '').trim();
      if (v.length < 2 || v.length > 150) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      updates.titleEn = v;
    }
    if (req.body?.description !== undefined) {
      const v = normalizeOptionalText(req.body.description, 1000);
      if (v === 'too_long') {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      updates.description = v;
    }
    if (req.body?.academicGrade !== undefined) {
      const g = String(req.body.academicGrade ?? '').trim();
      if (!isAcademicGrade(g)) {
        res.status(400).json({ error: 'invalid_academic_grade' });
        return;
      }
      if (scope.allowedGrades && !scope.allowedGrades.includes(g)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      updates.academicGrade = g;
    }
    if (req.body?.status !== undefined) {
      const s = String(req.body.status ?? '').trim();
      if (!isContentStatus(s)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }
      updates.status = s;
    }

    const updated = db.updateProgram(programId, updates)!;
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.program.updated',
      entityType: 'program',
      entityId: programId,
      metadata: { fields: Object.keys(updates) },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, program: serializeProgram(updated) });
  });

  router.delete('/curriculum/programs/:programId', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const programId = parsePositiveInt(req.params.programId);
    if (!programId) {
      res.status(400).json({ error: 'invalid_program_id' });
      return;
    }
    const existing = db.getProgramById(programId);
    if (!existing) {
      res.status(404).json({ error: 'program_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const filesToCleanup = db.listStoredMaterialFilesForScope({ programId });
    db.deleteProgram(programId);
    cleanupStoredMaterialFiles(config, filesToCleanup);
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.program.deleted',
      entityType: 'program',
      entityId: programId,
      metadata: { academicGrade: existing.academic_grade, titleEn: existing.title_en },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // ==================== COURSES ====================

  router.get('/curriculum/programs/:programId/courses', requireReadyAuth, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res);
    if (!scope) return;

    const programId = parsePositiveInt(req.params.programId);
    if (!programId) {
      res.status(400).json({ error: 'invalid_program_id' });
      return;
    }
    const program = db.getProgramById(programId);
    if (!program) {
      res.status(404).json({ error: 'program_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(program.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    res.json({
      program: serializeProgram(program),
      items: db.listCoursesByProgram(programId).map(serializeCourse),
    });
  });

  router.post('/curriculum/courses', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const programId = parsePositiveInt(req.body?.programId);
    if (!programId) {
      res.status(400).json({ error: 'invalid_program_id' });
      return;
    }
    const program = db.getProgramById(programId);
    if (!program) {
      res.status(404).json({ error: 'program_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(program.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const titleAr = String(req.body?.titleAr ?? '').trim();
    const titleEn = String(req.body?.titleEn ?? '').trim();
    const rawStatus = String(req.body?.status ?? 'draft').trim();
    const description = normalizeOptionalText(req.body?.description, 1000);

    if (titleAr.length < 2 || titleAr.length > 150 || titleEn.length < 2 || titleEn.length > 150) {
      res.status(400).json({ error: 'invalid_title' });
      return;
    }
    if (description === 'too_long') {
      res.status(400).json({ error: 'invalid_description' });
      return;
    }
    if (!isContentStatus(rawStatus)) {
      res.status(400).json({ error: 'invalid_status' });
      return;
    }

    // Course inherits academic_grade from its parent program to prevent mismatch tampering
    const created = db.createCourse({
      programId,
      titleAr,
      titleEn,
      description,
      academicGrade: program.academic_grade,
      status: rawStatus,
      createdByUserId: req.auth!.user.id,
    });

    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.course.created',
      entityType: 'course',
      entityId: created.id,
      metadata: { programId, academicGrade: program.academic_grade, status: rawStatus, titleEn },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ ok: true, course: serializeCourse(created) });
  });

  router.patch('/curriculum/courses/:courseId', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const courseId = parsePositiveInt(req.params.courseId);
    if (!courseId) {
      res.status(400).json({ error: 'invalid_course_id' });
      return;
    }
    const existing = db.getCourseById(courseId);
    if (!existing) {
      res.status(404).json({ error: 'course_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const updates: {
      titleAr?: string;
      titleEn?: string;
      description?: string | null;
      status?: ContentStatus;
    } = {};

    if (req.body?.titleAr !== undefined) {
      const v = String(req.body.titleAr ?? '').trim();
      if (v.length < 2 || v.length > 150) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      updates.titleAr = v;
    }
    if (req.body?.titleEn !== undefined) {
      const v = String(req.body.titleEn ?? '').trim();
      if (v.length < 2 || v.length > 150) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      updates.titleEn = v;
    }
    if (req.body?.description !== undefined) {
      const v = normalizeOptionalText(req.body.description, 1000);
      if (v === 'too_long') {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      updates.description = v;
    }
    if (req.body?.status !== undefined) {
      const s = String(req.body.status ?? '').trim();
      if (!isContentStatus(s)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }
      updates.status = s;
    }

    const updated = db.updateCourse(courseId, updates)!;
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.course.updated',
      entityType: 'course',
      entityId: courseId,
      metadata: { fields: Object.keys(updates) },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, course: serializeCourse(updated) });
  });

  router.delete('/curriculum/courses/:courseId', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const courseId = parsePositiveInt(req.params.courseId);
    if (!courseId) {
      res.status(400).json({ error: 'invalid_course_id' });
      return;
    }
    const existing = db.getCourseById(courseId);
    if (!existing) {
      res.status(404).json({ error: 'course_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const filesToCleanup = db.listStoredMaterialFilesForScope({ courseId });
    db.deleteCourse(courseId);
    cleanupStoredMaterialFiles(config, filesToCleanup);
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.course.deleted',
      entityType: 'course',
      entityId: courseId,
      metadata: { academicGrade: existing.academic_grade, titleEn: existing.title_en },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // ==================== LESSONS ====================

  router.get('/curriculum/courses/:courseId/lessons', requireReadyAuth, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res);
    if (!scope) return;

    const courseId = parsePositiveInt(req.params.courseId);
    if (!courseId) {
      res.status(400).json({ error: 'invalid_course_id' });
      return;
    }
    const course = db.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ error: 'course_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(course.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    res.json({
      course: serializeCourse(course),
      items: db.listLessonsByCourse(courseId).map(serializeLesson),
    });
  });

  router.post('/curriculum/lessons', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const courseId = parsePositiveInt(req.body?.courseId);
    if (!courseId) {
      res.status(400).json({ error: 'invalid_course_id' });
      return;
    }
    const course = db.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ error: 'course_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(course.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const titleAr = String(req.body?.titleAr ?? '').trim();
    const titleEn = String(req.body?.titleEn ?? '').trim();
    const summary = normalizeOptionalText(req.body?.summary, 1500);
    const rawStatus = String(req.body?.status ?? 'draft').trim();
    const durationMinutes =
      req.body?.durationMinutes === undefined ? 30 : parsePositiveInt(req.body.durationMinutes);
    const lessonOrder =
      req.body?.lessonOrder === undefined ? undefined : parsePositiveInt(req.body.lessonOrder);

    if (titleAr.length < 2 || titleAr.length > 150 || titleEn.length < 2 || titleEn.length > 150) {
      res.status(400).json({ error: 'invalid_title' });
      return;
    }
    if (summary === 'too_long') {
      res.status(400).json({ error: 'invalid_description' });
      return;
    }
    if (!durationMinutes || durationMinutes > 600) {
      res.status(400).json({ error: 'invalid_duration' });
      return;
    }
    if (req.body?.lessonOrder !== undefined && (!lessonOrder || lessonOrder > 1000)) {
      res.status(400).json({ error: 'invalid_lesson_order' });
      return;
    }
    if (!isLessonStatus(rawStatus)) {
      res.status(400).json({ error: 'invalid_status' });
      return;
    }

    const created = db.createLesson({
      courseId,
      titleAr,
      titleEn,
      summary,
      lessonOrder: lessonOrder ?? undefined,
      durationMinutes,
      status: rawStatus,
      createdByUserId: req.auth!.user.id,
    });

    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.lesson.created',
      entityType: 'lesson',
      entityId: created.id,
      metadata: { courseId, status: rawStatus, titleEn },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ ok: true, lesson: serializeLesson(created) });
  });

  router.patch('/curriculum/lessons/:lessonId', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const lessonId = parsePositiveInt(req.params.lessonId);
    if (!lessonId) {
      res.status(400).json({ error: 'invalid_lesson_id' });
      return;
    }
    const existing = db.getLessonById(lessonId);
    if (!existing) {
      res.status(404).json({ error: 'lesson_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const updates: {
      titleAr?: string;
      titleEn?: string;
      summary?: string | null;
      lessonOrder?: number;
      durationMinutes?: number;
      status?: LessonStatus;
    } = {};

    if (req.body?.titleAr !== undefined) {
      const v = String(req.body.titleAr ?? '').trim();
      if (v.length < 2 || v.length > 150) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      updates.titleAr = v;
    }
    if (req.body?.titleEn !== undefined) {
      const v = String(req.body.titleEn ?? '').trim();
      if (v.length < 2 || v.length > 150) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      updates.titleEn = v;
    }
    if (req.body?.summary !== undefined) {
      const v = normalizeOptionalText(req.body.summary, 1500);
      if (v === 'too_long') {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      updates.summary = v;
    }
    if (req.body?.durationMinutes !== undefined) {
      const d = parsePositiveInt(req.body.durationMinutes);
      if (!d || d > 600) {
        res.status(400).json({ error: 'invalid_duration' });
        return;
      }
      updates.durationMinutes = d;
    }
    if (req.body?.lessonOrder !== undefined) {
      const o = parsePositiveInt(req.body.lessonOrder);
      if (!o || o > 1000) {
        res.status(400).json({ error: 'invalid_lesson_order' });
        return;
      }
      updates.lessonOrder = o;
    }
    if (req.body?.status !== undefined) {
      const s = String(req.body.status ?? '').trim();
      if (!isLessonStatus(s)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }
      updates.status = s;
    }

    const updated = db.updateLesson(lessonId, updates)!;
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.lesson.updated',
      entityType: 'lesson',
      entityId: lessonId,
      metadata: { fields: Object.keys(updates) },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, lesson: serializeLesson(updated) });
  });

  router.post(
    '/curriculum/courses/:courseId/lessons/reorder',
    requireReadyAuth,
    requireCsrf,
    (req: Request, res: Response) => {
      const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
      if (!scope) return;

      const courseId = parsePositiveInt(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ error: 'invalid_course_id' });
        return;
      }
      const course = db.getCourseById(courseId);
      if (!course) {
        res.status(404).json({ error: 'course_not_found' });
        return;
      }
      if (scope.allowedGrades && !scope.allowedGrades.includes(course.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      const rawIds = Array.isArray(req.body?.lessonIds) ? req.body.lessonIds : null;
      if (!rawIds || rawIds.some((id: unknown) => typeof id !== 'number' || !Number.isInteger(id) || id <= 0)) {
        res.status(400).json({ error: 'invalid_lesson_order' });
        return;
      }

      try {
        const reordered = db.reorderCourseLessons(courseId, rawIds as number[]);
        db.writeAuditLog({
          actorUserId: req.auth!.user.id,
          action: 'curriculum.lessons.reordered',
          entityType: 'course',
          entityId: courseId,
          metadata: { count: reordered.length },
          ipAddress: getClientIp(req),
        });
        res.json({ ok: true, items: reordered.map(serializeLesson) });
      } catch {
        res.status(400).json({ error: 'lesson_reorder_mismatch' });
      }
    },
  );

  router.delete('/curriculum/lessons/:lessonId', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const scope = resolveEditorScope(req, res, { requireNonEmptyForWrite: true });
    if (!scope) return;

    const lessonId = parsePositiveInt(req.params.lessonId);
    if (!lessonId) {
      res.status(400).json({ error: 'invalid_lesson_id' });
      return;
    }
    const existing = db.getLessonById(lessonId);
    if (!existing) {
      res.status(404).json({ error: 'lesson_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const filesToCleanup = db.listStoredMaterialFilesForScope({ lessonId });
    db.deleteLesson(lessonId);
    cleanupStoredMaterialFiles(config, filesToCleanup);
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'curriculum.lesson.deleted',
      entityType: 'lesson',
      entityId: lessonId,
      metadata: { courseId: existing.course_id, titleEn: existing.title_en },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  return router;
}
