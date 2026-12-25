import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AcademicGrade,
  type AnnouncementItem,
  type AnnouncementStatus,
} from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';

const ALL_GRADES: AcademicGrade[] = ['prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3'];

interface AnnouncementsPanelProps {
  lang: Lang;
  allowedGrades: AcademicGrade[] | null; // null = Admin (all grades + global)
  onSessionExpired: () => void;
  onDataChange?: () => void;
}

export function AnnouncementsPanel({
  lang,
  allowedGrades,
  onSessionExpired,
  onDataChange,
}: AnnouncementsPanelProps) {
  const t = copy[lang];
  const isAdmin = allowedGrades === null;
  const selectableGrades = allowedGrades ?? ALL_GRADES;

  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementItem | null>(null);
  const [academicGrade, setAcademicGrade] = useState<string>('global');
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [bodyAr, setBodyAr] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [status, setStatus] = useState<AnnouncementStatus>('published');

  const [deleteTarget, setDeleteTarget] = useState<AnnouncementItem | null>(null);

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

  const loadAnnouncements = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ items: AnnouncementItem[] }>('/api/announcements');
      setItems(res.items);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError]);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  const openCreate = () => {
    setEditing(null);
    setAcademicGrade(isAdmin ? 'global' : (selectableGrades[0] ?? 'prep_1'));
    setTitleAr('');
    setTitleEn('');
    setBodyAr('');
    setBodyEn('');
    setStatus('published');
    setError(null);
    setNotice(null);
    setModalOpen(true);
  };

  const openEdit = (item: AnnouncementItem) => {
    setEditing(item);
    setAcademicGrade(item.academicGrade ?? 'global');
    setTitleAr(item.titleAr);
    setTitleEn(item.titleEn);
    setBodyAr(item.bodyAr);
    setBodyEn(item.bodyEn);
    setStatus(item.status);
    setError(null);
    setNotice(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        academicGrade: academicGrade === 'global' ? null : academicGrade,
        titleAr,
        titleEn,
        bodyAr,
        bodyEn,
        status,
      };
      if (editing) {
        await apiRequest(`/api/announcements/${editing.id}`, { method: 'PATCH', body: payload });
      } else {
        await apiRequest('/api/announcements', { method: 'POST', body: payload });
      }
      setModalOpen(false);
      setNotice(t.annSavedNotice);
      await loadAnnouncements();
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/announcements/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      setNotice(t.currDeletedNotice);
      await loadAnnouncements();
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const dateLocale = lang === 'ar' ? 'ar-EG' : 'en-US';

  return (
    <div className="space-y-5">
      <section className="hj-card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-[#397b59]" />
              <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.annTitle}</h2>
            </div>
            <p className="text-xs text-[#4f6f60] mt-1 mb-0">{t.annSubtitle}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAnnouncements()}
              disabled={loading}
              className="hj-btn-secondary"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{t.refreshBtn}</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              disabled={!isAdmin && selectableGrades.length === 0}
              className="hj-btn-primary"
            >
              <Plus className="w-4 h-4" />
              <span>{t.annNewBtn}</span>
            </button>
          </div>
        </div>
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

      {items.length === 0 ? (
        <div className="hj-card p-8 text-center text-sm text-[#4f6f60]">
          {loading ? t.loading : t.annEmpty}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => (
            <article key={item.id} className="hj-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#eef6ff] text-[#24573d] border border-[#d7eade]">
                    {item.academicGrade ? (gradeLabels[lang][item.academicGrade] ?? item.academicGrade) : t.annGlobalLabel}
                  </span>
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                      item.status === 'published'
                        ? 'bg-[#eef7f1] text-[#24573d] border-[#c9ded3]'
                        : 'bg-[#fffbeb] text-[#7a2e0e] border-[#f5d27b]'
                    }`}
                  >
                    {item.status === 'published' ? t.annStatusPublished : t.annStatusDraft}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#1c3a2c] m-0">
                  {lang === 'ar' ? item.titleAr : item.titleEn}
                </h3>
                <p className="text-sm text-[#415e4f] m-0 leading-relaxed whitespace-pre-line">
                  {lang === 'ar' ? item.bodyAr : item.bodyEn}
                </p>
              </div>
              <div className="pt-3 border-t border-[#eef5f0] flex items-center justify-between gap-2">
                <span className="text-xs text-[#4f6f60]" dir="ltr">
                  {new Date(item.createdAt).toLocaleDateString(dateLocale)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#c9ded3] bg-white text-[#24573d] text-xs font-semibold cursor-pointer hover:bg-[#eef7f1]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{t.annEditBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[#f2c8c4] bg-white text-[#b42318] text-xs font-semibold cursor-pointer hover:bg-[#fef3f2]"
                    aria-label={t.currConfirmDelete}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#1c3a2c]/40 flex items-center justify-center p-4">
          <div className="hj-card w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {editing ? t.annEditBtn : t.annNewBtn}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full bg-transparent border-0 text-[#4f6f60] cursor-pointer hover:bg-[#eef7f1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.annTargetLabel}
                  </label>
                  <select
                    value={academicGrade}
                    onChange={(e) => setAcademicGrade(e.target.value)}
                    className="hj-input"
                  >
                    {isAdmin && <option value="global">{t.annGlobalLabel}</option>}
                    {selectableGrades.map((g) => (
                      <option key={g} value={g}>
                        {gradeLabels[lang][g] ?? g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.subColStatus}
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AnnouncementStatus)}
                    className="hj-input"
                  >
                    <option value="published">{t.annStatusPublished}</option>
                    <option value="draft">{t.annStatusDraft}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.annTitleAr}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={160}
                    className="hj-input"
                    value={titleAr}
                    onChange={(e) => setTitleAr(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.annTitleEn}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    minLength={2}
                    maxLength={160}
                    className="hj-input"
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.annBodyAr}
                </label>
                <textarea
                  required
                  rows={3}
                  minLength={4}
                  maxLength={3000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c] focus:outline-none focus:border-[#397b59]"
                  value={bodyAr}
                  onChange={(e) => setBodyAr(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.annBodyEn}
                </label>
                <textarea
                  required
                  rows={3}
                  dir="ltr"
                  minLength={4}
                  maxLength={3000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c] focus:outline-none focus:border-[#397b59]"
                  value={bodyEn}
                  onChange={(e) => setBodyEn(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="hj-btn-secondary"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button type="submit" disabled={saving} className="hj-btn-primary">
                  {saving ? t.tSavingProfile : t.tSaveProfileBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#1c3a2c]/40 flex items-center justify-center p-4">
          <div className="hj-card w-full max-w-md p-6 space-y-4">
            <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.currDeleteTitle}</h3>
            <p className="text-sm text-[#415e4f] m-0">{t.annDeleteWarn}</p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="hj-btn-secondary"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#b42318] text-white text-sm font-semibold border-0 cursor-pointer hover:bg-[#912018]"
              >
                {t.currConfirmDelete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
