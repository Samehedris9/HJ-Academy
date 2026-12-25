import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../server/config.ts';
import { DatabaseClient, restoreDatabaseFromBackup } from '../server/db.ts';

function main(): void {
  const [command, argPath] = process.argv.slice(2);
  const config = loadConfig();
  const dbPath = config.databasePath;

  if (command === 'backup') {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = argPath
      ? path.resolve(process.cwd(), argPath)
      : path.join(config.backupDir, `hj_academy-${stamp}.db`);

    const db = new DatabaseClient(dbPath);
    try {
      const result = db.backupTo(dest);
      console.info(JSON.stringify({ ok: true, action: 'backup', path: result.path, bytes: result.bytes }));
    } finally {
      db.close();
    }
    return;
  }

  if (command === 'restore') {
    if (!argPath) {
      console.error('Usage: tsx scripts/db-backup.ts restore <backup-file-path>');
      process.exit(1);
    }
    const backupFile = path.resolve(process.cwd(), argPath);
    if (!fs.existsSync(backupFile)) {
      console.error(`Backup file not found: ${backupFile}`);
      process.exit(1);
    }
    restoreDatabaseFromBackup(backupFile, dbPath);
    const db = new DatabaseClient(dbPath);
    try {
      const health = db.getHealth();
      console.info(JSON.stringify({ ok: true, action: 'restore', target: dbPath, integrity: health.integrityCheck }));
    } finally {
      db.close();
    }
    return;
  }

  console.error('Usage: tsx scripts/db-backup.ts <backup|restore> [path]');
  process.exit(1);
}

main();
