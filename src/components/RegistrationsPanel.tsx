import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  History,
  RefreshCw,
  Search,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AcademicGrade,
  type ApprovalHistoryEntry,
  type ApprovalStatus,
  type RegistrationListResponse,
  type StudentRegistration,
} from '../lib/api.ts';
import {
  approvalStatusLabels,
  copy,
  formatApiError,
  gradeLabels,
  type Lang,
} from '../lib/i18n.ts';

const GRADES: AcademicGrade[] = ['prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3'];

interface RegistrationsPanelProps {
  lang: Lang;
  isAdmin: boolean;
  allowedGrades?: AcademicGrade[];
  onSessionExpired: () => void;
  onCountChange?: () => void;
}

export function RegistrationsPanel({
  lang,
  isAdmin,
  allowedGrades,
  onSessionExpired,
  onCountChange,
}: RegistrationsPanelProps) {
  const t = copy[lang];
  const [items, setItems] = useState<StudentRegistration[]>([]);
  const [total, setTotal] = useState(0);
  const [allowTeacherApproval, setAllowTeacherApproval] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ApprovalStatus | ''>('');
  const [gradeFilter, setGradeFilter] = useState<AcademicGrade | ''>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [policyBusy, setPolicyBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<StudentRegistration | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [historyTarget, setHistoryTarget] = useState<StudentRegistration | null>(null);
  const [historyItems, setHistoryItems] = useState<ApprovalHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadList = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (gradeFilter) qs.set('grade', gradeFilter);
      if (search.trim()) qs.set('search', search.trim());
      const url = `/api/registrations${qs.toString() ? `?${qs.toString()}` : ''}`;
      const res = await apiRequest<RegistrationListResponse>(url);
      setItems(res.items);
      setTotal(res.total);
      if (res.policy) {
        setAllowTeacherApproval(res.policy.allowTeacherApproval);
      }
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
  }, [gradeFilter, lang, onSessionExpired, search, statusFilter]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleTogglePolicy = async () => {
    setPolicyBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ allowTeacherApproval: boolean }>('/api/registrations/policy', {
        method: 'PATCH',
        body: { allowTeacherApproval: !allowTeacherApproval },
      });
      setAllowTeacherApproval(res.allowTeacherApproval);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? formatApiError(lang, err.payload.error, err.payload)
          : formatApiError(lang, 'network_error'),
      );
    } finally {
      setPolicyBusy(false);
    }
  };

  const handleApprove = async (student: StudentRegistration) => {
    setBusyId(student.userId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; notificationSent: boolean }>(
        `/api/registrations/${student.userId}/approve`,
        { method: 'POST' },
      );
      setNotice(res.notificationSent ? t.notificationSent : t.notificationSkipped);
      await loadList();
      onCountChange?.();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? formatApiError(lang, err.payload.error, err.payload)
          : formatApiError(lang, 'network_error'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 3) {
      setRejectError(formatApiError(lang, 'rejection_reason_required'));
      return;
    }
    setBusyId(rejectTarget.userId);
    setRejectError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; notificationSent: boolean }>(
        `/api/registrations/${rejectTarget.userId}/reject`,
        { method: 'POST', body: { reason: rejectReason.trim() } },
      );
      setRejectTarget(null);
      setRejectReason('');
      setNotice(res.notificationSent ? t.notificationSent : t.notificationSkipped);
      await loadList();
      onCountChange?.();
    } catch (err) {
      setRejectError(
        err instanceof ApiError
          ? formatApiError(lang, err.payload.error, err.payload)
          : formatApiError(lang, 'network_error'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const openHistory = async (student: StudentRegistration) => {
    setHistoryTarget(student);
    setHistoryItems([]);
    setHistoryLoading(true);
    try {
      const res = await apiRequest<{ history: ApprovalHistoryEntry[] }>(
        `/api/registrations/${student.userId}/history`,
      );
      setHistoryItems(res.history);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? formatApiError(lang, err.payload.error, err.payload)
          : formatApiError(lang, 'network_error'),
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const renderStatusBadge = (status: ApprovalStatus) => {
    const label = approvalStatusLabels[lang][status] ?? status;
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] px-2.5 py-1 rounded-full">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#397b59]" />
          {label}
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] px-2.5 py-1 rounded-full">
          <XCircle className="w-3.5 h-3.5" />
          {label}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#7a2e0e] bg-[#fffbeb] border border-[#f5d27b] px-2.5 py-1 rounded-full">
        <Clock className="w-3.5 h-3.5" />
        {label}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Admin Policy Card */}
      {isAdmin && (
        <section className="hj-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#eef7f1] text-[#397b59] flex items-center justify-center shrink-0 border border-[#d7eade]">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1c3a2c] m-0">{t.regPolicyTitle}</h3>
              <p className="text-xs text-[#4f6f60] mt-1 mb-0 leading-relaxed">{t.regPolicyDesc}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={policyBusy}
            onClick={() => void handleTogglePolicy()}
            className={allowTeacherApproval ? 'hj-btn-primary shrink-0' : 'hj-btn-secondary shrink-0'}
          >
            {allowTeacherApproval ? t.regPolicyEnabled : t.regPolicyDisabled}
          </button>
        </section>
      )}

      {/* Filters */}
      <section className="hj-card p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#4f6f60] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            type="text"
            className="hj-input ps-10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
          />
        </div>
        <select
          className="hj-input md:w-48"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ApprovalStatus | '')}
        >
          <option value="">{t.filterAllStatuses}</option>
          <option value="pending_approval">{approvalStatusLabels[lang].pending_approval}</option>
          <option value="awaiting_email_verification">
            {approvalStatusLabels[lang].awaiting_email_verification}
          </option>
          <option value="approved">{approvalStatusLabels[lang].approved}</option>
          <option value="rejected">{approvalStatusLabels[lang].rejected}</option>
        </select>
        <select
          className="hj-input md:w-48"
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value as AcademicGrade | '')}
        >
          <option value="">{t.filterAllGrades}</option>
          {(allowedGrades && allowedGrades.length > 0 ? allowedGrades : GRADES).map((g) => (
            <option key={g} value={g}>
              {gradeLabels[lang][g]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void loadList()}
          disabled={loading}
          className="hj-btn-secondary shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.refreshBtn}</span>
        </button>
      </section>

      {notice && (
        <div className="flex items-center gap-2 text-sm text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-2xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 text-[#397b59] shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {/* Registrations Table (all 7 required columns + actions) */}
      <section className="hj-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[#dfeee4] flex items-center justify-between">
          <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
            {t.tabRegistrations} ({total})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-[#f5fbf7] text-[#415e4f] text-xs">
                <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.colName}</th>
                <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.colEmail}</th>
                <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.colMobile}</th>
                <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.colGrade}</th>
                <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.colDate}</th>
                <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.colEmailStatus}</th>
                <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.colApprovalStatus}</th>
                <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">{t.colActions}</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-[#4f6f60] text-sm">
                    {t.noRegistrations}
                  </td>
                </tr>
              ) : (
                items.map((row) => {
                  const canReview =
                    row.emailVerified && row.approvalStatus !== 'awaiting_email_verification';
                  return (
                    <tr key={row.userId} className="hover:bg-[#f8fcf9] transition-colors align-middle">
                      <td className="px-4 py-3 border-b border-[#eef5f0]">
                        <div className="font-semibold text-[#1c3a2c]">{row.fullName}</div>
                        <div className="text-xs text-[#4f6f60] font-mono" dir="ltr">
                          @{row.username}
                        </div>
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs text-[#3a5648]" dir="ltr">
                        {row.email ?? '—'}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs font-mono text-[#3a5648]" dir="ltr">
                        {row.mobilePhone}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs text-[#1c3a2c]">
                        {gradeLabels[lang][row.academicGrade] ?? row.academicGrade}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs text-[#4f6f60]" dir="ltr">
                        {new Date(row.registeredAt).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0]">
                        <span
                          className={`text-xs font-semibold ${
                            row.emailVerified ? 'text-[#24573d]' : 'text-[#7a2e0e]'
                          }`}
                        >
                          {row.emailVerified ? t.emailVerifiedYes : t.emailVerifiedNo}
                        </span>
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0]">
                        {renderStatusBadge(row.approvalStatus)}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canReview && row.approvalStatus !== 'approved' && (
                            <button
                              type="button"
                              disabled={busyId === row.userId}
                              onClick={() => void handleApprove(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#397b59] text-white text-xs font-semibold hover:bg-[#2f694b] border-0 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {t.approveBtn}
                            </button>
                          )}
                          {canReview && row.approvalStatus !== 'rejected' && (
                            <button
                              type="button"
                              disabled={busyId === row.userId}
                              onClick={() => {
                                setRejectTarget(row);
                                setRejectReason('');
                                setRejectError(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fef3f2] text-[#b42318] border border-[#f2c8c4] text-xs font-semibold hover:bg-[#fee4e2] cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              {t.rejectBtn}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void openHistory(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] text-xs font-semibold hover:bg-[#eef7f1] cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            {t.historyBtn}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                  {t.rejectModalTitle}
                </h3>
                <p className="text-xs text-[#4f6f60] mt-1 mb-0">{rejectTarget.fullName}</p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1.5 rounded-lg text-[#4f6f60] hover:bg-[#eef7f1] bg-transparent border-0 cursor-pointer"
                aria-label={t.closeBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#415e4f] m-0 leading-relaxed">{t.rejectModalDesc}</p>
            <textarea
              rows={3}
              className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c] focus:outline-none focus:border-[#397b59]"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t.rejectReasonPlaceholder}
              maxLength={500}
            />
            {rejectError && (
              <p role="alert" className="text-xs text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-lg px-3 py-2 m-0">
                {rejectError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setRejectTarget(null)} className="hj-btn-secondary">
                {t.cancelBtn}
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.userId}
                onClick={() => void handleConfirmReject()}
                className="h-11 px-5 rounded-full bg-[#b42318] text-white text-sm font-semibold border-0 cursor-pointer hover:bg-[#912018] disabled:opacity-60"
              >
                {t.confirmRejectBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approval History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                  {t.historyModalTitle}
                </h3>
                <p className="text-xs text-[#4f6f60] mt-1 mb-0">{historyTarget.fullName}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="p-1.5 rounded-lg text-[#4f6f60] hover:bg-[#eef7f1] bg-transparent border-0 cursor-pointer"
                aria-label={t.closeBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {historyLoading ? (
              <p className="text-sm text-[#4f6f60] text-center py-4 m-0">{t.loading}</p>
            ) : historyItems.length === 0 ? (
              <p className="text-sm text-[#4f6f60] text-center py-4 m-0">{t.historyEmpty}</p>
            ) : (
              <ul className="space-y-2.5 m-0 p-0 list-none max-h-80 overflow-y-auto">
                {historyItems.map((h) => (
                  <li
                    key={h.id}
                    className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#1c3a2c]">
                        {approvalStatusLabels[lang][h.action] ?? h.action}
                      </span>
                      <span className="text-[#4f6f60]" dir="ltr">
                        {new Date(h.created_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                      </span>
                    </div>
                    <div className="text-[#415e4f]" dir="ltr">
                      {h.actor_username ?? '—'} ({h.actor_role})
                    </div>
                    {h.reason && (
                      <div className="text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-lg px-2.5 py-1.5 mt-1">
                        {h.reason}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="text-end pt-2 border-t border-[#dfeee4]">
              <button type="button" onClick={() => setHistoryTarget(null)} className="hj-btn-secondary">
                {t.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
