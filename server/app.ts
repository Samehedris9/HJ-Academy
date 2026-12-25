import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from './config.ts';
import type { DatabaseClient } from './db.ts';
import type { Mailer } from './mailer.ts';
import { createAuthRouter } from './authRoutes.ts';
import { createRegistrationRouter } from './registrationRoutes.ts';
import { createTeacherRouter } from './teacherRoutes.ts';
import { createCurriculumRouter } from './curriculumRoutes.ts';
import { createMaterialsRouter } from './materialsRoutes.ts';
import { createExamsRouter } from './examsRoutes.ts';
import { createPortalRouter } from './portalRoutes.ts';

export interface CreateAppOptions {
  db: DatabaseClient;
  config: AppConfig;
  mailer: Mailer;
  serveFrontend?: boolean;
}

export function createExpressApp(options: CreateAppOptions): express.Express {
  const { db, config, mailer } = options;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  // Baseline security headers (no X-Frame-Options so AI Studio iframe preview works cleanly)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cache-Control', 'no-store');
    const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (config.isProd && (req.secure || forwardedProto === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '100kb' }));

  // Malformed JSON error handler
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'invalid_json' });
      return;
    }
    next(err);
  });

  // Explicitly block direct HTTP access to sensitive server/data paths
  app.use((req: Request, res: Response, next: NextFunction) => {
    const normalized = path.posix.normalize(req.path).toLowerCase();
    if (
      normalized.startsWith('/data') ||
      normalized.startsWith('/backups') ||
      normalized.startsWith('/storage') ||
      normalized.startsWith('/server') ||
      normalized.startsWith('/scripts') ||
      normalized.startsWith('/tests') ||
      normalized.startsWith('/.env')
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  app.use('/api', createAuthRouter({ db, config, mailer }));
  app.use('/api', createRegistrationRouter({ db, config, mailer }));
  app.use('/api', createTeacherRouter({ db, config }));
  app.use('/api', createCurriculumRouter({ db, config }));
  app.use('/api', createMaterialsRouter({ db, config }));
  app.use('/api', createExamsRouter({ db, config }));
  app.use('/api', createPortalRouter({ db, config }));

  // Unknown API route returns JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'not_found' });
  });

  // Static production frontend routing when enabled
  if (options.serveFrontend) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use((req: Request, res: Response, next: NextFunction) => {
        if (!req.path.startsWith('/api')) {
          res.removeHeader('Cache-Control');
        }
        next();
      });
      app.use(express.static(distDir, { index: false }));

      // New dashboards under /dashboard and /dashboard/*
      app.get(['/dashboard', '/dashboard/*'], (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'dashboard.html'));
      });

      // Public website at / (untouched index.html)
      app.get('/', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Fallback safe error handler (never leaks stack traces)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server] unhandled_error:', err?.name ?? 'Error');
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
