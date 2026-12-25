import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { isPathInside, type AppConfig } from './config.ts';
import type {
  DatabaseClient,
  LessonMaterialRow,
  LessonStatus,
  MaterialType,
} from './db.ts';
import {
  getClientIp,
  parseCookies,
  safeEqualHex,
  sha256Hex,
  verifySameOrigin,
} from './security.ts';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

interface AllowedFileSpec {
  ext: string;
  mimeType: string;
  previewSafe: boolean;
  defaultMaterialType: MaterialType;
}

const ALLOWED_EXTENSIONS: Record<string, AllowedFileSpec> = {
  '.pdf': { ext: '.pdf', mimeType: 'application/pdf', previewSafe: true, defaultMaterialType: 'document' },
  '.docx': {
    ext: '.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    previewSafe: false,
    defaultMaterialType: 'document',
  },
  '.pptx': {
    ext: '.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    previewSafe: false,
    defaultMaterialType: 'presentation',
  },
  '.ppt': {
    ext: '.ppt',
    mimeType: 'application/vnd.ms-powerpoint',
    previewSafe: false,
    defaultMaterialType: 'presentation',
  },
  '.txt': { ext: '.txt', mimeType: 'text/plain; charset=utf-8', previewSafe: false, defaultMaterialType: 'document' },
  '.mp4': { ext: '.mp4', mimeType: 'video/mp4', previewSafe: true, defaultMaterialType: 'video' },
  '.webm': { ext: '.webm', mimeType: 'video/webm', previewSafe: true, defaultMaterialType: 'video' },
  '.png': { ext: '.png', mimeType: 'image/png', previewSafe: true, defaultMaterialType: 'presentation' },
  '.jpg': { ext: '.jpg', mimeType: 'image/jpeg', previewSafe: true, defaultMaterialType: 'presentation' },
  '.jpeg': { ext: '.jpeg', mimeType: 'image/jpeg', previewSafe: true, defaultMaterialType: 'presentation' },
  '.webp': { ext: '.webp', mimeType: 'image/webp', previewSafe: true, defaultMaterialType: 'presentation' },
};

function isMaterialType(value: string): value is MaterialType {
  return value === 'document' || value === 'video' || value === 'presentation' || value === 'link';
}

function isLessonStatus(value: string): value is LessonStatus {
  return value === 'draft' || value === 'published';
}

function parsePositiveInt(value: unknown): number | null {
  const num = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function decodeHeaderValue(req: Request, name: string): string {
  const raw = String(req.headers[name.toLowerCase()] ?? '').trim();
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw;
  }
}

function sanitizeDisplayFilename(raw: string): string {
  const base = path.basename(raw.replace(/\\/g, '/'));
  const cleaned = base.replace(/[\r\n"]/g, '_').replace(/[^\p{L}\p{N}._ -]/gu, '_').trim();
  return (cleaned || 'material').slice(0, 120);
}

function isSafeExternalUrl(raw: string): boolean {
  if (!raw || raw.length > 2000) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function matchesMagicBytes(ext: string, header: Buffer): boolean {
  if (ext === '.pdf') {
    return header.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (ext === '.png') {
    return (
      header.length >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (ext === '.webp') {
    return (
      header.length >= 12 &&
      header.subarray(0, 4).toString('ascii') === 'RIFF' &&
      header.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === '.docx' || ext === '.pptx') {
    // ZIP container signature (PK\x03\x04)
    return (
      header.length >= 4 &&
      header[0] === 0x50 &&
      header[1] === 0x4b &&
      (header[2] === 0x03 || header[2] === 0x05) &&
      (header[3] === 0x04 || header[3] === 0x06)
    );
  }
  if (ext === '.ppt') {
    // OLE Compound File Binary signature
    return (
      header.length >= 8 &&
      header[0] === 0xd0 &&
      header[1] === 0xcf &&
      header[2] === 0x11 &&
      header[3] === 0xe0 &&
      header[4] === 0xa1 &&
      header[5] === 0xb1 &&
      header[6] === 0x1a &&
      header[7] === 0xe1
    );
  }
  if (ext === '.mp4') {
    return header.length >= 8 && header.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (ext === '.webm') {
    return (
      header.length >= 4 &&
      header[0] === 0x1a &&
      header[1] === 0x45 &&
      header[2] === 0xdf &&
      header[3] === 0xa3
    );
  }
  if (ext === '.txt') {
    // Reject obvious binary/null-byte payloads or HTML/script tags disguised as .txt
    if (header.includes(0x00)) return false;
    const prefix = header.toString('utf8').trimStart().toLowerCase();
    if (prefix.startsWith('<!doctype html') || prefix.startsWith('<html') || prefix.startsWith('<script')) {
      return false;
    }
    return true;
  }
  return false;
}

export function getMaterialsDir(config: AppConfig): string {
  return path.resolve(config.privateStorageDir, 'materials');
}

export function resolveSafeMaterialPath(config: AppConfig, storedFilename: string): string | null {
  if (!storedFilename || path.basename(storedFilename) !== storedFilename) return null;
  const baseDir = getMaterialsDir(config);
  const candidate = path.resolve(baseDir, storedFilename);
  if (!isPathInside(candidate, baseDir)) return null;
  return candidate;
}

export function cleanupStoredMaterialFiles(config: AppConfig, storedFilenames: string[]): void {
  for (const name of storedFilenames) {
    const safePath = resolveSafeMaterialPath(config, name);
    if (safePath && fs.existsSync(safePath)) {
      try {
        fs.unlinkSync(safePath);
      } catch {
        // Best-effort cleanup
      }
    }
  }
}

function serializeMaterial(row: LessonMaterialRow) {
  const spec = row.original_filename
    ? ALLOWED_EXTENSIONS[path.extname(row.original_filename).toLowerCase()]
    : undefined;
  return {
    id: row.id,
    lessonId: row.lesson_id,
    courseId: row.course_id,
    programId: row.program_id,
    academicGrade: row.academic_grade,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    materialType: row.material_type,
    sourceKind: row.source_kind,
    externalUrl: row.external_url,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    sortOrder: row.sort_order,
    status: row.status,
    previewSafe: Boolean(row.source_kind === 'upload' && spec?.previewSafe),
    downloadUrl: row.source_kind === 'upload' ? `/api/curriculum/materials/${row.id}/download` : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createMaterialsRouter(deps: {
  db: DatabaseClient;
  config: AppConfig;
}): express.Router {
  const { db, config } = deps;
  const router = express.Router();

  const materialsDir = getMaterialsDir(config);
  const tmpDir = path.resolve(materialsDir, '.tmp');
  fs.mkdirSync(tmpDir, { recursive: true, mode: 0o700 });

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

  const canManageGrade = (req: Request, grade: string): boolean => {
    const user = req.auth!.user;
    if (user.role === 'admin') return true;
    if (user.role === 'teacher') {
      return db.getTeacherAssignedGrades(user.id).includes(grade as never);
    }
    return false;
  };

  const canStudentReadMaterial = (
    studentUserId: number,
    meta: {
      academic_grade: string;
      lesson_status: string;
      course_status: string;
      program_status: string;
      material_status?: string;
    },
  ): boolean => {
    const studentGrade = db.getStudentAcademicGrade(studentUserId);
    if (!studentGrade || studentGrade !== meta.academic_grade) return false;
    if (
      meta.program_status !== 'published' ||
      meta.course_status !== 'published' ||
      meta.lesson_status !== 'published'
    ) {
      return false;
    }
    if (meta.material_status !== undefined && meta.material_status !== 'published') {
      return false;
    }
    return true;
  };

  router.use(enforceOrigin);
  router.use(attachSession);

  // List materials for a lesson (Admin/Teacher scoped, Student published-only own grade)
  router.get('/curriculum/lessons/:lessonId/materials', requireReadyAuth, (req: Request, res: Response) => {
    const lessonId = parsePositiveInt(req.params.lessonId);
    if (!lessonId) {
      res.status(400).json({ error: 'invalid_lesson_id' });
      return;
    }
    const hierarchy = db.getLessonHierarchyInfo(lessonId);
    if (!hierarchy) {
      res.status(404).json({ error: 'lesson_not_found' });
      return;
    }

    const user = req.auth!.user;
    if (user.role === 'student') {
      if (!canStudentReadMaterial(user.id, hierarchy)) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      res.json({
        items: db.listMaterialsByLesson(lessonId, true).map(serializeMaterial),
      });
      return;
    }

    if (!canManageGrade(req, hierarchy.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }
    res.json({
      items: db.listMaterialsByLesson(lessonId, false).map(serializeMaterial),
    });
  });

  // Add an external link material (video, Google Slides, Canva, Drive, etc.)
  router.post(
    '/curriculum/lessons/:lessonId/materials/link',
    requireReadyAuth,
    requireCsrf,
    (req: Request, res: Response) => {
      const user = req.auth!.user;
      if (user.role !== 'admin' && user.role !== 'teacher') {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      const lessonId = parsePositiveInt(req.params.lessonId);
      if (!lessonId) {
        res.status(400).json({ error: 'invalid_lesson_id' });
        return;
      }
      const hierarchy = db.getLessonHierarchyInfo(lessonId);
      if (!hierarchy) {
        res.status(404).json({ error: 'lesson_not_found' });
        return;
      }
      if (!canManageGrade(req, hierarchy.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      const titleAr = String(req.body?.titleAr ?? '').trim();
      const titleEn = String(req.body?.titleEn ?? '').trim();
      const externalUrl = String(req.body?.externalUrl ?? '').trim();
      const materialType = String(req.body?.materialType ?? 'link').trim();
      const status = String(req.body?.status ?? 'draft').trim();

      if (titleAr.length < 2 || titleAr.length > 150 || titleEn.length < 2 || titleEn.length > 150) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      if (!isMaterialType(materialType)) {
        res.status(400).json({ error: 'invalid_material_type' });
        return;
      }
      if (!isLessonStatus(status)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }
      if (!isSafeExternalUrl(externalUrl)) {
        res.status(400).json({ error: 'invalid_external_url' });
        return;
      }

      const created = db.createMaterial({
        lessonId,
        titleAr,
        titleEn,
        materialType,
        sourceKind: 'external_url',
        externalUrl,
        status,
        createdByUserId: user.id,
      });

      db.writeAuditLog({
        actorUserId: user.id,
        action: 'material.link.created',
        entityType: 'material',
        entityId: created.id,
        metadata: { lessonId, materialType, status },
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ ok: true, material: serializeMaterial(created) });
    },
  );

  // Streamed private binary file upload (zero unapproved dependencies, strict size + magic-byte checks)
  router.post(
    '/curriculum/lessons/:lessonId/materials/upload',
    requireReadyAuth,
    requireCsrf,
    (req: Request, res: Response) => {
      const user = req.auth!.user;
      if (user.role !== 'admin' && user.role !== 'teacher') {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      const lessonId = parsePositiveInt(req.params.lessonId);
      if (!lessonId) {
        res.status(400).json({ error: 'invalid_lesson_id' });
        return;
      }
      const hierarchy = db.getLessonHierarchyInfo(lessonId);
      if (!hierarchy) {
        res.status(404).json({ error: 'lesson_not_found' });
        return;
      }
      if (!canManageGrade(req, hierarchy.academic_grade)) {
        res.status(403).json({ error: 'grade_out_of_scope' });
        return;
      }

      const rawFilename = decodeHeaderValue(req, 'x-file-name');
      const titleAr = decodeHeaderValue(req, 'x-material-title-ar');
      const titleEn = decodeHeaderValue(req, 'x-material-title-en');
      const rawType = decodeHeaderValue(req, 'x-material-type');
      const rawStatus = decodeHeaderValue(req, 'x-material-status') || 'draft';

      if (titleAr.length < 2 || titleAr.length > 150 || titleEn.length < 2 || titleEn.length > 150) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      if (!isLessonStatus(rawStatus)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }

      const ext = path.extname(rawFilename).toLowerCase();
      const spec = ALLOWED_EXTENSIONS[ext];
      if (!spec) {
        res.status(400).json({ error: 'unsupported_file_type' });
        return;
      }

      const materialType: MaterialType = isMaterialType(rawType) && rawType !== 'link'
        ? rawType
        : spec.defaultMaterialType;

      const declaredLength = Number.parseInt(String(req.headers['content-length'] ?? '0'), 10);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'file_too_large' });
        return;
      }

      fs.mkdirSync(tmpDir, { recursive: true, mode: 0o700 });
      const tempName = `upload-${crypto.randomUUID()}.part`;
      const tempPath = path.resolve(tmpDir, tempName);
      if (!isPathInside(tempPath, tmpDir)) {
        res.status(500).json({ error: 'storage_error' });
        return;
      }

      const writeStream = fs.createWriteStream(tempPath, { mode: 0o600 });
      let totalBytes = 0;
      let aborted = false;
      const headChunks: Buffer[] = [];
      let headBytes = 0;

      const cleanupTemp = () => {
        if (fs.existsSync(tempPath)) {
          try {
            fs.unlinkSync(tempPath);
          } catch {
            // Ignore cleanup errors
          }
        }
      };

      const fail = (status: number, error: string) => {
        if (aborted) return;
        aborted = true;
        writeStream.destroy();
        cleanupTemp();
        if (!res.headersSent) {
          res.status(status).json({ error });
        }
      };

      req.on('data', (chunk: Buffer) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_UPLOAD_BYTES) {
          fail(413, 'file_too_large');
          req.destroy();
          return;
        }
        if (headBytes < 32) {
          const slice = chunk.subarray(0, 32 - headBytes);
          headChunks.push(slice);
          headBytes += slice.length;
        }
        if (!writeStream.write(chunk)) {
          req.pause();
          writeStream.once('drain', () => req.resume());
        }
      });

      req.on('error', () => fail(400, 'upload_failed'));
      writeStream.on('error', () => fail(500, 'storage_error'));

      req.on('end', () => {
        if (aborted) return;
        writeStream.end(() => {
          if (aborted) return;
          if (totalBytes === 0) {
            fail(400, 'empty_file');
            return;
          }

          const headerBuf = Buffer.concat(headChunks);
          if (!matchesMagicBytes(spec.ext, headerBuf)) {
            fail(400, 'file_content_mismatch');
            return;
          }

          const storedFilename = `${crypto.randomUUID()}${spec.ext}`;
          const finalPath = resolveSafeMaterialPath(config, storedFilename);
          if (!finalPath) {
            fail(500, 'storage_error');
            return;
          }

          try {
            fs.renameSync(tempPath, finalPath);
            fs.chmodSync(finalPath, 0o600);
          } catch {
            fail(500, 'storage_error');
            return;
          }

          let created: LessonMaterialRow;
          try {
            created = db.createMaterial({
              lessonId,
              titleAr,
              titleEn,
              materialType,
              sourceKind: 'upload',
              originalFilename: sanitizeDisplayFilename(rawFilename),
              storedFilename,
              mimeType: spec.mimeType,
              sizeBytes: totalBytes,
              status: rawStatus,
              createdByUserId: user.id,
            });
          } catch {
            cleanupStoredMaterialFiles(config, [storedFilename]);
            if (!res.headersSent) {
              res.status(500).json({ error: 'database_error' });
            }
            return;
          }

          db.writeAuditLog({
            actorUserId: user.id,
            action: 'material.file.uploaded',
            entityType: 'material',
            entityId: created.id,
            metadata: {
              lessonId,
              materialType,
              sizeBytes: totalBytes,
              ext: spec.ext,
              status: rawStatus,
            },
            ipAddress: getClientIp(req),
          });

          res.status(201).json({ ok: true, material: serializeMaterial(created) });
        });
      });
    },
  );

  // Update material metadata / publish state
  router.patch('/curriculum/materials/:materialId', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const user = req.auth!.user;
    if (user.role !== 'admin' && user.role !== 'teacher') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const materialId = parsePositiveInt(req.params.materialId);
    if (!materialId) {
      res.status(400).json({ error: 'invalid_material_id' });
      return;
    }
    const existing = db.getMaterialById(materialId);
    if (!existing) {
      res.status(404).json({ error: 'material_not_found' });
      return;
    }
    if (!canManageGrade(req, existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const updates: {
      titleAr?: string;
      titleEn?: string;
      materialType?: MaterialType;
      externalUrl?: string | null;
      status?: LessonStatus;
      sortOrder?: number;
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
    if (req.body?.materialType !== undefined) {
      const m = String(req.body.materialType ?? '').trim();
      if (!isMaterialType(m)) {
        res.status(400).json({ error: 'invalid_material_type' });
        return;
      }
      updates.materialType = m;
    }
    if (req.body?.status !== undefined) {
      const s = String(req.body.status ?? '').trim();
      if (!isLessonStatus(s)) {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }
      updates.status = s;
    }
    if (req.body?.sortOrder !== undefined) {
      const o = parsePositiveInt(req.body.sortOrder);
      if (!o || o > 1000) {
        res.status(400).json({ error: 'invalid_lesson_order' });
        return;
      }
      updates.sortOrder = o;
    }
    if (req.body?.externalUrl !== undefined && existing.source_kind === 'external_url') {
      const url = String(req.body.externalUrl ?? '').trim();
      if (!isSafeExternalUrl(url)) {
        res.status(400).json({ error: 'invalid_external_url' });
        return;
      }
      updates.externalUrl = url;
    }

    const updated = db.updateMaterial(materialId, updates)!;
    db.writeAuditLog({
      actorUserId: user.id,
      action: 'material.updated',
      entityType: 'material',
      entityId: materialId,
      metadata: { fields: Object.keys(updates) },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, material: serializeMaterial(updated) });
  });

  // Delete material and safely remove its private file on disk
  router.delete('/curriculum/materials/:materialId', requireReadyAuth, requireCsrf, (req: Request, res: Response) => {
    const user = req.auth!.user;
    if (user.role !== 'admin' && user.role !== 'teacher') {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    const materialId = parsePositiveInt(req.params.materialId);
    if (!materialId) {
      res.status(400).json({ error: 'invalid_material_id' });
      return;
    }
    const existing = db.getMaterialById(materialId);
    if (!existing) {
      res.status(404).json({ error: 'material_not_found' });
      return;
    }
    if (!canManageGrade(req, existing.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    db.deleteMaterial(materialId);
    if (existing.stored_filename) {
      cleanupStoredMaterialFiles(config, [existing.stored_filename]);
    }

    db.writeAuditLog({
      actorUserId: user.id,
      action: 'material.deleted',
      entityType: 'material',
      entityId: materialId,
      metadata: { lessonId: existing.lesson_id, sourceKind: existing.source_kind },
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // Authorized private download / safe video-PDF-image preview stream (supports HTTP Range)
  router.get('/curriculum/materials/:materialId/download', requireReadyAuth, (req: Request, res: Response) => {
    const materialId = parsePositiveInt(req.params.materialId);
    if (!materialId) {
      res.status(400).json({ error: 'invalid_material_id' });
      return;
    }
    const material = db.getMaterialById(materialId);
    if (!material || material.source_kind !== 'upload' || !material.stored_filename) {
      res.status(404).json({ error: 'material_not_found' });
      return;
    }

    const user = req.auth!.user;
    if (user.role === 'student') {
      if (
        !canStudentReadMaterial(user.id, {
          academic_grade: material.academic_grade,
          program_status: material.program_status,
          course_status: material.course_status,
          lesson_status: material.lesson_status,
          material_status: material.status,
        })
      ) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
    } else if (!canManageGrade(req, material.academic_grade)) {
      res.status(403).json({ error: 'grade_out_of_scope' });
      return;
    }

    const safePath = resolveSafeMaterialPath(config, material.stored_filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'file_not_found' });
      return;
    }

    const stat = fs.statSync(safePath);
    const ext = path.extname(material.stored_filename).toLowerCase();
    const spec = ALLOWED_EXTENSIONS[ext];
    const mimeType = spec?.mimeType ?? 'application/octet-stream';
    const wantsPreview = req.query.preview === '1' && Boolean(spec?.previewSafe);
    const disposition = wantsPreview ? 'inline' : 'attachment';
    const downloadName = sanitizeDisplayFilename(material.original_filename ?? `material${ext}`);
    const asciiFallback = downloadName.replace(/[^\x20-\x7E]/g, '_') || `material${ext}`;

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
    );
    res.setHeader('Accept-Ranges', 'bytes');

    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
      const start = startStr ? Number.parseInt(startStr, 10) : 0;
      const end = endStr ? Number.parseInt(endStr, 10) : stat.size - 1;
      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end >= stat.size ||
        start > end
      ) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(safePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(stat.size));
    fs.createReadStream(safePath).pipe(res);
  });

  return router;
}
