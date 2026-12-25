import fs from 'node:fs';
import path from 'node:path';
import { isPathInside, loadConfig, validateRuntimeConfig } from '../server/config.ts';

function checkGitignore(): { ok: boolean; missing: string[] } {
  const gitignorePath = path.resolve(process.cwd(), '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    return { ok: false, missing: ['.gitignore missing'] };
  }
  const lines = fs
    .readFileSync(gitignorePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim());

  const required = ['.env*', 'data/', 'backups/', 'storage/', '*.db'];
  const missing = required.filter((pattern) => !lines.includes(pattern));
  return { ok: missing.length === 0, missing };
}

function main(): void {
  const config = loadConfig();
  const validation = validateRuntimeConfig(config, { checkWritable: true });
  const gitignore = checkGitignore();
  const nodeMajor = Number.parseInt(process.versions.node.split('.')[0], 10);
  const publicDir = path.resolve(process.cwd(), 'public');
  const distDir = path.resolve(process.cwd(), 'dist');

  const report = {
    nodeVersion: process.versions.node,
    nodeSupported: nodeMajor >= 22,
    platform: process.platform,
    mode: config.nodeEnv,
    port: config.port,
    databasePathConfigured: config.databasePath !== ':memory:',
    privateStorageOutsidePublic:
      !isPathInside(config.privateStorageDir, publicDir) &&
      !isPathInside(config.privateStorageDir, distDir),
    backupDirOutsidePublic:
      !isPathInside(config.backupDir, publicDir) &&
      !isPathInside(config.backupDir, distDir),
    secretsStatus: {
      ADMIN_BOOTSTRAP_PASSWORD: config.adminBootstrapPassword.trim().length > 0 ? 'set' : 'unset',
      SESSION_SECRET: config.usingEphemeralSessionSecret ? 'ephemeral_dev_only' : 'set',
      OTP_HMAC_SECRET: config.usingEphemeralOtpSecret ? 'ephemeral_dev_only' : 'set',
    },
    smtpStatus: {
      requestedMode: config.smtp.requestedMode,
      credentialsConfigured: config.smtp.configured,
      effectiveMode:
        config.smtp.requestedMode === 'mock'
          ? config.isProd
            ? 'blocked_in_production'
            : 'mock'
          : config.smtp.configured
            ? 'smtp'
            : 'unconfigured',
    },
    gitignoreProtected: gitignore.ok,
    gitignoreMissing: gitignore.missing,
    ok: validation.ok && gitignore.ok && nodeMajor >= 22,
    errors: validation.errors,
    warnings: validation.warnings,
  };

  console.info(JSON.stringify(report, null, 2));
  if (!report.ok) {
    process.exit(1);
  }
}

main();
