export type SetupStep = 'verify_email' | 'change_password' | 'ready';

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  pendingEmail: string | null;
  role: 'admin' | 'teacher' | 'student';
  status: string;
  mustVerifyEmail: boolean;
  mustChangePassword: boolean;
  emailVerifiedAt: string | null;
  passwordChangedAt: string | null;
  lastLoginAt: string | null;
}

export interface AuthStatusResponse {
  adminBootstrapped: boolean;
  needsInitialSetup: boolean;
  smtpConfigured: boolean;
  smtpMode: 'smtp' | 'mock' | 'unconfigured';
  defaultLanguage: 'ar' | 'en';
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user?: AuthUser;
  nextStep?: SetupStep;
  csrfToken?: string;
  sessionExpiresAt?: string;
  permissions?: string[];
  smtpConfigured?: boolean;
  smtpMode?: 'smtp' | 'mock' | 'unconfigured';
}

export interface AuditLogEntry {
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

export interface AdminOverviewResponse {
  admin: AuthUser;
  database: {
    engine: string;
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
  };
  smtp: {
    configured: boolean;
    mode: 'smtp' | 'mock' | 'unconfigured';
  };
  recentAuditLogs: AuditLogEntry[];
  auditTotal: number;
}

export type AcademicGrade =
  | 'prep_1'
  | 'prep_2'
  | 'prep_3'
  | 'sec_1'
  | 'sec_2'
  | 'sec_3';

export type ApprovalStatus =
  | 'awaiting_email_verification'
  | 'pending_approval'
  | 'approved'
  | 'rejected';

export interface StudentRegistration {
  userId: number;
  username: string;
  fullName: string;
  email: string | null;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  mobilePhone: string;
  academicGrade: AcademicGrade;
  userStatus: string;
  approvalStatus: ApprovalStatus;
  rejectionReason: string | null;
  reviewedByUsername: string | null;
  reviewedAt: string | null;
  registeredAt: string;
}

export interface RegistrationListResponse {
  items: StudentRegistration[];
  total: number;
  policy?: { allowTeacherApproval: boolean };
  allowedGrades: AcademicGrade[] | null;
}

export interface ApprovalHistoryEntry {
  id: number;
  student_user_id: number;
  actor_user_id: number | null;
  actor_username: string | null;
  actor_role: 'admin' | 'teacher';
  action: 'approved' | 'rejected';
  reason: string | null;
  created_at: string;
}

export interface TeacherProfileInfo {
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
}

export interface TeacherSummary {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
  titleAr: string | null;
  titleEn: string | null;
  specialty: string | null;
  phone: string | null;
  assignedGrades: AcademicGrade[];
}

export interface TeacherDashboardResponse {
  teacher: TeacherProfileInfo;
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
  pendingRegistrations: StudentRegistration[];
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

export type ContentStatus = 'draft' | 'published' | 'archived';
export type LessonStatus = 'draft' | 'published';

export interface ProgramItem {
  id: number;
  titleAr: string;
  titleEn: string;
  description: string | null;
  academicGrade: AcademicGrade;
  status: ContentStatus;
  createdByUsername: string | null;
  coursesCount: number;
  lessonsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CourseItem {
  id: number;
  programId: number;
  programTitleAr: string;
  programTitleEn: string;
  titleAr: string;
  titleEn: string;
  description: string | null;
  academicGrade: AcademicGrade;
  status: ContentStatus;
  lessonsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LessonItem {
  id: number;
  courseId: number;
  academicGrade: AcademicGrade;
  titleAr: string;
  titleEn: string;
  summary: string | null;
  lessonOrder: number;
  durationMinutes: number;
  status: LessonStatus;
  createdAt: string;
  updatedAt: string;
}

export type MaterialType = 'document' | 'video' | 'presentation' | 'link';
export type MaterialSourceKind = 'upload' | 'external_url';

export interface LessonMaterialItem {
  id: number;
  lessonId: number;
  courseId: number;
  programId: number;
  academicGrade: AcademicGrade;
  titleAr: string;
  titleEn: string;
  materialType: MaterialType;
  sourceKind: MaterialSourceKind;
  externalUrl: string | null;
  originalFilename: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  sortOrder: number;
  status: LessonStatus;
  previewSafe: boolean;
  downloadUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ExamStatus = 'draft' | 'scheduled' | 'closed';
export type QuestionType = 'mcq' | 'true_false' | 'short_answer' | 'essay';
export type SubmissionStatus = 'in_progress' | 'submitted' | 'graded';

export interface ExamItem {
  id: number;
  courseId: number;
  programId: number;
  courseTitleAr: string;
  courseTitleEn: string;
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
  questionsCount: number;
  submissionsCount: number;
  pendingGradingCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExamQuestionItem {
  id: number;
  examId: number;
  questionType: QuestionType;
  promptAr: string;
  promptEn: string;
  options: string[];
  points: number;
  sortOrder: number;
  correctOptionIndex?: number | null;
  correctBoolean?: boolean | null;
  correctAnswerText?: string | null;
}

export interface ExamSubmissionItem {
  id: number;
  examId: number;
  studentUserId: number;
  studentUsername: string;
  studentFullName: string;
  academicGrade: AcademicGrade;
  score: number | null;
  maxScore: number;
  status: SubmissionStatus;
  startedAt: string | null;
  submittedAt: string;
  gradedAt: string | null;
  gradedByUsername: string | null;
  teacherFeedback: string | null;
  resultsPublishedAt: string | null;
}

export interface ExamAnswerItem {
  questionId: number;
  selectedOptionIndex: number | null;
  selectedBoolean: boolean | null;
  answerText: string | null;
  pointsAwarded: number | null;
  teacherFeedback: string | null;
  autoGraded?: boolean;
}

export interface GradeAuditItem {
  id: number;
  actorUsername: string | null;
  actorRole: 'admin' | 'teacher' | 'system';
  previousScore: number | null;
  newScore: number | null;
  previousStatus: string | null;
  newStatus: string;
  reason: string | null;
  createdAt: string;
}

export interface StudentExamListItem {
  id: number;
  courseId: number;
  courseTitleAr: string;
  courseTitleEn: string;
  titleAr: string;
  titleEn: string;
  instructions: string | null;
  scheduledAt: string | null;
  durationMinutes: number;
  maxScore: number;
  passScore: number;
  status: ExamStatus;
  questionsCount: number;
  attempt: {
    submissionId: number;
    status: SubmissionStatus;
    submittedAt: string;
    resultsPublished: boolean;
    score: number | null;
    maxScore: number | null;
  } | null;
}

export type AnnouncementStatus = 'draft' | 'published';

export interface AnnouncementItem {
  id: number;
  academicGrade: AcademicGrade | null;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  status: AnnouncementStatus;
  createdByUsername: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudentProfileDetails {
  userId: number;
  username: string;
  fullName: string;
  email: string | null;
  mobilePhone: string;
  academicGrade: AcademicGrade;
  approvalStatus: ApprovalStatus;
  lastLoginAt: string | null;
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

export interface StudentOverviewResponse {
  profile: StudentProfileDetails;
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
  latestAnnouncements: AnnouncementItem[];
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

export interface AdminReportResponse {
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

export interface ApiErrorShape {
  error: string;
  status?: string;
  details?: string[];
  attemptsRemaining?: number;
  retryAfterSec?: number;
  nextStep?: SetupStep;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly payload: ApiErrorShape;

  constructor(status: number, payload: ApiErrorShape) {
    super(payload.error || 'api_error');
    this.status = status;
    this.payload = payload;
  }
}

// Held strictly in JS memory (never stored in localStorage/sessionStorage)
let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null | undefined): void {
  inMemoryCsrfToken = token ?? null;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && inMemoryCsrfToken) {
    headers['X-CSRF-Token'] = inMemoryCsrfToken;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: 'network_error' });
  }

  const data = (await response.json().catch(() => ({ error: 'default' }))) as T & ApiErrorShape;
  if (!response.ok) {
    throw new ApiError(response.status, data);
  }

  if (data && typeof data === 'object' && 'csrfToken' in data && typeof data.csrfToken === 'string') {
    setCsrfToken(data.csrfToken);
  }

  return data;
}

export async function uploadMaterialFile(
  lessonId: number,
  file: File,
  meta: {
    titleAr: string;
    titleEn: string;
    materialType: Exclude<MaterialType, 'link'>;
    status: LessonStatus;
  },
): Promise<{ ok: boolean; material: LessonMaterialItem }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    'X-Requested-With': 'XMLHttpRequest',
    'X-File-Name': encodeURIComponent(file.name),
    'X-Material-Title-Ar': encodeURIComponent(meta.titleAr.trim()),
    'X-Material-Title-En': encodeURIComponent(meta.titleEn.trim()),
    'X-Material-Type': encodeURIComponent(meta.materialType),
    'X-Material-Status': encodeURIComponent(meta.status),
  };

  if (inMemoryCsrfToken) {
    headers['X-CSRF-Token'] = inMemoryCsrfToken;
  }

  let response: Response;
  try {
    response = await fetch(`/api/curriculum/lessons/${lessonId}/materials/upload`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: file,
    });
  } catch {
    throw new ApiError(0, { error: 'network_error' });
  }

  const data = (await response.json().catch(() => ({ error: 'upload_failed' }))) as {
    ok: boolean;
    material: LessonMaterialItem;
  } & ApiErrorShape;
  if (!response.ok) {
    throw new ApiError(response.status, data);
  }
  return data;
}

