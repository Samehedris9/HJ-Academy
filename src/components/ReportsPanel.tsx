import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Megaphone,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import { ApiError, apiRequest, type AdminReportResponse } from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';

interface ReportsPanelProps {
  lang: Lang;
  onSessionExpired: () => void;
}

export function ReportsPanel({ lang, onSessionExpired }: ReportsPanelProps) {
  const t = copy[lang];
  const [data, setData] = useState<AdminReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<AdminReportResponse>('/api/admin/reports');
      setData(res);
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
    void loadReports();
  }, [loadReports]);

  const dateLocale = lang === 'ar' ? 'ar-EG' : 'en-US';

  return (
    <div className="space-y-6">
      <section className="hj-card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#397b59]" />
              <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.repTitle}</h2>
            </div>
            <p className="text-xs text-[#4f6f60] mt-1 mb-0">{t.repSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadReports()}
            disabled={loading}
            className="hj-btn-secondary shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.refreshBtn}</span>
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {data && (
        <>
          {/* Headline KPI Cards */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: t.repAvgScore,
                value: data.summary.averageScorePercent !== null ? `${data.summary.averageScorePercent}%` : '—',
                icon: Award,
              },
              {
                label: t.repPassRate,
                value: data.summary.passRatePercent !== null ? `${data.summary.passRatePercent}%` : '—',
                icon: CheckCircle2,
              },
              {
                label: t.repCompletion,
                value:
                  data.summary.averageLessonCompletionPercent !== null
                    ? `${data.summary.averageLessonCompletionPercent}%`
                    : '—',
                icon: TrendingUp,
              },
              {
                label: t.repPendingGrading,
                value: data.summary.pendingGradingSubmissions,
                icon: ClipboardCheck,
              },
              {
                label: t.repColStudents,
                value: `${data.summary.approvedStudents} / ${data.summary.totalStudents}`,
                icon: Users,
              },
              {
                label: t.repColContent,
                value: `${data.summary.publishedCourses} / ${data.summary.publishedLessons}`,
                icon: BookOpen,
              },
              {
                label: t.repTotalMaterials,
                value: data.summary.totalMaterials,
                icon: FileText,
              },
              {
                label: t.repPublishedAnnouncements,
                value: data.summary.publishedAnnouncements,
                icon: Megaphone,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="rounded-2xl border border-[#d7eade] bg-[#eef6ff] p-5">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#415e4f]">
                    <span>{card.label}</span>
                    <Icon className="w-4 h-4 text-[#397b59] shrink-0" />
                  </div>
                  <div className="hj-display text-2xl sm:text-3xl font-black text-[#24573d] mt-1.5" dir="ltr">
                    {card.value}
                  </div>
                </div>
              );
            })}
          </section>

          {/* Grade-by-Grade Breakdown Table */}
          <section className="hj-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#dfeee4]">
              <h3 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                {t.repBreakdownTitle}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#f5fbf7] text-[#415e4f] text-xs">
                    <th className="text-start font-bold px-6 py-3 border-b border-[#dfeee4]">{t.repColGrade}</th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.repColStudents}</th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.repColContent}</th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.repColExams}</th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.repColCompletion}</th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.repColAvg}</th>
                    <th className="text-start font-bold px-6 py-3 border-b border-[#dfeee4]">{t.repColPass}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.gradeBreakdown.map((row) => (
                    <tr key={row.academicGrade} className="hover:bg-[#f8fcf9]">
                      <td className="px-6 py-3 border-b border-[#eef5f0] font-semibold text-[#1c3a2c] text-xs">
                        {gradeLabels[lang][row.academicGrade] ?? row.academicGrade}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs text-[#3a5648]" dir="ltr">
                        {row.approvedStudents}
                        {row.pendingApprovals > 0 && (
                          <span className="ms-2 px-1.5 py-0.5 rounded-full bg-[#fffbeb] text-[#7a2e0e] font-bold">
                            +{row.pendingApprovals}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs text-[#3a5648]" dir="ltr">
                        {row.coursesCount} / {row.lessonsCount}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs text-[#3a5648]" dir="ltr">
                        {row.examsCount}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs text-[#24573d] font-semibold" dir="ltr">
                        {row.lessonCompletionPercent !== null ? (
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-2 rounded-full bg-[#dfeee4] overflow-hidden">
                              <div
                                className="h-full bg-[#397b59]"
                                style={{ width: `${row.lessonCompletionPercent}%` }}
                              />
                            </div>
                            <span>{row.lessonCompletionPercent}%</span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs font-semibold text-[#24573d]" dir="ltr">
                        {row.averageScorePercent !== null ? `${row.averageScorePercent}%` : '—'}
                      </td>
                      <td className="px-6 py-3 border-b border-[#eef5f0] text-xs font-semibold text-[#24573d]" dir="ltr">
                        {row.passRatePercent !== null ? `${row.passRatePercent}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Recent Graded Submissions */}
          <section className="hj-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#dfeee4]">
              <h3 className="hj-display text-base font-black text-[#1c3a2c] m-0">
                {t.repRecentGradedTitle}
              </h3>
            </div>
            <div className="p-6">
              {data.recentGradedSubmissions.length === 0 ? (
                <p className="text-sm text-[#4f6f60] m-0">{t.repNoGraded}</p>
              ) : (
                <div className="space-y-2.5">
                  {data.recentGradedSubmissions.map((sub) => (
                    <div
                      key={sub.submissionId}
                      className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1c3a2c] truncate">
                          {sub.studentName}
                        </div>
                        <div className="text-xs text-[#4f6f60] mt-0.5 truncate">
                          {lang === 'ar' ? sub.examTitleAr : sub.examTitleEn} ·{' '}
                          {gradeLabels[lang][sub.academicGrade] ?? sub.academicGrade}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                            sub.passed
                              ? 'bg-[#eef7f1] text-[#24573d] border-[#c9ded3]'
                              : 'bg-[#fef3f2] text-[#b42318] border-[#f2c8c4]'
                          }`}
                        >
                          {sub.passed ? t.sPassed : t.sNeedsReview}
                        </span>
                        <span className="text-xs font-black text-[#1c3a2c]" dir="ltr">
                          {sub.score} / {sub.maxScore}
                        </span>
                        {sub.gradedAt && (
                          <span className="text-xs text-[#4f6f60] hidden md:inline" dir="ltr">
                            {new Date(sub.gradedAt).toLocaleDateString(dateLocale)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
