import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Layers,
  Megaphone,
  RefreshCw,
  UserCircle2,
  Users,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AuthUser,
  type TeacherDashboardResponse,
} from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';
import { AnnouncementsPanel } from './AnnouncementsPanel.tsx';
import { CurriculumPanel } from './CurriculumPanel.tsx';
import { ExamsPanel } from './ExamsPanel.tsx';
import { RegistrationsPanel } from './RegistrationsPanel.tsx';

interface TeacherHomeViewProps {
  lang: Lang;
  user: AuthUser;
  onSessionExpired: () => void;
  onUserUpdated: (fullName: string) => void;
}

export function TeacherHomeView({
  lang,
  user,
  onSessionExpired,
  onUserUpdated,
}: TeacherHomeViewProps) {
  const t = copy[lang];
  const [tab, setTab] = useState<
    'home' | 'curriculum' | 'exams' | 'announcements' | 'approvals' | 'profile'
  >('home');
  const [data, setData] = useState<TeacherDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Profile editor state
  const [fullName, setFullName] = useState(user.fullName);
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<TeacherDashboardResponse>('/api/teacher/dashboard');
      setData(res);
      setFullName(res.teacher.fullName);
      setTitleAr(res.teacher.titleAr ?? '');
      setTitleEn(res.teacher.titleEn ?? '');
      setSpecialty(res.teacher.specialty ?? '');
      setPhone(res.teacher.phone ?? '');
      setBio(res.teacher.bio ?? '');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setError(
        err instanceof ApiError
          ? formatApiError(lang, err.payload.error, err.payload)
          : formatApiError(lang, 'network_error'),
      );
    } finally {
      setLoading(false);
    }
  }, [lang, onSessionExpired]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; teacher?: TeacherDashboardResponse['teacher'] }>(
        '/api/teacher/profile',
        {
          method: 'PATCH',
          body: { fullName, titleAr, titleEn, specialty, phone, bio },
        },
      );
      setProfileNotice(t.tProfileSaved);
      if (res.teacher) {
        onUserUpdated(res.teacher.fullName);
      }
      await loadDashboard();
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

  const teacherTitle = lang === 'ar'
    ? (data?.teacher.titleAr || data?.teacher.specialty || '')
    : (data?.teacher.titleEn || data?.teacher.specialty || '');

  const dateLocale = lang === 'ar' ? 'ar-EG' : 'en-US';
  const pendingCount = data?.counts.pendingApprovals ?? 0;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="hj-card p-6 sm:p-8 bg-gradient-to-br from-[#ffffff] to-[#eef7f1]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#397b59] bg-white border border-[#d7eade] px-3 py-1 rounded-full mb-3">
              <GraduationCap className="w-3.5 h-3.5" />
              <span>{t.teacherEyebrow}</span>
            </span>
            <h1 className="hj-display text-2xl sm:text-3xl font-black text-[#1c3a2c] m-0">
              {t.teacherWelcome} {data?.teacher.fullName ?? user.fullName}
            </h1>
            {teacherTitle && (
              <p className="text-sm font-semibold text-[#24573d] mt-1 mb-0">{teacherTitle}</p>
            )}
            <p className="text-sm text-[#415e4f] mt-2 mb-0 max-w-2xl leading-relaxed">
              {t.teacherSubtitle}
            </p>
            <div className="mt-2 text-xs text-[#4f6f60] flex flex-wrap gap-x-4 gap-y-1" dir="ltr">
              <span>@{data?.teacher.username ?? user.username}</span>
              {(data?.teacher.email ?? user.email) && <span>{data?.teacher.email ?? user.email}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="hj-btn-secondary shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.refreshBtn}</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 pt-4 border-t border-[#dfeee4] flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('home')}
            className={
              tab === 'home'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <Layers className="w-4 h-4" />
            <span>{t.teacherTabHome}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('curriculum')}
            className={
              tab === 'curriculum'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <BookOpen className="w-4 h-4" />
            <span>{t.tabCurriculum}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('exams')}
            className={
              tab === 'exams'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>{t.tabExams}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('announcements')}
            className={
              tab === 'announcements'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <Megaphone className="w-4 h-4" />
            <span>{t.tabAnnouncements}</span>
          </button>

          {data?.allowTeacherApproval && (
            <button
              type="button"
              onClick={() => setTab('approvals')}
              className={
                tab === 'approvals'
                  ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                  : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
              }
            >
              <Users className="w-4 h-4" />
              <span>{t.teacherTabApprovals}</span>
              {pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#ffd95a] text-[#1c3a2c]">
                  {pendingCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setProfileNotice(null);
              setProfileError(null);
              setTab('profile');
            }}
            className={
              tab === 'profile'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <UserCircle2 className="w-4 h-4" />
            <span>{t.teacherTabProfile}</span>
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {tab === 'curriculum' ? (
        <CurriculumPanel
          lang={lang}
          allowedGrades={data?.assignedGrades ?? []}
          onSessionExpired={onSessionExpired}
          onDataChange={() => void loadDashboard()}
        />
      ) : tab === 'exams' ? (
        <ExamsPanel
          lang={lang}
          allowedGrades={data?.assignedGrades ?? []}
          onSessionExpired={onSessionExpired}
          onDataChange={() => void loadDashboard()}
        />
      ) : tab === 'announcements' ? (
        <AnnouncementsPanel
          lang={lang}
          allowedGrades={data?.assignedGrades ?? []}
          onSessionExpired={onSessionExpired}
          onDataChange={() => void loadDashboard()}
        />
      ) : tab === 'approvals' && data?.allowTeacherApproval ? (
        <RegistrationsPanel
          lang={lang}
          isAdmin={false}
          allowedGrades={data.assignedGrades}
          onSessionExpired={onSessionExpired}
          onCountChange={() => void loadDashboard()}
        />
      ) : tab === 'profile' ? (
        <section className="hj-card p-6 sm:p-8">
          <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.tProfileTitle}</h2>
          <p className="text-xs text-[#4f6f60] mt-1 mb-6">{t.tProfileSubtitle}</p>

          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4 max-w-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                  dir="ltr"
                  maxLength={24}
                  className="hj-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01012345678"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.teacherTitleArLabel}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  className="hj-input"
                  value={titleAr}
                  onChange={(e) => setTitleAr(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.teacherTitleEnLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={100}
                  className="hj-input"
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                {t.teacherSpecialtyLabel}
              </label>
              <input
                type="text"
                maxLength={120}
                className="hj-input"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                {t.teacherBioLabel}
              </label>
              <textarea
                rows={3}
                maxLength={600}
                className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c] focus:outline-none focus:border-[#397b59]"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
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
      ) : (
        <>
          {/* Assigned Grades Card */}
          <section className="hj-card p-5">
            <div className="flex items-center gap-2 mb-3">
              <GraduationCap className="w-4 h-4 text-[#397b59]" />
              <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                {t.tAssignedGradesTitle}
              </h2>
            </div>
            {!data || data.assignedGrades.length === 0 ? (
              <p className="text-sm text-[#4f6f60] m-0">{t.tAssignedGradesEmpty}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.assignedGrades.map((grade) => (
                  <span
                    key={grade}
                    className="px-3 py-1.5 rounded-full bg-[#eef7f1] border border-[#c9ded3] text-xs font-bold text-[#24573d]"
                  >
                    {gradeLabels[lang][grade] ?? grade}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Live Scoped KPI Cards */}
          {data && (
            <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: t.tStatPrograms, value: data.counts.programs, icon: Layers },
                { label: t.tStatCourses, value: data.counts.courses, icon: BookOpen },
                { label: t.tStatLessons, value: data.counts.lessons, icon: FileText },
                { label: t.tStatStudents, value: data.counts.students, icon: Users },
                { label: t.tStatPending, value: data.counts.pendingApprovals, icon: ClipboardCheck },
                { label: t.tStatExams, value: data.counts.upcomingExams, icon: CalendarClock },
                { label: t.tStatGrading, value: data.counts.pendingGrading, icon: CheckCircle2 },
                { label: t.tStatGrades, value: data.counts.assignedGrades, icon: GraduationCap },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-[#d7eade] bg-[#eef6ff] p-5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#415e4f]">
                      <span>{stat.label}</span>
                      <Icon className="w-4 h-4 text-[#397b59] shrink-0" />
                    </div>
                    <div className="hj-display text-3xl font-black text-[#24573d] mt-1.5">
                      {stat.value}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* Programs & Pending Registrations Grid */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Programs */}
            <div className="hj-card overflow-hidden">
              <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#397b59]" />
                <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                  {t.tProgramsTitle}
                </h2>
              </div>
              <div className="p-6">
                {!data || data.programs.length === 0 ? (
                  <p className="text-sm text-[#4f6f60] m-0">{t.tProgramsEmpty}</p>
                ) : (
                  <ul className="space-y-3 m-0 p-0 list-none">
                    {data.programs.map((program) => (
                      <li
                        key={program.id}
                        className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#1c3a2c] truncate">
                            {lang === 'ar' ? program.titleAr : program.titleEn}
                          </div>
                          <div className="text-xs text-[#4f6f60] mt-0.5">
                            {gradeLabels[lang][program.academicGrade] ?? program.academicGrade}
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-[#24573d] shrink-0">
                          {program.coursesCount} {t.tCoursesWord} · {program.lessonsCount}{' '}
                          {t.tLessonsWord}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Pending Student Registrations */}
            <div className="hj-card overflow-hidden">
              <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#397b59]" />
                  <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                    {t.tPendingPreviewTitle}
                  </h2>
                </div>
                {data?.allowTeacherApproval && (
                  <button
                    type="button"
                    onClick={() => setTab('approvals')}
                    className="text-xs font-bold text-[#397b59] hover:text-[#24573d] bg-transparent border-0 cursor-pointer"
                  >
                    {t.tViewAllApprovals}
                  </button>
                )}
              </div>
              <div className="p-6">
                {!data?.allowTeacherApproval ? (
                  <p className="text-sm text-[#4f6f60] m-0">{t.tPendingDisabledNote}</p>
                ) : data.pendingRegistrations.length === 0 ? (
                  <p className="text-sm text-[#4f6f60] m-0">{t.tPendingEmpty}</p>
                ) : (
                  <ul className="space-y-3 m-0 p-0 list-none">
                    {data.pendingRegistrations.map((reg) => (
                      <li
                        key={reg.userId}
                        className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#1c3a2c] truncate">
                            {reg.fullName}
                          </div>
                          <div className="text-xs text-[#4f6f60] mt-0.5 truncate" dir="ltr">
                            {reg.email ?? reg.username}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#7a2e0e] bg-[#fffbeb] border border-[#f5d27b] px-2.5 py-1 rounded-full shrink-0">
                          {gradeLabels[lang][reg.academicGrade] ?? reg.academicGrade}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* Upcoming Exams & Recent Submissions Grid */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Upcoming Exams */}
            <div className="hj-card overflow-hidden">
              <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#397b59]" />
                <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                  {t.tExamsTitle}
                </h2>
              </div>
              <div className="p-6">
                {!data || data.upcomingExams.length === 0 ? (
                  <p className="text-sm text-[#4f6f60] m-0">{t.tExamsEmpty}</p>
                ) : (
                  <ul className="space-y-3 m-0 p-0 list-none">
                    {data.upcomingExams.map((exam) => (
                      <li
                        key={exam.id}
                        className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#1c3a2c] truncate">
                            {lang === 'ar' ? exam.titleAr : exam.titleEn}
                          </div>
                          <div className="text-xs text-[#4f6f60] mt-0.5 truncate">
                            {lang === 'ar' ? exam.courseTitleAr : exam.courseTitleEn} ·{' '}
                            {gradeLabels[lang][exam.academicGrade] ?? exam.academicGrade}
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="text-xs font-bold text-[#24573d]" dir="ltr">
                            {new Date(exam.scheduledAt).toLocaleDateString(dateLocale)}
                          </div>
                          <div className="text-xs text-[#4f6f60]">
                            {exam.durationMinutes} {t.tMinutesWord}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Recent Submissions */}
            <div className="hj-card overflow-hidden">
              <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#397b59]" />
                <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                  {t.tSubmissionsTitle}
                </h2>
              </div>
              <div className="p-6">
                {!data || data.recentSubmissions.length === 0 ? (
                  <p className="text-sm text-[#4f6f60] m-0">{t.tSubmissionsEmpty}</p>
                ) : (
                  <ul className="space-y-3 m-0 p-0 list-none">
                    {data.recentSubmissions.map((sub) => (
                      <li
                        key={sub.id}
                        className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#1c3a2c] truncate">
                            {sub.studentName}
                          </div>
                          <div className="text-xs text-[#4f6f60] mt-0.5 truncate">
                            {lang === 'ar' ? sub.examTitleAr : sub.examTitleEn}
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          {sub.status === 'graded' && sub.score !== null ? (
                            <span className="text-xs font-bold text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] px-2.5 py-1 rounded-full" dir="ltr">
                              {sub.score} / {sub.maxScore}
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-[#7a2e0e] bg-[#fffbeb] border border-[#f5d27b] px-2.5 py-1 rounded-full">
                              {t.tStatusSubmitted}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* Performance Summary & Recent Activity */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Performance Summary */}
            <div className="hj-card overflow-hidden lg:col-span-2">
              <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center gap-2">
                <Award className="w-4 h-4 text-[#397b59]" />
                <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                  {t.tPerfTitle}
                </h2>
              </div>
              <div className="p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] p-4">
                    <div className="text-xs font-semibold text-[#4f6f60]">{t.tPerfAvgScore}</div>
                    <div className="hj-display text-2xl font-black text-[#24573d] mt-1" dir="ltr">
                      {data?.performance.averageScorePercent !== null &&
                      data?.performance.averageScorePercent !== undefined
                        ? `${data.performance.averageScorePercent}%`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] p-4">
                    <div className="text-xs font-semibold text-[#4f6f60]">{t.tPerfPassRate}</div>
                    <div className="hj-display text-2xl font-black text-[#24573d] mt-1" dir="ltr">
                      {data?.performance.passRatePercent !== null &&
                      data?.performance.passRatePercent !== undefined
                        ? `${data.performance.passRatePercent}%`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] p-4">
                    <div className="text-xs font-semibold text-[#4f6f60]">{t.tPerfGradedCount}</div>
                    <div className="hj-display text-2xl font-black text-[#24573d] mt-1" dir="ltr">
                      {data?.performance.gradedCount ?? 0}
                    </div>
                  </div>
                </div>

                {!data || data.performance.gradeBreakdown.length === 0 ? (
                  <p className="text-xs text-[#4f6f60] m-0">{t.tPerfNoData}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="bg-[#f5fbf7] text-[#415e4f] text-xs">
                          <th className="text-start font-bold px-3 py-2 border-b border-[#dfeee4]">
                            {t.tPerfColGrade}
                          </th>
                          <th className="text-start font-bold px-3 py-2 border-b border-[#dfeee4]">
                            {t.tPerfColStudents}
                          </th>
                          <th className="text-start font-bold px-3 py-2 border-b border-[#dfeee4]">
                            {t.tPerfColPending}
                          </th>
                          <th className="text-start font-bold px-3 py-2 border-b border-[#dfeee4]">
                            {t.tPerfColAvg}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.performance.gradeBreakdown.map((row) => (
                          <tr key={row.academicGrade}>
                            <td className="px-3 py-2.5 border-b border-[#eef5f0] text-xs font-semibold text-[#1c3a2c]">
                              {gradeLabels[lang][row.academicGrade] ?? row.academicGrade}
                            </td>
                            <td className="px-3 py-2.5 border-b border-[#eef5f0] text-xs text-[#3a5648]" dir="ltr">
                              {row.studentsCount}
                            </td>
                            <td className="px-3 py-2.5 border-b border-[#eef5f0] text-xs text-[#3a5648]" dir="ltr">
                              {row.pendingApprovalsCount}
                            </td>
                            <td className="px-3 py-2.5 border-b border-[#eef5f0] text-xs font-semibold text-[#24573d]" dir="ltr">
                              {row.averageScorePercent !== null ? `${row.averageScorePercent}%` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {data && data.performance.gradedCount === 0 && (
                  <p className="text-xs text-[#4f6f60] m-0">{t.tPerfNoData}</p>
                )}
              </div>
            </div>

            {/* Recent Activity */}
            <div className="hj-card overflow-hidden">
              <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#397b59]" />
                <h2 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                  {t.tActivitiesTitle}
                </h2>
              </div>
              <div className="p-6">
                {!data || data.recentActivities.length === 0 ? (
                  <p className="text-sm text-[#4f6f60] m-0">{t.tActivitiesEmpty}</p>
                ) : (
                  <ul className="space-y-3 m-0 p-0 list-none">
                    {data.recentActivities.map((act) => (
                      <li key={act.id} className="text-xs border-b border-[#eef5f0] pb-2.5 last:border-b-0 last:pb-0">
                        <div className="font-mono text-[#1c3a2c] font-semibold" dir="ltr">
                          {act.action}
                        </div>
                        <div className="text-[#4f6f60] mt-0.5" dir="ltr">
                          {new Date(act.createdAt).toLocaleString(dateLocale)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </>
      )}

      {/* Honest Phase 4 Scope Notice */}
      <section className="rounded-2xl border border-[#d7eade] bg-white p-5">
        <h3 className="text-sm font-bold text-[#24573d] m-0 mb-1">{t.phaseNoticeTitle}</h3>
        <p className="text-xs text-[#415e4f] m-0 leading-relaxed">{t.phaseNoticeDesc}</p>
      </section>
    </div>
  );
}
