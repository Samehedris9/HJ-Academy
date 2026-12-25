import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from './config.ts';
import {
  ACADEMIC_GRADES,
  type AcademicGrade,
  type DatabaseClient,
  type StudentRegistrationRow,
  type TeacherSummaryRow,
} from './db.ts';
import {
  getClientIp,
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

function normalizeOptionalText(value: unknown, maxLen: number): string | null | 'too_long' {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLen) return 'too_long';
  return trimmed;
}

function serializePendingRegistration(row: StudentRegistrationRow) {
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

function serializeTeacherSummary(row: TeacherSummaryRow) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    status: row.status,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    specialty: row.specialty,
    phone: row.phone,
    assignedGrades: row.assigned_grades,
  };
}

export function createTeacherRouter(deps: {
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

  router.use(enforceOrigin);
  router.use(attachSession);

  // Teacher Dashboard Home (strictly teacher role, strictly grade-scoped)
  router.get('/teacher/dashboard', requireReadyAuth, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'teacher') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const dashboard = db.getTeacherDashboard(req.auth!.user.id);
    if (!dashboard) {
      res.status(404).json({ error: 'teacher_not_found' });
      return;
    }
    res.json({
      ...dashboard,
      pendingRegistrations: dashboard.pendingRegistrations.map(serializePendingRegistration),
    });
  });

  // Update own teacher profile (cannot modify role, status, email, or assigned grades)
  router.patch('/teacher/profile', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'teacher') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const updates: {
      fullName?: string;
      titleAr?: string | null;
      titleEn?: string | null;
      specialty?: string | null;
      phone?: string | null;
      bio?: string | null;
    } = {};

    if (req.body?.fullName !== undefined) {
      const fullName = String(req.body.fullName ?? '').trim();
      if (fullName.length < 3 || fullName.length > 100) {
        res.status(400).json({ error: 'invalid_full_name' });
        return;
      }
      updates.fullName = fullName;
    }

    if (req.body?.titleAr !== undefined) {
      const v = normalizeOptionalText(req.body.titleAr, 100);
      if (v === 'too_long') {
        res.status(400).json({ error: 'invalid_profile_field' });
        return;
      }
      updates.titleAr = v;
    }

    if (req.body?.titleEn !== undefined) {
      const v = normalizeOptionalText(req.body.titleEn, 100);
      if (v === 'too_long') {
        res.status(400).json({ error: 'invalid_profile_field' });
        return;
      }
      updates.titleEn = v;
    }

    if (req.body?.specialty !== undefined) {
      const v = normalizeOptionalText(req.body.specialty, 120);
      if (v === 'too_long') {
        res.status(400).json({ error: 'invalid_profile_field' });
        return;
      }
      updates.specialty = v;
    }

    if (req.body?.phone !== undefined) {
      const v = normalizeOptionalText(req.body.phone, 24);
      if (v === 'too_long' || (v !== null && !validateMobilePhone(v))) {
        res.status(400).json({ error: 'invalid_mobile_phone' });
        return;
      }
      updates.phone = v;
    }

    if (req.body?.bio !== undefined) {
      const v = normalizeOptionalText(req.body.bio, 600);
      if (v === 'too_long') {
        res.status(400).json({ error: 'invalid_profile_field' });
        return;
      }
      updates.bio = v;
    }

    db.upsertTeacherProfile(req.auth!.user.id, updates);

    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'teacher.profile.updated',
      entityType: 'user',
      entityId: req.auth!.user.id,
      metadata: { fields: Object.keys(updates) },
      ipAddress: getClientIp(req),
    });

    const refreshed = db.getTeacherDashboard(req.auth!.user.id);
    res.json({ ok: true, teacher: refreshed?.teacher });
  });

  // Admin-only: list teacher accounts with assigned grades
  router.get('/admin/teachers', requireReadyAuth, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'admin') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    res.json({
      items: db.listTeachers().map(serializeTeacherSummary),
    });
  });

  // Admin-only: create a teacher account and assign grades
  router.post('/admin/teachers', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'admin') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const fullName = String(req.body?.fullName ?? '').trim();
    const username = String(req.body?.username ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const rawGrades = Array.isArray(req.body?.assignedGrades) ? req.body.assignedGrades : [];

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
    const policy = validatePasswordPolicy(password, username);
    if (!policy.valid) {
      res.status(400).json({ error: 'weak_password', details: policy.errors });
      return;
    }
    if (rawGrades.some((g: unknown) => typeof g !== 'string' || !isAcademicGrade(g))) {
      res.status(400).json({ error: 'invalid_academic_grade' });
      return;
    }

    const titleAr = normalizeOptionalText(req.body?.titleAr, 100);
    const titleEn = normalizeOptionalText(req.body?.titleEn, 100);
    const specialty = normalizeOptionalText(req.body?.specialty, 120);
    const phone = normalizeOptionalText(req.body?.phone, 24);
    if (
      titleAr === 'too_long' ||
      titleEn === 'too_long' ||
      specialty === 'too_long' ||
      phone === 'too_long' ||
      (phone !== null && !validateMobilePhone(phone))
    ) {
      res.status(400).json({ error: 'invalid_profile_field' });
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

    const created = db.createTeacherAccount({
      fullName,
      username,
      email,
      passwordHash: hashPassword(password),
      assignedGrades: rawGrades as AcademicGrade[],
      assignedByUserId: req.auth!.user.id,
      titleAr,
      titleEn,
      specialty,
      phone,
    });

    db.writeAuditLog({
      actorUserId: req.auth!.user.id,
      action: 'admin.teacher.created',
      entityType: 'user',
      entityId: created.id,
      metadata: {
        username: created.username,
        assignedGrades: created.assigned_grades,
      },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      ok: true,
      teacher: serializeTeacherSummary(created),
    });
  });

  return router;
}
