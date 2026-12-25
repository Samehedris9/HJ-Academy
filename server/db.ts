import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type UserRole = 'admin' | 'teacher' | 'student';
export type UserStatus =
  | 'active'
  | 'pending_verification'
  | 'pending_approval'
  | 'suspended'
  | 'rejected';
export type OtpPurpose = 'admin_email_verify' | 'password_reset' | 'student_email_verify';

export const ACADEMIC_GRADES = [
  'prep_1',
  'prep_2',
  'prep_3',
  'sec_1',
  'sec_2',
  'sec_3',
] as const;

export type AcademicGrade = (typeof ACADEMIC_GRADES)[number];
export type ApprovalStatus =
  | 'awaiting_email_verification'
  | 'pending_approval'
  | 'approved'
  | 'rejected';

export interface StudentRegistrationRow {
  user_id: number;
  username: string;
  full_name: string;
  email: string | null;
  pending_email: string | null;
  mobile_phone: string;
  academic_grade: AcademicGrade;
  user_status: UserStatus;
  email_verified_at: string | null;
  approval_status: ApprovalStatus;
  rejection_reason: string | null;
  reviewed_by_user_id: number | null;
  reviewed_by_username: string | null;
  reviewed_at: string | null;
  registered_at: string;
}

export interface ApprovalHistoryRow {
  id: number;
  student_user_id: number;
  actor_user_id: number | null;
  actor_username: string | null;
  actor_role: 'admin' | 'teacher';
  action: 'approved' | 'rejected';
  reason: string | null;
  created_at: string;
}

export interface UserRow {
  id: number;
  username: string;
  email: string | null;
  pending_email: string | null;
  full_name: string;
  password_hash: string;
  role: UserRole;
  status: UserStatus;
  must_verify_email: number;
  must_change_password: number;
  email_verified_at: string | null;
  password_changed_at: string | null;
  last_login_at: string | null;
  failed_login_count: number;
  locked_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface SessionRow {
  id: number;
  user_id: number;
  token_hash: string;
  csrf_token_hash: string;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: string;
  revoked_at: string | null;
  last_seen_at: string;
  created_at: string;
}

export interface OtpRow {
  id: number;
  user_id: number;
  purpose: OtpPurpose;
  target_email: string;
  code_hash: string;
  expires_at: string;
  used_at: string | null;
  attempts: number;
  max_attempts: number;
  last_sent_at: string;
  resend_count: number;
  invalidated_at: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: number;
  actor_user_id: number | null;
  actor_username: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata_json: string | null;
  ip_address: string | null;
  created_at: string;
}

export type ContentStatus = 'draft' | 'published' | 'archived';
export type LessonStatus = 'draft' | 'published';

export interface ProgramRow {
  id: number;
  title_ar: string;
  title_en: string;
  description: string | null;
  academic_grade: AcademicGrade;
  status: ContentStatus;
  created_by_user_id: number | null;
  created_by_username: string | null;
  courses_count: number;
  lessons_count: number;
  created_at: string;
  updated_at: string;
}

export interface CourseRow {
  id: number;
  program_id: number;
  program_title_ar: string;
  program_title_en: string;
  title_ar: string;
  title_en: string;
  description: string | null;
  academic_grade: AcademicGrade;
  status: ContentStatus;
  created_by_user_id: number | null;
  lessons_count: number;
  created_at: string;
  updated_at: string;
}

export interface LessonRow {
  id: number;
  course_id: number;
  academic_grade: AcademicGrade;
  title_ar: string;
  title_en: string;
  summary: string | null;
  lesson_order: number;
  duration_minutes: number;
  status: LessonStatus;
  created_by_user_id: number | null;
  created_at: string;
  updated_at: string;
}

export type MaterialType = 'document' | 'video' | 'presentation' | 'link';
export type MaterialSourceKind = 'upload' | 'external_url';

export interface LessonMaterialRow {
  id: number;
  lesson_id: number;
  course_id: number;
  program_id: number;
  academic_grade: AcademicGrade;
  lesson_status: LessonStatus;
  course_status: ContentStatus;
  program_status: ContentStatus;
  title_ar: string;
  title_en: string;
  material_type: MaterialType;
  source_kind: MaterialSourceKind;
  external_url: string | null;
  original_filename: string | null;
  stored_filename: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  sort_order: number;
  status: LessonStatus;
  created_by_user_id: number | null;
  created_at: string;
  updated_at: string;
}

export type ExamStatus = 'draft' | 'scheduled' | 'closed';
export type QuestionType = 'mcq' | 'true_false' | 'short_answer' | 'essay';
export type SubmissionStatus = 'in_progress' | 'submitted' | 'graded';

export interface ExamRow {
  id: number;
  course_id: number;
  program_id: number;
  course_title_ar: string;
  course_title_en: string;
  course_status: ContentStatus;
  program_status: ContentStatus;
  academic_grade: AcademicGrade;
  title_ar: string;
  title_en: string;
  instructions: string | null;
  scheduled_at: string | null;
  duration_minutes: number;
  max_score: number;
  pass_score: number;
  show_answers_after_grading: number;
  status: ExamStatus;
  questions_count: number;
  submissions_count: number;
  pending_grading_count: number;
  created_by_user_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface ExamQuestionRow {
  id: number;
  exam_id: number;
  question_type: QuestionType;
  prompt_ar: string;
  prompt_en: string;
  options_json: string | null;
  correct_option_index: number | null;
  correct_boolean: number | null;
  correct_answer_text: string | null;
  points: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ExamSubmissionRow {
  id: number;
  exam_id: number;
  student_user_id: number;
  student_username: string;
  student_full_name: string;
  academic_grade: AcademicGrade;
  score: number | null;
  max_score: number;
  status: SubmissionStatus;
  started_at: string | null;
  submitted_at: string;
  graded_at: string | null;
  graded_by_user_id: number | null;
  graded_by_username: string | null;
  teacher_feedback: string | null;
  results_published_at: string | null;
}

export interface ExamAnswerRow {
  id: number;
  submission_id: number;
  question_id: number;
  selected_option_index: number | null;
  selected_boolean: number | null;
  answer_text: string | null;
  points_awarded: number | null;
  teacher_feedback: string | null;
  auto_graded: number;
}

export interface GradeAuditHistoryRow {
  id: number;
  submission_id: number;
  actor_user_id: number | null;
  actor_username: string | null;
  actor_role: 'admin' | 'teacher' | 'system';
  previous_score: number | null;
  new_score: number | null;
  previous_status: string | null;
  new_status: string;
  reason: string | null;
  created_at: string;
}

export interface TeacherProfileRow {
  user_id: number;
  title_ar: string | null;
  title_en: string | null;
  specialty: string | null;
  phone: string | null;
  bio: string | null;
  updated_at: string;
}

export interface TeacherSummaryRow {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
  title_ar: string | null;
  title_en: string | null;
  specialty: string | null;
  phone: string | null;
  assigned_grades: AcademicGrade[];
}

export interface TeacherDashboardData {
  teacher: {
    id: number;
    username: string;
    fullName: string;
    email: string | null;
    lastLoginAt: string | null;
    titleAr: string | null;
    titleEn: string | null;
    specialty: string | null;
    phone: string | null;
    bio: string | null;
  };
  assignedGrades: AcademicGrade[];
  allowTeacherApproval: boolean;
  counts: {
    assignedGrades: number;
    programs: number;
    courses: number;
    lessons: number;
    students: number;
    pendingApprovals: number;
    upcomingExams: number;
    pendingGrading: number;
  };
  programs: Array<{
    id: number;
    titleAr: string;
    titleEn: string;
    academicGrade: AcademicGrade;
    status: string;
    coursesCount: number;
    lessonsCount: number;
  }>;
  pendingRegistrations: StudentRegistrationRow[];
  upcomingExams: Array<{
    id: number;
    titleAr: string;
    titleEn: string;
    courseTitleAr: string;
    courseTitleEn: string;
    academicGrade: AcademicGrade;
    scheduledAt: string;
    durationMinutes: number;
    maxScore: number;
    status: string;
  }>;
  recentSubmissions: Array<{
    id: number;
    examId: number;
    examTitleAr: string;
    examTitleEn: string;
    studentName: string;
    academicGrade: AcademicGrade;
    score: number | null;
    maxScore: number;
    status: string;
    submittedAt: string;
  }>;
  recentActivities: Array<{
    id: number;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
  }>;
  performance: {
    gradedCount: number;
    averageScorePercent: number | null;
    passRatePercent: number | null;
    gradeBreakdown: Array<{
      academicGrade: AcademicGrade;
      studentsCount: number;
      pendingApprovalsCount: number;
      gradedCount: number;
      averageScorePercent: number | null;
    }>;
  };
}

export type AnnouncementStatus = 'draft' | 'published';

export interface AnnouncementRow {
  id: number;
  academic_grade: AcademicGrade | null;
  title_ar: string;
  title_en: string;
  body_ar: string;
  body_en: string;
  status: AnnouncementStatus;
  created_by_user_id: number | null;
  created_by_username: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentGradeHistoryItem {
  submissionId: number;
  examId: number;
  examTitleAr: string;
  examTitleEn: string;
  courseTitleAr: string;
  courseTitleEn: string;
  score: number;
  maxScore: number;
  passScore: number;
  passed: boolean;
  percent: number;
  teacherFeedback: string | null;
  submittedAt: string;
  gradedAt: string | null;
  resultsPublishedAt: string;
}

export interface StudentOverviewData {
  profile: {
    userId: number;
    username: string;
    fullName: string;
    email: string | null;
    mobilePhone: string;
    academicGrade: AcademicGrade;
    approvalStatus: ApprovalStatus;
    lastLoginAt: string | null;
  };
  progress: {
    programsCount: number;
    coursesCount: number;
    totalLessons: number;
    completedLessons: number;
    progressPercent: number;
    publishedExamsCount: number;
    averageScorePercent: number | null;
    upcomingExamsCount: number;
  };
  recentGrades: StudentGradeHistoryItem[];
  latestAnnouncements: AnnouncementRow[];
  upcomingExams: Array<{
    id: number;
    titleAr: string;
    titleEn: string;
    courseTitleAr: string;
    courseTitleEn: string;
    scheduledAt: string | null;
    durationMinutes: number;
    maxScore: number;
    status: ExamStatus;
    attemptStatus: SubmissionStatus | null;
  }>;
}

export interface StudentProgramItem {
  id: number;
  titleAr: string;
  titleEn: string;
  description: string | null;
  academicGrade: AcademicGrade;
  totalLessons: number;
  completedLessons: number;
  progressPercent: number;
  courses: Array<{
    id: number;
    titleAr: string;
    titleEn: string;
    description: string | null;
    totalLessons: number;
    completedLessons: number;
    progressPercent: number;
    lessons: Array<{
      id: number;
      titleAr: string;
      titleEn: string;
      summary: string | null;
      lessonOrder: number;
      durationMinutes: number;
      completed: boolean;
      completedAt: string | null;
      materials: Array<{
        id: number;
        titleAr: string;
        titleEn: string;
        materialType: MaterialType;
        sourceKind: MaterialSourceKind;
        externalUrl: string | null;
        originalFilename: string | null;
        mimeType: string | null;
        sizeBytes: number | null;
        previewSafe: boolean;
        downloadUrl: string | null;
      }>;
    }>;
  }>;
}

export interface AdminReportData {
  summary: {
    totalStudents: number;
    approvedStudents: number;
    pendingApprovals: number;
    totalTeachers: number;
    publishedPrograms: number;
    publishedCourses: number;
    publishedLessons: number;
    totalMaterials: number;
    totalExams: number;
    publishedAnnouncements: number;
    gradedSubmissions: number;
    pendingGradingSubmissions: number;
    averageScorePercent: number | null;
    passRatePercent: number | null;
    averageLessonCompletionPercent: number | null;
  };
  gradeBreakdown: Array<{
    academicGrade: AcademicGrade;
    approvedStudents: number;
    pendingApprovals: number;
    programsCount: number;
    coursesCount: number;
    lessonsCount: number;
    examsCount: number;
    gradedSubmissions: number;
    averageScorePercent: number | null;
    passRatePercent: number | null;
    lessonCompletionPercent: number | null;
  }>;
  recentGradedSubmissions: Array<{
    submissionId: number;
    examId: number;
    examTitleAr: string;
    examTitleEn: string;
    studentName: string;
    academicGrade: AcademicGrade;
    score: number;
    maxScore: number;
    passScore: number;
    passed: boolean;
    published: boolean;
    gradedAt: string | null;
  }>;
}

export interface DatabaseHealth {
  engine: 'sqlite';
  journalMode: string;
  foreignKeysEnabled: boolean;
  integrityCheck: string;
  schemaVersion: string;
  counts: {
    users: number;
    admins: number;
    teachers: number;
    students: number;
    pendingApprovals: number;
    activeSessions: number;
    auditLogs: number;
  };
}

export class DatabaseClient {
  public readonly sqlite: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true, mode: 0o700 });
    }
    this.sqlite = new DatabaseSync(dbPath);
    this.configurePragmas();
    this.runMigrations();
  }

  private configurePragmas(): void {
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
    this.sqlite.exec('PRAGMA busy_timeout = 5000;');
    if (this.dbPath !== ':memory:') {
      this.sqlite.exec('PRAGMA journal_mode = WAL;');
      this.sqlite.exec('PRAGMA synchronous = NORMAL;');
    }
  }

  public transaction<T>(fn: () => T): T {
    this.sqlite.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.sqlite.exec('COMMIT;');
      return result;
    } catch (err) {
      this.sqlite.exec('ROLLBACK;');
      throw err;
    }
  }

  private runMigrations(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS system_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT UNIQUE COLLATE NOCASE,
        pending_email TEXT COLLATE NOCASE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_verification', 'pending_approval', 'suspended', 'rejected')),
        must_verify_email INTEGER NOT NULL DEFAULT 0 CHECK (must_verify_email IN (0, 1)),
        must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
        email_verified_at TEXT,
        password_changed_at TEXT,
        last_login_at TEXT,
        failed_login_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
        locked_until TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE INDEX IF NOT EXISTS idx_users_role_status ON users (role, status);

      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        csrf_token_hash TEXT NOT NULL,
        ip_address TEXT,
        user_agent TEXT,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);

      CREATE TABLE IF NOT EXISTS otp_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        purpose TEXT NOT NULL CHECK (purpose IN ('admin_email_verify', 'password_reset', 'student_email_verify')),
        target_email TEXT NOT NULL COLLATE NOCASE,
        code_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
        last_sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        resend_count INTEGER NOT NULL DEFAULT 0 CHECK (resend_count >= 0),
        invalidated_at TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_otp_user_purpose ON otp_codes (user_id, purpose, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_otp_target_email ON otp_codes (target_email, purpose);

      CREATE TABLE IF NOT EXISTS rate_limits (
        key TEXT PRIMARY KEY,
        window_start TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
        blocked_until TEXT
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_user_id INTEGER,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        metadata_json TEXT,
        ip_address TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs (actor_user_id);

      CREATE TABLE IF NOT EXISTS student_profiles (
        user_id INTEGER PRIMARY KEY,
        mobile_phone TEXT NOT NULL,
        academic_grade TEXT NOT NULL CHECK (academic_grade IN ('prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3')),
        approval_status TEXT NOT NULL DEFAULT 'awaiting_email_verification' CHECK (approval_status IN ('awaiting_email_verification', 'pending_approval', 'approved', 'rejected')),
        rejection_reason TEXT,
        reviewed_by_user_id INTEGER,
        reviewed_at TEXT,
        registered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (reviewed_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_student_profiles_status_grade
        ON student_profiles (approval_status, academic_grade, registered_at DESC);

      CREATE TABLE IF NOT EXISTS teacher_grade_assignments (
        teacher_user_id INTEGER NOT NULL,
        academic_grade TEXT NOT NULL CHECK (academic_grade IN ('prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3')),
        assigned_by_user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (teacher_user_id, academic_grade),
        FOREIGN KEY (teacher_user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (assigned_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS registration_approval_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_user_id INTEGER NOT NULL,
        actor_user_id INTEGER,
        actor_role TEXT NOT NULL CHECK (actor_role IN ('admin', 'teacher')),
        action TEXT NOT NULL CHECK (action IN ('approved', 'rejected')),
        reason TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (student_user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_approval_history_student
        ON registration_approval_history (student_user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS teacher_profiles (
        user_id INTEGER PRIMARY KEY,
        title_ar TEXT,
        title_en TEXT,
        specialty TEXT,
        phone TEXT,
        bio TEXT,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS programs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title_ar TEXT NOT NULL,
        title_en TEXT NOT NULL,
        description TEXT,
        academic_grade TEXT NOT NULL CHECK (academic_grade IN ('prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3')),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
        created_by_user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_programs_grade_status ON programs (academic_grade, status);

      CREATE TABLE IF NOT EXISTS courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        program_id INTEGER NOT NULL,
        title_ar TEXT NOT NULL,
        title_en TEXT NOT NULL,
        description TEXT,
        academic_grade TEXT NOT NULL CHECK (academic_grade IN ('prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3')),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
        created_by_user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (program_id) REFERENCES programs (id) ON DELETE CASCADE,
        FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_courses_program ON courses (program_id);
      CREATE INDEX IF NOT EXISTS idx_courses_grade_status ON courses (academic_grade, status);

      CREATE TABLE IF NOT EXISTS lessons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL,
        title_ar TEXT NOT NULL,
        title_en TEXT NOT NULL,
        lesson_order INTEGER NOT NULL DEFAULT 1 CHECK (lesson_order >= 1),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
        created_by_user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE,
        FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_lessons_course_order ON lessons (course_id, lesson_order);

      CREATE TABLE IF NOT EXISTS exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER NOT NULL,
        academic_grade TEXT NOT NULL CHECK (academic_grade IN ('prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3')),
        title_ar TEXT NOT NULL,
        title_en TEXT NOT NULL,
        instructions TEXT,
        scheduled_at TEXT,
        duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes > 0),
        max_score REAL NOT NULL DEFAULT 100 CHECK (max_score > 0),
        pass_score REAL NOT NULL DEFAULT 60 CHECK (pass_score >= 0),
        show_answers_after_grading INTEGER NOT NULL DEFAULT 0 CHECK (show_answers_after_grading IN (0, 1)),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'closed')),
        created_by_user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE,
        FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_exams_grade_scheduled ON exams (academic_grade, status, scheduled_at);

      CREATE TABLE IF NOT EXISTS exam_submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_id INTEGER NOT NULL,
        student_user_id INTEGER NOT NULL,
        score REAL CHECK (score IS NULL OR score >= 0),
        max_score REAL NOT NULL DEFAULT 100 CHECK (max_score > 0),
        status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('in_progress', 'submitted', 'graded')),
        started_at TEXT,
        submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        graded_at TEXT,
        graded_by_user_id INTEGER,
        teacher_feedback TEXT,
        results_published_at TEXT,
        UNIQUE (exam_id, student_user_id),
        FOREIGN KEY (exam_id) REFERENCES exams (id) ON DELETE CASCADE,
        FOREIGN KEY (student_user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (graded_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_exam_submissions_exam_status
        ON exam_submissions (exam_id, status, submitted_at DESC);
      CREATE INDEX IF NOT EXISTS idx_exam_submissions_student
        ON exam_submissions (student_user_id, submitted_at DESC);

      CREATE TABLE IF NOT EXISTS lesson_materials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lesson_id INTEGER NOT NULL,
        title_ar TEXT NOT NULL,
        title_en TEXT NOT NULL,
        material_type TEXT NOT NULL CHECK (material_type IN ('document', 'video', 'presentation', 'link')),
        source_kind TEXT NOT NULL CHECK (source_kind IN ('upload', 'external_url')),
        external_url TEXT,
        original_filename TEXT,
        stored_filename TEXT UNIQUE,
        mime_type TEXT,
        size_bytes INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
        sort_order INTEGER NOT NULL DEFAULT 1 CHECK (sort_order >= 1),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
        created_by_user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (lesson_id) REFERENCES lessons (id) ON DELETE CASCADE,
        FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_lesson_materials_lesson
        ON lesson_materials (lesson_id, sort_order ASC, id ASC);

      CREATE TABLE IF NOT EXISTS exam_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_id INTEGER NOT NULL,
        question_type TEXT NOT NULL CHECK (question_type IN ('mcq', 'true_false', 'short_answer', 'essay')),
        prompt_ar TEXT NOT NULL,
        prompt_en TEXT NOT NULL,
        options_json TEXT,
        correct_option_index INTEGER,
        correct_boolean INTEGER CHECK (correct_boolean IS NULL OR correct_boolean IN (0, 1)),
        correct_answer_text TEXT,
        points REAL NOT NULL DEFAULT 1 CHECK (points > 0),
        sort_order INTEGER NOT NULL DEFAULT 1 CHECK (sort_order >= 1),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (exam_id) REFERENCES exams (id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_exam_questions_exam
        ON exam_questions (exam_id, sort_order ASC, id ASC);

      CREATE TABLE IF NOT EXISTS exam_answers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER NOT NULL,
        question_id INTEGER NOT NULL,
        selected_option_index INTEGER,
        selected_boolean INTEGER CHECK (selected_boolean IS NULL OR selected_boolean IN (0, 1)),
        answer_text TEXT,
        points_awarded REAL CHECK (points_awarded IS NULL OR points_awarded >= 0),
        teacher_feedback TEXT,
        auto_graded INTEGER NOT NULL DEFAULT 0 CHECK (auto_graded IN (0, 1)),
        UNIQUE (submission_id, question_id),
        FOREIGN KEY (submission_id) REFERENCES exam_submissions (id) ON DELETE CASCADE,
        FOREIGN KEY (question_id) REFERENCES exam_questions (id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_exam_answers_submission
        ON exam_answers (submission_id);

      CREATE TABLE IF NOT EXISTS grade_audit_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER NOT NULL,
        actor_user_id INTEGER,
        actor_role TEXT NOT NULL CHECK (actor_role IN ('admin', 'teacher', 'system')),
        previous_score REAL,
        new_score REAL,
        previous_status TEXT,
        new_status TEXT NOT NULL,
        reason TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (submission_id) REFERENCES exam_submissions (id) ON DELETE CASCADE,
        FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_grade_audit_submission
        ON grade_audit_history (submission_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS lesson_progress (
        student_user_id INTEGER NOT NULL,
        lesson_id INTEGER NOT NULL,
        completed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (student_user_id, lesson_id),
        FOREIGN KEY (student_user_id) REFERENCES users (id) ON DELETE CASCADE,
        FOREIGN KEY (lesson_id) REFERENCES lessons (id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_lesson_progress_lesson
        ON lesson_progress (lesson_id);

      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        academic_grade TEXT CHECK (academic_grade IS NULL OR academic_grade IN ('prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3')),
        title_ar TEXT NOT NULL,
        title_en TEXT NOT NULL,
        body_ar TEXT NOT NULL,
        body_en TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
        created_by_user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_announcements_status_grade
        ON announcements (status, academic_grade, created_at DESC);
    `);

    // Upgrade Phase 2 otp_codes CHECK constraint safely if database existed before Phase 3
    const otpSchemaRow = this.sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'otp_codes'")
      .get() as { sql?: string } | undefined;
    if (otpSchemaRow?.sql && !otpSchemaRow.sql.includes('student_email_verify')) {
      this.transaction(() => {
        this.sqlite.exec(`
          CREATE TABLE otp_codes_v3 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            purpose TEXT NOT NULL CHECK (purpose IN ('admin_email_verify', 'password_reset', 'student_email_verify')),
            target_email TEXT NOT NULL COLLATE NOCASE,
            code_hash TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            used_at TEXT,
            attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
            max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
            last_sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
            resend_count INTEGER NOT NULL DEFAULT 0 CHECK (resend_count >= 0),
            invalidated_at TEXT,
            created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
          );
          INSERT INTO otp_codes_v3 (
            id, user_id, purpose, target_email, code_hash, expires_at,
            used_at, attempts, max_attempts, last_sent_at, resend_count, invalidated_at, created_at
          )
          SELECT
            id, user_id, purpose, target_email, code_hash, expires_at,
            used_at, attempts, max_attempts, last_sent_at, resend_count, invalidated_at, created_at
          FROM otp_codes;
          DROP TABLE otp_codes;
          ALTER TABLE otp_codes_v3 RENAME TO otp_codes;
          CREATE INDEX IF NOT EXISTS idx_otp_user_purpose ON otp_codes (user_id, purpose, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_otp_target_email ON otp_codes (target_email, purpose);
        `);
      });
    }

    // Upgrade Phase 4 lessons table cleanly with summary and duration_minutes columns
    const lessonCols = this.sqlite
      .prepare("PRAGMA table_info('lessons')")
      .all() as unknown as Array<{ name: string }>;
    const lessonColNames = new Set(lessonCols.map((c) => c.name));
    if (!lessonColNames.has('summary')) {
      this.sqlite.exec('ALTER TABLE lessons ADD COLUMN summary TEXT;');
    }
    if (!lessonColNames.has('duration_minutes')) {
      this.sqlite.exec(
        'ALTER TABLE lessons ADD COLUMN duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes > 0);',
      );
    }

    // Upgrade Phase 6 exams table cleanly with instructions, pass_score, show_answers_after_grading
    const examCols = this.sqlite
      .prepare("PRAGMA table_info('exams')")
      .all() as unknown as Array<{ name: string }>;
    const examColNames = new Set(examCols.map((c) => c.name));
    if (!examColNames.has('instructions')) {
      this.sqlite.exec('ALTER TABLE exams ADD COLUMN instructions TEXT;');
    }
    if (!examColNames.has('pass_score')) {
      this.sqlite.exec(
        'ALTER TABLE exams ADD COLUMN pass_score REAL NOT NULL DEFAULT 60 CHECK (pass_score >= 0);',
      );
    }
    if (!examColNames.has('show_answers_after_grading')) {
      this.sqlite.exec(
        'ALTER TABLE exams ADD COLUMN show_answers_after_grading INTEGER NOT NULL DEFAULT 0 CHECK (show_answers_after_grading IN (0, 1));',
      );
    }

    // Upgrade Phase 6 exam_submissions CHECK constraint & columns cleanly for Phase 7 online taking
    const subSchemaRow = this.sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'exam_submissions'")
      .get() as { sql?: string } | undefined;
    if (subSchemaRow?.sql && !subSchemaRow.sql.includes('in_progress')) {
      this.transaction(() => {
        this.sqlite.exec(`
          CREATE TABLE exam_submissions_v7 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL,
            student_user_id INTEGER NOT NULL,
            score REAL CHECK (score IS NULL OR score >= 0),
            max_score REAL NOT NULL DEFAULT 100 CHECK (max_score > 0),
            status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('in_progress', 'submitted', 'graded')),
            started_at TEXT,
            submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
            graded_at TEXT,
            graded_by_user_id INTEGER,
            teacher_feedback TEXT,
            results_published_at TEXT,
            UNIQUE (exam_id, student_user_id),
            FOREIGN KEY (exam_id) REFERENCES exams (id) ON DELETE CASCADE,
            FOREIGN KEY (student_user_id) REFERENCES users (id) ON DELETE CASCADE,
            FOREIGN KEY (graded_by_user_id) REFERENCES users (id) ON DELETE SET NULL
          );
          INSERT INTO exam_submissions_v7 (
            id, exam_id, student_user_id, score, max_score, status, submitted_at, graded_at, graded_by_user_id
          )
          SELECT
            id, exam_id, student_user_id, score, max_score, status, submitted_at, graded_at, graded_by_user_id
          FROM exam_submissions;
          DROP TABLE exam_submissions;
          ALTER TABLE exam_submissions_v7 RENAME TO exam_submissions;
          CREATE INDEX IF NOT EXISTS idx_exam_submissions_exam_status
            ON exam_submissions (exam_id, status, submitted_at DESC);
          CREATE INDEX IF NOT EXISTS idx_exam_submissions_student
            ON exam_submissions (student_user_id, submitted_at DESC);
        `);
      });
    }

    this.sqlite
      .prepare(`
        INSERT INTO system_meta (key, value, updated_at)
        VALUES ('schema_version', '8.0.0', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        ON CONFLICT(key) DO UPDATE SET value = '8.0.0', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      `)
      .run();

    this.sqlite
      .prepare(`
        INSERT INTO system_meta (key, value, updated_at)
        VALUES ('allow_teacher_approval', 'false', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        ON CONFLICT(key) DO NOTHING
      `)
      .run();
  }

  public getUserById(id: number): UserRow | undefined {
    return this.sqlite
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(id) as UserRow | undefined;
  }

  public getUserByUsername(username: string): UserRow | undefined {
    return this.sqlite
      .prepare('SELECT * FROM users WHERE username = ? LIMIT 1')
      .get(username.trim()) as UserRow | undefined;
  }

  public getUserByEmail(email: string): UserRow | undefined {
    return this.sqlite
      .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
      .get(email.trim().toLowerCase()) as UserRow | undefined;
  }

  public getUserByLoginIdentifier(identifier: string): UserRow | undefined {
    const clean = identifier.trim();
    if (clean.includes('@')) {
      return this.getUserByEmail(clean);
    }
    return this.getUserByUsername(clean);
  }

  public countAdmins(): number {
    const row = this.sqlite
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")
      .get() as { count: number };
    return Number(row?.count ?? 0);
  }

  public createAdminUser(params: {
    username: string;
    fullName: string;
    passwordHash: string;
    mustVerifyEmail: boolean;
    mustChangePassword: boolean;
  }): UserRow {
    const res = this.sqlite
      .prepare(`
        INSERT INTO users (
          username, full_name, password_hash, role, status,
          must_verify_email, must_change_password
        ) VALUES (?, ?, ?, 'admin', 'active', ?, ?)
      `)
      .run(
        params.username,
        params.fullName,
        params.passwordHash,
        params.mustVerifyEmail ? 1 : 0,
        params.mustChangePassword ? 1 : 0,
      );
    return this.getUserById(Number(res.lastInsertRowid))!;
  }

  public recordLoginFailure(userId: number, maxFailures: number, lockoutMs: number): {
    failedCount: number;
    lockedUntil: string | null;
  } {
    const user = this.getUserById(userId);
    const failedCount = (user?.failed_login_count ?? 0) + 1;
    const lockedUntil =
      failedCount >= maxFailures ? new Date(Date.now() + lockoutMs).toISOString() : null;

    this.sqlite
      .prepare(`
        UPDATE users
        SET failed_login_count = ?,
            locked_until = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `)
      .run(failedCount, lockedUntil, userId);

    return { failedCount, lockedUntil };
  }

  public recordLoginSuccess(userId: number): void {
    this.sqlite
      .prepare(`
        UPDATE users
        SET failed_login_count = 0,
            locked_until = NULL,
            last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `)
      .run(userId);
  }

  public createSession(params: {
    userId: number;
    tokenHash: string;
    csrfTokenHash: string;
    ipAddress: string | null;
    userAgent: string | null;
    expiresAt: string;
  }): SessionRow {
    const res = this.sqlite
      .prepare(`
        INSERT INTO sessions (user_id, token_hash, csrf_token_hash, ip_address, user_agent, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.userId,
        params.tokenHash,
        params.csrfTokenHash,
        params.ipAddress,
        params.userAgent ? params.userAgent.slice(0, 255) : null,
        params.expiresAt,
      );
    return this.sqlite
      .prepare('SELECT * FROM sessions WHERE id = ? LIMIT 1')
      .get(Number(res.lastInsertRowid)) as unknown as SessionRow;
  }

  public getActiveSessionByTokenHash(tokenHash: string): { session: SessionRow; user: UserRow } | null {
    const session = this.sqlite
      .prepare(`
        SELECT * FROM sessions
        WHERE token_hash = ? AND revoked_at IS NULL
        LIMIT 1
      `)
      .get(tokenHash) as SessionRow | undefined;
    if (!session) return null;

    if (Date.parse(session.expires_at) <= Date.now()) {
      this.revokeSessionById(session.id);
      return null;
    }

    const user = this.getUserById(session.user_id);
    if (!user || user.status !== 'active') {
      return null;
    }

    this.sqlite
      .prepare(`UPDATE sessions SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
      .run(session.id);

    return { session, user };
  }

  public revokeSessionById(sessionId: number): void {
    this.sqlite
      .prepare(`UPDATE sessions SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND revoked_at IS NULL`)
      .run(sessionId);
  }

  public revokeOtherSessions(userId: number, keepSessionId: number): void {
    this.sqlite
      .prepare(`
        UPDATE sessions
        SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE user_id = ? AND id != ? AND revoked_at IS NULL
      `)
      .run(userId, keepSessionId);
  }

  public revokeAllUserSessions(userId: number): void {
    this.sqlite
      .prepare(`
        UPDATE sessions
        SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE user_id = ? AND revoked_at IS NULL
      `)
      .run(userId);
  }

  public getLatestOtp(userId: number, purpose: OtpPurpose): OtpRow | undefined {
    return this.sqlite
      .prepare(`
        SELECT * FROM otp_codes
        WHERE user_id = ? AND purpose = ?
        ORDER BY id DESC
        LIMIT 1
      `)
      .get(userId, purpose) as OtpRow | undefined;
  }

  public countRecentOtpSends(userId: number, purpose: OtpPurpose, sinceIso: string): number {
    const row = this.sqlite
      .prepare(`
        SELECT COUNT(*) AS count FROM otp_codes
        WHERE user_id = ? AND purpose = ? AND created_at >= ?
      `)
      .get(userId, purpose, sinceIso) as { count: number };
    return Number(row?.count ?? 0);
  }

  public issueOtp(params: {
    userId: number;
    purpose: OtpPurpose;
    targetEmail: string;
    codeHash: string;
    expiresAt: string;
    maxAttempts: number;
    resendCount: number;
  }): OtpRow {
    return this.transaction(() => {
      this.sqlite
        .prepare(`
          UPDATE otp_codes
          SET invalidated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE user_id = ? AND purpose = ? AND used_at IS NULL AND invalidated_at IS NULL
        `)
        .run(params.userId, params.purpose);

      if (params.purpose === 'admin_email_verify') {
        this.sqlite
          .prepare(`
            UPDATE users
            SET pending_email = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE id = ?
          `)
          .run(params.targetEmail.toLowerCase(), params.userId);
      }

      const res = this.sqlite
        .prepare(`
          INSERT INTO otp_codes (
            user_id, purpose, target_email, code_hash, expires_at,
            max_attempts, resend_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          params.userId,
          params.purpose,
          params.targetEmail.toLowerCase(),
          params.codeHash,
          params.expiresAt,
          params.maxAttempts,
          params.resendCount,
        );

      return this.sqlite
        .prepare('SELECT * FROM otp_codes WHERE id = ? LIMIT 1')
        .get(Number(res.lastInsertRowid)) as unknown as OtpRow;
    });
  }

  public incrementOtpAttempts(otpId: number, maxAttempts: number): { attempts: number; exhausted: boolean } {
    return this.transaction(() => {
      const row = this.sqlite
        .prepare('SELECT attempts FROM otp_codes WHERE id = ? LIMIT 1')
        .get(otpId) as { attempts: number } | undefined;
      const next = (row?.attempts ?? 0) + 1;
      const exhausted = next >= maxAttempts;
      this.sqlite
        .prepare(`
          UPDATE otp_codes
          SET attempts = ?,
              invalidated_at = CASE WHEN ? = 1 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE invalidated_at END
          WHERE id = ?
        `)
        .run(next, exhausted ? 1 : 0, otpId);
      return { attempts: next, exhausted };
    });
  }

  public invalidateOtp(otpId: number): void {
    this.sqlite
      .prepare(`UPDATE otp_codes SET invalidated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
      .run(otpId);
  }

  public markAdminEmailVerified(userId: number, otpId: number, email: string): void {
    this.transaction(() => {
      const now = new Date().toISOString();
      this.sqlite
        .prepare(`
          UPDATE otp_codes
          SET used_at = ?
          WHERE id = ?
        `)
        .run(now, otpId);

      this.sqlite
        .prepare(`
          UPDATE users
          SET email = ?,
              pending_email = NULL,
              email_verified_at = ?,
              must_verify_email = 0,
              updated_at = ?
          WHERE id = ?
        `)
        .run(email.toLowerCase(), now, now, userId);
    });
  }

  public completePasswordChange(userId: number, passwordHash: string, keepSessionId: number | null): void {
    this.transaction(() => {
      const now = new Date().toISOString();
      this.sqlite
        .prepare(`
          UPDATE users
          SET password_hash = ?,
              must_change_password = 0,
              password_changed_at = ?,
              failed_login_count = 0,
              locked_until = NULL,
              updated_at = ?
          WHERE id = ?
        `)
        .run(passwordHash, now, now, userId);

      if (keepSessionId !== null) {
        this.revokeOtherSessions(userId, keepSessionId);
      } else {
        this.revokeAllUserSessions(userId);
      }
    });
  }

  public consumePasswordResetOtp(userId: number, otpId: number, passwordHash: string): void {
    this.transaction(() => {
      const now = new Date().toISOString();
      this.sqlite.prepare('UPDATE otp_codes SET used_at = ? WHERE id = ?').run(now, otpId);
      this.sqlite
        .prepare(`
          UPDATE users
          SET password_hash = ?,
              must_change_password = 0,
              password_changed_at = ?,
              failed_login_count = 0,
              locked_until = NULL,
              updated_at = ?
          WHERE id = ?
        `)
        .run(passwordHash, now, now, userId);
      this.revokeAllUserSessions(userId);
    });
  }

  public checkAndIncrementRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number,
    blockMs = windowMs,
  ): { allowed: boolean; retryAfterSec: number; remaining: number } {
    return this.transaction(() => {
      const nowMs = Date.now();
      const row = this.sqlite
        .prepare('SELECT * FROM rate_limits WHERE key = ? LIMIT 1')
        .get(key) as
        | { key: string; window_start: string; count: number; blocked_until: string | null }
        | undefined;

      if (row?.blocked_until && Date.parse(row.blocked_until) > nowMs) {
        return {
          allowed: false,
          retryAfterSec: Math.ceil((Date.parse(row.blocked_until) - nowMs) / 1000),
          remaining: 0,
        };
      }

      if (!row || nowMs - Date.parse(row.window_start) >= windowMs) {
        this.sqlite
          .prepare(`
            INSERT INTO rate_limits (key, window_start, count, blocked_until)
            VALUES (?, ?, 1, NULL)
            ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1, blocked_until = NULL
          `)
          .run(key, new Date(nowMs).toISOString());
        return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - 1) };
      }

      const nextCount = row.count + 1;
      if (nextCount > maxRequests) {
        const blockedUntil = new Date(nowMs + blockMs).toISOString();
        this.sqlite
          .prepare('UPDATE rate_limits SET count = ?, blocked_until = ? WHERE key = ?')
          .run(nextCount, blockedUntil, key);
        return {
          allowed: false,
          retryAfterSec: Math.ceil(blockMs / 1000),
          remaining: 0,
        };
      }

      this.sqlite
        .prepare('UPDATE rate_limits SET count = ? WHERE key = ?')
        .run(nextCount, key);
      return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - nextCount) };
    });
  }

  public clearRateLimit(key: string): void {
    this.sqlite.prepare('DELETE FROM rate_limits WHERE key = ?').run(key);
  }

  public writeAuditLog(entry: {
    actorUserId: number | null;
    action: string;
    entityType: string;
    entityId?: string | number | null;
    metadata?: Record<string, unknown>;
    ipAddress?: string | null;
  }): void {
    this.sqlite
      .prepare(`
        INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata_json, ip_address)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        entry.actorUserId,
        entry.action,
        entry.entityType,
        entry.entityId != null ? String(entry.entityId) : null,
        entry.metadata ? JSON.stringify(entry.metadata) : null,
        entry.ipAddress ?? null,
      );
  }

  public getAuditLogs(limit = 30, offset = 0): { items: AuditLogRow[]; total: number } {
    const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 100);
    const safeOffset = Math.max(0, Math.floor(offset));
    const items = this.sqlite
      .prepare(`
        SELECT a.id, a.actor_user_id, u.username AS actor_username,
               a.action, a.entity_type, a.entity_id, a.metadata_json,
               a.ip_address, a.created_at
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.actor_user_id
        ORDER BY a.id DESC
        LIMIT ? OFFSET ?
      `)
      .all(safeLimit, safeOffset) as unknown as AuditLogRow[];

    const totalRow = this.sqlite
      .prepare('SELECT COUNT(*) AS count FROM audit_logs')
      .get() as { count: number };

    return { items, total: Number(totalRow?.count ?? 0) };
  }

  public getHealth(): DatabaseHealth {
    const journalRow = this.sqlite.prepare('PRAGMA journal_mode;').get() as Record<string, string>;
    const fkRow = this.sqlite.prepare('PRAGMA foreign_keys;').get() as Record<string, number>;
    const integrityRow = this.sqlite.prepare('PRAGMA integrity_check;').get() as Record<string, string>;
    const versionRow = this.sqlite
      .prepare("SELECT value FROM system_meta WHERE key = 'schema_version'")
      .get() as { value: string } | undefined;

    const users = Number((this.sqlite.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c);
    const admins = this.countAdmins();
    const teachers = Number(
      (this.sqlite.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'teacher'").get() as { c: number }).c,
    );
    const students = Number(
      (this.sqlite.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'student'").get() as { c: number }).c,
    );
    const pendingApprovals = Number(
      (
        this.sqlite
          .prepare("SELECT COUNT(*) AS c FROM student_profiles WHERE approval_status = 'pending_approval'")
          .get() as { c: number }
      ).c,
    );
    const activeSessions = Number(
      (
        this.sqlite
          .prepare(`SELECT COUNT(*) AS c FROM sessions WHERE revoked_at IS NULL AND expires_at > ?`)
          .get(new Date().toISOString()) as { c: number }
      ).c,
    );
    const auditLogs = Number(
      (this.sqlite.prepare('SELECT COUNT(*) AS c FROM audit_logs').get() as { c: number }).c,
    );

    return {
      engine: 'sqlite',
      journalMode: String(Object.values(journalRow)[0] ?? 'unknown'),
      foreignKeysEnabled: Number(Object.values(fkRow)[0] ?? 0) === 1,
      integrityCheck: String(Object.values(integrityRow)[0] ?? 'unknown'),
      schemaVersion: versionRow?.value ?? 'unknown',
      counts: { users, admins, teachers, students, pendingApprovals, activeSessions, auditLogs },
    };
  }

  public getApprovalPolicy(): { allowTeacherApproval: boolean } {
    const row = this.sqlite
      .prepare("SELECT value FROM system_meta WHERE key = 'allow_teacher_approval' LIMIT 1")
      .get() as { value: string } | undefined;
    return { allowTeacherApproval: row?.value === 'true' };
  }

  public setApprovalPolicy(allowTeacherApproval: boolean): { allowTeacherApproval: boolean } {
    this.sqlite
      .prepare(`
        INSERT INTO system_meta (key, value, updated_at)
        VALUES ('allow_teacher_approval', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
      `)
      .run(allowTeacherApproval ? 'true' : 'false');
    return { allowTeacherApproval };
  }

  public getTeacherAssignedGrades(teacherUserId: number): AcademicGrade[] {
    const rows = this.sqlite
      .prepare('SELECT academic_grade FROM teacher_grade_assignments WHERE teacher_user_id = ? ORDER BY academic_grade')
      .all(teacherUserId) as unknown as Array<{ academic_grade: AcademicGrade }>;
    return rows.map((r) => r.academic_grade);
  }

  public setTeacherAssignedGrades(
    teacherUserId: number,
    grades: AcademicGrade[],
    assignedByUserId: number,
  ): void {
    this.transaction(() => {
      this.sqlite
        .prepare('DELETE FROM teacher_grade_assignments WHERE teacher_user_id = ?')
        .run(teacherUserId);
      const insert = this.sqlite.prepare(`
        INSERT INTO teacher_grade_assignments (teacher_user_id, academic_grade, assigned_by_user_id)
        VALUES (?, ?, ?)
      `);
      for (const grade of new Set(grades)) {
        insert.run(teacherUserId, grade, assignedByUserId);
      }
    });
  }

  public getUserByEmailOrPendingEmail(email: string): UserRow | undefined {
    const clean = email.trim().toLowerCase();
    return this.sqlite
      .prepare('SELECT * FROM users WHERE email = ? OR pending_email = ? LIMIT 1')
      .get(clean, clean) as UserRow | undefined;
  }

  public createStudentRegistration(params: {
    fullName: string;
    username: string;
    email: string;
    mobilePhone: string;
    academicGrade: AcademicGrade;
    passwordHash: string;
  }): UserRow {
    return this.transaction(() => {
      const res = this.sqlite
        .prepare(`
          INSERT INTO users (
            username, pending_email, full_name, password_hash, role, status,
            must_verify_email, must_change_password
          ) VALUES (?, ?, ?, ?, 'student', 'pending_verification', 1, 0)
        `)
        .run(
          params.username.trim(),
          params.email.trim().toLowerCase(),
          params.fullName.trim(),
          params.passwordHash,
        );
      const userId = Number(res.lastInsertRowid);
      this.sqlite
        .prepare(`
          INSERT INTO student_profiles (user_id, mobile_phone, academic_grade, approval_status)
          VALUES (?, ?, ?, 'awaiting_email_verification')
        `)
        .run(userId, params.mobilePhone.trim(), params.academicGrade);
      return this.getUserById(userId)!;
    });
  }

  public markStudentEmailVerifiedPendingApproval(
    userId: number,
    otpId: number,
    email: string,
  ): void {
    this.transaction(() => {
      const now = new Date().toISOString();
      this.sqlite.prepare('UPDATE otp_codes SET used_at = ? WHERE id = ?').run(now, otpId);
      this.sqlite
        .prepare(`
          UPDATE users
          SET email = ?,
              pending_email = NULL,
              email_verified_at = ?,
              must_verify_email = 0,
              status = 'pending_approval',
              updated_at = ?
          WHERE id = ? AND role = 'student'
        `)
        .run(email.toLowerCase(), now, now, userId);

      this.sqlite
        .prepare(`
          UPDATE student_profiles
          SET approval_status = 'pending_approval',
              updated_at = ?
          WHERE user_id = ?
        `)
        .run(now, userId);
    });
  }

  public getStudentRegistrationById(studentUserId: number): StudentRegistrationRow | undefined {
    return this.sqlite
      .prepare(`
        SELECT u.id AS user_id, u.username, u.full_name, u.email, u.pending_email,
               sp.mobile_phone, sp.academic_grade, u.status AS user_status,
               u.email_verified_at, sp.approval_status, sp.rejection_reason,
               sp.reviewed_by_user_id, reviewer.username AS reviewed_by_username,
               sp.reviewed_at, sp.registered_at
        FROM student_profiles sp
        INNER JOIN users u ON u.id = sp.user_id
        LEFT JOIN users reviewer ON reviewer.id = sp.reviewed_by_user_id
        WHERE sp.user_id = ?
        LIMIT 1
      `)
      .get(studentUserId) as unknown as StudentRegistrationRow | undefined;
  }

  public listStudentRegistrations(filters: {
    status?: ApprovalStatus;
    grade?: AcademicGrade;
    allowedGrades?: AcademicGrade[];
    search?: string;
    limit?: number;
    offset?: number;
  }): { items: StudentRegistrationRow[]; total: number } {
    const clauses: string[] = [];
    const params: (string | number)[] = [];

    if (filters.status) {
      clauses.push('sp.approval_status = ?');
      params.push(filters.status);
    }
    if (filters.grade) {
      clauses.push('sp.academic_grade = ?');
      params.push(filters.grade);
    }
    if (filters.allowedGrades) {
      if (filters.allowedGrades.length === 0) {
        return { items: [], total: 0 };
      }
      const placeholders = filters.allowedGrades.map(() => '?').join(', ');
      clauses.push(`sp.academic_grade IN (${placeholders})`);
      params.push(...filters.allowedGrades);
    }
    if (filters.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push(
        '(LOWER(u.full_name) LIKE ? OR LOWER(u.username) LIKE ? OR LOWER(COALESCE(u.email, u.pending_email, \'\')) LIKE ? OR sp.mobile_phone LIKE ?)',
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(1, Math.floor(filters.limit ?? 50)), 100);
    const safeOffset = Math.max(0, Math.floor(filters.offset ?? 0));

    const items = this.sqlite
      .prepare(`
        SELECT u.id AS user_id, u.username, u.full_name, u.email, u.pending_email,
               sp.mobile_phone, sp.academic_grade, u.status AS user_status,
               u.email_verified_at, sp.approval_status, sp.rejection_reason,
               sp.reviewed_by_user_id, reviewer.username AS reviewed_by_username,
               sp.reviewed_at, sp.registered_at
        FROM student_profiles sp
        INNER JOIN users u ON u.id = sp.user_id
        LEFT JOIN users reviewer ON reviewer.id = sp.reviewed_by_user_id
        ${whereSql}
        ORDER BY sp.registered_at DESC, u.id DESC
        LIMIT ? OFFSET ?
      `)
      .all(...params, safeLimit, safeOffset) as unknown as StudentRegistrationRow[];

    const totalRow = this.sqlite
      .prepare(`
        SELECT COUNT(*) AS count
        FROM student_profiles sp
        INNER JOIN users u ON u.id = sp.user_id
        ${whereSql}
      `)
      .get(...params) as { count: number };

    return { items, total: Number(totalRow?.count ?? 0) };
  }

  public reviewStudentRegistration(params: {
    studentUserId: number;
    actorUserId: number;
    actorRole: 'admin' | 'teacher';
    action: 'approved' | 'rejected';
    reason?: string;
  }): StudentRegistrationRow {
    return this.transaction(() => {
      const current = this.getStudentRegistrationById(params.studentUserId);
      if (!current) {
        throw new Error('student_not_found');
      }
      if (!current.email_verified_at || current.approval_status === 'awaiting_email_verification') {
        throw new Error('student_email_not_verified');
      }
      if (current.approval_status === params.action) {
        throw new Error('already_in_status');
      }

      const now = new Date().toISOString();
      const nextUserStatus: UserStatus = params.action === 'approved' ? 'active' : 'rejected';
      const cleanReason = params.action === 'rejected' ? (params.reason ?? '').trim() : null;

      this.sqlite
        .prepare(`
          UPDATE users
          SET status = ?, updated_at = ?
          WHERE id = ? AND role = 'student'
        `)
        .run(nextUserStatus, now, params.studentUserId);

      if (params.action === 'rejected') {
        this.revokeAllUserSessions(params.studentUserId);
      }

      this.sqlite
        .prepare(`
          UPDATE student_profiles
          SET approval_status = ?,
              rejection_reason = ?,
              reviewed_by_user_id = ?,
              reviewed_at = ?,
              updated_at = ?
          WHERE user_id = ?
        `)
        .run(
          params.action,
          cleanReason,
          params.actorUserId,
          now,
          now,
          params.studentUserId,
        );

      this.sqlite
        .prepare(`
          INSERT INTO registration_approval_history (
            student_user_id, actor_user_id, actor_role, action, reason
          ) VALUES (?, ?, ?, ?, ?)
        `)
        .run(
          params.studentUserId,
          params.actorUserId,
          params.actorRole,
          params.action,
          cleanReason,
        );

      return this.getStudentRegistrationById(params.studentUserId)!;
    });
  }

  public getApprovalHistory(studentUserId: number): ApprovalHistoryRow[] {
    return this.sqlite
      .prepare(`
        SELECT h.id, h.student_user_id, h.actor_user_id,
               u.username AS actor_username, h.actor_role,
               h.action, h.reason, h.created_at
        FROM registration_approval_history h
        LEFT JOIN users u ON u.id = h.actor_user_id
        WHERE h.student_user_id = ?
        ORDER BY h.id DESC
      `)
      .all(studentUserId) as unknown as ApprovalHistoryRow[];
  }

  public getTeacherProfile(teacherUserId: number): TeacherProfileRow | undefined {
    return this.sqlite
      .prepare('SELECT * FROM teacher_profiles WHERE user_id = ? LIMIT 1')
      .get(teacherUserId) as unknown as TeacherProfileRow | undefined;
  }

  public upsertTeacherProfile(
    teacherUserId: number,
    updates: {
      fullName?: string;
      titleAr?: string | null;
      titleEn?: string | null;
      specialty?: string | null;
      phone?: string | null;
      bio?: string | null;
    },
  ): TeacherProfileRow {
    return this.transaction(() => {
      const now = new Date().toISOString();
      if (updates.fullName !== undefined) {
        this.sqlite
          .prepare(`
            UPDATE users
            SET full_name = ?, updated_at = ?
            WHERE id = ? AND role = 'teacher'
          `)
          .run(updates.fullName.trim(), now, teacherUserId);
      }

      const existing = this.getTeacherProfile(teacherUserId);
      const nextTitleAr =
        updates.titleAr !== undefined ? updates.titleAr : (existing?.title_ar ?? null);
      const nextTitleEn =
        updates.titleEn !== undefined ? updates.titleEn : (existing?.title_en ?? null);
      const nextSpecialty =
        updates.specialty !== undefined ? updates.specialty : (existing?.specialty ?? null);
      const nextPhone =
        updates.phone !== undefined ? updates.phone : (existing?.phone ?? null);
      const nextBio =
        updates.bio !== undefined ? updates.bio : (existing?.bio ?? null);

      this.sqlite
        .prepare(`
          INSERT INTO teacher_profiles (user_id, title_ar, title_en, specialty, phone, bio, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            title_ar = excluded.title_ar,
            title_en = excluded.title_en,
            specialty = excluded.specialty,
            phone = excluded.phone,
            bio = excluded.bio,
            updated_at = excluded.updated_at
        `)
        .run(teacherUserId, nextTitleAr, nextTitleEn, nextSpecialty, nextPhone, nextBio, now);

      return this.getTeacherProfile(teacherUserId)!;
    });
  }

  public createTeacherAccount(params: {
    fullName: string;
    username: string;
    email: string;
    passwordHash: string;
    assignedGrades: AcademicGrade[];
    assignedByUserId?: number | null;
    titleAr?: string | null;
    titleEn?: string | null;
    specialty?: string | null;
    phone?: string | null;
    bio?: string | null;
  }): TeacherSummaryRow {
    return this.transaction(() => {
      const now = new Date().toISOString();
      const res = this.sqlite
        .prepare(`
          INSERT INTO users (
            username, email, full_name, password_hash, role, status,
            must_verify_email, must_change_password, email_verified_at, password_changed_at
          ) VALUES (?, ?, ?, ?, 'teacher', 'active', 0, 0, ?, ?)
        `)
        .run(
          params.username.trim(),
          params.email.trim().toLowerCase(),
          params.fullName.trim(),
          params.passwordHash,
          now,
          now,
        );
      const teacherId = Number(res.lastInsertRowid);

      this.sqlite
        .prepare(`
          INSERT INTO teacher_profiles (user_id, title_ar, title_en, specialty, phone, bio, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          teacherId,
          params.titleAr ?? null,
          params.titleEn ?? null,
          params.specialty ?? null,
          params.phone ?? null,
          params.bio ?? null,
          now,
        );

      const insertGrade = this.sqlite.prepare(`
        INSERT INTO teacher_grade_assignments (teacher_user_id, academic_grade, assigned_by_user_id)
        VALUES (?, ?, ?)
      `);
      for (const grade of new Set(params.assignedGrades)) {
        insertGrade.run(teacherId, grade, params.assignedByUserId ?? null);
      }

      return this.listTeachers().find((t) => t.id === teacherId)!;
    });
  }

  public listTeachers(): TeacherSummaryRow[] {
    const rows = this.sqlite
      .prepare(`
        SELECT u.id, u.username, u.full_name, u.email, u.status,
               u.last_login_at, u.created_at,
               tp.title_ar, tp.title_en, tp.specialty, tp.phone
        FROM users u
        LEFT JOIN teacher_profiles tp ON tp.user_id = u.id
        WHERE u.role = 'teacher'
        ORDER BY u.id DESC
      `)
      .all() as unknown as Array<Omit<TeacherSummaryRow, 'assigned_grades'>>;

    return rows.map((row) => ({
      ...row,
      assigned_grades: this.getTeacherAssignedGrades(row.id),
    }));
  }

  public getTeacherDashboard(teacherUserId: number): TeacherDashboardData | null {
    const user = this.getUserById(teacherUserId);
    if (!user || user.role !== 'teacher') {
      return null;
    }

    const profile = this.getTeacherProfile(teacherUserId);
    const assignedGrades = this.getTeacherAssignedGrades(teacherUserId);
    const { allowTeacherApproval } = this.getApprovalPolicy();

    const emptyPerformance = {
      gradedCount: 0,
      averageScorePercent: null,
      passRatePercent: null,
      gradeBreakdown: [],
    };

    const recentActivities = (
      this.sqlite
        .prepare(`
          SELECT id, action, entity_type AS entityType, entity_id AS entityId, created_at AS createdAt
          FROM audit_logs
          WHERE actor_user_id = ?
          ORDER BY id DESC
          LIMIT 8
        `)
        .all(teacherUserId) as unknown as Array<{
          id: number;
          action: string;
          entityType: string;
          entityId: string | null;
          createdAt: string;
        }>
    );

    // Fail-closed: if no grades are assigned, return empty scoped collections & zeroed counts
    if (assignedGrades.length === 0) {
      return {
        teacher: {
          id: user.id,
          username: user.username,
          fullName: user.full_name,
          email: user.email,
          lastLoginAt: user.last_login_at,
          titleAr: profile?.title_ar ?? null,
          titleEn: profile?.title_en ?? null,
          specialty: profile?.specialty ?? null,
          phone: profile?.phone ?? null,
          bio: profile?.bio ?? null,
        },
        assignedGrades: [],
        allowTeacherApproval,
        counts: {
          assignedGrades: 0,
          programs: 0,
          courses: 0,
          lessons: 0,
          students: 0,
          pendingApprovals: 0,
          upcomingExams: 0,
          pendingGrading: 0,
        },
        programs: [],
        pendingRegistrations: [],
        upcomingExams: [],
        recentSubmissions: [],
        recentActivities,
        performance: emptyPerformance,
      };
    }

    // Placeholders strictly derived from validated ACADEMIC_GRADES entries
    const gradePlaceholders = assignedGrades.map(() => '?').join(', ');

    const programsCount = Number(
      (
        this.sqlite
          .prepare(`SELECT COUNT(*) AS c FROM programs WHERE academic_grade IN (${gradePlaceholders}) AND status != 'archived'`)
          .get(...assignedGrades) as { c: number }
      ).c,
    );

    const coursesCount = Number(
      (
        this.sqlite
          .prepare(`SELECT COUNT(*) AS c FROM courses WHERE academic_grade IN (${gradePlaceholders}) AND status != 'archived'`)
          .get(...assignedGrades) as { c: number }
      ).c,
    );

    const lessonsCount = Number(
      (
        this.sqlite
          .prepare(`
            SELECT COUNT(*) AS c
            FROM lessons l
            INNER JOIN courses c ON c.id = l.course_id
            WHERE c.academic_grade IN (${gradePlaceholders}) AND c.status != 'archived'
          `)
          .get(...assignedGrades) as { c: number }
      ).c,
    );

    const studentsCount = Number(
      (
        this.sqlite
          .prepare(`
            SELECT COUNT(*) AS c
            FROM student_profiles sp
            INNER JOIN users u ON u.id = sp.user_id
            WHERE sp.academic_grade IN (${gradePlaceholders})
              AND sp.approval_status = 'approved'
              AND u.status = 'active'
          `)
          .get(...assignedGrades) as { c: number }
      ).c,
    );

    const pendingApprovals = allowTeacherApproval
      ? Number(
          (
            this.sqlite
              .prepare(`
                SELECT COUNT(*) AS c
                FROM student_profiles sp
                WHERE sp.academic_grade IN (${gradePlaceholders})
                  AND sp.approval_status = 'pending_approval'
              `)
              .get(...assignedGrades) as { c: number }
          ).c,
        )
      : 0;

    const pendingRegistrations = allowTeacherApproval
      ? this.listStudentRegistrations({
          status: 'pending_approval',
          allowedGrades: assignedGrades,
          limit: 5,
          offset: 0,
        }).items
      : [];

    const nowIso = new Date().toISOString();

    const upcomingExamsCount = Number(
      (
        this.sqlite
          .prepare(`
            SELECT COUNT(*) AS c
            FROM exams
            WHERE academic_grade IN (${gradePlaceholders})
              AND status = 'scheduled'
              AND (scheduled_at IS NULL OR scheduled_at >= ?)
          `)
          .get(...assignedGrades, nowIso) as { c: number }
      ).c,
    );

    const pendingGrading = Number(
      (
        this.sqlite
          .prepare(`
            SELECT COUNT(*) AS c
            FROM exam_submissions es
            INNER JOIN exams e ON e.id = es.exam_id
            WHERE e.academic_grade IN (${gradePlaceholders})
              AND es.status = 'submitted'
          `)
          .get(...assignedGrades) as { c: number }
      ).c,
    );

    const programs = this.sqlite
      .prepare(`
        SELECT p.id, p.title_ar AS titleAr, p.title_en AS titleEn,
               p.academic_grade AS academicGrade, p.status,
               COUNT(DISTINCT c.id) AS coursesCount,
               COUNT(DISTINCT l.id) AS lessonsCount
        FROM programs p
        LEFT JOIN courses c ON c.program_id = p.id AND c.status != 'archived'
        LEFT JOIN lessons l ON l.course_id = c.id
        WHERE p.academic_grade IN (${gradePlaceholders}) AND p.status != 'archived'
        GROUP BY p.id
        ORDER BY p.academic_grade, p.id DESC
        LIMIT 8
      `)
      .all(...assignedGrades) as unknown as Array<{
        id: number;
        titleAr: string;
        titleEn: string;
        academicGrade: AcademicGrade;
        status: string;
        coursesCount: number;
        lessonsCount: number;
      }>;

    const upcomingExams = this.sqlite
      .prepare(`
        SELECT e.id, e.title_ar AS titleAr, e.title_en AS titleEn,
               c.title_ar AS courseTitleAr, c.title_en AS courseTitleEn,
               e.academic_grade AS academicGrade, e.scheduled_at AS scheduledAt,
               e.duration_minutes AS durationMinutes, e.max_score AS maxScore, e.status
        FROM exams e
        INNER JOIN courses c ON c.id = e.course_id
        WHERE e.academic_grade IN (${gradePlaceholders})
          AND e.status = 'scheduled'
          AND e.scheduled_at IS NOT NULL
          AND e.scheduled_at >= ?
        ORDER BY e.scheduled_at ASC
        LIMIT 5
      `)
      .all(...assignedGrades, nowIso) as unknown as Array<{
        id: number;
        titleAr: string;
        titleEn: string;
        courseTitleAr: string;
        courseTitleEn: string;
        academicGrade: AcademicGrade;
        scheduledAt: string;
        durationMinutes: number;
        maxScore: number;
        status: string;
      }>;

    const recentSubmissions = this.sqlite
      .prepare(`
        SELECT es.id, es.exam_id AS examId,
               e.title_ar AS examTitleAr, e.title_en AS examTitleEn,
               u.full_name AS studentName, e.academic_grade AS academicGrade,
               es.score, es.max_score AS maxScore, es.status, es.submitted_at AS submittedAt
        FROM exam_submissions es
        INNER JOIN exams e ON e.id = es.exam_id
        INNER JOIN users u ON u.id = es.student_user_id
        WHERE e.academic_grade IN (${gradePlaceholders})
        ORDER BY es.submitted_at DESC, es.id DESC
        LIMIT 6
      `)
      .all(...assignedGrades) as unknown as Array<{
        id: number;
        examId: number;
        examTitleAr: string;
        examTitleEn: string;
        studentName: string;
        academicGrade: AcademicGrade;
        score: number | null;
        maxScore: number;
        status: string;
        submittedAt: string;
      }>;

    const perfOverall = this.sqlite
      .prepare(`
        SELECT
          COUNT(*) AS gradedCount,
          AVG((es.score * 100.0) / es.max_score) AS avgPct,
          AVG(CASE WHEN (es.score * 100.0) / es.max_score >= 60 THEN 100.0 ELSE 0.0 END) AS passPct
        FROM exam_submissions es
        INNER JOIN exams e ON e.id = es.exam_id
        WHERE e.academic_grade IN (${gradePlaceholders})
          AND es.status = 'graded'
          AND es.score IS NOT NULL
          AND es.max_score > 0
      `)
      .get(...assignedGrades) as { gradedCount: number; avgPct: number | null; passPct: number | null };

    const gradeBreakdown = assignedGrades.map((grade) => {
      const sCount = Number(
        (
          this.sqlite
            .prepare(`
              SELECT COUNT(*) AS c
              FROM student_profiles sp
              INNER JOIN users u ON u.id = sp.user_id
              WHERE sp.academic_grade = ? AND sp.approval_status = 'approved' AND u.status = 'active'
            `)
            .get(grade) as { c: number }
        ).c,
      );
      const pCount = allowTeacherApproval
        ? Number(
            (
              this.sqlite
                .prepare(`SELECT COUNT(*) AS c FROM student_profiles WHERE academic_grade = ? AND approval_status = 'pending_approval'`)
                .get(grade) as { c: number }
            ).c,
          )
        : 0;
      const gPerf = this.sqlite
        .prepare(`
          SELECT COUNT(*) AS gradedCount, AVG((es.score * 100.0) / es.max_score) AS avgPct
          FROM exam_submissions es
          INNER JOIN exams e ON e.id = es.exam_id
          WHERE e.academic_grade = ? AND es.status = 'graded' AND es.score IS NOT NULL AND es.max_score > 0
        `)
        .get(grade) as { gradedCount: number; avgPct: number | null };

      return {
        academicGrade: grade,
        studentsCount: sCount,
        pendingApprovalsCount: pCount,
        gradedCount: Number(gPerf.gradedCount ?? 0),
        averageScorePercent: gPerf.avgPct !== null ? Math.round(Number(gPerf.avgPct) * 10) / 10 : null,
      };
    });

    const gradedCount = Number(perfOverall.gradedCount ?? 0);

    return {
      teacher: {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        email: user.email,
        lastLoginAt: user.last_login_at,
        titleAr: profile?.title_ar ?? null,
        titleEn: profile?.title_en ?? null,
        specialty: profile?.specialty ?? null,
        phone: profile?.phone ?? null,
        bio: profile?.bio ?? null,
      },
      assignedGrades,
      allowTeacherApproval,
      counts: {
        assignedGrades: assignedGrades.length,
        programs: programsCount,
        courses: coursesCount,
        lessons: lessonsCount,
        students: studentsCount,
        pendingApprovals,
        upcomingExams: upcomingExamsCount,
        pendingGrading,
      },
      programs: programs.map((p) => ({
        ...p,
        coursesCount: Number(p.coursesCount ?? 0),
        lessonsCount: Number(p.lessonsCount ?? 0),
      })),
      pendingRegistrations,
      upcomingExams,
      recentSubmissions,
      recentActivities,
      performance: {
        gradedCount,
        averageScorePercent:
          gradedCount > 0 && perfOverall.avgPct !== null
            ? Math.round(Number(perfOverall.avgPct) * 10) / 10
            : null,
        passRatePercent:
          gradedCount > 0 && perfOverall.passPct !== null
            ? Math.round(Number(perfOverall.passPct) * 10) / 10
            : null,
        gradeBreakdown,
      },
    };
  }

  public listPrograms(filters: {
    grade?: AcademicGrade;
    status?: ContentStatus;
    allowedGrades?: AcademicGrade[];
    search?: string;
  }): ProgramRow[] {
    const clauses: string[] = [];
    const params: (string | number)[] = [];

    if (filters.grade) {
      clauses.push('p.academic_grade = ?');
      params.push(filters.grade);
    }
    if (filters.status) {
      clauses.push('p.status = ?');
      params.push(filters.status);
    }
    if (filters.allowedGrades) {
      if (filters.allowedGrades.length === 0) return [];
      const placeholders = filters.allowedGrades.map(() => '?').join(', ');
      clauses.push(`p.academic_grade IN (${placeholders})`);
      params.push(...filters.allowedGrades);
    }
    if (filters.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push(
        '(LOWER(p.title_ar) LIKE ? OR LOWER(p.title_en) LIKE ? OR LOWER(COALESCE(p.description, \'\')) LIKE ?)',
      );
      params.push(pattern, pattern, pattern);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.sqlite
      .prepare(`
        SELECT p.id, p.title_ar, p.title_en, p.description, p.academic_grade, p.status,
               p.created_by_user_id, u.username AS created_by_username,
               COUNT(DISTINCT c.id) AS courses_count,
               COUNT(DISTINCT l.id) AS lessons_count,
               p.created_at, p.updated_at
        FROM programs p
        LEFT JOIN users u ON u.id = p.created_by_user_id
        LEFT JOIN courses c ON c.program_id = p.id
        LEFT JOIN lessons l ON l.course_id = c.id
        ${whereSql}
        GROUP BY p.id
        ORDER BY p.id DESC
      `)
      .all(...params) as unknown as ProgramRow[];

    return rows.map((r) => ({
      ...r,
      courses_count: Number(r.courses_count ?? 0),
      lessons_count: Number(r.lessons_count ?? 0),
    }));
  }

  public getProgramById(programId: number): ProgramRow | undefined {
    const row = this.sqlite
      .prepare(`
        SELECT p.id, p.title_ar, p.title_en, p.description, p.academic_grade, p.status,
               p.created_by_user_id, u.username AS created_by_username,
               COUNT(DISTINCT c.id) AS courses_count,
               COUNT(DISTINCT l.id) AS lessons_count,
               p.created_at, p.updated_at
        FROM programs p
        LEFT JOIN users u ON u.id = p.created_by_user_id
        LEFT JOIN courses c ON c.program_id = p.id
        LEFT JOIN lessons l ON l.course_id = c.id
        WHERE p.id = ?
        GROUP BY p.id
        LIMIT 1
      `)
      .get(programId) as unknown as ProgramRow | undefined;
    if (!row) return undefined;
    return {
      ...row,
      courses_count: Number(row.courses_count ?? 0),
      lessons_count: Number(row.lessons_count ?? 0),
    };
  }

  public createProgram(params: {
    titleAr: string;
    titleEn: string;
    description: string | null;
    academicGrade: AcademicGrade;
    status: ContentStatus;
    createdByUserId: number;
  }): ProgramRow {
    const res = this.sqlite
      .prepare(`
        INSERT INTO programs (title_ar, title_en, description, academic_grade, status, created_by_user_id)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.titleAr,
        params.titleEn,
        params.description,
        params.academicGrade,
        params.status,
        params.createdByUserId,
      );
    return this.getProgramById(Number(res.lastInsertRowid))!;
  }

  public updateProgram(
    programId: number,
    updates: {
      titleAr?: string;
      titleEn?: string;
      description?: string | null;
      academicGrade?: AcademicGrade;
      status?: ContentStatus;
    },
  ): ProgramRow | undefined {
    return this.transaction(() => {
      const existing = this.getProgramById(programId);
      if (!existing) return undefined;
      const now = new Date().toISOString();
      const nextGrade = updates.academicGrade ?? existing.academic_grade;

      this.sqlite
        .prepare(`
          UPDATE programs
          SET title_ar = ?,
              title_en = ?,
              description = ?,
              academic_grade = ?,
              status = ?,
              updated_at = ?
          WHERE id = ?
        `)
        .run(
          updates.titleAr ?? existing.title_ar,
          updates.titleEn ?? existing.title_en,
          updates.description !== undefined ? updates.description : existing.description,
          nextGrade,
          updates.status ?? existing.status,
          now,
          programId,
        );

      // Keep child courses & exams aligned if the program's grade changes
      if (nextGrade !== existing.academic_grade) {
        this.sqlite
          .prepare('UPDATE courses SET academic_grade = ?, updated_at = ? WHERE program_id = ?')
          .run(nextGrade, now, programId);
        this.sqlite
          .prepare(`
            UPDATE exams
            SET academic_grade = ?, updated_at = ?
            WHERE course_id IN (SELECT id FROM courses WHERE program_id = ?)
          `)
          .run(nextGrade, now, programId);
      }

      return this.getProgramById(programId);
    });
  }

  public deleteProgram(programId: number): boolean {
    const res = this.sqlite.prepare('DELETE FROM programs WHERE id = ?').run(programId);
    return Number(res.changes ?? 0) > 0;
  }

  public listCoursesByProgram(programId: number): CourseRow[] {
    const rows = this.sqlite
      .prepare(`
        SELECT c.id, c.program_id, p.title_ar AS program_title_ar, p.title_en AS program_title_en,
               c.title_ar, c.title_en, c.description, c.academic_grade, c.status,
               c.created_by_user_id, COUNT(DISTINCT l.id) AS lessons_count,
               c.created_at, c.updated_at
        FROM courses c
        INNER JOIN programs p ON p.id = c.program_id
        LEFT JOIN lessons l ON l.course_id = c.id
        WHERE c.program_id = ?
        GROUP BY c.id
        ORDER BY c.id DESC
      `)
      .all(programId) as unknown as CourseRow[];

    return rows.map((r) => ({ ...r, lessons_count: Number(r.lessons_count ?? 0) }));
  }

  public getCourseById(courseId: number): CourseRow | undefined {
    const row = this.sqlite
      .prepare(`
        SELECT c.id, c.program_id, p.title_ar AS program_title_ar, p.title_en AS program_title_en,
               c.title_ar, c.title_en, c.description, c.academic_grade, c.status,
               c.created_by_user_id, COUNT(DISTINCT l.id) AS lessons_count,
               c.created_at, c.updated_at
        FROM courses c
        INNER JOIN programs p ON p.id = c.program_id
        LEFT JOIN lessons l ON l.course_id = c.id
        WHERE c.id = ?
        GROUP BY c.id
        LIMIT 1
      `)
      .get(courseId) as unknown as CourseRow | undefined;
    if (!row) return undefined;
    return { ...row, lessons_count: Number(row.lessons_count ?? 0) };
  }

  public createCourse(params: {
    programId: number;
    titleAr: string;
    titleEn: string;
    description: string | null;
    academicGrade: AcademicGrade;
    status: ContentStatus;
    createdByUserId: number;
  }): CourseRow {
    const res = this.sqlite
      .prepare(`
        INSERT INTO courses (program_id, title_ar, title_en, description, academic_grade, status, created_by_user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.programId,
        params.titleAr,
        params.titleEn,
        params.description,
        params.academicGrade,
        params.status,
        params.createdByUserId,
      );
    return this.getCourseById(Number(res.lastInsertRowid))!;
  }

  public updateCourse(
    courseId: number,
    updates: {
      titleAr?: string;
      titleEn?: string;
      description?: string | null;
      status?: ContentStatus;
    },
  ): CourseRow | undefined {
    const existing = this.getCourseById(courseId);
    if (!existing) return undefined;
    const now = new Date().toISOString();
    this.sqlite
      .prepare(`
        UPDATE courses
        SET title_ar = ?,
            title_en = ?,
            description = ?,
            status = ?,
            updated_at = ?
        WHERE id = ?
      `)
      .run(
        updates.titleAr ?? existing.title_ar,
        updates.titleEn ?? existing.title_en,
        updates.description !== undefined ? updates.description : existing.description,
        updates.status ?? existing.status,
        now,
        courseId,
      );
    return this.getCourseById(courseId);
  }

  public deleteCourse(courseId: number): boolean {
    const res = this.sqlite.prepare('DELETE FROM courses WHERE id = ?').run(courseId);
    return Number(res.changes ?? 0) > 0;
  }

  public listLessonsByCourse(courseId: number): LessonRow[] {
    return this.sqlite
      .prepare(`
        SELECT l.id, l.course_id, c.academic_grade,
               l.title_ar, l.title_en, l.summary,
               l.lesson_order, l.duration_minutes, l.status,
               l.created_by_user_id, l.created_at, l.updated_at
        FROM lessons l
        INNER JOIN courses c ON c.id = l.course_id
        WHERE l.course_id = ?
        ORDER BY l.lesson_order ASC, l.id ASC
      `)
      .all(courseId) as unknown as LessonRow[];
  }

  public getLessonById(lessonId: number): LessonRow | undefined {
    return this.sqlite
      .prepare(`
        SELECT l.id, l.course_id, c.academic_grade,
               l.title_ar, l.title_en, l.summary,
               l.lesson_order, l.duration_minutes, l.status,
               l.created_by_user_id, l.created_at, l.updated_at
        FROM lessons l
        INNER JOIN courses c ON c.id = l.course_id
        WHERE l.id = ?
        LIMIT 1
      `)
      .get(lessonId) as unknown as LessonRow | undefined;
  }

  public createLesson(params: {
    courseId: number;
    titleAr: string;
    titleEn: string;
    summary: string | null;
    lessonOrder?: number;
    durationMinutes: number;
    status: LessonStatus;
    createdByUserId: number;
  }): LessonRow {
    const nextOrder =
      params.lessonOrder ??
      Number(
        (
          this.sqlite
            .prepare('SELECT COALESCE(MAX(lesson_order), 0) + 1 AS next_order FROM lessons WHERE course_id = ?')
            .get(params.courseId) as { next_order: number }
        ).next_order,
      );

    const res = this.sqlite
      .prepare(`
        INSERT INTO lessons (
          course_id, title_ar, title_en, summary,
          lesson_order, duration_minutes, status, created_by_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.courseId,
        params.titleAr,
        params.titleEn,
        params.summary,
        nextOrder,
        params.durationMinutes,
        params.status,
        params.createdByUserId,
      );
    return this.getLessonById(Number(res.lastInsertRowid))!;
  }

  public updateLesson(
    lessonId: number,
    updates: {
      titleAr?: string;
      titleEn?: string;
      summary?: string | null;
      lessonOrder?: number;
      durationMinutes?: number;
      status?: LessonStatus;
    },
  ): LessonRow | undefined {
    const existing = this.getLessonById(lessonId);
    if (!existing) return undefined;
    const now = new Date().toISOString();
    this.sqlite
      .prepare(`
        UPDATE lessons
        SET title_ar = ?,
            title_en = ?,
            summary = ?,
            lesson_order = ?,
            duration_minutes = ?,
            status = ?,
            updated_at = ?
        WHERE id = ?
      `)
      .run(
        updates.titleAr ?? existing.title_ar,
        updates.titleEn ?? existing.title_en,
        updates.summary !== undefined ? updates.summary : existing.summary,
        updates.lessonOrder ?? existing.lesson_order,
        updates.durationMinutes ?? existing.duration_minutes,
        updates.status ?? existing.status,
        now,
        lessonId,
      );
    return this.getLessonById(lessonId);
  }

  public reorderCourseLessons(courseId: number, lessonIds: number[]): LessonRow[] {
    return this.transaction(() => {
      const existingRows = this.listLessonsByCourse(courseId);
      const existingIds = new Set(existingRows.map((r) => r.id));
      if (lessonIds.length !== existingIds.size || new Set(lessonIds).size !== existingIds.size) {
        throw new Error('lesson_reorder_mismatch');
      }
      for (const id of lessonIds) {
        if (!existingIds.has(id)) {
          throw new Error('lesson_reorder_mismatch');
        }
      }

      const now = new Date().toISOString();
      const updateStmt = this.sqlite.prepare(
        'UPDATE lessons SET lesson_order = ?, updated_at = ? WHERE id = ? AND course_id = ?',
      );
      lessonIds.forEach((id, index) => {
        updateStmt.run(index + 1, now, id, courseId);
      });
      return this.listLessonsByCourse(courseId);
    });
  }

  public deleteLesson(lessonId: number): boolean {
    const res = this.sqlite.prepare('DELETE FROM lessons WHERE id = ?').run(lessonId);
    return Number(res.changes ?? 0) > 0;
  }

  public listStoredMaterialFilesForScope(scope: {
    programId?: number;
    courseId?: number;
    lessonId?: number;
  }): string[] {
    if (scope.lessonId !== undefined) {
      const rows = this.sqlite
        .prepare(`SELECT stored_filename FROM lesson_materials WHERE lesson_id = ? AND stored_filename IS NOT NULL`)
        .all(scope.lessonId) as unknown as Array<{ stored_filename: string }>;
      return rows.map((r) => r.stored_filename);
    }
    if (scope.courseId !== undefined) {
      const rows = this.sqlite
        .prepare(`
          SELECT m.stored_filename
          FROM lesson_materials m
          INNER JOIN lessons l ON l.id = m.lesson_id
          WHERE l.course_id = ? AND m.stored_filename IS NOT NULL
        `)
        .all(scope.courseId) as unknown as Array<{ stored_filename: string }>;
      return rows.map((r) => r.stored_filename);
    }
    if (scope.programId !== undefined) {
      const rows = this.sqlite
        .prepare(`
          SELECT m.stored_filename
          FROM lesson_materials m
          INNER JOIN lessons l ON l.id = m.lesson_id
          INNER JOIN courses c ON c.id = l.course_id
          WHERE c.program_id = ? AND m.stored_filename IS NOT NULL
        `)
        .all(scope.programId) as unknown as Array<{ stored_filename: string }>;
      return rows.map((r) => r.stored_filename);
    }
    return [];
  }

  public getLessonHierarchyInfo(lessonId: number): {
    id: number;
    course_id: number;
    program_id: number;
    academic_grade: AcademicGrade;
    lesson_status: LessonStatus;
    course_status: ContentStatus;
    program_status: ContentStatus;
  } | undefined {
    return this.sqlite
      .prepare(`
        SELECT l.id, l.course_id, c.program_id, c.academic_grade,
               l.status AS lesson_status, c.status AS course_status, p.status AS program_status
        FROM lessons l
        INNER JOIN courses c ON c.id = l.course_id
        INNER JOIN programs p ON p.id = c.program_id
        WHERE l.id = ?
        LIMIT 1
      `)
      .get(lessonId) as unknown as
      | {
          id: number;
          course_id: number;
          program_id: number;
          academic_grade: AcademicGrade;
          lesson_status: LessonStatus;
          course_status: ContentStatus;
          program_status: ContentStatus;
        }
      | undefined;
  }

  public listMaterialsByLesson(lessonId: number, publishedOnly = false): LessonMaterialRow[] {
    const statusClause = publishedOnly ? "AND m.status = 'published'" : '';
    return this.sqlite
      .prepare(`
        SELECT m.id, m.lesson_id, l.course_id, c.program_id, c.academic_grade,
               l.status AS lesson_status, c.status AS course_status, p.status AS program_status,
               m.title_ar, m.title_en, m.material_type, m.source_kind, m.external_url,
               m.original_filename, m.stored_filename, m.mime_type, m.size_bytes,
               m.sort_order, m.status, m.created_by_user_id, m.created_at, m.updated_at
        FROM lesson_materials m
        INNER JOIN lessons l ON l.id = m.lesson_id
        INNER JOIN courses c ON c.id = l.course_id
        INNER JOIN programs p ON p.id = c.program_id
        WHERE m.lesson_id = ? ${statusClause}
        ORDER BY m.sort_order ASC, m.id ASC
      `)
      .all(lessonId) as unknown as LessonMaterialRow[];
  }

  public getMaterialById(materialId: number): LessonMaterialRow | undefined {
    return this.sqlite
      .prepare(`
        SELECT m.id, m.lesson_id, l.course_id, c.program_id, c.academic_grade,
               l.status AS lesson_status, c.status AS course_status, p.status AS program_status,
               m.title_ar, m.title_en, m.material_type, m.source_kind, m.external_url,
               m.original_filename, m.stored_filename, m.mime_type, m.size_bytes,
               m.sort_order, m.status, m.created_by_user_id, m.created_at, m.updated_at
        FROM lesson_materials m
        INNER JOIN lessons l ON l.id = m.lesson_id
        INNER JOIN courses c ON c.id = l.course_id
        INNER JOIN programs p ON p.id = c.program_id
        WHERE m.id = ?
        LIMIT 1
      `)
      .get(materialId) as unknown as LessonMaterialRow | undefined;
  }

  public createMaterial(params: {
    lessonId: number;
    titleAr: string;
    titleEn: string;
    materialType: MaterialType;
    sourceKind: MaterialSourceKind;
    externalUrl?: string | null;
    originalFilename?: string | null;
    storedFilename?: string | null;
    mimeType?: string | null;
    sizeBytes?: number | null;
    status: LessonStatus;
    createdByUserId: number;
  }): LessonMaterialRow {
    const nextOrder = Number(
      (
        this.sqlite
          .prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM lesson_materials WHERE lesson_id = ?')
          .get(params.lessonId) as { next_order: number }
      ).next_order,
    );

    const res = this.sqlite
      .prepare(`
        INSERT INTO lesson_materials (
          lesson_id, title_ar, title_en, material_type, source_kind, external_url,
          original_filename, stored_filename, mime_type, size_bytes,
          sort_order, status, created_by_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.lessonId,
        params.titleAr,
        params.titleEn,
        params.materialType,
        params.sourceKind,
        params.externalUrl ?? null,
        params.originalFilename ?? null,
        params.storedFilename ?? null,
        params.mimeType ?? null,
        params.sizeBytes ?? null,
        nextOrder,
        params.status,
        params.createdByUserId,
      );
    return this.getMaterialById(Number(res.lastInsertRowid))!;
  }

  public updateMaterial(
    materialId: number,
    updates: {
      titleAr?: string;
      titleEn?: string;
      materialType?: MaterialType;
      externalUrl?: string | null;
      status?: LessonStatus;
      sortOrder?: number;
    },
  ): LessonMaterialRow | undefined {
    const existing = this.getMaterialById(materialId);
    if (!existing) return undefined;
    const now = new Date().toISOString();
    this.sqlite
      .prepare(`
        UPDATE lesson_materials
        SET title_ar = ?,
            title_en = ?,
            material_type = ?,
            external_url = ?,
            status = ?,
            sort_order = ?,
            updated_at = ?
        WHERE id = ?
      `)
      .run(
        updates.titleAr ?? existing.title_ar,
        updates.titleEn ?? existing.title_en,
        updates.materialType ?? existing.material_type,
        updates.externalUrl !== undefined ? updates.externalUrl : existing.external_url,
        updates.status ?? existing.status,
        updates.sortOrder ?? existing.sort_order,
        now,
        materialId,
      );
    return this.getMaterialById(materialId);
  }

  public deleteMaterial(materialId: number): LessonMaterialRow | undefined {
    const existing = this.getMaterialById(materialId);
    if (!existing) return undefined;
    this.sqlite.prepare('DELETE FROM lesson_materials WHERE id = ?').run(materialId);
    return existing;
  }

  public getStudentAcademicGrade(studentUserId: number): AcademicGrade | null {
    const row = this.sqlite
      .prepare(`
        SELECT academic_grade FROM student_profiles
        WHERE user_id = ? AND approval_status = 'approved'
        LIMIT 1
      `)
      .get(studentUserId) as { academic_grade: AcademicGrade } | undefined;
    return row?.academic_grade ?? null;
  }

  // ==================== PHASE 7: EXAMS, QUESTIONS, SUBMISSIONS & GRADING ====================

  public listExams(filters: {
    grades?: AcademicGrade[] | null;
    courseId?: number;
    status?: ExamStatus;
  }): ExamRow[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filters.grades !== undefined && filters.grades !== null) {
      if (filters.grades.length === 0) return [];
      clauses.push(`e.academic_grade IN (${filters.grades.map(() => '?').join(', ')})`);
      params.push(...filters.grades);
    }
    if (filters.courseId !== undefined) {
      clauses.push('e.course_id = ?');
      params.push(filters.courseId);
    }
    if (filters.status !== undefined) {
      clauses.push('e.status = ?');
      params.push(filters.status);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return this.sqlite
      .prepare(`
        SELECT e.id, e.course_id, c.program_id,
               c.title_ar AS course_title_ar, c.title_en AS course_title_en,
               c.status AS course_status, p.status AS program_status,
               e.academic_grade, e.title_ar, e.title_en, e.instructions,
               e.scheduled_at, e.duration_minutes, e.max_score, e.pass_score,
               e.show_answers_after_grading, e.status,
               (SELECT COUNT(*) FROM exam_questions eq WHERE eq.exam_id = e.id) AS questions_count,
               (SELECT COUNT(*) FROM exam_submissions es WHERE es.exam_id = e.id AND es.status IN ('submitted', 'graded')) AS submissions_count,
               (SELECT COUNT(*) FROM exam_submissions es WHERE es.exam_id = e.id AND es.status = 'submitted') AS pending_grading_count,
               e.created_by_user_id, e.created_at, e.updated_at
        FROM exams e
        INNER JOIN courses c ON c.id = e.course_id
        INNER JOIN programs p ON p.id = c.program_id
        ${where}
        ORDER BY e.created_at DESC, e.id DESC
      `)
      .all(...params) as unknown as ExamRow[];
  }

  public getExamById(examId: number): ExamRow | undefined {
    return this.sqlite
      .prepare(`
        SELECT e.id, e.course_id, c.program_id,
               c.title_ar AS course_title_ar, c.title_en AS course_title_en,
               c.status AS course_status, p.status AS program_status,
               e.academic_grade, e.title_ar, e.title_en, e.instructions,
               e.scheduled_at, e.duration_minutes, e.max_score, e.pass_score,
               e.show_answers_after_grading, e.status,
               (SELECT COUNT(*) FROM exam_questions eq WHERE eq.exam_id = e.id) AS questions_count,
               (SELECT COUNT(*) FROM exam_submissions es WHERE es.exam_id = e.id AND es.status IN ('submitted', 'graded')) AS submissions_count,
               (SELECT COUNT(*) FROM exam_submissions es WHERE es.exam_id = e.id AND es.status = 'submitted') AS pending_grading_count,
               e.created_by_user_id, e.created_at, e.updated_at
        FROM exams e
        INNER JOIN courses c ON c.id = e.course_id
        INNER JOIN programs p ON p.id = c.program_id
        WHERE e.id = ?
        LIMIT 1
      `)
      .get(examId) as unknown as ExamRow | undefined;
  }

  public createExam(params: {
    courseId: number;
    academicGrade: AcademicGrade;
    titleAr: string;
    titleEn: string;
    instructions: string | null;
    scheduledAt: string | null;
    durationMinutes: number;
    maxScore: number;
    passScore: number;
    showAnswersAfterGrading: boolean;
    status: ExamStatus;
    createdByUserId: number;
  }): ExamRow {
    const res = this.sqlite
      .prepare(`
        INSERT INTO exams (
          course_id, academic_grade, title_ar, title_en, instructions,
          scheduled_at, duration_minutes, max_score, pass_score,
          show_answers_after_grading, status, created_by_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.courseId,
        params.academicGrade,
        params.titleAr,
        params.titleEn,
        params.instructions,
        params.scheduledAt,
        params.durationMinutes,
        params.maxScore,
        params.passScore,
        params.showAnswersAfterGrading ? 1 : 0,
        params.status,
        params.createdByUserId,
      );
    return this.getExamById(Number(res.lastInsertRowid))!;
  }

  public updateExam(
    examId: number,
    updates: {
      titleAr?: string;
      titleEn?: string;
      instructions?: string | null;
      scheduledAt?: string | null;
      durationMinutes?: number;
      maxScore?: number;
      passScore?: number;
      showAnswersAfterGrading?: boolean;
      status?: ExamStatus;
    },
  ): ExamRow | undefined {
    const existing = this.getExamById(examId);
    if (!existing) return undefined;
    const now = new Date().toISOString();
    this.sqlite
      .prepare(`
        UPDATE exams
        SET title_ar = ?,
            title_en = ?,
            instructions = ?,
            scheduled_at = ?,
            duration_minutes = ?,
            max_score = ?,
            pass_score = ?,
            show_answers_after_grading = ?,
            status = ?,
            updated_at = ?
        WHERE id = ?
      `)
      .run(
        updates.titleAr ?? existing.title_ar,
        updates.titleEn ?? existing.title_en,
        updates.instructions !== undefined ? updates.instructions : existing.instructions,
        updates.scheduledAt !== undefined ? updates.scheduledAt : existing.scheduled_at,
        updates.durationMinutes ?? existing.duration_minutes,
        updates.maxScore ?? existing.max_score,
        updates.passScore ?? existing.pass_score,
        updates.showAnswersAfterGrading !== undefined
          ? (updates.showAnswersAfterGrading ? 1 : 0)
          : existing.show_answers_after_grading,
        updates.status ?? existing.status,
        now,
        examId,
      );
    return this.getExamById(examId);
  }

  public deleteExam(examId: number): boolean {
    const res = this.sqlite.prepare('DELETE FROM exams WHERE id = ?').run(examId);
    return Number(res.changes ?? 0) > 0;
  }

  public listExamQuestions(examId: number): ExamQuestionRow[] {
    return this.sqlite
      .prepare(`
        SELECT * FROM exam_questions
        WHERE exam_id = ?
        ORDER BY sort_order ASC, id ASC
      `)
      .all(examId) as unknown as ExamQuestionRow[];
  }

  public getExamQuestionById(questionId: number): ExamQuestionRow | undefined {
    return this.sqlite
      .prepare('SELECT * FROM exam_questions WHERE id = ? LIMIT 1')
      .get(questionId) as unknown as ExamQuestionRow | undefined;
  }

  public createExamQuestion(params: {
    examId: number;
    questionType: QuestionType;
    promptAr: string;
    promptEn: string;
    optionsJson: string | null;
    correctOptionIndex: number | null;
    correctBoolean: number | null;
    correctAnswerText: string | null;
    points: number;
  }): ExamQuestionRow {
    const nextOrder = Number(
      (
        this.sqlite
          .prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM exam_questions WHERE exam_id = ?')
          .get(params.examId) as { next_order: number }
      ).next_order,
    );
    const res = this.sqlite
      .prepare(`
        INSERT INTO exam_questions (
          exam_id, question_type, prompt_ar, prompt_en,
          options_json, correct_option_index, correct_boolean, correct_answer_text,
          points, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.examId,
        params.questionType,
        params.promptAr,
        params.promptEn,
        params.optionsJson,
        params.correctOptionIndex,
        params.correctBoolean,
        params.correctAnswerText,
        params.points,
        nextOrder,
      );
    this.syncExamMaxScoreFromQuestions(params.examId);
    return this.getExamQuestionById(Number(res.lastInsertRowid))!;
  }

  public updateExamQuestion(
    questionId: number,
    updates: {
      questionType?: QuestionType;
      promptAr?: string;
      promptEn?: string;
      optionsJson?: string | null;
      correctOptionIndex?: number | null;
      correctBoolean?: number | null;
      correctAnswerText?: string | null;
      points?: number;
    },
  ): ExamQuestionRow | undefined {
    const existing = this.getExamQuestionById(questionId);
    if (!existing) return undefined;
    const now = new Date().toISOString();
    this.sqlite
      .prepare(`
        UPDATE exam_questions
        SET question_type = ?,
            prompt_ar = ?,
            prompt_en = ?,
            options_json = ?,
            correct_option_index = ?,
            correct_boolean = ?,
            correct_answer_text = ?,
            points = ?,
            updated_at = ?
        WHERE id = ?
      `)
      .run(
        updates.questionType ?? existing.question_type,
        updates.promptAr ?? existing.prompt_ar,
        updates.promptEn ?? existing.prompt_en,
        updates.optionsJson !== undefined ? updates.optionsJson : existing.options_json,
        updates.correctOptionIndex !== undefined ? updates.correctOptionIndex : existing.correct_option_index,
        updates.correctBoolean !== undefined ? updates.correctBoolean : existing.correct_boolean,
        updates.correctAnswerText !== undefined ? updates.correctAnswerText : existing.correct_answer_text,
        updates.points ?? existing.points,
        now,
        questionId,
      );
    this.syncExamMaxScoreFromQuestions(existing.exam_id);
    return this.getExamQuestionById(questionId);
  }

  public deleteExamQuestion(questionId: number): boolean {
    const existing = this.getExamQuestionById(questionId);
    if (!existing) return false;
    this.transaction(() => {
      this.sqlite.prepare('DELETE FROM exam_questions WHERE id = ?').run(questionId);
      const remaining = this.listExamQuestions(existing.exam_id);
      const updateOrder = this.sqlite.prepare('UPDATE exam_questions SET sort_order = ? WHERE id = ?');
      remaining.forEach((q, idx) => updateOrder.run(idx + 1, q.id));
      this.syncExamMaxScoreFromQuestions(existing.exam_id);
    });
    return true;
  }

  public reorderExamQuestions(examId: number, questionIds: number[]): ExamQuestionRow[] {
    return this.transaction(() => {
      const existing = this.listExamQuestions(examId);
      const existingSet = new Set(existing.map((q) => q.id));
      if (questionIds.length !== existingSet.size || new Set(questionIds).size !== existingSet.size) {
        throw new Error('question_reorder_mismatch');
      }
      for (const id of questionIds) {
        if (!existingSet.has(id)) {
          throw new Error('question_reorder_mismatch');
        }
      }
      const now = new Date().toISOString();
      const stmt = this.sqlite.prepare(
        'UPDATE exam_questions SET sort_order = ?, updated_at = ? WHERE id = ? AND exam_id = ?',
      );
      questionIds.forEach((id, idx) => stmt.run(idx + 1, now, id, examId));
      return this.listExamQuestions(examId);
    });
  }

  public syncExamMaxScoreFromQuestions(examId: number): void {
    const row = this.sqlite
      .prepare('SELECT COALESCE(SUM(points), 0) AS total_points, COUNT(*) AS cnt FROM exam_questions WHERE exam_id = ?')
      .get(examId) as { total_points: number; cnt: number };
    if (row.cnt > 0 && row.total_points > 0) {
      this.sqlite
        .prepare("UPDATE exams SET max_score = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
        .run(Math.round(row.total_points * 100) / 100, examId);
    }
  }

  public listExamSubmissions(examId: number): ExamSubmissionRow[] {
    return this.sqlite
      .prepare(`
        SELECT es.id, es.exam_id, es.student_user_id,
               u.username AS student_username, u.full_name AS student_full_name,
               e.academic_grade, es.score, es.max_score, es.status,
               es.started_at, es.submitted_at, es.graded_at, es.graded_by_user_id,
               gb.username AS graded_by_username,
               es.teacher_feedback, es.results_published_at
        FROM exam_submissions es
        INNER JOIN exams e ON e.id = es.exam_id
        INNER JOIN users u ON u.id = es.student_user_id
        LEFT JOIN users gb ON gb.id = es.graded_by_user_id
        WHERE es.exam_id = ?
        ORDER BY es.submitted_at DESC, es.id DESC
      `)
      .all(examId) as unknown as ExamSubmissionRow[];
  }

  public getExamSubmissionById(submissionId: number): ExamSubmissionRow | undefined {
    return this.sqlite
      .prepare(`
        SELECT es.id, es.exam_id, es.student_user_id,
               u.username AS student_username, u.full_name AS student_full_name,
               e.academic_grade, es.score, es.max_score, es.status,
               es.started_at, es.submitted_at, es.graded_at, es.graded_by_user_id,
               gb.username AS graded_by_username,
               es.teacher_feedback, es.results_published_at
        FROM exam_submissions es
        INNER JOIN exams e ON e.id = es.exam_id
        INNER JOIN users u ON u.id = es.student_user_id
        LEFT JOIN users gb ON gb.id = es.graded_by_user_id
        WHERE es.id = ?
        LIMIT 1
      `)
      .get(submissionId) as unknown as ExamSubmissionRow | undefined;
  }

  public getStudentSubmissionForExam(examId: number, studentUserId: number): ExamSubmissionRow | undefined {
    return this.sqlite
      .prepare(`
        SELECT es.id, es.exam_id, es.student_user_id,
               u.username AS student_username, u.full_name AS student_full_name,
               e.academic_grade, es.score, es.max_score, es.status,
               es.started_at, es.submitted_at, es.graded_at, es.graded_by_user_id,
               gb.username AS graded_by_username,
               es.teacher_feedback, es.results_published_at
        FROM exam_submissions es
        INNER JOIN exams e ON e.id = es.exam_id
        INNER JOIN users u ON u.id = es.student_user_id
        LEFT JOIN users gb ON gb.id = es.graded_by_user_id
        WHERE es.exam_id = ? AND es.student_user_id = ?
        LIMIT 1
      `)
      .get(examId, studentUserId) as unknown as ExamSubmissionRow | undefined;
  }

  public listExamAnswers(submissionId: number): ExamAnswerRow[] {
    return this.sqlite
      .prepare('SELECT * FROM exam_answers WHERE submission_id = ? ORDER BY question_id ASC')
      .all(submissionId) as unknown as ExamAnswerRow[];
  }

  public listGradeAuditHistory(submissionId: number): GradeAuditHistoryRow[] {
    return this.sqlite
      .prepare(`
        SELECT h.id, h.submission_id, h.actor_user_id,
               u.username AS actor_username, h.actor_role,
               h.previous_score, h.new_score, h.previous_status, h.new_status,
               h.reason, h.created_at
        FROM grade_audit_history h
        LEFT JOIN users u ON u.id = h.actor_user_id
        WHERE h.submission_id = ?
        ORDER BY h.created_at DESC, h.id DESC
      `)
      .all(submissionId) as unknown as GradeAuditHistoryRow[];
  }

  public listAvailableExamsForStudent(studentUserId: number, grade: AcademicGrade): Array<
    ExamRow & {
      submission_id: number | null;
      submission_status: SubmissionStatus | null;
      submission_score: number | null;
      submission_max_score: number | null;
      results_published_at: string | null;
      submitted_at: string | null;
    }
  > {
    return this.sqlite
      .prepare(`
        SELECT e.id, e.course_id, c.program_id,
               c.title_ar AS course_title_ar, c.title_en AS course_title_en,
               c.status AS course_status, p.status AS program_status,
               e.academic_grade, e.title_ar, e.title_en, e.instructions,
               e.scheduled_at, e.duration_minutes, e.max_score, e.pass_score,
               e.show_answers_after_grading, e.status,
               (SELECT COUNT(*) FROM exam_questions eq WHERE eq.exam_id = e.id) AS questions_count,
               0 AS submissions_count,
               0 AS pending_grading_count,
               e.created_by_user_id, e.created_at, e.updated_at,
               es.id AS submission_id,
               es.status AS submission_status,
               es.score AS submission_score,
               es.max_score AS submission_max_score,
               es.results_published_at,
               es.submitted_at
        FROM exams e
        INNER JOIN courses c ON c.id = e.course_id
        INNER JOIN programs p ON p.id = c.program_id
        LEFT JOIN exam_submissions es ON es.exam_id = e.id AND es.student_user_id = ?
        WHERE e.academic_grade = ?
          AND e.status IN ('scheduled', 'closed')
          AND c.status = 'published'
          AND p.status = 'published'
        ORDER BY COALESCE(e.scheduled_at, e.created_at) DESC, e.id DESC
      `)
      .all(studentUserId, grade) as unknown as Array<
      ExamRow & {
        submission_id: number | null;
        submission_status: SubmissionStatus | null;
        submission_score: number | null;
        submission_max_score: number | null;
        results_published_at: string | null;
        submitted_at: string | null;
      }
    >;
  }

  public startOrResumeExamAttempt(exam: ExamRow, studentUserId: number): ExamSubmissionRow {
    const existing = this.getStudentSubmissionForExam(exam.id, studentUserId);
    if (existing) return existing;
    const now = new Date().toISOString();
    const res = this.sqlite
      .prepare(`
        INSERT INTO exam_submissions (exam_id, student_user_id, score, max_score, status, started_at, submitted_at)
        VALUES (?, ?, NULL, ?, 'in_progress', ?, ?)
      `)
      .run(exam.id, studentUserId, exam.max_score, now, now);
    return this.getExamSubmissionById(Number(res.lastInsertRowid))!;
  }

  public submitStudentExamAttempt(params: {
    submissionId: number;
    examId: number;
    studentUserId: number;
    maxScore: number;
    answers: Array<{
      questionId: number;
      selectedOptionIndex: number | null;
      selectedBoolean: number | null;
      answerText: string | null;
      pointsAwarded: number | null;
      autoGraded: boolean;
    }>;
    finalStatus: 'submitted' | 'graded';
    finalScore: number | null;
    publishImmediately: boolean;
  }): ExamSubmissionRow {
    return this.transaction(() => {
      const now = new Date().toISOString();
      const upsert = this.sqlite.prepare(`
        INSERT INTO exam_answers (
          submission_id, question_id, selected_option_index, selected_boolean,
          answer_text, points_awarded, auto_graded
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(submission_id, question_id) DO UPDATE SET
          selected_option_index = excluded.selected_option_index,
          selected_boolean = excluded.selected_boolean,
          answer_text = excluded.answer_text,
          points_awarded = excluded.points_awarded,
          auto_graded = excluded.auto_graded
      `);

      for (const ans of params.answers) {
        upsert.run(
          params.submissionId,
          ans.questionId,
          ans.selectedOptionIndex,
          ans.selectedBoolean,
          ans.answerText,
          ans.pointsAwarded,
          ans.autoGraded ? 1 : 0,
        );
      }

      const publishedAt = params.finalStatus === 'graded' && params.publishImmediately ? now : null;
      const gradedAt = params.finalStatus === 'graded' ? now : null;

      this.sqlite
        .prepare(`
          UPDATE exam_submissions
          SET score = ?,
              max_score = ?,
              status = ?,
              submitted_at = ?,
              graded_at = ?,
              results_published_at = ?
          WHERE id = ? AND exam_id = ? AND student_user_id = ?
        `)
        .run(
          params.finalScore,
          params.maxScore,
          params.finalStatus,
          now,
          gradedAt,
          publishedAt,
          params.submissionId,
          params.examId,
          params.studentUserId,
        );

      if (params.finalStatus === 'graded') {
        this.sqlite
          .prepare(`
            INSERT INTO grade_audit_history (
              submission_id, actor_user_id, actor_role, previous_score, new_score,
              previous_status, new_status, reason
            ) VALUES (?, NULL, 'system', NULL, ?, 'in_progress', 'graded', 'Auto-graded objective questions')
          `)
          .run(params.submissionId, params.finalScore);
      }

      return this.getExamSubmissionById(params.submissionId)!;
    });
  }

  public gradeExamSubmission(params: {
    submissionId: number;
    actorUserId: number;
    actorRole: 'admin' | 'teacher';
    answerGrades: Array<{
      questionId: number;
      pointsAwarded: number;
      teacherFeedback: string | null;
    }>;
    totalScore: number;
    teacherFeedback: string | null;
    publishResults: boolean;
    reason: string | null;
  }): ExamSubmissionRow {
    return this.transaction(() => {
      const existing = this.getExamSubmissionById(params.submissionId)!;
      const now = new Date().toISOString();

      const updateAns = this.sqlite.prepare(`
        INSERT INTO exam_answers (submission_id, question_id, points_awarded, teacher_feedback, auto_graded)
        VALUES (?, ?, ?, ?, 0)
        ON CONFLICT(submission_id, question_id) DO UPDATE SET
          points_awarded = excluded.points_awarded,
          teacher_feedback = excluded.teacher_feedback,
          auto_graded = 0
      `);
      for (const ag of params.answerGrades) {
        updateAns.run(params.submissionId, ag.questionId, ag.pointsAwarded, ag.teacherFeedback);
      }

      const publishedAt = params.publishResults ? (existing.results_published_at ?? now) : null;
      this.sqlite
        .prepare(`
          UPDATE exam_submissions
          SET score = ?,
              status = 'graded',
              graded_at = ?,
              graded_by_user_id = ?,
              teacher_feedback = ?,
              results_published_at = ?
          WHERE id = ?
        `)
        .run(
          params.totalScore,
          now,
          params.actorUserId,
          params.teacherFeedback,
          publishedAt,
          params.submissionId,
        );

      this.sqlite
        .prepare(`
          INSERT INTO grade_audit_history (
            submission_id, actor_user_id, actor_role, previous_score, new_score,
            previous_status, new_status, reason
          ) VALUES (?, ?, ?, ?, ?, ?, 'graded', ?)
        `)
        .run(
          params.submissionId,
          params.actorUserId,
          params.actorRole,
          existing.score,
          params.totalScore,
          existing.status,
          params.reason,
        );

      return this.getExamSubmissionById(params.submissionId)!;
    });
  }

  // ==================== PHASE 8: STUDENT PORTAL, ANNOUNCEMENTS & REPORTS ====================

  public getStudentProfileDetails(studentUserId: number): StudentOverviewData['profile'] | null {
    const row = this.sqlite
      .prepare(`
        SELECT u.id AS user_id, u.username, u.full_name, u.email, u.last_login_at,
               sp.mobile_phone, sp.academic_grade, sp.approval_status
        FROM users u
        INNER JOIN student_profiles sp ON sp.user_id = u.id
        WHERE u.id = ? AND u.role = 'student'
        LIMIT 1
      `)
      .get(studentUserId) as
      | {
          user_id: number;
          username: string;
          full_name: string;
          email: string | null;
          last_login_at: string | null;
          mobile_phone: string;
          academic_grade: AcademicGrade;
          approval_status: ApprovalStatus;
        }
      | undefined;
    if (!row) return null;
    return {
      userId: row.user_id,
      username: row.username,
      fullName: row.full_name,
      email: row.email,
      mobilePhone: row.mobile_phone,
      academicGrade: row.academic_grade,
      approvalStatus: row.approval_status,
      lastLoginAt: row.last_login_at,
    };
  }

  public updateStudentOwnProfile(
    studentUserId: number,
    updates: { fullName: string; mobilePhone: string },
  ): boolean {
    return this.transaction(() => {
      const now = new Date().toISOString();
      const uRes = this.sqlite
        .prepare("UPDATE users SET full_name = ?, updated_at = ? WHERE id = ? AND role = 'student'")
        .run(updates.fullName, now, studentUserId);
      const spRes = this.sqlite
        .prepare('UPDATE student_profiles SET mobile_phone = ?, updated_at = ? WHERE user_id = ?')
        .run(updates.mobilePhone, now, studentUserId);
      return Number(uRes.changes) > 0 && Number(spRes.changes) > 0;
    });
  }

  public isLessonPublishedForGrade(lessonId: number, grade: AcademicGrade): boolean {
    const row = this.sqlite
      .prepare(`
        SELECT l.id
        FROM lessons l
        INNER JOIN courses c ON c.id = l.course_id
        INNER JOIN programs p ON p.id = c.program_id
        WHERE l.id = ?
          AND c.academic_grade = ?
          AND l.status = 'published'
          AND c.status = 'published'
          AND p.status = 'published'
        LIMIT 1
      `)
      .get(lessonId, grade) as { id: number } | undefined;
    return Boolean(row);
  }

  public setLessonProgress(
    studentUserId: number,
    lessonId: number,
    completed: boolean,
  ): { completed: boolean; completedAt: string | null } {
    if (completed) {
      const now = new Date().toISOString();
      this.sqlite
        .prepare(`
          INSERT INTO lesson_progress (student_user_id, lesson_id, completed_at)
          VALUES (?, ?, ?)
          ON CONFLICT(student_user_id, lesson_id) DO UPDATE SET completed_at = excluded.completed_at
        `)
        .run(studentUserId, lessonId, now);
      return { completed: true, completedAt: now };
    }
    this.sqlite
      .prepare('DELETE FROM lesson_progress WHERE student_user_id = ? AND lesson_id = ?')
      .run(studentUserId, lessonId);
    return { completed: false, completedAt: null };
  }

  public listStudentPublishedPrograms(
    studentUserId: number,
    grade: AcademicGrade,
  ): StudentProgramItem[] {
    const programs = this.sqlite
      .prepare(`
        SELECT id, title_ar, title_en, description, academic_grade
        FROM programs
        WHERE academic_grade = ? AND status = 'published'
        ORDER BY id ASC
      `)
      .all(grade) as unknown as Array<{
      id: number;
      title_ar: string;
      title_en: string;
      description: string | null;
      academic_grade: AcademicGrade;
    }>;

    const previewableMimes = new Set([
      'application/pdf',
      'video/mp4',
      'video/webm',
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);

    return programs.map((prog) => {
      const coursesRaw = this.sqlite
        .prepare(`
          SELECT id, title_ar, title_en, description
          FROM courses
          WHERE program_id = ? AND academic_grade = ? AND status = 'published'
          ORDER BY id ASC
        `)
        .all(prog.id, grade) as unknown as Array<{
        id: number;
        title_ar: string;
        title_en: string;
        description: string | null;
      }>;

      let progTotal = 0;
      let progDone = 0;

      const courses = coursesRaw.map((course) => {
        const lessonsRaw = this.sqlite
          .prepare(`
            SELECT l.id, l.title_ar, l.title_en, l.summary, l.lesson_order, l.duration_minutes,
                   lp.completed_at
            FROM lessons l
            LEFT JOIN lesson_progress lp
              ON lp.lesson_id = l.id AND lp.student_user_id = ?
            WHERE l.course_id = ? AND l.status = 'published'
            ORDER BY l.lesson_order ASC, l.id ASC
          `)
          .all(studentUserId, course.id) as unknown as Array<{
          id: number;
          title_ar: string;
          title_en: string;
          summary: string | null;
          lesson_order: number;
          duration_minutes: number;
          completed_at: string | null;
        }>;

        const lessons = lessonsRaw.map((lesson) => {
          const mats = this.sqlite
            .prepare(`
              SELECT id, title_ar, title_en, material_type, source_kind, external_url,
                     original_filename, mime_type, size_bytes
              FROM lesson_materials
              WHERE lesson_id = ? AND status = 'published'
              ORDER BY sort_order ASC, id ASC
            `)
            .all(lesson.id) as unknown as Array<{
            id: number;
            title_ar: string;
            title_en: string;
            material_type: MaterialType;
            source_kind: MaterialSourceKind;
            external_url: string | null;
            original_filename: string | null;
            mime_type: string | null;
            size_bytes: number | null;
          }>;

          return {
            id: lesson.id,
            titleAr: lesson.title_ar,
            titleEn: lesson.title_en,
            summary: lesson.summary,
            lessonOrder: lesson.lesson_order,
            durationMinutes: lesson.duration_minutes,
            completed: Boolean(lesson.completed_at),
            completedAt: lesson.completed_at,
            materials: mats.map((m) => ({
              id: m.id,
              titleAr: m.title_ar,
              titleEn: m.title_en,
              materialType: m.material_type,
              sourceKind: m.source_kind,
              externalUrl: m.external_url,
              originalFilename: m.original_filename,
              mimeType: m.mime_type,
              sizeBytes: m.size_bytes,
              previewSafe: Boolean(m.mime_type && previewableMimes.has(m.mime_type)),
              downloadUrl:
                m.source_kind === 'upload' ? `/api/curriculum/materials/${m.id}/download` : null,
            })),
          };
        });

        const totalLessons = lessons.length;
        const completedLessons = lessons.filter((l) => l.completed).length;
        progTotal += totalLessons;
        progDone += completedLessons;

        return {
          id: course.id,
          titleAr: course.title_ar,
          titleEn: course.title_en,
          description: course.description,
          totalLessons,
          completedLessons,
          progressPercent: totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
          lessons,
        };
      });

      return {
        id: prog.id,
        titleAr: prog.title_ar,
        titleEn: prog.title_en,
        description: prog.description,
        academicGrade: prog.academic_grade,
        totalLessons: progTotal,
        completedLessons: progDone,
        progressPercent: progTotal > 0 ? Math.round((progDone / progTotal) * 100) : 0,
        courses,
      };
    });
  }

  public listStudentPublishedGrades(
    studentUserId: number,
    grade: AcademicGrade,
  ): StudentGradeHistoryItem[] {
    const rows = this.sqlite
      .prepare(`
        SELECT es.id AS submission_id, e.id AS exam_id,
               e.title_ar AS exam_title_ar, e.title_en AS exam_title_en,
               c.title_ar AS course_title_ar, c.title_en AS course_title_en,
               es.score, es.max_score, e.pass_score,
               es.teacher_feedback, es.submitted_at, es.graded_at, es.results_published_at
        FROM exam_submissions es
        INNER JOIN exams e ON e.id = es.exam_id
        INNER JOIN courses c ON c.id = e.course_id
        WHERE es.student_user_id = ?
          AND e.academic_grade = ?
          AND es.status = 'graded'
          AND es.results_published_at IS NOT NULL
          AND es.score IS NOT NULL
        ORDER BY es.results_published_at DESC, es.id DESC
      `)
      .all(studentUserId, grade) as unknown as Array<{
      submission_id: number;
      exam_id: number;
      exam_title_ar: string;
      exam_title_en: string;
      course_title_ar: string;
      course_title_en: string;
      score: number;
      max_score: number;
      pass_score: number;
      teacher_feedback: string | null;
      submitted_at: string;
      graded_at: string | null;
      results_published_at: string;
    }>;

    return rows.map((r) => ({
      submissionId: r.submission_id,
      examId: r.exam_id,
      examTitleAr: r.exam_title_ar,
      examTitleEn: r.exam_title_en,
      courseTitleAr: r.course_title_ar,
      courseTitleEn: r.course_title_en,
      score: r.score,
      maxScore: r.max_score,
      passScore: r.pass_score,
      passed: r.score >= r.pass_score,
      percent: r.max_score > 0 ? Math.round((r.score / r.max_score) * 100) : 0,
      teacherFeedback: r.teacher_feedback,
      submittedAt: r.submitted_at,
      gradedAt: r.graded_at,
      resultsPublishedAt: r.results_published_at,
    }));
  }

  public getStudentOverview(studentUserId: number): StudentOverviewData | null {
    const profile = this.getStudentProfileDetails(studentUserId);
    if (!profile) return null;
    const grade = profile.academicGrade;

    const programs = this.listStudentPublishedPrograms(studentUserId, grade);
    const coursesCount = programs.reduce((acc, p) => acc + p.courses.length, 0);
    const totalLessons = programs.reduce((acc, p) => acc + p.totalLessons, 0);
    const completedLessons = programs.reduce((acc, p) => acc + p.completedLessons, 0);
    const progressPercent = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

    const grades = this.listStudentPublishedGrades(studentUserId, grade);
    const averageScorePercent =
      grades.length > 0
        ? Math.round(grades.reduce((acc, g) => acc + g.percent, 0) / grades.length)
        : null;

    const exams = this.listAvailableExamsForStudent(studentUserId, grade);
    const upcomingExams = exams
      .filter((e) => e.status === 'scheduled' && (!e.submission_status || e.submission_status === 'in_progress'))
      .slice(0, 5)
      .map((e) => ({
        id: e.id,
        titleAr: e.title_ar,
        titleEn: e.title_en,
        courseTitleAr: e.course_title_ar,
        courseTitleEn: e.course_title_en,
        scheduledAt: e.scheduled_at,
        durationMinutes: e.duration_minutes,
        maxScore: e.max_score,
        status: e.status,
        attemptStatus: e.submission_status,
      }));

    const latestAnnouncements = this.listPublishedAnnouncementsForStudent(grade).slice(0, 4);

    return {
      profile,
      progress: {
        programsCount: programs.length,
        coursesCount,
        totalLessons,
        completedLessons,
        progressPercent,
        publishedExamsCount: grades.length,
        averageScorePercent,
        upcomingExamsCount: upcomingExams.length,
      },
      recentGrades: grades.slice(0, 5),
      latestAnnouncements,
      upcomingExams,
    };
  }

  public listPublishedAnnouncementsForStudent(grade: AcademicGrade): AnnouncementRow[] {
    return this.sqlite
      .prepare(`
        SELECT a.id, a.academic_grade, a.title_ar, a.title_en, a.body_ar, a.body_en,
               a.status, a.created_by_user_id, u.username AS created_by_username,
               a.created_at, a.updated_at
        FROM announcements a
        LEFT JOIN users u ON u.id = a.created_by_user_id
        WHERE a.status = 'published'
          AND (a.academic_grade IS NULL OR a.academic_grade = ?)
        ORDER BY a.created_at DESC, a.id DESC
      `)
      .all(grade) as unknown as AnnouncementRow[];
  }

  public listAnnouncements(filters: {
    allowedGrades?: AcademicGrade[] | null;
    academicGrade?: AcademicGrade | 'global' | null;
    status?: AnnouncementStatus | null;
  } = {}): AnnouncementRow[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filters.allowedGrades && filters.allowedGrades.length === 0) {
      return [];
    }
    if (filters.allowedGrades) {
      const ph = filters.allowedGrades.map(() => '?').join(', ');
      clauses.push(`a.academic_grade IN (${ph})`);
      params.push(...filters.allowedGrades);
    }
    if (filters.academicGrade === 'global') {
      clauses.push('a.academic_grade IS NULL');
    } else if (filters.academicGrade) {
      clauses.push('a.academic_grade = ?');
      params.push(filters.academicGrade);
    }
    if (filters.status) {
      clauses.push('a.status = ?');
      params.push(filters.status);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return this.sqlite
      .prepare(`
        SELECT a.id, a.academic_grade, a.title_ar, a.title_en, a.body_ar, a.body_en,
               a.status, a.created_by_user_id, u.username AS created_by_username,
               a.created_at, a.updated_at
        FROM announcements a
        LEFT JOIN users u ON u.id = a.created_by_user_id
        ${whereSql}
        ORDER BY a.created_at DESC, a.id DESC
      `)
      .all(...params) as unknown as AnnouncementRow[];
  }

  public getAnnouncementById(id: number): AnnouncementRow | undefined {
    return this.sqlite
      .prepare(`
        SELECT a.id, a.academic_grade, a.title_ar, a.title_en, a.body_ar, a.body_en,
               a.status, a.created_by_user_id, u.username AS created_by_username,
               a.created_at, a.updated_at
        FROM announcements a
        LEFT JOIN users u ON u.id = a.created_by_user_id
        WHERE a.id = ?
        LIMIT 1
      `)
      .get(id) as AnnouncementRow | undefined;
  }

  public createAnnouncement(params: {
    academicGrade: AcademicGrade | null;
    titleAr: string;
    titleEn: string;
    bodyAr: string;
    bodyEn: string;
    status: AnnouncementStatus;
    createdByUserId: number;
  }): AnnouncementRow {
    const res = this.sqlite
      .prepare(`
        INSERT INTO announcements (
          academic_grade, title_ar, title_en, body_ar, body_en, status, created_by_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.academicGrade,
        params.titleAr,
        params.titleEn,
        params.bodyAr,
        params.bodyEn,
        params.status,
        params.createdByUserId,
      );
    return this.getAnnouncementById(Number(res.lastInsertRowid))!;
  }

  public updateAnnouncement(
    id: number,
    updates: {
      academicGrade?: AcademicGrade | null;
      titleAr?: string;
      titleEn?: string;
      bodyAr?: string;
      bodyEn?: string;
      status?: AnnouncementStatus;
    },
  ): AnnouncementRow | undefined {
    const existing = this.getAnnouncementById(id);
    if (!existing) return undefined;
    const now = new Date().toISOString();
    this.sqlite
      .prepare(`
        UPDATE announcements
        SET academic_grade = ?,
            title_ar = ?,
            title_en = ?,
            body_ar = ?,
            body_en = ?,
            status = ?,
            updated_at = ?
        WHERE id = ?
      `)
      .run(
        updates.academicGrade !== undefined ? updates.academicGrade : existing.academic_grade,
        updates.titleAr ?? existing.title_ar,
        updates.titleEn ?? existing.title_en,
        updates.bodyAr ?? existing.body_ar,
        updates.bodyEn ?? existing.body_en,
        updates.status ?? existing.status,
        now,
        id,
      );
    return this.getAnnouncementById(id);
  }

  public deleteAnnouncement(id: number): boolean {
    const res = this.sqlite.prepare('DELETE FROM announcements WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  public getAdminAcademicReport(): AdminReportData {
    const scalar = (sql: string, ...args: Array<string | number>): number => {
      const row = this.sqlite.prepare(sql).get(...args) as { cnt?: number; avg_val?: number | null } | undefined;
      return Number(row?.cnt ?? 0);
    };

    const totalStudents = scalar("SELECT COUNT(*) AS cnt FROM student_profiles");
    const approvedStudents = scalar("SELECT COUNT(*) AS cnt FROM student_profiles WHERE approval_status = 'approved'");
    const pendingApprovals = scalar("SELECT COUNT(*) AS cnt FROM student_profiles WHERE approval_status = 'pending_approval'");
    const totalTeachers = scalar("SELECT COUNT(*) AS cnt FROM users WHERE role = 'teacher'");
    const publishedPrograms = scalar("SELECT COUNT(*) AS cnt FROM programs WHERE status = 'published'");
    const publishedCourses = scalar("SELECT COUNT(*) AS cnt FROM courses WHERE status = 'published'");
    const publishedLessons = scalar("SELECT COUNT(*) AS cnt FROM lessons WHERE status = 'published'");
    const totalMaterials = scalar("SELECT COUNT(*) AS cnt FROM lesson_materials");
    const totalExams = scalar("SELECT COUNT(*) AS cnt FROM exams");
    const publishedAnnouncements = scalar("SELECT COUNT(*) AS cnt FROM announcements WHERE status = 'published'");
    const pendingGradingSubmissions = scalar("SELECT COUNT(*) AS cnt FROM exam_submissions WHERE status = 'submitted'");

    const gradedAll = this.sqlite
      .prepare(`
        SELECT es.score, es.max_score, e.pass_score, e.academic_grade
        FROM exam_submissions es
        INNER JOIN exams e ON e.id = es.exam_id
        WHERE es.status = 'graded' AND es.score IS NOT NULL AND es.max_score > 0
      `)
      .all() as unknown as Array<{
      score: number;
      max_score: number;
      pass_score: number;
      academic_grade: AcademicGrade;
    }>;

    const averageScorePercent =
      gradedAll.length > 0
        ? Math.round(
            gradedAll.reduce((acc, r) => acc + (r.score / r.max_score) * 100, 0) / gradedAll.length,
          )
        : null;
    const passRatePercent =
      gradedAll.length > 0
        ? Math.round(
            (gradedAll.filter((r) => r.score >= r.pass_score).length / gradedAll.length) * 100,
          )
        : null;

    const gradeBreakdown = ACADEMIC_GRADES.map((grade) => {
      const gApproved = scalar(
        "SELECT COUNT(*) AS cnt FROM student_profiles WHERE academic_grade = ? AND approval_status = 'approved'",
        grade,
      );
      const gPending = scalar(
        "SELECT COUNT(*) AS cnt FROM student_profiles WHERE academic_grade = ? AND approval_status = 'pending_approval'",
        grade,
      );
      const gPrograms = scalar("SELECT COUNT(*) AS cnt FROM programs WHERE academic_grade = ?", grade);
      const gCourses = scalar("SELECT COUNT(*) AS cnt FROM courses WHERE academic_grade = ?", grade);
      const gLessons = scalar(
        `SELECT COUNT(*) AS cnt FROM lessons l
         INNER JOIN courses c ON c.id = l.course_id
         WHERE c.academic_grade = ? AND l.status = 'published' AND c.status = 'published'`,
        grade,
      );
      const gExams = scalar("SELECT COUNT(*) AS cnt FROM exams WHERE academic_grade = ?", grade);
      const gGraded = gradedAll.filter((r) => r.academic_grade === grade);
      const gAvg =
        gGraded.length > 0
          ? Math.round(
              gGraded.reduce((acc, r) => acc + (r.score / r.max_score) * 100, 0) / gGraded.length,
            )
          : null;
      const gPass =
        gGraded.length > 0
          ? Math.round((gGraded.filter((r) => r.score >= r.pass_score).length / gGraded.length) * 100)
          : null;

      let lessonCompletionPercent: number | null = null;
      if (gApproved > 0 && gLessons > 0) {
        const completedCount = scalar(
          `SELECT COUNT(*) AS cnt
           FROM lesson_progress lp
           INNER JOIN student_profiles sp ON sp.user_id = lp.student_user_id AND sp.approval_status = 'approved' AND sp.academic_grade = ?
           INNER JOIN lessons l ON l.id = lp.lesson_id AND l.status = 'published'
           INNER JOIN courses c ON c.id = l.course_id AND c.status = 'published' AND c.academic_grade = ?`,
          grade,
          grade,
        );
        lessonCompletionPercent = Math.min(100, Math.round((completedCount / (gApproved * gLessons)) * 100));
      }

      return {
        academicGrade: grade,
        approvedStudents: gApproved,
        pendingApprovals: gPending,
        programsCount: gPrograms,
        coursesCount: gCourses,
        lessonsCount: gLessons,
        examsCount: gExams,
        gradedSubmissions: gGraded.length,
        averageScorePercent: gAvg,
        passRatePercent: gPass,
        lessonCompletionPercent,
      };
    });

    const completionValues = gradeBreakdown
      .map((g) => g.lessonCompletionPercent)
      .filter((v): v is number => v !== null);
    const averageLessonCompletionPercent =
      completionValues.length > 0
        ? Math.round(completionValues.reduce((a, b) => a + b, 0) / completionValues.length)
        : null;

    const recentRows = this.sqlite
      .prepare(`
        SELECT es.id AS submission_id, e.id AS exam_id,
               e.title_ar AS exam_title_ar, e.title_en AS exam_title_en,
               u.full_name AS student_name, e.academic_grade,
               es.score, es.max_score, e.pass_score,
               es.results_published_at, es.graded_at
        FROM exam_submissions es
        INNER JOIN exams e ON e.id = es.exam_id
        INNER JOIN users u ON u.id = es.student_user_id
        WHERE es.status = 'graded' AND es.score IS NOT NULL
        ORDER BY COALESCE(es.graded_at, es.submitted_at) DESC, es.id DESC
        LIMIT 12
      `)
      .all() as unknown as Array<{
      submission_id: number;
      exam_id: number;
      exam_title_ar: string;
      exam_title_en: string;
      student_name: string;
      academic_grade: AcademicGrade;
      score: number;
      max_score: number;
      pass_score: number;
      results_published_at: string | null;
      graded_at: string | null;
    }>;

    return {
      summary: {
        totalStudents,
        approvedStudents,
        pendingApprovals,
        totalTeachers,
        publishedPrograms,
        publishedCourses,
        publishedLessons,
        totalMaterials,
        totalExams,
        publishedAnnouncements,
        gradedSubmissions: gradedAll.length,
        pendingGradingSubmissions,
        averageScorePercent,
        passRatePercent,
        averageLessonCompletionPercent,
      },
      gradeBreakdown,
      recentGradedSubmissions: recentRows.map((r) => ({
        submissionId: r.submission_id,
        examId: r.exam_id,
        examTitleAr: r.exam_title_ar,
        examTitleEn: r.exam_title_en,
        studentName: r.student_name,
        academicGrade: r.academic_grade,
        score: r.score,
        maxScore: r.max_score,
        passScore: r.pass_score,
        passed: r.score >= r.pass_score,
        published: Boolean(r.results_published_at),
        gradedAt: r.graded_at,
      })),
    };
  }

  /**
   * Safe WAL-aware online backup using SQLite VACUUM INTO.
   * Produces a consistent standalone snapshot including all committed WAL frames.
   */
  public backupTo(destinationPath: string): { path: string; bytes: number } {
    if (this.dbPath === ':memory:') {
      throw new Error('Cannot backup an in-memory SQLite database');
    }
    const resolvedDest = path.resolve(destinationPath);
    fs.mkdirSync(path.dirname(resolvedDest), { recursive: true, mode: 0o700 });
    if (fs.existsSync(resolvedDest)) {
      throw new Error(`Backup destination already exists: ${resolvedDest}`);
    }
    this.sqlite.exec('PRAGMA wal_checkpoint(PASSIVE);');
    this.sqlite.prepare('VACUUM INTO ?').run(resolvedDest);
    const stats = fs.statSync(resolvedDest);
    return { path: resolvedDest, bytes: stats.size };
  }

  public close(): void {
    try {
      if (this.dbPath !== ':memory:') {
        this.sqlite.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      }
    } catch {
      // Ignore checkpoint error during shutdown
    }
    this.sqlite.close();
  }
}

/**
 * Safe WAL-aware restore: verifies backup integrity before replacing target DB
 * and cleans up stale WAL/SHM sidecar files.
 */
export function restoreDatabaseFromBackup(backupPath: string, targetDbPath: string): void {
  const resolvedBackup = path.resolve(backupPath);
  const resolvedTarget = path.resolve(targetDbPath);

  if (!fs.existsSync(resolvedBackup)) {
    throw new Error(`Backup file not found: ${resolvedBackup}`);
  }

  // Verify backup integrity before modifying target
  const verifyDb = new DatabaseSync(resolvedBackup, { readOnly: true });
  try {
    const check = verifyDb.prepare('PRAGMA integrity_check;').get() as Record<string, string>;
    const status = String(Object.values(check)[0] ?? 'failed');
    if (status !== 'ok') {
      throw new Error(`Backup integrity check failed: ${status}`);
    }
  } finally {
    verifyDb.close();
  }

  fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true, mode: 0o700 });
  const tempPath = `${resolvedTarget}.restoring`;
  fs.copyFileSync(resolvedBackup, tempPath);

  // Remove stale WAL/SHM files before atomically swapping DB file
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${resolvedTarget}${suffix}`;
    if (fs.existsSync(sidecar)) {
      fs.unlinkSync(sidecar);
    }
  }

  fs.renameSync(tempPath, resolvedTarget);
}
