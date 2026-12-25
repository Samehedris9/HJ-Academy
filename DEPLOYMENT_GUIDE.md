# HJ Academy — Local Development & Production Readiness Guide

This guide documents the confirmed two-stage deployment strategy for **HJ Academy**. No cloud provider is assumed yet, and no paid cloud service is required for Stage 1.

---

## Stage 1 — Local Development (Windows)

### Prerequisites
- **Node.js v22.x** (required for built-in `node:sqlite`)
- **npm**

### 1. Create your local `.env`
Copy `.env.example` to `.env` (never commit `.env` to Git):

**PowerShell:**
```powershell
Copy-Item .env.example .env
```

**CMD:**
```cmd
copy .env.example .env
```

Fill in local values in `.env`:
- `NODE_ENV=development`
- `PORT=3000`
- `ADMIN_BOOTSTRAP_PASSWORD=` *(choose a strong temporary password for `Supersameh`)*
- `SESSION_SECRET=` *(optional in dev; auto-generated in memory if empty)*
- `OTP_HMAC_SECRET=` *(optional in dev; auto-generated in memory if empty)*
- `DATABASE_PATH=./data/hj_academy.db`
- `PRIVATE_STORAGE_DIR=./storage/private`
- `BACKUP_DIR=./backups`
- **Email testing without real SMTP:** set `SMTP_MODE=mock` (works **only** in non-production environments; real emails are not sent and OTP codes are never logged).
- **Real SMTP testing:** set `SMTP_MODE=smtp` (or `auto`) and fill `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.

### 2. Validate Environment & Persistent Directories
```powershell
npm run env:check
```
This confirms Node.js compatibility, `.gitignore` rules, writable local directories outside `public/` and `dist/`, and secrets/SMTP status **without printing any secret values**.

### 3. Run Locally
```powershell
npm install
npm run dev
```
- Public website (unchanged): `http://localhost:3000/`
- Admin portal: `http://localhost:3000/dashboard`

### 4. Database Backup & Restore (WAL-Safe)
```powershell
# Create a consistent online backup in BACKUP_DIR (./backups/)
npm run db:backup

# Restore from a backup (verified with PRAGMA integrity_check before swapping)
npm run db:restore -- ./backups/<backup-file>.db
```
> Stop the running server before running `npm run db:restore`.

---

## Stage 2 — Future Production Hosting Checklist

Before deploying to any Node.js-compatible host, verify every item below:

1. **Runtime:** Node.js v22+ with built-in `node:sqlite` support.
2. **Persistent Disk (REQUIRED before choosing a host):**
   - Confirm the host mounts a **persistent writable volume** (not an ephemeral container filesystem) for:
     - `DATABASE_PATH` (SQLite `.db`, `-wal`, `-shm`)
     - `PRIVATE_STORAGE_DIR` (private uploaded files outside `public/` and `dist/`)
     - `BACKUP_DIR` (or off-host encrypted backup copies)
   - If the chosen host does **not** support persistent disk for SQLite, migrate `server/db.ts` to PostgreSQL before going live.
3. **Production Environment Variables (set in host Secrets, never in Git):**
   - `NODE_ENV=production`
   - `PORT=<host-assigned-port>`
   - `SESSION_SECRET=<at least 32 random chars>`
   - `OTP_HMAC_SECRET=<at least 32 random chars>`
   - `ADMIN_BOOTSTRAP_PASSWORD=<temporary strong password; rotate after first login>`
   - `SMTP_MODE=smtp` *(mock mode is strictly blocked in production)*
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
   - `TRUST_PROXY=1` *(behind reverse proxy/TLS terminator)*
4. **HTTPS & Secure Cookies:**
   - Serve strictly over HTTPS.
   - Secure session cookies (`HttpOnly; Secure; SameSite=None; Partitioned`) and `Strict-Transport-Security` header activate automatically in production over HTTPS.
5. **Build & Start Commands:**
   ```bash
   npm run build
   npm run env:check
   npm start
   ```
6. **Git Safety:** Confirm `.env`, `data/`, `backups/`, `storage/`, and `*.db*` remain excluded by `.gitignore`.
7. **Scheduled Backups:** Schedule `npm run db:backup` and periodically test `npm run db:restore` into a staging copy.

---

## ملخص سريع (بالعربية)
- **التطوير المحلي (Windows):** انسخ `.env.example` إلى `.env`، استخدم `SMTP_MODE=mock` للاختبار المحلي دون بريد حقيقي، ثم نفّذ `npm run env:check` و `npm run dev`.
- **حماية البيانات:** تظل قاعدة البيانات (`./data/hj_academy.db`) والملفات الخاصة (`./storage/private`) والنسخ الاحتياطية (`./backups`) خارج `public/` و `dist/` ومستبعدة من Git.
- **الاستضافة المستقبلية:** لا تفترض دعم SQLite الدائم قبل التحقق من وجود Persistent Disk، واضبط متغيرات الإنتاج (`SESSION_SECRET` و `OTP_HMAC_SECRET` و `SMTP_*` و HTTPS) في إعدادات الاستضافة دون وضعها داخل الكود أو Git.
