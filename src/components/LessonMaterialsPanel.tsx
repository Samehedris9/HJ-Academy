import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  Link2,
  Pencil,
  Presentation,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  uploadMaterialFile,
  type LessonItem,
  type LessonMaterialItem,
  type LessonStatus,
  type MaterialType,
} from '../lib/api.ts';
import { copy, formatApiError, type Lang } from '../lib/i18n.ts';

const MAX_CLIENT_BYTES = 25 * 1024 * 1024;
const ALLOWED_ACCEPT = '.pdf,.docx,.pptx,.ppt,.txt,.mp4,.webm,.png,.jpg,.jpeg,.webp';

interface LessonMaterialsPanelProps {
  lang: Lang;
  lesson: LessonItem;
  onSessionExpired: () => void;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isSafeHttpUrl(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function LessonMaterialsPanel({
  lang,
  lesson,
  onSessionExpired,
}: LessonMaterialsPanelProps) {
  const t = copy[lang];

  const [materials, setMaterials] = useState<LessonMaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Upload file modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uFile, setUFile] = useState<File | null>(null);
  const [uTitleAr, setUTitleAr] = useState('');
  const [uTitleEn, setUTitleEn] = useState('');
  const [uType, setUType] = useState<Exclude<MaterialType, 'link'>>('document');
  const [uStatus, setUStatus] = useState<LessonStatus>('draft');

  // External link modal
  const [linkOpen, setLinkOpen] = useState(false);
  const [lkTitleAr, setLkTitleAr] = useState('');
  const [lkTitleEn, setLkTitleEn] = useState('');
  const [lkType, setLkType] = useState<MaterialType>('link');
  const [lkUrl, setLkUrl] = useState('');
  const [lkStatus, setLkStatus] = useState<LessonStatus>('draft');

  // Edit metadata modal
  const [editing, setEditing] = useState<LessonMaterialItem | null>(null);
  const [eTitleAr, setETitleAr] = useState('');
  const [eTitleEn, setETitleEn] = useState('');
  const [eType, setEType] = useState<MaterialType>('document');
  const [eUrl, setEUrl] = useState('');
  const [eStatus, setEStatus] = useState<LessonStatus>('draft');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<LessonMaterialItem | null>(null);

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

  const loadMaterials = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ items: LessonMaterialItem[] }>(
        `/api/curriculum/lessons/${lesson.id}/materials`,
      );
      setMaterials(res.items);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError, lesson.id]);

  useEffect(() => {
    void loadMaterials();
  }, [loadMaterials]);

  const typeLabel = (type: MaterialType) => {
    if (type === 'video') return t.matTypeVideo;
    if (type === 'presentation') return t.matTypePresentation;
    if (type === 'link') return t.matTypeLink;
    return t.matTypeDocument;
  };

  const renderTypeIcon = (type: MaterialType) => {
    if (type === 'video') return <Film className="w-5 h-5" />;
    if (type === 'presentation') return <Presentation className="w-5 h-5" />;
    if (type === 'link') return <Link2 className="w-5 h-5" />;
    return <FileText className="w-5 h-5" />;
  };

  const openUploadModal = () => {
    setError(null);
    setNotice(null);
    setUFile(null);
    setUTitleAr('');
    setUTitleEn('');
    setUType('document');
    setUStatus('draft');
    setUploadOpen(true);
  };

  const openLinkModal = () => {
    setError(null);
    setNotice(null);
    setLkTitleAr('');
    setLkTitleEn('');
    setLkType('link');
    setLkUrl('');
    setLkStatus('draft');
    setLinkOpen(true);
  };

  const openEditModal = (item: LessonMaterialItem) => {
    setError(null);
    setNotice(null);
    setEditing(item);
    setETitleAr(item.titleAr);
    setETitleEn(item.titleEn);
    setEType(item.materialType);
    setEUrl(item.externalUrl ?? '');
    setEStatus(item.status);
  };

  const submitUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uFile) {
      setError(t.matFileRequired);
      return;
    }
    if (uFile.size === 0) {
      setError(formatApiError(lang, 'empty_file'));
      return;
    }
    if (uFile.size > MAX_CLIENT_BYTES) {
      setError(formatApiError(lang, 'file_too_large'));
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await uploadMaterialFile(lesson.id, uFile, {
        titleAr: uTitleAr,
        titleEn: uTitleEn,
        materialType: uType,
        status: uStatus,
      });
      setUploadOpen(false);
      setNotice(t.matUploadedNotice);
      await loadMaterials();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const submitLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSafeHttpUrl(lkUrl.trim())) {
      setError(formatApiError(lang, 'invalid_external_url'));
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/curriculum/lessons/${lesson.id}/materials/link`, {
        method: 'POST',
        body: {
          titleAr: lkTitleAr.trim(),
          titleEn: lkTitleEn.trim(),
          materialType: lkType,
          externalUrl: lkUrl.trim(),
          status: lkStatus,
        },
      });
      setLinkOpen(false);
      setNotice(t.matLinkAddedNotice);
      await loadMaterials();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (editing.sourceKind === 'external_url' && !isSafeHttpUrl(eUrl.trim())) {
      setError(formatApiError(lang, 'invalid_external_url'));
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const body: Record<string, unknown> = {
        titleAr: eTitleAr.trim(),
        titleEn: eTitleEn.trim(),
        materialType: eType,
        status: eStatus,
      };
      if (editing.sourceKind === 'external_url') {
        body.externalUrl = eUrl.trim();
      }
      await apiRequest(`/api/curriculum/materials/${editing.id}`, {
        method: 'PATCH',
        body,
      });
      setEditing(null);
      setNotice(t.currSavedNotice);
      await loadMaterials();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (item: LessonMaterialItem) => {
    setError(null);
    setNotice(null);
    try {
      const nextStatus: LessonStatus = item.status === 'published' ? 'draft' : 'published';
      await apiRequest(`/api/curriculum/materials/${item.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setNotice(t.currSavedNotice);
      await loadMaterials();
    } catch (err) {
      handleError(err);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/curriculum/materials/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      setNotice(t.currDeletedNotice);
      await loadMaterials();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="hj-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="hj-display text-base font-black text-[#1c3a2c] m-0">
            {t.matTitle}: {lang === 'ar' ? lesson.titleAr : lesson.titleEn}
          </h3>
          <p className="text-xs text-[#4f6f60] mt-1 mb-0">{t.matSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadMaterials()}
            disabled={loading}
            className="hj-btn-secondary"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.refreshBtn}</span>
          </button>
          <button type="button" onClick={openLinkModal} className="hj-btn-secondary">
            <Link2 className="w-4 h-4" />
            <span>{t.matAddLinkBtn}</span>
          </button>
          <button type="button" onClick={openUploadModal} className="hj-btn-primary">
            <Upload className="w-4 h-4" />
            <span>{t.matUploadFileBtn}</span>
          </button>
        </div>
      </section>

      {notice && (
        <div className="flex items-center gap-2 text-sm text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-2xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 text-[#397b59] shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3"
        >
          {error}
        </div>
      )}

      <section className="hj-card overflow-hidden">
        {materials.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#4f6f60]">
            {loading ? t.loading : t.matEmpty}
          </div>
        ) : (
          <ul className="divide-y divide-[#eef5f0] m-0 p-0 list-none">
            {materials.map((item) => {
              const safeExternal = item.sourceKind === 'external_url' && isSafeHttpUrl(item.externalUrl);
              return (
                <li
                  key={item.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f8fcf9]"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        item.materialType === 'video'
                          ? 'bg-[#eef6ff] border-[#d7eade] text-[#24573d]'
                          : 'bg-[#eef7f1] border-[#d7eade] text-[#397b59]'
                      }`}
                    >
                      {renderTypeIcon(item.materialType)}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#1c3a2c]">
                          {lang === 'ar' ? item.titleAr : item.titleEn}
                        </span>
                        {item.status === 'published' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3 text-[#397b59]" />
                            {t.currStatusPublished}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#7a2e0e] bg-[#fffbeb] border border-[#f5d27b] px-2.5 py-0.5 rounded-full">
                            {t.currStatusDraft}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#4f6f60] flex flex-wrap items-center gap-3">
                        <span>{lang === 'ar' ? item.titleEn : item.titleAr}</span>
                        <span className="font-semibold text-[#24573d]">
                          {typeLabel(item.materialType)}
                        </span>
                        <span>
                          {item.sourceKind === 'upload' ? t.matSourceUpload : t.matSourceLink}
                        </span>
                        {item.sourceKind === 'upload' && (
                          <>
                            <span dir="ltr" className="truncate max-w-[200px]">
                              {item.originalFilename}
                            </span>
                            <span dir="ltr">{formatBytes(item.sizeBytes)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {item.sourceKind === 'upload' && item.downloadUrl && item.previewSafe && (
                      <a
                        href={`${item.downloadUrl}?preview=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#eef6ff] text-[#24573d] border border-[#c9ded3] text-xs font-semibold no-underline hover:bg-[#dfeeff]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{t.matPreviewBtn}</span>
                      </a>
                    )}
                    {item.sourceKind === 'upload' && item.downloadUrl && (
                      <a
                        href={item.downloadUrl}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#397b59] text-white text-xs font-semibold no-underline hover:bg-[#2f694b]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t.matDownloadBtn}</span>
                      </a>
                    )}
                    {safeExternal && item.externalUrl && (
                      <a
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#397b59] text-white text-xs font-semibold no-underline hover:bg-[#2f694b]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{t.matOpenLinkBtn}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void toggleStatus(item)}
                      className="px-2.5 py-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer hover:bg-[#eef7f1]"
                    >
                      {item.status === 'published' ? t.currUnpublishBtn : t.currPublishBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="p-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] cursor-pointer hover:bg-[#eef7f1]"
                      aria-label={t.currEditBtn}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="p-1.5 rounded-lg bg-[#fef3f2] text-[#b42318] border border-[#f2c8c4] cursor-pointer hover:bg-[#fee4e2]"
                      aria-label={t.currDeleteBtn}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ==================== UPLOAD FILE MODAL ==================== */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {t.matUploadFileBtn}
              </h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1.5 rounded-lg text-[#4f6f60] hover:bg-[#eef7f1] bg-transparent border-0 cursor-pointer"
                aria-label={t.closeBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitUpload(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.matFileLabel}
                </label>
                <input
                  type="file"
                  required
                  accept={ALLOWED_ACCEPT}
                  onChange={(e) => {
                    const selected = e.target.files?.[0] ?? null;
                    setUFile(selected);
                    if (selected && !uTitleEn.trim()) {
                      const base = selected.name.replace(/\.[^.]+$/, '').slice(0, 120);
                      setUTitleEn(base);
                    }
                  }}
                  className="block w-full text-xs text-[#1c3a2c] file:me-3 file:py-2 file:px-4 file:rounded-full file:border-0 file:bg-[#eef7f1] file:text-[#24573d] file:font-semibold hover:file:bg-[#d7eade] cursor-pointer"
                />
                <p className="text-[11px] text-[#4f6f60] mt-1.5 mb-0">{t.matFileHint}</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currTitleAr}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  className="hj-input"
                  value={uTitleAr}
                  onChange={(e) => setUTitleAr(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currTitleEn}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  minLength={2}
                  maxLength={150}
                  className="hj-input"
                  value={uTitleEn}
                  onChange={(e) => setUTitleEn(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.matTypeLabel}
                  </label>
                  <select
                    className="hj-input"
                    value={uType}
                    onChange={(e) => setUType(e.target.value as Exclude<MaterialType, 'link'>)}
                  >
                    <option value="document">{t.matTypeDocument}</option>
                    <option value="video">{t.matTypeVideo}</option>
                    <option value="presentation">{t.matTypePresentation}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.currStatus}
                  </label>
                  <select
                    className="hj-input"
                    value={uStatus}
                    onChange={(e) => setUStatus(e.target.value as LessonStatus)}
                  >
                    <option value="draft">{t.currStatusDraft}</option>
                    <option value="published">{t.currStatusPublished}</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="hj-btn-secondary"
                >
                  {t.cancelBtn}
                </button>
                <button type="submit" disabled={saving} className="hj-btn-primary">
                  {saving ? t.matUploading : t.matUploadFileBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ADD EXTERNAL LINK MODAL ==================== */}
      {linkOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {t.matAddLinkBtn}
              </h3>
              <button
                type="button"
                onClick={() => setLinkOpen(false)}
                className="p-1.5 rounded-lg text-[#4f6f60] hover:bg-[#eef7f1] bg-transparent border-0 cursor-pointer"
                aria-label={t.closeBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitLink(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currTitleAr}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  className="hj-input"
                  value={lkTitleAr}
                  onChange={(e) => setLkTitleAr(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currTitleEn}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  minLength={2}
                  maxLength={150}
                  className="hj-input"
                  value={lkTitleEn}
                  onChange={(e) => setLkTitleEn(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.matUrlLabel}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  required
                  maxLength={2000}
                  placeholder={t.matUrlPlaceholder}
                  className="hj-input"
                  value={lkUrl}
                  onChange={(e) => setLkUrl(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.matTypeLabel}
                  </label>
                  <select
                    className="hj-input"
                    value={lkType}
                    onChange={(e) => setLkType(e.target.value as MaterialType)}
                  >
                    <option value="link">{t.matTypeLink}</option>
                    <option value="video">{t.matTypeVideo}</option>
                    <option value="presentation">{t.matTypePresentation}</option>
                    <option value="document">{t.matTypeDocument}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.currStatus}
                  </label>
                  <select
                    className="hj-input"
                    value={lkStatus}
                    onChange={(e) => setLkStatus(e.target.value as LessonStatus)}
                  >
                    <option value="draft">{t.currStatusDraft}</option>
                    <option value="published">{t.currStatusPublished}</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLinkOpen(false)}
                  className="hj-btn-secondary"
                >
                  {t.cancelBtn}
                </button>
                <button type="submit" disabled={saving} className="hj-btn-primary">
                  {saving ? t.currSaving : t.currSaveBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== EDIT MATERIAL MODAL ==================== */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {t.matEditTitle}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-[#4f6f60] hover:bg-[#eef7f1] bg-transparent border-0 cursor-pointer"
                aria-label={t.closeBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitEdit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currTitleAr}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  className="hj-input"
                  value={eTitleAr}
                  onChange={(e) => setETitleAr(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currTitleEn}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  minLength={2}
                  maxLength={150}
                  className="hj-input"
                  value={eTitleEn}
                  onChange={(e) => setETitleEn(e.target.value)}
                />
              </div>
              {editing.sourceKind === 'external_url' && (
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.matUrlLabel}
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    required
                    maxLength={2000}
                    className="hj-input"
                    value={eUrl}
                    onChange={(e) => setEUrl(e.target.value)}
                  />
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.matTypeLabel}
                  </label>
                  <select
                    className="hj-input"
                    value={eType}
                    onChange={(e) => setEType(e.target.value as MaterialType)}
                  >
                    <option value="document">{t.matTypeDocument}</option>
                    <option value="video">{t.matTypeVideo}</option>
                    <option value="presentation">{t.matTypePresentation}</option>
                    {editing.sourceKind === 'external_url' && (
                      <option value="link">{t.matTypeLink}</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.currStatus}
                  </label>
                  <select
                    className="hj-input"
                    value={eStatus}
                    onChange={(e) => setEStatus(e.target.value as LessonStatus)}
                  >
                    <option value="draft">{t.currStatusDraft}</option>
                    <option value="published">{t.currStatusPublished}</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="hj-btn-secondary"
                >
                  {t.cancelBtn}
                </button>
                <button type="submit" disabled={saving} className="hj-btn-primary">
                  {saving ? t.currSaving : t.currSaveBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== DELETE CONFIRM MODAL ==================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-md w-full p-6 space-y-4">
            <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
              {t.currDeleteTitle}
            </h3>
            <p className="text-sm font-bold text-[#1c3a2c] m-0">
              {lang === 'ar' ? deleteTarget.titleAr : deleteTarget.titleEn}
            </p>
            <p className="text-xs text-[#415e4f] m-0 leading-relaxed">{t.matDeleteWarn}</p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="hj-btn-secondary"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void confirmDelete()}
                className="h-11 px-5 rounded-full bg-[#b42318] text-white text-sm font-semibold border-0 cursor-pointer hover:bg-[#912018] disabled:opacity-60"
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
