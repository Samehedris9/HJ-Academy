import type { AppConfig } from './config.ts';
import type { DatabaseClient } from './db.ts';
import { hashPassword } from './security.ts';

export interface BootstrapResult {
  status: 'created' | 'exists' | 'awaiting_password';
  username: string;
}

/**
 * Idempotently bootstraps the initial Admin account ("Supersameh") from
 * process.env.ADMIN_BOOTSTRAP_PASSWORD. Never hardcodes or logs passwords.
 */
export function bootstrapInitialAdmin(db: DatabaseClient, config: AppConfig): BootstrapResult {
  const existing = db.getUserByUsername(config.adminBootstrapUsername);
  if (existing) {
    return { status: 'exists', username: existing.username };
  }

  if (!config.adminBootstrapPassword || config.adminBootstrapPassword.trim().length === 0) {
    return { status: 'awaiting_password', username: config.adminBootstrapUsername };
  }

  const passwordHash = hashPassword(config.adminBootstrapPassword);
  db.transaction(() => {
    const check = db.getUserByUsername(config.adminBootstrapUsername);
    if (check) return;
    const created = db.createAdminUser({
      username: config.adminBootstrapUsername,
      fullName: 'Sameh Edris (Admin)',
      passwordHash,
      mustVerifyEmail: true,
      mustChangePassword: true,
    });
    db.writeAuditLog({
      actorUserId: created.id,
      action: 'admin.bootstrap.created',
      entityType: 'user',
      entityId: created.id,
      metadata: { username: created.username, source: 'env' },
    });
  });

  return { status: 'created', username: config.adminBootstrapUsername };
}
