import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createExpressApp } from './server/app.ts';
import { bootstrapInitialAdmin } from './server/bootstrap.ts';
import {
  ensurePersistentDirectories,
  loadConfig,
  validateRuntimeConfig,
} from './server/config.ts';
import { DatabaseClient } from './server/db.ts';
import { Mailer } from './server/mailer.ts';

async function start(): Promise<void> {
  const config = loadConfig();
  const validation = validateRuntimeConfig(config, { checkWritable: true });
  for (const warning of validation.warnings) {
    console.warn(`[config] ${warning}`);
  }
  if (!validation.ok) {
    for (const error of validation.errors) {
      console.error(`[config] ERROR: ${error}`);
    }
    process.exit(1);
  }

  ensurePersistentDirectories(config);
  const db = new DatabaseClient(config.databasePath);
  const mailer = new Mailer(config.smtp, undefined, { allowMock: !config.isProd });

  const bootstrap = bootstrapInitialAdmin(db, config);
  if (bootstrap.status === 'created') {
    console.info(`[bootstrap] Initial admin account "${bootstrap.username}" created from environment variable.`);
  } else if (bootstrap.status === 'awaiting_password') {
    console.warn(
      `[bootstrap] ADMIN_BOOTSTRAP_PASSWORD is not set and no admin exists yet. Set ADMIN_BOOTSTRAP_PASSWORD in Secrets or complete first-run setup at /dashboard.`,
    );
  }

  const isProd = config.isProd && fs.existsSync(path.resolve(process.cwd(), 'dist/dashboard.html'));
  const app = createExpressApp({ db, config, mailer, serveFrontend: isProd });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    app.use(vite.middlewares);

    // Serve React dashboard SPA at /dashboard and /dashboard/*
    app.get(['/dashboard', '/dashboard/*'], async (req: Request, res: Response, next) => {
      try {
        res.removeHeader('Cache-Control');
        const templatePath = path.resolve(process.cwd(), 'dashboard.html');
        const rawHtml = fs.readFileSync(templatePath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    // Serve untouched public website at /
    app.get(['/', '/index.html'], async (req: Request, res: Response, next) => {
      try {
        res.removeHeader('Cache-Control');
        const publicHtmlPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(publicHtmlPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.info(
      `[server] HJ Academy listening on http://0.0.0.0:${config.port} (mode=${isProd ? 'production' : 'development'}, smtp=${mailer.getMode()})`,
    );
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[server] startup_failed:', err);
  process.exit(1);
});
