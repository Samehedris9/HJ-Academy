import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AcademicGrade,
  type ContentStatus,
  type CourseItem,
  type LessonItem,
  type LessonStatus,
  type ProgramItem,
} from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';
import { LessonMaterialsPanel } from './LessonMaterialsPanel.tsx';

const ALL_GRADES: AcademicGrade[] = ['prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3'];

interface CurriculumPanelProps {
  lang: Lang;
  allowedGrades: AcademicGrade[] | null; // null = Admin (all grades)
  onSessionExpired: () => void;
  onDataChange?: () => void;
}

type DeleteTarget =
  | { kind: 'program'; id: number; title: string }
  | { kind: 'course'; id: number; title: string }
  | { kind: 'lesson'; id: number; title: string };

export function CurriculumPanel({
  lang,
  allowedGrades,
  onSessionExpired,
  onDataChange,
}: CurriculumPanelProps) {
  const t = copy[lang];
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;
  const availableGrades = allowedGrades === null ? ALL_GRADES : allowedGrades;
  const canCreate = availableGrades.length > 0;

  // Navigation level
  const [selectedProgram, setSelectedProgram] = useState<ProgramItem | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<CourseItem | null>(null);
  const [selectedLesson, setSelectedLesson] = useState<LessonItem | null>(null);

  // Collections
  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [lessons, setLessons] = useState<LessonItem[]>([]);

  // Filters (programs level)
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<AcademicGrade | ''>('');
  const [statusFilter, setStatusFilter] = useState<ContentStatus | ''>('');

  // Status feedback
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Program modal
  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<ProgramItem | null>(null);
  const [pTitleAr, setPTitleAr] = useState('');
  const [pTitleEn, setPTitleEn] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pGrade, setPGrade] = useState<AcademicGrade>(availableGrades[0] ?? 'prep_1');
  const [pStatus, setPStatus] = useState<ContentStatus>('draft');

  // Course modal
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [cTitleAr, setCTitleAr] = useState('');
  const [cTitleEn, setCTitleEn] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cStatus, setCStatus] = useState<ContentStatus>('draft');

  // Lesson modal
  const [lessonModalOpen, setLessonModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<LessonItem | null>(null);
  const [lTitleAr, setLTitleAr] = useState('');
  const [lTitleEn, setLTitleEn] = useState('');
  const [lSummary, setLSummary] = useState('');
  const [lDuration, setLDuration] = useState(30);
  const [lStatus, setLStatus] = useState<LessonStatus>('draft');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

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

  const loadPrograms = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (gradeFilter) qs.set('grade', gradeFilter);
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest<{ items: ProgramItem[] }>(
        `/api/curriculum/programs${qs.toString() ? `?${qs.toString()}` : ''}`,
      );
      setPrograms(res.items);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [gradeFilter, handleError, search, statusFilter]);

  const loadCourses = useCallback(
    async (programId: number) => {
      setError(null);
      setLoading(true);
      try {
        const res = await apiRequest<{ program: ProgramItem; items: CourseItem[] }>(
          `/api/curriculum/programs/${programId}/courses`,
        );
        setSelectedProgram(res.program);
        setCourses(res.items);
      } catch (err) {
        handleError(err);
      } finally {
        setLoading(false);
      }
    },
    [handleError],
  );

  const loadLessons = useCallback(
    async (courseId: number) => {
      setError(null);
      setLoading(true);
      try {
        const res = await apiRequest<{ course: CourseItem; items: LessonItem[] }>(
          `/api/curriculum/courses/${courseId}/lessons`,
        );
        setSelectedCourse(res.course);
        setLessons(res.items);
      } catch (err) {
        handleError(err);
      } finally {
        setLoading(false);
      }
    },
    [handleError],
  );

  useEffect(() => {
    if (!selectedProgram) {
      void loadPrograms();
    }
  }, [loadPrograms, selectedProgram]);

  const statusBadge = (status: ContentStatus | LessonStatus) => {
    if (status === 'published') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] px-2.5 py-0.5 rounded-full">
          <CheckCircle2 className="w-3 h-3 text-[#397b59]" />
          {t.currStatusPublished}
        </span>
      );
    }
    if (status === 'archived') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4f6f60] bg-[#f4f6f5] border border-[#d7e0dc] px-2.5 py-0.5 rounded-full">
          {t.currStatusArchived}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#7a2e0e] bg-[#fffbeb] border border-[#f5d27b] px-2.5 py-0.5 rounded-full">
        {t.currStatusDraft}
      </span>
    );
  };

  // ---- Program handlers ----
  const openCreateProgram = () => {
    setEditingProgram(null);
    setPTitleAr('');
    setPTitleEn('');
    setPDesc('');
    setPGrade(availableGrades[0] ?? 'prep_1');
    setPStatus('draft');
    setProgramModalOpen(true);
  };

  const openEditProgram = (program: ProgramItem) => {
    setEditingProgram(program);
    setPTitleAr(program.titleAr);
    setPTitleEn(program.titleEn);
    setPDesc(program.description ?? '');
    setPGrade(program.academicGrade);
    setPStatus(program.status);
    setProgramModalOpen(true);
  };

  const submitProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        titleAr: pTitleAr.trim(),
        titleEn: pTitleEn.trim(),
        description: pDesc.trim(),
        academicGrade: pGrade,
        status: pStatus,
      };
      if (editingProgram) {
        await apiRequest(`/api/curriculum/programs/${editingProgram.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        await apiRequest('/api/curriculum/programs', {
          method: 'POST',
          body: payload,
        });
      }
      setProgramModalOpen(false);
      setNotice(t.currSavedNotice);
      await loadPrograms();
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const toggleProgramStatus = async (program: ProgramItem) => {
    setError(null);
    setNotice(null);
    try {
      const nextStatus: ContentStatus = program.status === 'published' ? 'draft' : 'published';
      await apiRequest(`/api/curriculum/programs/${program.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setNotice(t.currSavedNotice);
      await loadPrograms();
      onDataChange?.();
    } catch (err) {
      handleError(err);
    }
  };

  // ---- Course handlers ----
  const openCreateCourse = () => {
    setEditingCourse(null);
    setCTitleAr('');
    setCTitleEn('');
    setCDesc('');
    setCStatus('draft');
    setCourseModalOpen(true);
  };

  const openEditCourse = (course: CourseItem) => {
    setEditingCourse(course);
    setCTitleAr(course.titleAr);
    setCTitleEn(course.titleEn);
    setCDesc(course.description ?? '');
    setCStatus(course.status);
    setCourseModalOpen(true);
  };

  const submitCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProgram) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        programId: selectedProgram.id,
        titleAr: cTitleAr.trim(),
        titleEn: cTitleEn.trim(),
        description: cDesc.trim(),
        status: cStatus,
      };
      if (editingCourse) {
        await apiRequest(`/api/curriculum/courses/${editingCourse.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        await apiRequest('/api/curriculum/courses', {
          method: 'POST',
          body: payload,
        });
      }
      setCourseModalOpen(false);
      setNotice(t.currSavedNotice);
      await loadCourses(selectedProgram.id);
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const toggleCourseStatus = async (course: CourseItem) => {
    if (!selectedProgram) return;
    setError(null);
    setNotice(null);
    try {
      const nextStatus: ContentStatus = course.status === 'published' ? 'draft' : 'published';
      await apiRequest(`/api/curriculum/courses/${course.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setNotice(t.currSavedNotice);
      await loadCourses(selectedProgram.id);
      onDataChange?.();
    } catch (err) {
      handleError(err);
    }
  };

  // ---- Lesson handlers ----
  const openCreateLesson = () => {
    setEditingLesson(null);
    setLTitleAr('');
    setLTitleEn('');
    setLSummary('');
    setLDuration(30);
    setLStatus('draft');
    setLessonModalOpen(true);
  };

  const openEditLesson = (lesson: LessonItem) => {
    setEditingLesson(lesson);
    setLTitleAr(lesson.titleAr);
    setLTitleEn(lesson.titleEn);
    setLSummary(lesson.summary ?? '');
    setLDuration(lesson.durationMinutes);
    setLStatus(lesson.status);
    setLessonModalOpen(true);
  };

  const submitLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        courseId: selectedCourse.id,
        titleAr: lTitleAr.trim(),
        titleEn: lTitleEn.trim(),
        summary: lSummary.trim(),
        durationMinutes: Number(lDuration),
        status: lStatus,
      };
      if (editingLesson) {
        await apiRequest(`/api/curriculum/lessons/${editingLesson.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        await apiRequest('/api/curriculum/lessons', {
          method: 'POST',
          body: payload,
        });
      }
      setLessonModalOpen(false);
      setNotice(t.currSavedNotice);
      await loadLessons(selectedCourse.id);
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const toggleLessonStatus = async (lesson: LessonItem) => {
    if (!selectedCourse) return;
    setError(null);
    setNotice(null);
    try {
      const nextStatus: LessonStatus = lesson.status === 'published' ? 'draft' : 'published';
      await apiRequest(`/api/curriculum/lessons/${lesson.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setNotice(t.currSavedNotice);
      await loadLessons(selectedCourse.id);
      onDataChange?.();
    } catch (err) {
      handleError(err);
    }
  };

  const moveLesson = async (index: number, direction: -1 | 1) => {
    if (!selectedCourse) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= lessons.length) return;
    const nextOrder = [...lessons];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);

    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ items: LessonItem[] }>(
        `/api/curriculum/courses/${selectedCourse.id}/lessons/reorder`,
        {
          method: 'POST',
          body: { lessonIds: nextOrder.map((l) => l.id) },
        },
      );
      setLessons(res.items);
      setNotice(t.currReorderedNotice);
    } catch (err) {
      handleError(err);
    }
  };

  // ---- Delete handler ----
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (deleteTarget.kind === 'program') {
        await apiRequest(`/api/curriculum/programs/${deleteTarget.id}`, { method: 'DELETE' });
        setDeleteTarget(null);
        setNotice(t.currDeletedNotice);
        await loadPrograms();
      } else if (deleteTarget.kind === 'course' && selectedProgram) {
        await apiRequest(`/api/curriculum/courses/${deleteTarget.id}`, { method: 'DELETE' });
        setDeleteTarget(null);
        setNotice(t.currDeletedNotice);
        await loadCourses(selectedProgram.id);
      } else if (deleteTarget.kind === 'lesson' && selectedCourse) {
        await apiRequest(`/api/curriculum/lessons/${deleteTarget.id}`, { method: 'DELETE' });
        setDeleteTarget(null);
        setNotice(t.currDeletedNotice);
        await loadLessons(selectedCourse.id);
      }
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const refreshCurrent = () => {
    if (selectedLesson) return;
    if (selectedCourse) {
      void loadLessons(selectedCourse.id);
    } else if (selectedProgram) {
      void loadCourses(selectedProgram.id);
    } else {
      void loadPrograms();
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Breadcrumb */}
      <section className="hj-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.currTitle}</h2>
            <p className="text-xs text-[#4f6f60] mt-1 mb-0">{t.currSubtitle}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {!selectedLesson && (
              <button
                type="button"
                onClick={refreshCurrent}
                disabled={loading}
                className="hj-btn-secondary"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>{t.refreshBtn}</span>
              </button>
            )}
            {canCreate && !selectedProgram && (
              <button type="button" onClick={openCreateProgram} className="hj-btn-primary">
                <Plus className="w-4 h-4" />
                <span>{t.currAddProgram}</span>
              </button>
            )}
            {canCreate && selectedProgram && !selectedCourse && (
              <button type="button" onClick={openCreateCourse} className="hj-btn-primary">
                <Plus className="w-4 h-4" />
                <span>{t.currAddCourse}</span>
              </button>
            )}
            {canCreate && selectedCourse && !selectedLesson && (
              <button type="button" onClick={openCreateLesson} className="hj-btn-primary">
                <Plus className="w-4 h-4" />
                <span>{t.currAddLesson}</span>
              </button>
            )}
          </div>
        </div>

        {(selectedProgram || selectedCourse || selectedLesson) && (
          <div className="pt-3 border-t border-[#dfeee4] flex items-center gap-2 flex-wrap text-xs">
            <button
              type="button"
              onClick={() => {
                setSelectedLesson(null);
                setSelectedCourse(null);
                setSelectedProgram(null);
                setCourses([]);
                setLessons([]);
              }}
              className="inline-flex items-center gap-1 font-bold text-[#397b59] hover:text-[#24573d] bg-transparent border-0 cursor-pointer p-0"
            >
              <BackIcon className="w-3.5 h-3.5" />
              <span>{t.currProgramsLabel}</span>
            </button>
            {selectedProgram && (
              <>
                <span className="text-[#9eb5a8]">/</span>
                {selectedCourse ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLesson(null);
                      setSelectedCourse(null);
                      setLessons([]);
                      void loadCourses(selectedProgram.id);
                    }}
                    className="font-bold text-[#397b59] hover:text-[#24573d] bg-transparent border-0 cursor-pointer p-0"
                  >
                    {lang === 'ar' ? selectedProgram.titleAr : selectedProgram.titleEn}
                  </button>
                ) : (
                  <span className="font-bold text-[#1c3a2c]">
                    {lang === 'ar' ? selectedProgram.titleAr : selectedProgram.titleEn}
                  </span>
                )}
              </>
            )}
            {selectedCourse && (
              <>
                <span className="text-[#9eb5a8]">/</span>
                {selectedLesson ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLesson(null);
                      void loadLessons(selectedCourse.id);
                    }}
                    className="font-bold text-[#397b59] hover:text-[#24573d] bg-transparent border-0 cursor-pointer p-0"
                  >
                    {lang === 'ar' ? selectedCourse.titleAr : selectedCourse.titleEn}
                  </button>
                ) : (
                  <span className="font-bold text-[#1c3a2c]">
                    {lang === 'ar' ? selectedCourse.titleAr : selectedCourse.titleEn}
                  </span>
                )}
              </>
            )}
            {selectedLesson && (
              <>
                <span className="text-[#9eb5a8]">/</span>
                <span className="font-bold text-[#1c3a2c]">
                  {lang === 'ar' ? selectedLesson.titleAr : selectedLesson.titleEn}
                </span>
              </>
            )}
          </div>
        )}
      </section>

      {!canCreate && (
        <div className="rounded-2xl border border-[#f5d27b] bg-[#fffbeb] px-4 py-3 text-sm text-[#7a2e0e]">
          {t.currNoGradesWarn}
        </div>
      )}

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

      {/* ==================== LEVEL 1: PROGRAMS ==================== */}
      {!selectedProgram && (
        <>
          <section className="hj-card p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#4f6f60] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
              <input
                type="text"
                className="hj-input ps-10"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.currSearchPlaceholder}
              />
            </div>
            <select
              className="hj-input md:w-48"
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value as AcademicGrade | '')}
            >
              <option value="">{t.filterAllGrades}</option>
              {availableGrades.map((g) => (
                <option key={g} value={g}>
                  {gradeLabels[lang][g]}
                </option>
              ))}
            </select>
            <select
              className="hj-input md:w-44"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ContentStatus | '')}
            >
              <option value="">{t.filterAllStatuses}</option>
              <option value="published">{t.currStatusPublished}</option>
              <option value="draft">{t.currStatusDraft}</option>
              <option value="archived">{t.currStatusArchived}</option>
            </select>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {programs.length === 0 ? (
              <div className="hj-card p-8 text-center text-sm text-[#4f6f60] md:col-span-2">
                {loading ? t.loading : t.currEmptyPrograms}
              </div>
            ) : (
              programs.map((program) => (
                <article key={program.id} className="hj-card p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#eef7f1] border border-[#d7eade] text-[#397b59] flex items-center justify-center shrink-0">
                          <Layers className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-[#1c3a2c] m-0 truncate">
                            {lang === 'ar' ? program.titleAr : program.titleEn}
                          </h3>
                          <div className="text-xs text-[#4f6f60] mt-0.5 truncate">
                            {lang === 'ar' ? program.titleEn : program.titleAr}
                          </div>
                        </div>
                      </div>
                      {statusBadge(program.status)}
                    </div>

                    {program.description && (
                      <p className="text-xs text-[#415e4f] m-0 leading-relaxed line-clamp-2">
                        {program.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#eef6ff] border border-[#d7eade] font-semibold text-[#24573d]">
                        {gradeLabels[lang][program.academicGrade]}
                      </span>
                      <span className="text-[#4f6f60] font-semibold">
                        {program.coursesCount} {t.tCoursesWord} · {program.lessonsCount} {t.tLessonsWord}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#eef5f0] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadCourses(program.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#397b59] text-white text-xs font-semibold border-0 cursor-pointer hover:bg-[#2f694b]"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>{t.currOpenCourses}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleProgramStatus(program)}
                      className="px-3 py-1.5 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer hover:bg-[#eef7f1]"
                    >
                      {program.status === 'published' ? t.currUnpublishBtn : t.currPublishBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditProgram(program)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer hover:bg-[#eef7f1]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{t.currEditBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          kind: 'program',
                          id: program.id,
                          title: lang === 'ar' ? program.titleAr : program.titleEn,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#fef3f2] text-[#b42318] border border-[#f2c8c4] text-xs font-semibold cursor-pointer hover:bg-[#fee4e2]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.currDeleteBtn}</span>
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        </>
      )}

      {/* ==================== LEVEL 2: COURSES ==================== */}
      {selectedProgram && !selectedCourse && (
        <section className="space-y-4">
          {courses.length === 0 ? (
            <div className="hj-card p-8 text-center text-sm text-[#4f6f60]">
              {loading ? t.loading : t.currEmptyCourses}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {courses.map((course) => (
                <article key={course.id} className="hj-card p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#eef6ff] border border-[#d7eade] text-[#397b59] flex items-center justify-center shrink-0">
                          <BookOpen className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-[#1c3a2c] m-0 truncate">
                            {lang === 'ar' ? course.titleAr : course.titleEn}
                          </h3>
                          <div className="text-xs text-[#4f6f60] mt-0.5 truncate">
                            {lang === 'ar' ? course.titleEn : course.titleAr}
                          </div>
                        </div>
                      </div>
                      {statusBadge(course.status)}
                    </div>
                    {course.description && (
                      <p className="text-xs text-[#415e4f] m-0 leading-relaxed line-clamp-2">
                        {course.description}
                      </p>
                    )}
                    <div className="text-xs text-[#4f6f60] font-semibold">
                      {course.lessonsCount} {t.tLessonsWord}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#eef5f0] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadLessons(course.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#397b59] text-white text-xs font-semibold border-0 cursor-pointer hover:bg-[#2f694b]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{t.currOpenLessons}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleCourseStatus(course)}
                      className="px-3 py-1.5 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer hover:bg-[#eef7f1]"
                    >
                      {course.status === 'published' ? t.currUnpublishBtn : t.currPublishBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditCourse(course)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer hover:bg-[#eef7f1]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{t.currEditBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          kind: 'course',
                          id: course.id,
                          title: lang === 'ar' ? course.titleAr : course.titleEn,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#fef3f2] text-[#b42318] border border-[#f2c8c4] text-xs font-semibold cursor-pointer hover:bg-[#fee4e2]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.currDeleteBtn}</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== LEVEL 3: LESSONS ==================== */}
      {selectedCourse && !selectedLesson && (
        <section className="hj-card overflow-hidden">
          {lessons.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#4f6f60]">
              {loading ? t.loading : t.currEmptyLessons}
            </div>
          ) : (
            <ul className="divide-y divide-[#eef5f0] m-0 p-0 list-none">
              {lessons.map((lesson, idx) => (
                <li
                  key={lesson.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#f8fcf9]"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#eef7f1] border border-[#c9ded3] text-[#24573d] text-xs font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#1c3a2c]">
                          {lang === 'ar' ? lesson.titleAr : lesson.titleEn}
                        </span>
                        {statusBadge(lesson.status)}
                      </div>
                      <div className="text-xs text-[#4f6f60] flex flex-wrap items-center gap-3">
                        <span>{lang === 'ar' ? lesson.titleEn : lesson.titleAr}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {lesson.durationMinutes} {t.tMinutesWord}
                        </span>
                      </div>
                      {lesson.summary && (
                        <p className="text-xs text-[#415e4f] m-0 leading-relaxed">
                          {lesson.summary}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedLesson(lesson)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#397b59] text-white text-xs font-semibold border-0 cursor-pointer hover:bg-[#2f694b]"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{t.currOpenMaterials}</span>
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void moveLesson(idx, -1)}
                      aria-label={t.currMoveUp}
                      title={t.currMoveUp}
                      className="p-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] cursor-pointer hover:bg-[#eef7f1] disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === lessons.length - 1}
                      onClick={() => void moveLesson(idx, 1)}
                      aria-label={t.currMoveDown}
                      title={t.currMoveDown}
                      className="p-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] cursor-pointer hover:bg-[#eef7f1] disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleLessonStatus(lesson)}
                      className="px-2.5 py-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer hover:bg-[#eef7f1]"
                    >
                      {lesson.status === 'published' ? t.currUnpublishBtn : t.currPublishBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditLesson(lesson)}
                      className="p-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] cursor-pointer hover:bg-[#eef7f1]"
                      aria-label={t.currEditBtn}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          kind: 'lesson',
                          id: lesson.id,
                          title: lang === 'ar' ? lesson.titleAr : lesson.titleEn,
                        })
                      }
                      className="p-1.5 rounded-lg bg-[#fef3f2] text-[#b42318] border border-[#f2c8c4] cursor-pointer hover:bg-[#fee4e2]"
                      aria-label={t.currDeleteBtn}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ==================== LEVEL 4: LESSON MATERIALS ==================== */}
      {selectedCourse && selectedLesson && (
        <LessonMaterialsPanel
          lang={lang}
          lesson={selectedLesson}
          onSessionExpired={onSessionExpired}
        />
      )}

      {/* ==================== PROGRAM MODAL ==================== */}
      {programModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {editingProgram ? t.currEditProgram : t.currAddProgram}
              </h3>
              <button
                type="button"
                onClick={() => setProgramModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4f6f60] hover:bg-[#eef7f1] bg-transparent border-0 cursor-pointer"
                aria-label={t.closeBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitProgram(e)} className="space-y-4">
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
                  value={pTitleAr}
                  onChange={(e) => setPTitleAr(e.target.value)}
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
                  value={pTitleEn}
                  onChange={(e) => setPTitleEn(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.gradeLabel}
                  </label>
                  <select
                    className="hj-input"
                    value={pGrade}
                    onChange={(e) => setPGrade(e.target.value as AcademicGrade)}
                  >
                    {availableGrades.map((g) => (
                      <option key={g} value={g}>
                        {gradeLabels[lang][g]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.currStatus}
                  </label>
                  <select
                    className="hj-input"
                    value={pStatus}
                    onChange={(e) => setPStatus(e.target.value as ContentStatus)}
                  >
                    <option value="draft">{t.currStatusDraft}</option>
                    <option value="published">{t.currStatusPublished}</option>
                    <option value="archived">{t.currStatusArchived}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currDescription}
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c] focus:outline-none focus:border-[#397b59]"
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProgramModalOpen(false)}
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

      {/* ==================== COURSE MODAL ==================== */}
      {courseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {editingCourse ? t.currEditCourse : t.currAddCourse}
              </h3>
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4f6f60] hover:bg-[#eef7f1] bg-transparent border-0 cursor-pointer"
                aria-label={t.closeBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitCourse(e)} className="space-y-4">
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
                  value={cTitleAr}
                  onChange={(e) => setCTitleAr(e.target.value)}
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
                  value={cTitleEn}
                  onChange={(e) => setCTitleEn(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currStatus}
                </label>
                <select
                  className="hj-input"
                  value={cStatus}
                  onChange={(e) => setCStatus(e.target.value as ContentStatus)}
                >
                  <option value="draft">{t.currStatusDraft}</option>
                  <option value="published">{t.currStatusPublished}</option>
                  <option value="archived">{t.currStatusArchived}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currDescription}
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c] focus:outline-none focus:border-[#397b59]"
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCourseModalOpen(false)}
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

      {/* ==================== LESSON MODAL ==================== */}
      {lessonModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {editingLesson ? t.currEditLesson : t.currAddLesson}
              </h3>
              <button
                type="button"
                onClick={() => setLessonModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4f6f60] hover:bg-[#eef7f1] bg-transparent border-0 cursor-pointer"
                aria-label={t.closeBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitLesson(e)} className="space-y-4">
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
                  value={lTitleAr}
                  onChange={(e) => setLTitleAr(e.target.value)}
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
                  value={lTitleEn}
                  onChange={(e) => setLTitleEn(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.currDuration}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    required
                    className="hj-input"
                    value={lDuration}
                    onChange={(e) => setLDuration(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                    {t.currStatus}
                  </label>
                  <select
                    className="hj-input"
                    value={lStatus}
                    onChange={(e) => setLStatus(e.target.value as LessonStatus)}
                  >
                    <option value="draft">{t.currStatusDraft}</option>
                    <option value="published">{t.currStatusPublished}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.currSummary}
                </label>
                <textarea
                  rows={3}
                  maxLength={1500}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c] focus:outline-none focus:border-[#397b59]"
                  value={lSummary}
                  onChange={(e) => setLSummary(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLessonModalOpen(false)}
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
            <p className="text-sm font-bold text-[#1c3a2c] m-0">{deleteTarget.title}</p>
            <p className="text-xs text-[#415e4f] m-0 leading-relaxed">
              {deleteTarget.kind === 'program'
                ? t.currDeleteProgramWarn
                : deleteTarget.kind === 'course'
                  ? t.currDeleteCourseWarn
                  : t.currDeleteLessonWarn}
            </p>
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
                onClick={() => void handleConfirmDelete()}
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
