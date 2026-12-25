import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from './config.ts';
import {
  ACADEMIC_GRADES,
  type AcademicGrade,
  type AnnouncementRow,
  type AnnouncementStatus,
  type DatabaseClient,
} from './db.ts';
import {
  getClientIp,
  parseCookies,
  safeEqualHex,
  sha256Hex,
  verifySameOrigin,
} from './security.ts';

function isAcademicGrade(value: string): value is AcademicGrade {
  return (ACADEMIC_GRADES as readonly string[]).includes(value);
}

function isAnnouncementStatus(value: string): value is AnnouncementStatus {
  return value === 'draft' || value === 'published';
}

function parsePositiveInt(value: unknown): number | null {
  const num = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function serializeAnnouncement(row: AnnouncementRow) {
  return {
    id: row.id,
    academicGrade: row.academic_grade,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    bodyAr: row.body_ar,
    bodyEn: row.body_en,
    status: row.status,
    createdByUsername: row.created_by_username,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isValidPhone(phone: string): boolean {
  const cleaned = phone.trim();
  return /^[0-9+\-\s()]{7,24}$/.test(cleaned);
}

export function createPortalRouter(deps: {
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
    const u = req.auth.user;
    if (u.must_verify_email === 1) {
      res.status(403).json({ error: 'setup_required', nextStep: 'verify_email' });
      return;
    }
    if (u.must_change_password === 1) {
      res.status(403).json({ error: 'setup_required', nextStep: 'change_password' });
      return;
    }
    next();
  };

  const requireCsrf = (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'unauthenticated' });
      return;
    }
    const headerToken = String(req.headers['x-csrf-token'] ?? '');
    if (!headerToken || !safeEqualHex(sha256Hex(headerToken), req.auth.session.csrf_token_hash)) {
      res.status(403).json({ error: 'invalid_csrf' });
      return;
    }
    next();
  };

  const requireApprovedStudent = (req: Request, res: Response, next: NextFunction) => {
    const user = req.auth?.user;
    if (!user || user.role !== 'student') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const profile = db.getStudentProfileDetails(user.id);
    if (!profile || profile.approvalStatus !== 'approved') {
      res.status(403).json({ error: 'account_not_approved' });
      return;
    }
    next();
  };

  const canManageGrade = (req: Request, grade: AcademicGrade | null): boolean => {
    const user = req.auth?.user;
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (user.role === 'teacher') {
      if (grade === null) return false; // Global announcements are Admin-only
      return db.getTeacherAssignedGrades(user.id).includes(grade);
    }
    return false;
  };

  router.use(enforceOrigin);
  router.use(attachSession);

  // ==================== STUDENT PORTAL ====================

  router.get(
    '/student/overview',
    requireReadyAuth,
    requireApprovedStudent,
    (req: Request, res: Response) => {
      const overview = db.getStudentOverview(req.auth!.user.id);
      if (!overview) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.json({
        ...overview,
        latestAnnouncements: overview.latestAnnouncements.map(serializeAnnouncement),
      });
    },
  );

  router.get(
    '/student/programs',
    requireReadyAuth,
    requireApprovedStudent,
    (req: Request, res: Response) => {
      const grade = db.getStudentAcademicGrade(req.auth!.user.id);
      if (!grade) {
        res.status(403).json({ error: 'account_not_approved' });
        return;
      }
      res.json({
        academicGrade: grade,
        items: db.listStudentPublishedPrograms(req.auth!.user.id, grade),
      });
    },
  );

  router.post(
    '/student/lessons/:lessonId/progress',
    requireReadyAuth,
    requireApprovedStudent,
    requireCsrf,
    (req: Request, res: Response) => {
      const lessonId = parsePositiveInt(req.params.lessonId);
      if (!lessonId) {
        res.status(400).json({ error: 'invalid_lesson_id' });
        return;
      }
      const userId = req.auth!.user.id;
      const grade = db.getStudentAcademicGrade(userId);
      if (!grade) {
        res.status(403).json({ error: 'account_not_approved' });
        return;
      }
      if (!db.isLessonPublishedForGrade(lessonId, grade)) {
        res.status(404).json({ error: 'lesson_not_found' });
        return;
      }
      const completed = Boolean(req.body?.completed);
      const result = db.setLessonProgress(userId, lessonId, completed);
      res.json({ ok: true, lessonId, ...result });
    },
  );

  router.get(
    '/student/grades',
    requireReadyAuth,
    requireApprovedStudent,
    (req: Request, res: Response) => {
      const userId = req.auth!.user.id;
      const grade = db.getStudentAcademicGrade(userId);
      if (!grade) {
        res.status(403).json({ error: 'account_not_approved' });
        return;
      }
      const items = db.listStudentPublishedGrades(userId, grade);
      const averageScorePercent =
        items.length > 0
          ? Math.round(items.reduce((acc, g) => acc + g.percent, 0) / items.length)
          : null;
      res.json({
        academicGrade: grade,
        averageScorePercent,
        items,
      });
    },
  );

  router.get(
    '/student/announcements',
    requireReadyAuth,
    requireApprovedStudent,
    (req: Request, res: Response) => {
      const grade = db.getStudentAcademicGrade(req.auth!.user.id);
      if (!grade) {
        res.status(403).json({ error: 'account_not_approved' });
        return;
      }
      res.json({
        academicGrade: grade,
        items: db.listPublishedAnnouncementsForStudent(grade).map(serializeAnnouncement),
      });
    },
  );

  router.patch(
    '/student/profile',
    requireReadyAuth,
    requireApprovedStudent,
    requireCsrf,
    (req: Request, res: Response) => {
      const fullName = String(req.body?.fullName ?? '').trim();
      const mobilePhone = String(req.body?.mobilePhone ?? '').trim();

      if (fullName.length < 3 || fullName.length > 100) {
        res.status(400).json({ error: 'invalid_full_name' });
        return;
      }
      if (!isValidPhone(mobilePhone)) {
        res.status(400).json({ error: 'invalid_mobile' });
        return;
      }

      const userId = req.auth!.user.id;
      const updated = db.updateStudentOwnProfile(userId, { fullName, mobilePhone });
      if (!updated) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      db.writeAuditLog({
        actorUserId: userId,
        action: 'student.profile.updated',
        entityType: 'user',
        entityId: userId,
        ipAddress: getClientIp(req),
      });

      res.json({
        ok: true,
        profile: db.getStudentProfileDetails(userId),
      });
    },
  );

  // ==================== ANNOUNCEMENTS (ADMIN / TEACHER) ====================

  router.get('/announcements', requireReadyAuth, (req: Request, res: Response) => {
    const user = req.auth!.user;
    if (user.role !== 'admin' && user.role !== 'teacher') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const gradeParam = String(req.query.academicGrade ?? '').trim();
    const statusParam = String(req.query.status ?? '').trim();

    let academicGrade: AcademicGrade | 'global' | null = null;
    if (gradeParam === 'global') {
      academicGrade = 'global';
    } else if (gradeParam && isAcademicGrade(gradeParam)) {
      academicGrade = gradeParam;
    }

    const status: AnnouncementStatus | null =
      statusParam && isAnnouncementStatus(statusParam) ? statusParam : null;

    if (user.role === 'teacher') {
      const assigned = db.getTeacherAssignedGrades(user.id);
      if (academicGrade === 'global') {
        res.json({ items: [] });
        return;
      }
      if (academicGrade && !assigned.includes(academicGrade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      const items = db.listAnnouncements({
        allowedGrades: assigned,
        academicGrade,
        status,
      });
      res.json({ items: items.map(serializeAnnouncement) });
      return;
    }

    const items = db.listAnnouncements({ academicGrade, status });
    res.json({ items: items.map(serializeAnnouncement) });
  });

  router.post(
    '/announcements',
    requireReadyAuth,
    requireCsrf,
    (req: Request, res: Response) => {
      const user = req.auth!.user;
      if (user.role !== 'admin' && user.role !== 'teacher') {
        res.status(403).json({ error: 'forbidden' });
        return;
      }

      const rawGrade = req.body?.academicGrade;
      let academicGrade: AcademicGrade | null = null;
      if (rawGrade !== null && rawGrade !== undefined && String(rawGrade).trim() !== '' && String(rawGrade).trim() !== 'global') {
        const g = String(rawGrade).trim();
        if (!isAcademicGrade(g)) {
          res.status(400).json({ error: 'invalid_grade' });
          return;
        }
        academicGrade = g;
      }

      if (!canManageGrade(req, academicGrade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      const titleAr = String(req.body?.titleAr ?? '').trim();
      const titleEn = String(req.body?.titleEn ?? '').trim();
      const bodyAr = String(req.body?.bodyAr ?? '').trim();
      const bodyEn = String(req.body?.bodyEn ?? '').trim();
      const status = String(req.body?.status ?? 'published').trim();

      if (titleAr.length < 2 || titleAr.length > 160 || titleEn.length < 2 || titleEn.length > 160) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      if (bodyAr.length < 4 || bodyAr.length > 3000 || bodyEn.length < 4 || bodyEn.length > 3000) {
        res.status(400).json({ error: 'invalid_announcement_body' });
        return;
      }
      if (!isAnnouncementStatus(status)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }

      const created = db.createAnnouncement({
        academicGrade,
        titleAr,
        titleEn,
        bodyAr,
        bodyEn,
        status,
        createdByUserId: user.id,
      });

      db.writeAuditLog({
        actorUserId: user.id,
        action: 'announcement.created',
        entityType: 'announcement',
        entityId: created.id,
        metadata: { academicGrade: academicGrade ?? 'global', status },
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ ok: true, announcement: serializeAnnouncement(created) });
    },
  );

  router.patch(
    '/announcements/:id',
    requireReadyAuth,
    requireCsrf,
    (req: Request, res: Response) => {
      const user = req.auth!.user;
      if (user.role !== 'admin' && user.role !== 'teacher') {
        res.status(403).json({ error: 'forbidden' });
        return;
      }

      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'invalid_announcement_id' });
        return;
      }

      const existing = db.getAnnouncementById(id);
      if (!existing) {
        res.status(404).json({ error: 'announcement_not_found' });
        return;
      }
      if (!canManageGrade(req, existing.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      let academicGrade: AcademicGrade | null | undefined = undefined;
      if (req.body?.academicGrade !== undefined) {
        const raw = req.body.academicGrade;
        if (raw === null || String(raw).trim() === '' || String(raw).trim() === 'global') {
          academicGrade = null;
        } else {
          const g = String(raw).trim();
          if (!isAcademicGrade(g)) {
            res.status(400).json({ error: 'invalid_grade' });
            return;
          }
          academicGrade = g;
        }
        if (!canManageGrade(req, academicGrade)) {
          res.status(403).json({ error: 'grade_out_of_scope' });
          return;
        }
      }

      const updates: Parameters<DatabaseClient['updateAnnouncement']>[1] = {};
      if (academicGrade !== undefined) updates.academicGrade = academicGrade;
      if (req.body?.titleAr !== undefined) {
        const v = String(req.body.titleAr).trim();
        if (v.length < 2 || v.length > 160) {
          res.status(400).json({ error: 'invalid_title' });
          return;
        }
        updates.titleAr = v;
      }
      if (req.body?.titleEn !== undefined) {
        const v = String(req.body.titleEn).trim();
        if (v.length < 2 || v.length > 160) {
          res.status(400).json({ error: 'invalid_title' });
          return;
        }
        updates.titleEn = v;
      }
      if (req.body?.bodyAr !== undefined) {
        const v = String(req.body.bodyAr).trim();
        if (v.length < 4 || v.length > 3000) {
          res.status(400).json({ error: 'invalid_announcement_body' });
          return;
        }
        updates.bodyAr = v;
      }
      if (req.body?.bodyEn !== undefined) {
        const v = String(req.body.bodyEn).trim();
        if (v.length < 4 || v.length > 3000) {
          res.status(400).json({ error: 'invalid_announcement_body' });
          return;
        }
        updates.bodyEn = v;
      }
      if (req.body?.status !== undefined) {
        const v = String(req.body.status).trim();
        if (!isAnnouncementStatus(v)) {
          res.status(400).json({ error: 'invalid_status' });
          return;
        }
        updates.status = v;
      }

      const updated = db.updateAnnouncement(id, updates);
      db.writeAuditLog({
        actorUserId: user.id,
        action: 'announcement.updated',
        entityType: 'announcement',
        entityId: id,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true, announcement: updated ? serializeAnnouncement(updated) : null });
    },
  );

  router.delete(
    '/announcements/:id',
    requireReadyAuth,
    requireCsrf,
    (req: Request, res: Response) => {
      const user = req.auth!.user;
      if (user.role !== 'admin' && user.role !== 'teacher') {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'invalid_announcement_id' });
        return;
      }
      const existing = db.getAnnouncementById(id);
      if (!existing) {
        res.status(404).json({ error: 'announcement_not_found' });
        return;
      }
      if (!canManageGrade(req, existing.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }
      db.deleteAnnouncement(id);
      db.writeAuditLog({
        actorUserId: user.id,
        action: 'announcement.deleted',
        entityType: 'announcement',
        entityId: id,
        ipAddress: getClientIp(req),
      });
      res.json({ ok: true });
    },
  );

  // ==================== ADMIN ACADEMIC REPORTS ====================

  router.get('/admin/reports', requireReadyAuth, (req: Request, res: Response) => {
    if (req.auth!.user.role !== 'admin') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    res.json(db.getAdminAcademicReport());
  });

  return router;
}
