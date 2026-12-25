import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from './config.ts';
import {
  ACADEMIC_GRADES,
  type AcademicGrade,
  type ApprovalStatus,
  type DatabaseClient,
  type StudentRegistrationRow,
} from './db.ts';
import {
  buildStudentApprovedEmail,
  buildStudentRejectedEmail,
  buildStudentVerificationEmail,
  type Mailer,
} from './mailer.ts';
import {
  generateOtpCode,
  getClientIp,
  hashOtp,
  hashPassword,
  parseCookies,
  safeEqualHex,
  sha256Hex,
  validateEmail,
  validateMobilePhone,
  validatePasswordPolicy,
  validateUsername,
  verifySameOrigin,
} from './security.ts';

function isAcademicGrade(value: string): value is AcademicGrade {
  return (ACADEMIC_GRADES as readonly string[]).includes(value);
}

function isApprovalStatus(value: string): value is ApprovalStatus {
  return (
    value === 'awaiting_email_verification' ||
    value === 'pending_approval' ||
    value === 'approved' ||
    value === 'rejected'
  );
}

function serializeRegistration(row: StudentRegistrationRow) {
  return {
    userId: row.user_id,
    username: row.username,
    fullName: row.full_name,
    email: row.email ?? row.pending_email,
    emailVerified: Boolean(row.email_verified_at),
    emailVerifiedAt: row.email_verified_at,
    mobilePhone: row.mobile_phone,
    academicGrade: row.academic_grade,
    userStatus: row.user_status,
    approvalStatus: row.approval_status,
    rejectionReason: row.rejection_reason,
    reviewedByUsername: row.reviewed_by_username,
    reviewedAt: row.reviewed_at,
    registeredAt: row.registered_at,
  };
}

export function createRegistrationRouter(deps: {
  db: DatabaseClient;
  config: AppConfig;
  mailer: Mailer;
}): express.Router {
  const { db, config, mailer } = deps;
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

  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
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

  const resolveReviewerScope = (
    req: Request,
    res: Response,
  ): { role: 'admin' | 'teacher'; allowedGrades: AcademicGrade[] | null } | null => {
    const user = req.auth!.user;
    if (user.role === 'admin') {
      return { role: 'admin', allowedGrades: null };
    }
    if (user.role === 'teacher') {
      const policy = db.getApprovalPolicy();
      if (!policy.allowTeacherApproval) {
        res.status(403).json({ error: 'teacher_approval_disabled' });
        return null;
      }
      const grades = db.getTeacherAssignedGrades(user.id);
      if (grades.length === 0) {
        res.status(403).json({ error: 'no_assigned_grades' });
        return null;
      }
      return { role: 'teacher', allowedGrades: grades };
    }
    res.status(403).json({ error: 'forbidden' });
    return null;
  };

  router.use(enforceOrigin);
  router.use(attachSession);

  // Public student self-registration (creates awaiting_email_verification account & sends OTP)
  router.post('/auth/student/register', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = db.checkAndIncrementRateLimit(`student_reg_ip:${ip}`, 15, 60 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'rate_limited', retryAfterSec: rate.retryAfterSec });
      return;
    }

    const fullName = String(req.body?.fullName ?? '').trim();
    const username = String(req.body?.username ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const mobilePhone = String(req.body?.mobilePhone ?? '').trim();
    const academicGrade = String(req.body?.academicGrade ?? '').trim();
    const password = String(req.body?.password ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    if (fullName.length < 3 || fullName.length > 100) {
      res.status(400).json({ error: 'invalid_full_name' });
      return;
    }
    if (!validateUsername(username)) {
      res.status(400).json({ error: 'invalid_username' });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'invalid_email' });
      return;
    }
    if (!validateMobilePhone(mobilePhone)) {
      res.status(400).json({ error: 'invalid_mobile_phone' });
      return;
    }
    if (!isAcademicGrade(academicGrade)) {
      res.status(400).json({ error: 'invalid_academic_grade' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'password_mismatch' });
      return;
    }
    const policy = validatePasswordPolicy(password, username);
    if (!policy.valid) {
      res.status(400).json({ error: 'weak_password', details: policy.errors });
      return;
    }

    if (db.getUserByUsername(username)) {
      res.status(409).json({ error: 'username_in_use' });
      return;
    }
    if (db.getUserByEmailOrPendingEmail(email)) {
      res.status(409).json({ error: 'email_in_use' });
      return;
    }
    if (!mailer.isConfigured()) {
      res.status(503).json({ error: 'smtp_not_configured', smtpMode: mailer.getMode() });
      return;
    }

    const passwordHash = hashPassword(password);
    let studentUser;
    try {
      studentUser = db.createStudentRegistration({
        fullName,
        username,
        email,
        mobilePhone,
        academicGrade,
        passwordHash,
      });
    } catch {
      res.status(409).json({ error: 'registration_conflict' });
      return;
    }

    const code = generateOtpCode();
    const codeHash = hashOtp({
      secret: config.otpHmacSecret,
      userId: studentUser.id,
      purpose: 'student_email_verify',
      targetEmail: email,
      code,
    });
    const expiresAt = new Date(Date.now() + config.otpTtlMs).toISOString();
    const otpRow = db.issueOtp({
      userId: studentUser.id,
      purpose: 'student_email_verify',
      targetEmail: email,
      codeHash,
      expiresAt,
      maxAttempts: config.otpMaxAttempts,
      resendCount: 1,
    });

    const mail = buildStudentVerificationEmail(
      fullName,
      code,
      Math.round(config.otpTtlMs / 60000),
    );
    mail.to = email;

    try {
      const result = await mailer.send(mail);
      if (!result.sent) {
        db.invalidateOtp(otpRow.id);
        res.status(503).json({ error: 'smtp_not_configured' });
        return;
      }
    } catch {
      db.invalidateOtp(otpRow.id);
      res.status(502).json({ error: 'email_send_failed' });
      return;
    }

    db.writeAuditLog({
      actorUserId: studentUser.id,
      action: 'student.registration.created',
      entityType: 'user',
      entityId: studentUser.id,
      metadata: { academicGrade, email, deliveryMode: mailer.getMode() },
      ipAddress: ip,
    });

    res.status(201).json({
      ok: true,
      email,
      status: 'awaiting_email_verification',
      cooldownSec: Math.ceil(config.otpCooldownMs / 1000),
      deliveryMode: mailer.getMode(),
    });
  });

  // Public student email OTP resend (non-enumerating for unknown emails)
  router.post('/auth/student/resend-otp', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'invalid_email' });
      return;
    }
    const ipRate = db.checkAndIncrementRateLimit(`student_otp_ip:${ip}`, 15, 60 * 60 * 1000);
    if (!ipRate.allowed) {
      res.status(429).json({ error: 'rate_limited', retryAfterSec: ipRate.retryAfterSec });
      return;
    }
    if (!mailer.isConfigured()) {
      res.status(503).json({ error: 'smtp_not_configured' });
      return;
    }

    const user = db.getUserByEmailOrPendingEmail(email);
    if (user && user.role === 'student' && user.status === 'pending_verification') {
      const latest = db.getLatestOtp(user.id, 'student_email_verify');
      if (latest) {
        const elapsedMs = Date.now() - Date.parse(latest.last_sent_at);
        if (elapsedMs < config.otpCooldownMs) {
          res.status(429).json({
            error: 'otp_cooldown',
            retryAfterSec: Math.ceil((config.otpCooldownMs - elapsedMs) / 1000),
          });
          return;
        }
      }
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recentCount = db.countRecentOtpSends(user.id, 'student_email_verify', oneHourAgo);
      if (recentCount >= config.otpMaxResendsPerHour) {
        res.status(429).json({ error: 'otp_resend_limit', retryAfterSec: 3600 });
        return;
      }

      const code = generateOtpCode();
      const codeHash = hashOtp({
        secret: config.otpHmacSecret,
        userId: user.id,
        purpose: 'student_email_verify',
        targetEmail: email,
        code,
      });
      const expiresAt = new Date(Date.now() + config.otpTtlMs).toISOString();
      const otpRow = db.issueOtp({
        userId: user.id,
        purpose: 'student_email_verify',
        targetEmail: email,
        codeHash,
        expiresAt,
        maxAttempts: config.otpMaxAttempts,
        resendCount: recentCount + 1,
      });

      const mail = buildStudentVerificationEmail(
        user.full_name,
        code,
        Math.round(config.otpTtlMs / 60000),
      );
      mail.to = email;
      try {
        await mailer.send(mail);
        db.writeAuditLog({
          actorUserId: user.id,
          action: 'student.email_otp.resent',
          entityType: 'otp',
          entityId: otpRow.id,
          ipAddress: ip,
        });
      } catch {
        db.invalidateOtp(otpRow.id);
      }
    }

    res.json({
      ok: true,
      cooldownSec: Math.ceil(config.otpCooldownMs / 1000),
    });
  });

  // Public student email OTP verification -> moves to PENDING APPROVAL (never auto-activates!)
  router.post('/auth/student/verify-email', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const code = String(req.body?.code ?? '').trim();

    if (!validateEmail(email) || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'invalid_otp_format' });
      return;
    }

    const ipRate = db.checkAndIncrementRateLimit(`student_verify_ip:${ip}`, 25, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      res.status(429).json({ error: 'rate_limited', retryAfterSec: ipRate.retryAfterSec });
      return;
    }

    const user = db.getUserByEmailOrPendingEmail(email);
    if (!user || user.role !== 'student' || user.status !== 'pending_verification') {
      res.status(400).json({ error: 'otp_invalid' });
      return;
    }

    const otp = db.getLatestOtp(user.id, 'student_email_verify');
    if (!otp || otp.used_at || otp.invalidated_at) {
      res.status(400).json({ error: 'otp_not_found' });
      return;
    }
    if (Date.parse(otp.expires_at) <= Date.now()) {
      res.status(400).json({ error: 'otp_expired' });
      return;
    }
    if (otp.attempts >= otp.max_attempts) {
      res.status(429).json({ error: 'otp_max_attempts' });
      return;
    }

    const candidateHash = hashOtp({
      secret: config.otpHmacSecret,
      userId: user.id,
      purpose: 'student_email_verify',
      targetEmail: otp.target_email,
      code,
    });

    if (!safeEqualHex(candidateHash, otp.code_hash)) {
      const outcome = db.incrementOtpAttempts(otp.id, otp.max_attempts);
      if (outcome.exhausted) {
        res.status(429).json({ error: 'otp_max_attempts' });
        return;
      }
      res.status(400).json({
        error: 'otp_invalid',
        attemptsRemaining: Math.max(0, otp.max_attempts - outcome.attempts),
      });
      return;
    }

    try {
      db.markStudentEmailVerifiedPendingApproval(user.id, otp.id, otp.target_email);
    } catch {
      res.status(409).json({ error: 'email_in_use' });
      return;
    }

    db.writeAuditLog({
      actorUserId: user.id,
      action: 'student.email_otp.verified_pending_approval',
      entityType: 'user',
      entityId: user.id,
      metadata: { email: otp.target_email },
      ipAddress: ip,
    });

    res.json({
      ok: true,
      approvalStatus: 'pending_approval',
      emailVerified: true,
    });
  });

  // Admin-only approval policy routes
  router.get('/registrations/policy', requireAuth, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'admin') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    res.json(db.getApprovalPolicy());
  });

  router.patch('/registrations/policy', requireAuth, requireCsrf, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'admin') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const allow = req.body?.allowTeacherApproval;
    if (typeof allow !== 'boolean') {
      res.status(400).json({ error: 'invalid_policy_payload' });
      return;
    }
    const updated = db.setApprovalPolicy(allow);
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'registration.policy.updated',
      entityType: 'policy',
      entityId: 'allow_teacher_approval',
      metadata: updated,
      ipAddress: getClientIp(req),
    });
    res.json(updated);
  });

  // Admin-only teacher grade scope management
  router.get('/admin/teachers/:teacherId/grades', requireAuth, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'admin') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const teacherId = Number.parseInt(String(req.params.teacherId), 10);
    if (!Number.isInteger(teacherId) || teacherId <= 0) {
      res.status(400).json({ error: 'invalid_teacher_id' });
      return;
    }
    const teacher = db.getUserById(teacherId);
    if (!teacher || teacher.role !== 'teacher') {
      res.status(404).json({ error: 'teacher_not_found' });
      return;
    }
    res.json({ teacherId, grades: db.getTeacherAssignedGrades(teacherId) });
  });

  router.put('/admin/teachers/:teacherId/grades', requireAuth, requireCsrf, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'admin') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const teacherId = Number.parseInt(String(req.params.teacherId), 10);
    if (!Number.isInteger(teacherId) || teacherId <= 0) {
      res.status(400).json({ error: 'invalid_teacher_id' });
      return;
    }
    const teacher = db.getUserById(teacherId);
    if (!teacher || teacher.role !== 'teacher') {
      res.status(404).json({ error: 'teacher_not_found' });
      return;
    }
    const rawGrades = Array.isArray(req.body?.grades) ? req.body.grades : null;
    if (!rawGrades || rawGrades.some((g: unknown) => typeof g !== 'string' || !isAcademicGrade(g))) {
      res.status(400).json({ error: 'invalid_academic_grade' });
      return;
    }
    db.setTeacherAssignedGrades(teacherId, rawGrades as AcademicGrade[], req.auth!.user.id);
    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'teacher.grades.updated',
      entityType: 'user',
      entityId: teacherId,
      metadata: { grades: rawGrades },
      ipAddress: getClientIp(req),
    });
    res.json({ teacherId, grades: db.getTeacherAssignedGrades(teacherId) });
  });

  // List student registrations (Admin: all; Authorized Teacher: assigned grades only)
  router.get('/registrations', requireAuth, (req: Request, res: Response) => {
    const scope = resolveReviewerScope(req, res);
    if (!scope) return;

    const rawStatus = String(req.query.status ?? '').trim();
    const rawGrade = String(req.query.grade ?? '').trim();
    const search = String(req.query.search ?? '').trim();
    const limit = Number.parseInt(String(req.query.limit ?? '50'), 10) || 50;
    const offset = Number.parseInt(String(req.query.offset ?? '0'), 10) || 0;

    let statusFilter: ApprovalStatus | undefined;
    if (rawStatus) {
      if (!isApprovalStatus(rawStatus)) {
        res.status(400).json({ error: 'invalid_approval_status' });
        return;
      }
      statusFilter = rawStatus;
    }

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

    const result = db.listStudentRegistrations({
      status: statusFilter,
      grade: gradeFilter,
      allowedGrades: scope.allowedGrades ?? undefined,
      search,
      limit,
      offset,
    });

    res.json({
      items: result.items.map(serializeRegistration),
      total: result.total,
      policy: scope.role === 'admin' ? db.getApprovalPolicy() : undefined,
      allowedGrades: scope.allowedGrades,
    });
  });

  // Approval history for a student (Admin or scoped Teacher)
  router.get('/registrations/:studentId/history', requireAuth, (req: Request, res: Response) => {
    const scope = resolveReviewerScope(req, res);
    if (!scope) return;

    const studentId = Number.parseInt(String(req.params.studentId), 10);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: 'invalid_student_id' });
      return;
    }
    const student = db.getStudentRegistrationById(studentId);
    if (!student) {
      res.status(404).json({ error: 'student_not_found' });
      return;
    }
    if (scope.allowedGrades && !scope.allowedGrades.includes(student.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }
    res.json({ studentId, history: db.getApprovalHistory(studentId) });
  });

  // Approve student registration
  router.post(
    '/registrations/:studentId/approve',
    requireAuth,
    requireCsrf,
    async (req: Request, res: Response) => {
      const scope = resolveReviewerScope(req, res);
      if (!scope) return;

      const studentId = Number.parseInt(String(req.params.studentId), 10);
      if (!Number.isInteger(studentId) || studentId <= 0) {
        res.status(400).json({ error: 'invalid_student_id' });
        return;
      }

      const existing = db.getStudentRegistrationById(studentId);
      if (!existing) {
        res.status(404).json({ error: 'student_not_found' });
        return;
      }
      if (scope.allowedGrades && !scope.allowedGrades.includes(existing.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      let updated: StudentRegistrationRow;
      try {
        updated = db.reviewStudentRegistration({
          studentUserId: studentId,
          actorUserId: req.auth!.user.id,
          actorRole: scope.role,
          action: 'approved',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'review_failed';
        if (msg === 'student_email_not_verified') {
          res.status(409).json({ error: 'student_email_not_verified' });
          return;
        }
        if (msg === 'already_in_status') {
          res.status(409).json({ error: 'already_approved' });
          return;
        }
        res.status(400).json({ error: 'review_failed' });
        return;
      }

      let notificationSent = false;
      const targetEmail = updated.email;
      if (targetEmail && mailer.isConfigured()) {
        try {
          const mail = buildStudentApprovedEmail(updated.full_name);
          mail.to = targetEmail;
          const sendRes = await mailer.send(mail);
          notificationSent = sendRes.sent;
        } catch {
          notificationSent = false;
        }
      }

      db.writeAuditLog({
        actorUserId: req.auth!.user.id,
        action: 'student.registration.approved',
        entityType: 'user',
        entityId: studentId,
        metadata: {
          academicGrade: updated.academic_grade,
          notificationSent,
          actorRole: scope.role,
        },
        ipAddress: getClientIp(req),
      });

      res.json({
        ok: true,
        registration: serializeRegistration(updated),
        notificationSent,
      });
    },
  );

  // Reject student registration (requires reason)
  router.post(
    '/registrations/:studentId/reject',
    requireAuth,
    requireCsrf,
    async (req: Request, res: Response) => {
      const scope = resolveReviewerScope(req, res);
      if (!scope) return;

      const studentId = Number.parseInt(String(req.params.studentId), 10);
      if (!Number.isInteger(studentId) || studentId <= 0) {
        res.status(400).json({ error: 'invalid_student_id' });
        return;
      }

      const reason = String(req.body?.reason ?? '').trim();
      if (reason.length < 3 || reason.length > 500) {
        res.status(400).json({ error: 'rejection_reason_required' });
        return;
      }

      const existing = db.getStudentRegistrationById(studentId);
      if (!existing) {
        res.status(404).json({ error: 'student_not_found' });
        return;
      }
      if (scope.allowedGrades && !scope.allowedGrades.includes(existing.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      let updated: StudentRegistrationRow;
      try {
        updated = db.reviewStudentRegistration({
          studentUserId: studentId,
          actorUserId: req.auth!.user.id,
          actorRole: scope.role,
          action: 'rejected',
          reason,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'review_failed';
        if (msg === 'student_email_not_verified') {
          res.status(409).json({ error: 'student_email_not_verified' });
          return;
        }
        if (msg === 'already_in_status') {
          res.status(409).json({ error: 'already_rejected' });
          return;
        }
        res.status(400).json({ error: 'review_failed' });
        return;
      }

      let notificationSent = false;
      const targetEmail = updated.email;
      if (targetEmail && mailer.isConfigured()) {
        try {
          const mail = buildStudentRejectedEmail(updated.full_name, reason);
          mail.to = targetEmail;
          const sendRes = await mailer.send(mail);
          notificationSent = sendRes.sent;
        } catch {
          notificationSent = false;
        }
      }

      db.writeAuditLog({
        actorUserId: req.auth!.user.id,
        action: 'student.registration.rejected',
        entityType: 'user',
        entityId: studentId,
        metadata: {
          academicGrade: updated.academic_grade,
          notificationSent,
          actorRole: scope.role,
        },
        ipAddress: getClientIp(req),
      });

      res.json({
        ok: true,
        registration: serializeRegistration(updated),
        notificationSent,
      });
    },
  );

  return router;
}
