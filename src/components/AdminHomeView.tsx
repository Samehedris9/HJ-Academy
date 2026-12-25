import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Database,
  GraduationCap,
  Lock,
  Mail,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AdminOverviewResponse,
  type AuthUser,
} from '../lib/api.ts';
import { copy, formatApiError, type Lang } from '../lib/i18n.ts';
import { AnnouncementsPanel } from './AnnouncementsPanel.tsx';
import { CurriculumPanel } from './CurriculumPanel.tsx';
import { ExamsPanel } from './ExamsPanel.tsx';
import { RegistrationsPanel } from './RegistrationsPanel.tsx';
import { ReportsPanel } from './ReportsPanel.tsx';
import { TeachersPanel } from './TeachersPanel.tsx';

interface AdminHomeViewProps {
  lang: Lang;
  user: AuthUser;
  onSessionExpired: () => void;
}

export function AdminHomeView({ lang, user, onSessionExpired }: AdminHomeViewProps) {
  const t = copy[lang];
  const [tab, setTab] = useState<
    'overview' | 'curriculum' | 'exams' | 'announcements' | 'reports' | 'registrations' | 'teachers'
  >('overview');
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<AdminOverviewResponse>('/api/admin/overview');
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      if (err instanceof ApiError) {
        setError(formatApiError(lang, err.payload.error, err.payload));
      } else {
        setError(formatApiError(lang, 'network_error'));
      }
    } finally {
      setLoading(false);
    }
  }, [lang, onSessionExpired]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const smtpLabel =
    data?.smtp.mode === 'smtp'
      ? t.smtpReady
      : data?.smtp.mode === 'mock'
        ? t.smtpMock
        : t.smtpUnset;

  const pendingCount = data?.database.counts.pendingApprovals ?? 0;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="hj-card p-6 sm:p-8 bg-gradient-to-br from-[#ffffff] to-[#eef7f1]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#397b59] bg-white border border-[#d7eade] px-3 py-1 rounded-full mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t.adminEyebrow}</span>
            </span>
            <h1 className="hj-display text-2xl sm:text-3xl font-black text-[#1c3a2c] m-0">
              {t.adminWelcome} {user.fullName}
            </h1>
            <p className="text-sm text-[#415e4f] mt-2 mb-0 max-w-2xl leading-relaxed">
              {t.adminSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="hj-btn-secondary shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.refreshBtn}</span>
          </button>
        </div>

        {/* Section Tabs */}
        <div className="mt-6 pt-4 border-t border-[#dfeee4] flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={
              tab === 'overview'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t.tabOverview}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('registrations')}
            className={
              tab === 'registrations'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <Users className="w-4 h-4" />
            <span>{t.tabRegistrations}</span>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#ffd95a] text-[#1c3a2c]">
                {pendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('teachers')}
            className={
              tab === 'teachers'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <GraduationCap className="w-4 h-4" />
            <span>{t.tabTeachers}</span>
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
          <button
            type="button"
            onClick={() => setTab('reports')}
            className={
              tab === 'reports'
                ? 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#397b59] text-white text-sm font-semibold border-0 cursor-pointer'
                : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-sm font-semibold cursor-pointer hover:bg-[#eef7f1]'
            }
          >
            <BarChart3 className="w-4 h-4" />
            <span>{t.tabReports}</span>
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {tab === 'registrations' ? (
        <RegistrationsPanel
          lang={lang}
          isAdmin={user.role === 'admin'}
          onSessionExpired={onSessionExpired}
          onCountChange={() => void loadOverview()}
        />
      ) : tab === 'teachers' ? (
        <TeachersPanel
          lang={lang}
          onSessionExpired={onSessionExpired}
          onCountChange={() => void loadOverview()}
        />
      ) : tab === 'curriculum' ? (
        <CurriculumPanel
          lang={lang}
          allowedGrades={null}
          onSessionExpired={onSessionExpired}
          onDataChange={() => void loadOverview()}
        />
      ) : tab === 'exams' ? (
        <ExamsPanel
          lang={lang}
          allowedGrades={null}
          onSessionExpired={onSessionExpired}
          onDataChange={() => void loadOverview()}
        />
      ) : tab === 'announcements' ? (
        <AnnouncementsPanel
          lang={lang}
          allowedGrades={null}
          onSessionExpired={onSessionExpired}
          onDataChange={() => void loadOverview()}
        />
      ) : tab === 'reports' ? (
        <ReportsPanel lang={lang} onSessionExpired={onSessionExpired} />
      ) : (
        <>
          {/* Security Checklist Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="hj-card p-5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#4f6f60] mb-2">
                <Mail className="w-4 h-4 text-[#397b59]" />
                <span>{t.statusEmail}</span>
              </div>
              <div className="text-sm font-bold text-[#1c3a2c] truncate" dir="ltr">
                {user.email ?? '—'}
              </div>
              <div className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#24573d]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#397b59]" />
                <span>{t.statusVerified}</span>
              </div>
            </div>

            <div className="hj-card p-5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#4f6f60] mb-2">
                <Lock className="w-4 h-4 text-[#397b59]" />
                <span>{t.statusPassword}</span>
              </div>
              <div className="text-sm font-bold text-[#1c3a2c]">{t.statusUpdated}</div>
              <div className="mt-1.5 text-xs text-[#4f6f60]">scrypt + session rotation</div>
            </div>

            <div className="hj-card p-5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#4f6f60] mb-2">
                <Database className="w-4 h-4 text-[#397b59]" />
                <span>{t.statusDb}</span>
              </div>
              <div className="text-sm font-bold text-[#1c3a2c]">{t.dbEngine}</div>
              <div className="mt-1.5 text-xs text-[#4f6f60]">
                {data?.database.foreignKeysEnabled ? t.dbFkOn : '—'}
              </div>
            </div>

            <div className="hj-card p-5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#4f6f60] mb-2">
                <Mail className="w-4 h-4 text-[#397b59]" />
                <span>{t.statusSmtp}</span>
              </div>
              <div className="text-sm font-bold text-[#1c3a2c]">{smtpLabel}</div>
              <div className="mt-1.5 text-xs text-[#4f6f60]">
                {data?.database.journalMode ? `journal: ${data.database.journalMode}` : '—'}
              </div>
            </div>
          </section>

          {/* Live DB Counts */}
          {data && (
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: t.statsTeachers, value: data.database.counts.teachers },
                { label: t.statsStudents, value: data.database.counts.students },
                { label: t.statsPending, value: data.database.counts.pendingApprovals },
                { label: t.statsUsers, value: data.database.counts.users },
                { label: t.statsAdmins, value: data.database.counts.admins },
                { label: t.statsSessions, value: data.database.counts.activeSessions },
                { label: t.statsAudit, value: data.database.counts.auditLogs },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-[#d7eade] bg-[#eef6ff] p-5">
                  <div className="text-xs font-semibold text-[#415e4f]">{stat.label}</div>
                  <div className="hj-display text-3xl font-black text-[#24573d] mt-1">
                    {stat.value}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Real Audit Log Table */}
          <section className="hj-card overflow-hidden">
            <div className="px-6 py-5 border-b border-[#dfeee4]">
              <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.auditTitle}</h2>
              <p className="text-xs text-[#4f6f60] mt-1 mb-0">{t.auditSubtitle}</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#f5fbf7] text-[#415e4f] text-xs">
                    <th className="text-start font-bold px-6 py-3 border-b border-[#dfeee4]">
                      {t.auditColAction}
                    </th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">
                      {t.auditColUser}
                    </th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">
                      {t.auditColIp}
                    </th>
                    <th className="text-start font-bold px-6 py-3 border-b border-[#dfeee4]">
                      {t.auditColTime}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {!data || data.recentAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-[#4f6f60] text-sm">
                        {t.auditEmpty}
                      </td>
                    </tr>
                  ) : (
                    data.recentAuditLogs.map((row) => (
                      <tr key={row.id} className="hover:bg-[#f8fcf9] transition-colors">
                        <td className="px-6 py-3 border-b border-[#eef5f0] font-mono text-xs text-[#1c3a2c]" dir="ltr">
                          {row.action}
                        </td>
                        <td className="px-4 py-3 border-b border-[#eef5f0] text-xs text-[#3a5648]" dir="ltr">
                          {row.actor_username ?? '—'}
                        </td>
                        <td className="px-4 py-3 border-b border-[#eef5f0] font-mono text-xs text-[#4f6f60]" dir="ltr">
                          {row.ip_address ?? '—'}
                        </td>
                        <td className="px-6 py-3 border-b border-[#eef5f0] text-xs text-[#4f6f60]" dir="ltr">
                          {new Date(row.created_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Honest Phase 3 Scope Notice */}
      <section className="rounded-2xl border border-[#d7eade] bg-white p-5">
        <h3 className="text-sm font-bold text-[#24573d] m-0 mb-1">{t.phaseNoticeTitle}</h3>
        <p className="text-xs text-[#415e4f] m-0 leading-relaxed">{t.phaseNoticeDesc}</p>
      </section>
    </div>
  );
}
