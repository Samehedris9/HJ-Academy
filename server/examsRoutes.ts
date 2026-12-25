import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from './config.ts';
import type {
  AcademicGrade,
  DatabaseClient,
  ExamQuestionRow,
  ExamRow,
  ExamStatus,
  ExamSubmissionRow,
  QuestionType,
} from './db.ts';
import {
  getClientIp,
  parseCookies,
  safeEqualHex,
  sha256Hex,
  verifySameOrigin,
} from './security.ts';

function parsePositiveInt(value: unknown): number | null {
  const num = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function isExamStatus(value: string): value is ExamStatus {
  return value === 'draft' || value === 'scheduled' || value === 'closed';
}

function isQuestionType(value: string): value is QuestionType {
  return value === 'mcq' || value === 'true_false' || value === 'short_answer' || value === 'essay';
}

function parseOptions(optionsJson: string | null): string[] {
  if (!optionsJson) return [];
  try {
    const parsed = JSON.parse(optionsJson);
    return Array.isArray(parsed) ? parsed.map((o) => String(o)) : [];
  } catch {
    return [];
  }
}

function serializeExam(row: ExamRow) {
  return {
    id: row.id,
    courseId: row.course_id,
    programId: row.program_id,
    courseTitleAr: row.course_title_ar,
    courseTitleEn: row.course_title_en,
    academicGrade: row.academic_grade,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    instructions: row.instructions,
    scheduledAt: row.scheduled_at,
    durationMinutes: row.duration_minutes,
    maxScore: row.max_score,
    passScore: row.pass_score,
    showAnswersAfterGrading: row.show_answers_after_grading === 1,
    status: row.status,
    questionsCount: row.questions_count,
    submissionsCount: row.submissions_count,
    pendingGradingCount: row.pending_grading_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function serializeQuestion(row: ExamQuestionRow, includeKey: boolean) {
  const base = {
    id: row.id,
    examId: row.exam_id,
    questionType: row.question_type,
    promptAr: row.prompt_ar,
    promptEn: row.prompt_en,
    options: parseOptions(row.options_json),
    points: row.points,
    sortOrder: row.sort_order,
  };
  if (!includeKey) return base;
  return {
    ...base,
    correctOptionIndex: row.correct_option_index,
    correctBoolean: row.correct_boolean === null ? null : row.correct_boolean === 1,
    correctAnswerText: row.correct_answer_text,
  };
}

function serializeSubmission(row: ExamSubmissionRow) {
  return {
    id: row.id,
    examId: row.exam_id,
    studentUserId: row.student_user_id,
    studentUsername: row.student_username,
    studentFullName: row.student_full_name,
    academicGrade: row.academic_grade,
    score: row.score,
    maxScore: row.max_score,
    status: row.status,
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    gradedAt: row.graded_at,
    gradedByUsername: row.graded_by_username,
    teacherFeedback: row.teacher_feedback,
    resultsPublishedAt: row.results_published_at,
  };
}

function validateQuestionPayload(body: Record<string, unknown>) {
  const questionType = String(body.questionType ?? '').trim();
  const promptAr = String(body.promptAr ?? '').trim();
  const promptEn = String(body.promptEn ?? '').trim();
  const pointsRaw = Number(body.points ?? 1);

  if (!isQuestionType(questionType)) {
    return { error: 'invalid_question_type' as const };
  }
  if (promptAr.length < 2 || promptAr.length > 2000 || promptEn.length < 2 || promptEn.length > 2000) {
    return { error: 'invalid_question_prompt' as const };
  }
  if (!Number.isFinite(pointsRaw) || pointsRaw <= 0 || pointsRaw > 1000) {
    return { error: 'invalid_question_points' as const };
  }
  const points = Math.round(pointsRaw * 100) / 100;

  let optionsJson: string | null = null;
  let correctOptionIndex: number | null = null;
  let correctBoolean: number | null = null;
  let correctAnswerText: string | null = null;

  if (questionType === 'mcq') {
    const rawOptions = Array.isArray(body.options) ? body.options : [];
    const options = rawOptions.map((o) => String(o ?? '').trim()).filter((o) => o.length > 0);
    if (options.length < 2 || options.length > 6 || options.some((o) => o.length > 500)) {
      return { error: 'invalid_question_options' as const };
    }
    const idx = Number.parseInt(String(body.correctOptionIndex ?? ''), 10);
    if (!Number.isInteger(idx) || idx < 0 || idx >= options.length) {
      return { error: 'invalid_correct_option' as const };
    }
    optionsJson = JSON.stringify(options);
    correctOptionIndex = idx;
  } else if (questionType === 'true_false') {
    if (typeof body.correctBoolean !== 'boolean') {
      return { error: 'invalid_correct_boolean' as const };
    }
    correctBoolean = body.correctBoolean ? 1 : 0;
  } else {
    const text = String(body.correctAnswerText ?? '').trim();
    if (text.length > 3000) {
      return { error: 'invalid_description' as const };
    }
    correctAnswerText = text || null;
  }

  return {
    data: {
      questionType,
      promptAr,
      promptEn,
      optionsJson,
      correctOptionIndex,
      correctBoolean,
      correctAnswerText,
      points,
    },
  };
}

export function createExamsRouter(deps: {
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

  const requireStaff = (req: Request, res: Response, next: NextFunction) => {
    const role = req.auth?.user.role;
    if (role !== 'admin' && role !== 'teacher') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    next();
  };

  const getAllowedGrades = (req: Request): AcademicGrade[] | null => {
    const user = req.auth!.user;
    if (user.role === 'admin') return null;
    return db.getTeacherAssignedGrades(user.id);
  };

  const canManageGrade = (req: Request, grade: string): boolean => {
    const allowed = getAllowedGrades(req);
    return allowed === null || allowed.includes(grade as AcademicGrade);
  };

  router.use(enforceOrigin);
  router.use(attachSession);

  // ==================== ADMIN / TEACHER EXAM MANAGEMENT ====================

  router.get('/exams', requireReadyAuth, requireStaff, (req: Request, res: Response) => {
    const allowed = getAllowedGrades(req);
    const gradeParam = String(req.query.grade ?? '').trim() as AcademicGrade | '';
    const statusParam = String(req.query.status ?? '').trim() as ExamStatus | '';
    const courseIdParam = req.query.courseId ? parsePositiveInt(req.query.courseId) : undefined;

    if (gradeParam) {
      if (allowed !== null && !allowed.includes(gradeParam)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
    }
    if (statusParam && !isExamStatus(statusParam)) {
      res.status(400).json({ error: 'invalid_status' });
      return;
    }

    const items = db.listExams({
      grades: gradeParam ? [gradeParam] : allowed,
      courseId: courseIdParam ?? undefined,
      status: statusParam || undefined,
    });
    res.json({ items: items.map(serializeExam), allowedGrades: allowed });
  });

  router.post('/exams', requireReadyAuth, requireStaff, requireCsrf, (req: Request, res: Response) => {
    const courseId = parsePositiveInt(req.body?.courseId);
    if (!courseId) {
      res.status(400).json({ error: 'course_not_found' });
      return;
    }
    const course = db.getCourseById(courseId);
    if (!course) {
      res.status(404).json({ error: 'course_not_found' });
      return;
    }
    const allowed = getAllowedGrades(req);
    if (allowed !== null && allowed.length === 0) {
      res.status(403).json({ error: 'no_assigned_grades' });
      return;
    }
    if (!canManageGrade(req, course.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const titleAr = String(req.body?.titleAr ?? '').trim();
    const titleEn = String(req.body?.titleEn ?? '').trim();
    const instructions = String(req.body?.instructions ?? '').trim();
    const scheduledAtRaw = req.body?.scheduledAt ? String(req.body.scheduledAt).trim() : '';
    const durationMinutes = Number.parseInt(String(req.body?.durationMinutes ?? 45), 10);
    const maxScoreRaw = Number(req.body?.maxScore ?? 100);
    const passScoreRaw = Number(req.body?.passScore ?? 60);
    const showAnswersAfterGrading = Boolean(req.body?.showAnswersAfterGrading);
    const status = String(req.body?.status ?? 'draft').trim();

    if (titleAr.length < 2 || titleAr.length > 150 || titleEn.length < 2 || titleEn.length > 150) {
      res.status(400).json({ error: 'invalid_title' });
      return;
    }
    if (instructions.length > 2000) {
      res.status(400).json({ error: 'invalid_description' });
      return;
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 360) {
      res.status(400).json({ error: 'invalid_duration' });
      return;
    }
    if (!Number.isFinite(maxScoreRaw) || maxScoreRaw <= 0 || maxScoreRaw > 1000) {
      res.status(400).json({ error: 'invalid_score' });
      return;
    }
    if (!Number.isFinite(passScoreRaw) || passScoreRaw < 0 || passScoreRaw > maxScoreRaw) {
      res.status(400).json({ error: 'invalid_score' });
      return;
    }
    if (!isExamStatus(status)) {
      res.status(400).json({ error: 'invalid_status' });
      return;
    }

    let scheduledAt: string | null = null;
    if (scheduledAtRaw) {
      const parsed = new Date(scheduledAtRaw);
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: 'invalid_schedule_date' });
        return;
      }
      scheduledAt = parsed.toISOString();
    }

    // Inherit academic grade strictly from parent course
    const created = db.createExam({
      courseId,
      academicGrade: course.academic_grade,
      titleAr,
      titleEn,
      instructions: instructions || null,
      scheduledAt,
      durationMinutes,
      maxScore: Math.round(maxScoreRaw * 100) / 100,
      passScore: Math.round(passScoreRaw * 100) / 100,
      showAnswersAfterGrading,
      status,
      createdByUserId: req.auth!.user.id,
    });

    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'exam.created',
      entityType: 'exam',
      entityId: created.id,
      metadata: { courseId, grade: created.academic_grade, status },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ ok: true, exam: serializeExam(created) });
  });

  router.get('/exams/:examId', requireReadyAuth, requireStaff, (req: Request, res: Response) => {
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      res.status(400).json({ error: 'exam_not_found' });
      return;
    }
    const exam = db.getExamById(examId);
    if (!exam) {
      res.status(404).json({ error: 'exam_not_found' });
      return;
    }
    if (!canManageGrade(req, exam.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }
    const questions = db.listExamQuestions(examId).map((q) => serializeQuestion(q, true));
    res.json({ exam: serializeExam(exam), questions });
  });

  router.patch('/exams/:examId', requireReadyAuth, requireStaff, requireCsrf, (req: Request, res: Response) => {
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      res.status(400).json({ error: 'exam_not_found' });
      return;
    }
    const existing = db.getExamById(examId);
    if (!existing) {
      res.status(404).json({ error: 'exam_not_found' });
      return;
    }
    if (!canManageGrade(req, existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const updates: {
      titleAr?: string;
      titleEn?: string;
      instructions?: string | null;
      scheduledAt?: string | null;
      durationMinutes?: number;
      maxScore?: number;
      passScore?: number;
      showAnswersAfterGrading?: boolean;
      status?: ExamStatus;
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
    if (req.body?.instructions !== undefined) {
      const v = String(req.body.instructions ?? '').trim();
      if (v.length > 2000) {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      updates.instructions = v || null;
    }
    if (req.body?.scheduledAt !== undefined) {
      const raw = req.body.scheduledAt ? String(req.body.scheduledAt).trim() : '';
      if (!raw) {
        updates.scheduledAt = null;
      } else {
        const parsed = new Date(raw);
        if (Number.isNaN(parsed.getTime())) {
          res.status(400).json({ error: 'invalid_schedule_date' });
          return;
        }
        updates.scheduledAt = parsed.toISOString();
      }
    }
    if (req.body?.durationMinutes !== undefined) {
      const d = Number.parseInt(String(req.body.durationMinutes), 10);
      if (!Number.isInteger(d) || d < 5 || d > 360) {
        res.status(400).json({ error: 'invalid_duration' });
        return;
      }
      updates.durationMinutes = d;
    }
    if (req.body?.passScore !== undefined) {
      const p = Number(req.body.passScore);
      const maxRef = existing.max_score;
      if (!Number.isFinite(p) || p < 0 || p > maxRef) {
        res.status(400).json({ error: 'invalid_score' });
        return;
      }
      updates.passScore = Math.round(p * 100) / 100;
    }
    if (req.body?.showAnswersAfterGrading !== undefined) {
      updates.showAnswersAfterGrading = Boolean(req.body.showAnswersAfterGrading);
    }
    if (req.body?.status !== undefined) {
      const s = String(req.body.status ?? '').trim();
      if (!isExamStatus(s)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }
      if (s === 'scheduled' && existing.questions_count === 0) {
        res.status(400).json({ error: 'exam_requires_questions' });
        return;
      }
      updates.status = s;
    }

    const updated = db.updateExam(examId, updates)!;
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'exam.updated',
      entityType: 'exam',
      entityId: examId,
      metadata: { fields: Object.keys(updates) },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, exam: serializeExam(updated) });
  });

  router.delete('/exams/:examId', requireReadyAuth, requireStaff, requireCsrf, (req: Request, res: Response) => {
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      res.status(400).json({ error: 'exam_not_found' });
      return;
    }
    const existing = db.getExamById(examId);
    if (!existing) {
      res.status(404).json({ error: 'exam_not_found' });
      return;
    }
    if (!canManageGrade(req, existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    db.deleteExam(examId);
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'exam.deleted',
      entityType: 'exam',
      entityId: examId,
      metadata: { grade: existing.academic_grade },
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // Printable exam view (strictly Admin/Teacher; supports blank & answer_key)
  router.get('/exams/:examId/print', requireReadyAuth, requireStaff, (req: Request, res: Response) => {
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      res.status(400).json({ error: 'exam_not_found' });
      return;
    }
    const exam = db.getExamById(examId);
    if (!exam) {
      res.status(404).json({ error: 'exam_not_found' });
      return;
    }
    if (!canManageGrade(req, exam.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }
    const mode = req.query.mode === 'answer_key' ? 'answer_key' : 'blank';
    const questions = db.listExamQuestions(examId).map((q) => serializeQuestion(q, mode === 'answer_key'));
    res.json({
      mode,
      exam: serializeExam(exam),
      questions,
      printedAt: new Date().toISOString(),
      printedBy: req.auth!.user.full_name,
    });
  });

  // Questions CRUD & Reorder
  router.post(
    '/exams/:examId/questions',
    requireReadyAuth,
    requireStaff,
    requireCsrf,
    (req: Request, res: Response) => {
      const examId = parsePositiveInt(req.params.examId);
      if (!examId) {
        res.status(400).json({ error: 'exam_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (!canManageGrade(req, exam.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      const validated = validateQuestionPayload(req.body ?? {});
      if ('error' in validated) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const created = db.createExamQuestion({ examId, ...validated.data });
      const updatedExam = db.getExamById(examId)!;
      res.status(201).json({
        ok: true,
        question: serializeQuestion(created, true),
        exam: serializeExam(updatedExam),
      });
    },
  );

  router.patch(
    '/exams/:examId/questions/:questionId',
    requireReadyAuth,
    requireStaff,
    requireCsrf,
    (req: Request, res: Response) => {
      const examId = parsePositiveInt(req.params.examId);
      const questionId = parsePositiveInt(req.params.questionId);
      if (!examId || !questionId) {
        res.status(400).json({ error: 'question_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (!canManageGrade(req, exam.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      const existing = db.getExamQuestionById(questionId);
      if (!existing || existing.exam_id !== examId) {
        res.status(404).json({ error: 'question_not_found' });
        return;
      }

      const merged = {
        questionType: req.body?.questionType ?? existing.question_type,
        promptAr: req.body?.promptAr ?? existing.prompt_ar,
        promptEn: req.body?.promptEn ?? existing.prompt_en,
        options: req.body?.options ?? parseOptions(existing.options_json),
        correctOptionIndex:
          req.body?.correctOptionIndex !== undefined
            ? req.body.correctOptionIndex
            : existing.correct_option_index,
        correctBoolean:
          req.body?.correctBoolean !== undefined
            ? req.body.correctBoolean
            : existing.correct_boolean === null
              ? undefined
              : existing.correct_boolean === 1,
        correctAnswerText:
          req.body?.correctAnswerText !== undefined
            ? req.body.correctAnswerText
            : existing.correct_answer_text,
        points: req.body?.points ?? existing.points,
      };

      const validated = validateQuestionPayload(merged);
      if ('error' in validated) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const updated = db.updateExamQuestion(questionId, validated.data)!;
      const updatedExam = db.getExamById(examId)!;
      res.json({
        ok: true,
        question: serializeQuestion(updated, true),
        exam: serializeExam(updatedExam),
      });
    },
  );

  router.delete(
    '/exams/:examId/questions/:questionId',
    requireReadyAuth,
    requireStaff,
    requireCsrf,
    (req: Request, res: Response) => {
      const examId = parsePositiveInt(req.params.examId);
      const questionId = parsePositiveInt(req.params.questionId);
      if (!examId || !questionId) {
        res.status(400).json({ error: 'question_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (!canManageGrade(req, exam.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      const existing = db.getExamQuestionById(questionId);
      if (!existing || existing.exam_id !== examId) {
        res.status(404).json({ error: 'question_not_found' });
        return;
      }

      db.deleteExamQuestion(questionId);
      res.json({ ok: true, exam: serializeExam(db.getExamById(examId)!) });
    },
  );

  router.post(
    '/exams/:examId/questions/reorder',
    requireReadyAuth,
    requireStaff,
    requireCsrf,
    (req: Request, res: Response) => {
      const examId = parsePositiveInt(req.params.examId);
      if (!examId) {
        res.status(400).json({ error: 'exam_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (!canManageGrade(req, exam.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      const rawIds = Array.isArray(req.body?.questionIds) ? req.body.questionIds : [];
      const ids = rawIds.map((id: unknown) => parsePositiveInt(id));
      if (ids.some((id: number | null) => id === null)) {
        res.status(400).json({ error: 'question_reorder_mismatch' });
        return;
      }

      try {
        const items = db.reorderExamQuestions(examId, ids as number[]);
        res.json({ ok: true, questions: items.map((q) => serializeQuestion(q, true)) });
      } catch {
        res.status(400).json({ error: 'question_reorder_mismatch' });
      }
    },
  );

  // Submissions & Grading (with Audit History)
  router.get(
    '/exams/:examId/submissions',
    requireReadyAuth,
    requireStaff,
    (req: Request, res: Response) => {
      const examId = parsePositiveInt(req.params.examId);
      if (!examId) {
        res.status(400).json({ error: 'exam_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (!canManageGrade(req, exam.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      res.json({
        exam: serializeExam(exam),
        items: db.listExamSubmissions(examId).map(serializeSubmission),
      });
    },
  );

  router.get(
    '/exams/:examId/submissions/:submissionId',
    requireReadyAuth,
    requireStaff,
    (req: Request, res: Response) => {
      const examId = parsePositiveInt(req.params.examId);
      const submissionId = parsePositiveInt(req.params.submissionId);
      if (!examId || !submissionId) {
        res.status(400).json({ error: 'submission_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (!canManageGrade(req, exam.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      const submission = db.getExamSubmissionById(submissionId);
      if (!submission || submission.exam_id !== examId) {
        res.status(404).json({ error: 'submission_not_found' });
        return;
      }

      const questions = db.listExamQuestions(examId).map((q) => serializeQuestion(q, true));
      const answers = db.listExamAnswers(submissionId).map((a) => ({
        questionId: a.question_id,
        selectedOptionIndex: a.selected_option_index,
        selectedBoolean: a.selected_boolean === null ? null : a.selected_boolean === 1,
        answerText: a.answer_text,
        pointsAwarded: a.points_awarded,
        teacherFeedback: a.teacher_feedback,
        autoGraded: a.auto_graded === 1,
      }));
      const auditHistory = db.listGradeAuditHistory(submissionId).map((h) => ({
        id: h.id,
        actorUsername: h.actor_username,
        actorRole: h.actor_role,
        previousScore: h.previous_score,
        newScore: h.new_score,
        previousStatus: h.previous_status,
        newStatus: h.new_status,
        reason: h.reason,
        createdAt: h.created_at,
      }));

      res.json({
        exam: serializeExam(exam),
        submission: serializeSubmission(submission),
        questions,
        answers,
        auditHistory,
      });
    },
  );

  router.patch(
    '/exams/:examId/submissions/:submissionId/grade',
    requireReadyAuth,
    requireStaff,
    requireCsrf,
    (req: Request, res: Response) => {
      const examId = parsePositiveInt(req.params.examId);
      const submissionId = parsePositiveInt(req.params.submissionId);
      if (!examId || !submissionId) {
        res.status(400).json({ error: 'submission_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (!canManageGrade(req, exam.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      const submission = db.getExamSubmissionById(submissionId);
      if (!submission || submission.exam_id !== examId) {
        res.status(404).json({ error: 'submission_not_found' });
        return;
      }

      const questions = db.listExamQuestions(examId);
      const qMap = new Map(questions.map((q) => [q.id, q]));
      const rawGrades = Array.isArray(req.body?.answerGrades) ? req.body.answerGrades : [];

      const answerGrades: Array<{
        questionId: number;
        pointsAwarded: number;
        teacherFeedback: string | null;
      }> = [];

      const existingAnswers = new Map(db.listExamAnswers(submissionId).map((a) => [a.question_id, a]));
      const submittedIds = new Set<number>();

      for (const item of rawGrades) {
        const qId = parsePositiveInt(item?.questionId);
        if (!qId || !qMap.has(qId)) {
          res.status(400).json({ error: 'question_not_found' });
          return;
        }
        const q = qMap.get(qId)!;
        const pts = Number(item?.pointsAwarded);
        if (!Number.isFinite(pts) || pts < 0 || pts > q.points) {
          res.status(400).json({ error: 'invalid_score' });
          return;
        }
        const fb = String(item?.teacherFeedback ?? '').trim();
        if (fb.length > 1000) {
          res.status(400).json({ error: 'invalid_description' });
          return;
        }
        submittedIds.add(qId);
        answerGrades.push({
          questionId: qId,
          pointsAwarded: Math.round(pts * 100) / 100,
          teacherFeedback: fb || null,
        });
      }

      // Sum total strictly server-side combining submitted grades + existing awarded points
      let totalScore = 0;
      for (const q of questions) {
        if (submittedIds.has(q.id)) {
          const match = answerGrades.find((g) => g.questionId === q.id)!;
          totalScore += match.pointsAwarded;
        } else {
          totalScore += existingAnswers.get(q.id)?.points_awarded ?? 0;
        }
      }
      totalScore = Math.round(totalScore * 100) / 100;

      const teacherFeedback = String(req.body?.teacherFeedback ?? '').trim();
      const reason = String(req.body?.reason ?? '').trim();
      const publishResults = Boolean(req.body?.publishResults);

      if (teacherFeedback.length > 2000 || reason.length > 500) {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }

      const actorRole = req.auth!.user.role === 'admin' ? 'admin' : 'teacher';
      const updated = db.gradeExamSubmission({
        submissionId,
        actorUserId: req.auth!.user.id,
        actorRole,
        answerGrades,
        totalScore,
        teacherFeedback: teacherFeedback || null,
        publishResults,
        reason: reason || (submission.status === 'graded' ? 'Updated grade' : 'Graded submission'),
      });

      db.writeAuditLog({
        actorUserId: req.auth!.user.id,
        action: 'exam.submission.graded',
        entityType: 'exam_submission',
        entityId: submissionId,
        metadata: {
          examId,
          previousScore: submission.score,
          newScore: totalScore,
          publishResults,
        },
        ipAddress: getClientIp(req),
      });

      res.json({
        ok: true,
        submission: serializeSubmission(updated),
      });
    },
  );

  // ==================== STUDENT ONLINE EXAM TAKING & RESULTS ====================

  router.get('/student/exams', requireReadyAuth, (req: Request, res: Response) => {
    const user = req.auth!.user;
    if (user.role !== 'student') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const grade = db.getStudentAcademicGrade(user.id);
    if (!grade) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const rows = db.listAvailableExamsForStudent(user.id, grade);
    res.json({
      academicGrade: grade,
      items: rows.map((r) => ({
        id: r.id,
        courseId: r.course_id,
        courseTitleAr: r.course_title_ar,
        courseTitleEn: r.course_title_en,
        titleAr: r.title_ar,
        titleEn: r.title_en,
        instructions: r.instructions,
        scheduledAt: r.scheduled_at,
        durationMinutes: r.duration_minutes,
        maxScore: r.max_score,
        passScore: r.pass_score,
        status: r.status,
        questionsCount: r.questions_count,
        attempt: r.submission_id
          ? {
              submissionId: r.submission_id,
              status: r.submission_status,
              submittedAt: r.submitted_at,
              resultsPublished: Boolean(r.results_published_at),
              // Never reveal score before teacher/system publishes results
              score: r.results_published_at ? r.submission_score : null,
              maxScore: r.submission_max_score,
            }
          : null,
      })),
    });
  });

  router.post(
    '/student/exams/:examId/start',
    requireReadyAuth,
    requireCsrf,
    (req: Request, res: Response) => {
      const user = req.auth!.user;
      if (user.role !== 'student') {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      const grade = db.getStudentAcademicGrade(user.id);
      if (!grade) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      const examId = parsePositiveInt(req.params.examId);
      if (!examId) {
        res.status(400).json({ error: 'exam_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (
        exam.academic_grade !== grade ||
        exam.status !== 'scheduled' ||
        exam.course_status !== 'published' ||
        exam.program_status !== 'published'
      ) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }

      const existing = db.getStudentSubmissionForExam(examId, user.id);
      if (existing && existing.status !== 'in_progress') {
        res.status(409).json({ error: 'exam_already_submitted' });
        return;
      }

      const questions = db.listExamQuestions(examId);
      if (questions.length === 0) {
        res.status(400).json({ error: 'exam_requires_questions' });
        return;
      }

      const submission = db.startOrResumeExamAttempt(exam, user.id);
      const startedMs = submission.started_at ? new Date(submission.started_at).getTime() : Date.now();
      const deadlineIso = new Date(startedMs + exam.duration_minutes * 60_000).toISOString();

      res.json({
        ok: true,
        exam: {
          id: exam.id,
          titleAr: exam.title_ar,
          titleEn: exam.title_en,
          instructions: exam.instructions,
          durationMinutes: exam.duration_minutes,
          maxScore: exam.max_score,
        },
        submission: {
          id: submission.id,
          status: submission.status,
          startedAt: submission.started_at,
          deadlineAt: deadlineIso,
        },
        // Strictly omit answer keys!
        questions: questions.map((q) => serializeQuestion(q, false)),
      });
    },
  );

  router.post(
    '/student/exams/:examId/submit',
    requireReadyAuth,
    requireCsrf,
    (req: Request, res: Response) => {
      const user = req.auth!.user;
      if (user.role !== 'student') {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      const grade = db.getStudentAcademicGrade(user.id);
      if (!grade) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      const examId = parsePositiveInt(req.params.examId);
      if (!examId) {
        res.status(400).json({ error: 'exam_not_found' });
        return;
      }
      const exam = db.getExamById(examId);
      if (!exam) {
        res.status(404).json({ error: 'exam_not_found' });
        return;
      }
      if (
        exam.academic_grade !== grade ||
        exam.status !== 'scheduled' ||
        exam.course_status !== 'published' ||
        exam.program_status !== 'published'
      ) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }

      const submission = db.getStudentSubmissionForExam(examId, user.id);
      if (!submission) {
        res.status(400).json({ error: 'exam_attempt_not_started' });
        return;
      }
      if (submission.status !== 'in_progress') {
        res.status(409).json({ error: 'exam_already_submitted' });
        return;
      }

      const questions = db.listExamQuestions(examId);
      const rawAnswers = Array.isArray(req.body?.answers) ? req.body.answers : [];
      const rawByQ = new Map<number, Record<string, unknown>>();
      for (const a of rawAnswers) {
        const qId = parsePositiveInt(a?.questionId);
        if (qId) rawByQ.set(qId, a);
      }

      let hasManualQuestions = false;
      let autoScore = 0;

      const preparedAnswers = questions.map((q) => {
        const ans = rawByQ.get(q.id);
        if (q.question_type === 'mcq') {
          const sel =
            ans && ans.selectedOptionIndex !== null && ans.selectedOptionIndex !== undefined
              ? Number.parseInt(String(ans.selectedOptionIndex), 10)
              : null;
          const validSel =
            sel !== null && Number.isInteger(sel) && sel >= 0 ? sel : null;
          const correct = validSel !== null && validSel === q.correct_option_index;
          const pts = correct ? q.points : 0;
          autoScore += pts;
          return {
            questionId: q.id,
            selectedOptionIndex: validSel,
            selectedBoolean: null,
            answerText: null,
            pointsAwarded: pts,
            autoGraded: true,
          };
        }
        if (q.question_type === 'true_false') {
          const selBool = ans && typeof ans.selectedBoolean === 'boolean' ? (ans.selectedBoolean ? 1 : 0) : null;
          const correct = selBool !== null && selBool === q.correct_boolean;
          const pts = correct ? q.points : 0;
          autoScore += pts;
          return {
            questionId: q.id,
            selectedOptionIndex: null,
            selectedBoolean: selBool,
            answerText: null,
            pointsAwarded: pts,
            autoGraded: true,
          };
        }
        hasManualQuestions = true;
        const text = ans ? String(ans.answerText ?? '').trim().slice(0, 5000) : '';
        return {
          questionId: q.id,
          selectedOptionIndex: null,
          selectedBoolean: null,
          answerText: text || null,
          pointsAwarded: null,
          autoGraded: false,
        };
      });

      const finalStatus = hasManualQuestions ? 'submitted' : 'graded';
      const finalScore = hasManualQuestions ? null : Math.round(autoScore * 100) / 100;
      const updated = db.submitStudentExamAttempt({
        submissionId: submission.id,
        examId,
        studentUserId: user.id,
        maxScore: exam.max_score,
        answers: preparedAnswers,
        finalStatus,
        finalScore,
        // Publish automatically ONLY if fully objective and exam allows immediate answer/grade review
        publishImmediately: !hasManualQuestions && exam.show_answers_after_grading === 1,
      });

      db.writeAuditLog({
        actorUserId: user.id,
        action: 'exam.submission.submitted',
        entityType: 'exam_submission',
        entityId: updated.id,
        metadata: { examId, finalStatus },
        ipAddress: getClientIp(req),
      });

      res.json({
        ok: true,
        submission: {
          id: updated.id,
          status: updated.status,
          submittedAt: updated.submitted_at,
          resultsPublished: Boolean(updated.results_published_at),
          score: updated.results_published_at ? updated.score : null,
          maxScore: updated.max_score,
        },
      });
    },
  );

  router.get('/student/exams/:examId/result', requireReadyAuth, (req: Request, res: Response) => {
    const user = req.auth!.user;
    if (user.role !== 'student') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const grade = db.getStudentAcademicGrade(user.id);
    if (!grade) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const examId = parsePositiveInt(req.params.examId);
    if (!examId) {
      res.status(400).json({ error: 'exam_not_found' });
      return;
    }
    const exam = db.getExamById(examId);
    if (!exam || exam.academic_grade !== grade) {
      res.status(404).json({ error: 'exam_not_found' });
      return;
    }
    const submission = db.getStudentSubmissionForExam(examId, user.id);
    if (!submission || submission.status === 'in_progress') {
      res.status(404).json({ error: 'submission_not_found' });
      return;
    }

    const published = Boolean(submission.results_published_at);
    const revealAnswers = published && exam.show_answers_after_grading === 1;
    const questions = db.listExamQuestions(examId).map((q) => serializeQuestion(q, revealAnswers));
    const answers = db.listExamAnswers(submission.id).map((a) => ({
      questionId: a.question_id,
      selectedOptionIndex: a.selected_option_index,
      selectedBoolean: a.selected_boolean === null ? null : a.selected_boolean === 1,
      answerText: a.answer_text,
      pointsAwarded: published ? a.points_awarded : null,
      teacherFeedback: published ? a.teacher_feedback : null,
    }));

    res.json({
      exam: {
        id: exam.id,
        titleAr: exam.title_ar,
        titleEn: exam.title_en,
        maxScore: exam.max_score,
        passScore: exam.pass_score,
        showAnswersAfterGrading: exam.show_answers_after_grading === 1,
      },
      submission: {
        id: submission.id,
        status: submission.status,
        submittedAt: submission.submitted_at,
        resultsPublished: published,
        score: published ? submission.score : null,
        maxScore: submission.max_score,
        teacherFeedback: published ? submission.teacher_feedback : null,
      },
      questions,
      answers,
    });
  });

  return router;
}
