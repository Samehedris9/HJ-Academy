import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Home,
  Megaphone,
  Presentation,
  RefreshCw,
  UserCircle2,
  Video,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AnnouncementItem,
  type AuthUser,
  type StudentGradeHistoryItem,
  type StudentOverviewResponse,
  type StudentProgramItem,
} from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';
import { StudentExamsView } from './StudentExamsView.tsx';

interface StudentPortalViewProps {
  lang: Lang;
  user: AuthUser;
  onSessionExpired: () => void;
  onUserUpdated: (fullName: string) => void;
}

type StudentTab = 'home' | 'courses' | 'exams' | 'grades' | 'announcements' | 'profile';

export function StudentPortalView({
  lang,
  user,
  onSessionExpired,
  onUserUpdated,
}: StudentPortalViewProps) {
  const t = copy[lang];
  const [tab, setTab] = useState<StudentTab>('home');
  const [overview, setOverview] = useState<StudentOverviewResponse | null>(null);
  const [programs, setPrograms] = useState<StudentProgramItem[]>([]);
  const [grades, setGrades] = useState<StudentGradeHistoryItem[]>([]);
  const [avgGrade, setAvgGrade] = useState<number | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingLessonId, setTogglingLessonId] = useState<number | null>(null);

  // Profile form state
  const [fullName, setFullName] = useState(user.fullName);
  const [mobilePhone, setMobilePhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setError(
        err instanceof ApiError
          ? formatApiError(lang, err.payload.error, err.payload)
          : formatApiError(lang, 'network_error'),
      );
    },
    [lang, onSessionExpired],
  );

  const loadOverview = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<StudentOverviewResponse>('/api/student/overview');
      setOverview(res);
      setFullName(res.profile.fullName);
      setMobilePhone(res.profile.mobilePhone);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError]);

  const loadPrograms = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ items: StudentProgramItem[] }>('/api/student/programs');
      setPrograms(res.items);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError]);

  const loadGrades = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        averageScorePercent: number | null;
        items: StudentGradeHistoryItem[];
      }>('/api/student/grades');
      setGrades(res.items);
      setAvgGrade(res.averageScorePercent);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError]);

  const loadAnnouncements = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ items: AnnouncementItem[] }>('/api/student/announcements');
      setAnnouncements(res.items);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab === 'courses') void loadPrograms();
    if (tab === 'grades') void loadGrades();
    if (tab === 'announcements') void loadAnnouncements();
  }, [tab, loadPrograms, loadGrades, loadAnnouncements]);

  const toggleLessonComplete = async (lessonId: number, currentCompleted: boolean) => {
    setTogglingLessonId(lessonId);
    setError(null);
    try {
      await apiRequest(`/api/student/lessons/${lessonId}/progress`, {
        method: 'POST',
        body: { completed: !currentCompleted },
      });
      await Promise.all([loadPrograms(), loadOverview()]);
    } catch (err) {
      handleError(err);
    } finally {
      setTogglingLessonId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice(null);
    setProfileError(null);
    try {
      const res = await apiRequest<{ ok: boolean; profile?: StudentOverviewResponse['profile'] }>(
        '/api/student/profile',
        {
          method: 'PATCH',
          body: { fullName, mobilePhone },
        },
      );
      setProfileNotice(t.sProfileSaved);
      if (res.profile) {
        onUserUpdated(res.profile.fullName);
      }
      await loadOverview();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setProfileError(
        err instanceof ApiError
          ? formatApiError(lang, err.payload.error, err.payload)
          : formatApiError(lang, 'network_error'),
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const refreshCurrent = () => {
    if (tab === 'home' || tab === 'profile') void loadOverview();
    if (tab === 'courses') void loadPrograms();
    if (tab === 'grades') void loadGrades();
    if (tab === 'announcements') void loadAnnouncements();
  };

  const dateLocale = lang === 'ar' ? 'ar-EG' : 'en-US';
  const gradeCode = overview?.profile.academicGrade;

  const materialIcon = (type: string) => {
    if (type === 'video') return Video;
    if (type === 'presentation') return Presentation;
    if (type === 'link') return ExternalLink;
    return FileText;
  };

  return (
    <div className="space-y-6">
      {/* Welcome Banner + Tabs */}
      <section className="hj-card p-6 sm:p-8 bg-gradient-to-br from-[#ffffff] to-[#eef7f1]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#397b59] bg-white border border-[#d7eade] px-3 py-1 rounded-full mb-3">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {t.studentHomeEyebrow}
                {gradeCode ? ` · ${gradeLabels[lang][gradeCode] ?? gradeCode}` : ''}
              </span>
            </span>
            <h1 className="hj-display text-2xl sm:text-3xl font-black text-[#1c3a2c] m-0">
              {t.studentHomeTitle} {overview?.profile.fullName ?? user.fullName}
            </h1>
            <p className="text-sm text-[#415e4f] mt-2 mb-0 max-w-2xl leading-relaxed">
              {t.studentHomeDesc}
            </p>
          </div>
          {tab !== 'exams' && (
            <button
              type="button"
              onClick={refreshCurrent}
              disabled={loading}
              className="hj-btn-secondary shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{t.refreshBtn}</span>
            </button>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 pt-4 border-t border-[#dfeee4] flex flex-wrap gap-2">
          {[
            { id: 'home' as const, label: t.sTabHome, icon: Home },
            { id: 'courses' as const, label: t.sTabCourses, icon: BookOpen },
            { id: 'exams' as const, label: t.sTabExams, icon: ClipboardCheck },
            { id: 'grades' as const, label: t.sTabGrades, icon: Award },
            { id: 'announcements' as const, label: t.sTabAnnouncements, icon: Megaphone },
            { id: 'profile' as const, label: t.sTabProfile, icon: UserCircle2 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setProfileNotice(null);
                  setProfileError(null);
                  setTab(item.id);
                }}
                className={
                  tab === item.id
                    ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                    : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
                }
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {error && tab !== 'exams' && (
        <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {/* ==================== HOME TAB ==================== */}
      {tab === 'home' && overview && (
        <div className="space-y-6">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[#d7eade] bg-[#eef6ff] p-5">
              <div className="text-xs font-semibold text-[#415e4f]">{t.sKpiCourses}</div>
              <div className="hj-display text-3xl font-black text-[#24573d] mt-1">
                {overview.progress.coursesCount}
              </div>
            </div>
            <div className="rounded-2xl border border-[#d7eade] bg-[#eef6ff] p-5">
              <div className="text-xs font-semibold text-[#415e4f]">{t.sKpiProgress}</div>
              <div className="hj-display text-3xl font-black text-[#24573d] mt-1" dir="ltr">
                {overview.progress.progressPercent}%
              </div>
              <div className="text-xs text-[#4f6f60] mt-1">
                {overview.progress.completedLessons} / {overview.progress.totalLessons} {t.sLessonsProgressWord}
              </div>
            </div>
            <div className="rounded-2xl border border-[#d7eade] bg-[#eef6ff] p-5">
              <div className="text-xs font-semibold text-[#415e4f]">{t.sKpiAvgGrade}</div>
              <div className="hj-display text-3xl font-black text-[#24573d] mt-1" dir="ltr">
                {overview.progress.averageScorePercent !== null
                  ? `${overview.progress.averageScorePercent}%`
                  : '—'}
              </div>
            </div>
            <div className="rounded-2xl border border-[#d7eade] bg-[#eef6ff] p-5">
              <div className="text-xs font-semibold text-[#415e4f]">{t.sKpiUpcomingExams}</div>
              <div className="hj-display text-3xl font-black text-[#24573d] mt-1">
                {overview.progress.upcomingExamsCount}
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Upcoming Exams */}
            <div className="hj-card overflow-hidden">
              <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center justify-between gap-2">
                <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                  {t.sUpcomingExamsTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('exams')}
                  className="text-xs font-bold text-[#397b59] bg-transparent border-0 cursor-pointer hover:text-[#24573d]"
                >
                  {t.sTabExams}
                </button>
              </div>
              <div className="p-6">
                {overview.upcomingExams.length === 0 ? (
                  <p className="text-sm text-[#4f6f60] m-0">{t.sNoUpcomingExams}</p>
                ) : (
                  <ul className="space-y-2.5 m-0 p-0 list-none">
                    {overview.upcomingExams.map((ex) => (
                      <li
                        key={ex.id}
                        className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#1c3a2c] truncate">
                            {lang === 'ar' ? ex.titleAr : ex.titleEn}
                          </div>
                          <div className="text-xs text-[#4f6f60] mt-0.5 truncate">
                            {lang === 'ar' ? ex.courseTitleAr : ex.courseTitleEn} · {ex.durationMinutes} {t.tMinutesWord}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab('exams')}
                          className="text-xs font-semibold px-3 py-1.5 rounded-full bg-[#397b59] text-white border-0 cursor-pointer shrink-0"
                        >
                          {ex.attemptStatus === 'in_progress' ? t.sResumeExam : t.sStartExam}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Recent Grades */}
            <div className="hj-card overflow-hidden">
              <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center justify-between gap-2">
                <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                  {t.sRecentGradesTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('grades')}
                  className="text-xs font-bold text-[#397b59] bg-transparent border-0 cursor-pointer hover:text-[#24573d]"
                >
                  {t.sTabGrades}
                </button>
              </div>
              <div className="p-6">
                {overview.recentGrades.length === 0 ? (
                  <p className="text-sm text-[#4f6f60] m-0">{t.sNoGrades}</p>
                ) : (
                  <ul className="space-y-2.5 m-0 p-0 list-none">
                    {overview.recentGrades.map((g) => (
                      <li
                        key={g.submissionId}
                        className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#1c3a2c] truncate">
                            {lang === 'ar' ? g.examTitleAr : g.examTitleEn}
                          </div>
                          <div className="text-xs text-[#4f6f60] mt-0.5 truncate">
                            {lang === 'ar' ? g.courseTitleAr : g.courseTitleEn}
                          </div>
                        </div>
                        <span
                          className="text-xs font-bold px-3 py-1 rounded-full bg-[#eef7f1] text-[#24573d] border border-[#c9ded3] shrink-0"
                          dir="ltr"
                        >
                          {g.score} / {g.maxScore}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* Latest Announcements */}
          <section className="hj-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center justify-between gap-2">
              <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                {t.sLatestAnnouncementsTitle}
              </h2>
              <button
                type="button"
                onClick={() => setTab('announcements')}
                className="text-xs font-bold text-[#397b59] bg-transparent border-0 cursor-pointer hover:text-[#24573d]"
              >
                {t.sTabAnnouncements}
              </button>
            </div>
            <div className="p-6">
              {overview.latestAnnouncements.length === 0 ? (
                <p className="text-sm text-[#4f6f60] m-0">{t.sNoAnnouncements}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {overview.latestAnnouncements.map((ann) => (
                    <article
                      key={ann.id}
                      className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] p-4 space-y-1.5"
                    >
                      <h3 className="text-sm font-bold text-[#1c3a2c] m-0">
                        {lang === 'ar' ? ann.titleAr : ann.titleEn}
                      </h3>
                      <p className="text-xs text-[#415e4f] m-0 leading-relaxed">
                        {lang === 'ar' ? ann.bodyAr : ann.bodyEn}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ==================== COURSES & LESSONS TAB ==================== */}
      {tab === 'courses' && (
        <div className="space-y-6">
          {programs.length === 0 ? (
            <div className="hj-card p-8 text-center text-sm text-[#4f6f60]">
              {loading ? t.loading : t.sNoPrograms}
            </div>
          ) : (
            programs.map((prog) => (
              <section key={prog.id} className="hj-card overflow-hidden">
                <div className="px-6 py-5 border-b border-[#dfeee4] bg-[#f5fbf7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                      {lang === 'ar' ? prog.titleAr : prog.titleEn}
                    </h2>
                    {prog.description && (
                      <p className="text-xs text-[#4f6f60] mt-1 mb-0">{prog.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="w-28 h-2.5 rounded-full bg-[#dfeee4] overflow-hidden">
                      <div className="h-full bg-[#397b59]" style={{ width: `${prog.progressPercent}%` }} />
                    </div>
                    <span className="text-xs font-black text-[#24573d]" dir="ltr">
                      {prog.progressPercent}%
                    </span>
                  </div>
                </div>

                <div className="p-6 space-y-5">
                  {prog.courses.map((course) => (
                    <div key={course.id} className="rounded-2xl border border-[#dfeee4] p-4 sm:p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-[#1c3a2c] m-0">
                            {lang === 'ar' ? course.titleAr : course.titleEn}
                          </h3>
                          {course.description && (
                            <p className="text-xs text-[#4f6f60] mt-0.5 mb-0">{course.description}</p>
                          )}
                        </div>
                        <span className="text-xs font-bold text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] px-3 py-1 rounded-full shrink-0">
                          {course.completedLessons} / {course.totalLessons} {t.sLessonsProgressWord}
                        </span>
                      </div>

                      <div className="space-y-3">
                        {course.lessons.map((lesson) => (
                          <article
                            key={lesson.id}
                            className={`rounded-xl border p-4 space-y-3 ${
                              lesson.completed
                                ? 'border-[#9cc8af] bg-[#f4fbf6]'
                                : 'border-[#e4efe8] bg-white'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-1">
                                <div className="text-sm font-bold text-[#1c3a2c]">
                                  {lesson.lessonOrder}. {lang === 'ar' ? lesson.titleAr : lesson.titleEn}
                                </div>
                                {lesson.summary && (
                                  <p className="text-xs text-[#415e4f] m-0">{lesson.summary}</p>
                                )}
                                <div className="inline-flex items-center gap-1 text-xs text-[#4f6f60]">
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>
                                    {lesson.durationMinutes} {t.tMinutesWord}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={togglingLessonId === lesson.id}
                                onClick={() => void toggleLessonComplete(lesson.id, lesson.completed)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer shrink-0 border ${
                                  lesson.completed
                                    ? 'bg-[#397b59] text-white border-[#397b59]'
                                    : 'bg-white text-[#24573d] border-[#c9ded3] hover:bg-[#eef7f1]'
                                }`}
                              >
                                {lesson.completed ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5" />
                                )}
                                <span>{lesson.completed ? t.sCompleted : t.sMarkComplete}</span>
                              </button>
                            </div>

                            {lesson.materials.length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#e8f2ec]">
                                {lesson.materials.map((mat) => {
                                  const Icon = materialIcon(mat.materialType);
                                  if (mat.sourceKind === 'external_url' && mat.externalUrl) {
                                    return (
                                      <a
                                        key={mat.id}
                                        href={mat.externalUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#eef6ff] border border-[#c9ded3] text-[#24573d] text-xs font-semibold no-underline hover:bg-[#dfeeff]"
                                      >
                                        <Icon className="w-3.5 h-3.5" />
                                        <span>{lang === 'ar' ? mat.titleAr : mat.titleEn}</span>
                                      </a>
                                    );
                                  }
                                  return (
                                    <a
                                      key={mat.id}
                                      href={mat.downloadUrl ?? '#'}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#c9ded3] text-[#24573d] text-xs font-semibold no-underline hover:bg-[#eef7f1]"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>{lang === 'ar' ? mat.titleAr : mat.titleEn}</span>
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                          </article>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* ==================== EXAMS TAB ==================== */}
      {tab === 'exams' && (
        <StudentExamsView
          lang={lang}
          user={user}
          embedded
          onSessionExpired={onSessionExpired}
        />
      )}

      {/* ==================== GRADES TAB ==================== */}
      {tab === 'grades' && (
        <section className="hj-card overflow-hidden">
          <div className="px-6 py-5 border-b border-[#dfeee4] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.sGradesTitle}</h2>
            {avgGrade !== null && (
              <span className="text-xs font-bold text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] px-3 py-1 rounded-full" dir="ltr">
                {t.sKpiAvgGrade}: {avgGrade}%
              </span>
            )}
          </div>
          <div className="p-6">
            {grades.length === 0 ? (
              <p className="text-sm text-[#4f6f60] m-0">{loading ? t.loading : t.sNoGrades}</p>
            ) : (
              <div className="space-y-3">
                {grades.map((g) => (
                  <article
                    key={g.submissionId}
                    className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] p-4 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#1c3a2c]">
                          {lang === 'ar' ? g.examTitleAr : g.examTitleEn}
                        </div>
                        <div className="text-xs text-[#4f6f60]">
                          {lang === 'ar' ? g.courseTitleAr : g.courseTitleEn} ·{' '}
                          <span dir="ltr">{new Date(g.resultsPublishedAt).toLocaleDateString(dateLocale)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                            g.passed
                              ? 'bg-[#eef7f1] text-[#24573d] border-[#c9ded3]'
                              : 'bg-[#fef3f2] text-[#b42318] border-[#f2c8c4]'
                          }`}
                        >
                          {g.passed ? t.sPassed : t.sNeedsReview}
                        </span>
                        <span className="text-sm font-black text-[#1c3a2c]" dir="ltr">
                          {g.score} / {g.maxScore} ({g.percent}%)
                        </span>
                      </div>
                    </div>
                    {g.teacherFeedback && (
                      <div className="text-xs text-[#24573d] bg-white border border-[#dfeee4] rounded-lg p-2.5">
                        <strong>{t.subFeedbackLabel}: </strong>
                        {g.teacherFeedback}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ==================== ANNOUNCEMENTS TAB ==================== */}
      {tab === 'announcements' && (
        <div className="space-y-4">
          {announcements.length === 0 ? (
            <div className="hj-card p-8 text-center text-sm text-[#4f6f60]">
              {loading ? t.loading : t.sNoAnnouncements}
            </div>
          ) : (
            announcements.map((ann) => (
              <article key={ann.id} className="hj-card p-6 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#eef6ff] text-[#24573d] border border-[#d7eade]">
                    {ann.academicGrade ? (gradeLabels[lang][ann.academicGrade] ?? ann.academicGrade) : t.annGlobalLabel}
                  </span>
                  <span className="text-xs text-[#4f6f60]" dir="ltr">
                    {new Date(ann.createdAt).toLocaleDateString(dateLocale)}
                  </span>
                </div>
                <h3 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                  {lang === 'ar' ? ann.titleAr : ann.titleEn}
                </h3>
                <p className="text-sm text-[#415e4f] m-0 leading-relaxed whitespace-pre-line">
                  {lang === 'ar' ? ann.bodyAr : ann.bodyEn}
                </p>
              </article>
            ))
          )}
        </div>
      )}

      {/* ==================== PROFILE TAB ==================== */}
      {tab === 'profile' && (
        <section className="hj-card p-6 sm:p-8">
          <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.sProfileTitle}</h2>
          <p className="text-xs text-[#4f6f60] mt-1 mb-6">{t.sProfileSubtitle}</p>

          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4 max-w-xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.sReadOnlyEmail}
                </label>
                <input
                  type="text"
                  disabled
                  dir="ltr"
                  className="hj-input opacity-70"
                  value={overview?.profile.email ?? user.email ?? '—'}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.sReadOnlyGrade}
                </label>
                <input
                  type="text"
                  disabled
                  className="hj-input opacity-70"
                  value={gradeCode ? (gradeLabels[lang][gradeCode] ?? gradeCode) : '—'}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                {t.fullNameLabel}
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={100}
                className="hj-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                {t.teacherPhoneLabel}
              </label>
              <input
                type="text"
                required
                dir="ltr"
                minLength={7}
                maxLength={24}
                className="hj-input"
                value={mobilePhone}
                onChange={(e) => setMobilePhone(e.target.value)}
              />
            </div>

            {profileNotice && (
              <div className="flex items-center gap-2 text-sm text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-xl px-4 py-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#397b59]" />
                <span>{profileNotice}</span>
              </div>
            )}
            {profileError && (
              <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-xl px-4 py-2.5">
                {profileError}
              </div>
            )}

            <button type="submit" disabled={savingProfile} className="hj-btn-primary">
              {savingProfile ? t.tSavingProfile : t.tSaveProfileBtn}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
