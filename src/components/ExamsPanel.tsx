import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  ListChecks,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AcademicGrade,
  type CourseItem,
  type ExamAnswerItem,
  type ExamItem,
  type ExamQuestionItem,
  type ExamStatus,
  type ExamSubmissionItem,
  type GradeAuditItem,
  type ProgramItem,
  type QuestionType,
} from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';

const ALL_GRADES: AcademicGrade[] = ['prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3'];

interface ExamsPanelProps {
  lang: Lang;
  allowedGrades: AcademicGrade[] | null;
  onSessionExpired: () => void;
  onDataChange?: () => void;
}

type ExamSubView = 'list' | 'questions' | 'submissions' | 'grade' | 'print';

export function ExamsPanel({
  lang,
  allowedGrades,
  onSessionExpired,
  onDataChange,
}: ExamsPanelProps) {
  const t = copy[lang];
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;
  const availableGrades = allowedGrades === null ? ALL_GRADES : allowedGrades;

  const [subView, setSubView] = useState<ExamSubView>('list');
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [selectedExam, setSelectedExam] = useState<ExamItem | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionItem[]>([]);
  const [submissions, setSubmissions] = useState<ExamSubmissionItem[]>([]);

  // Print state
  const [printMode, setPrintMode] = useState<'blank' | 'answer_key'>('blank');
  const [printQuestions, setPrintQuestions] = useState<ExamQuestionItem[]>([]);

  // Grading state
  const [activeSubmission, setActiveSubmission] = useState<ExamSubmissionItem | null>(null);
  const [activeAnswers, setActiveAnswers] = useState<ExamAnswerItem[]>([]);
  const [auditHistory, setAuditHistory] = useState<GradeAuditItem[]>([]);
  const [gradeInputs, setGradeInputs] = useState<Record<number, { points: string; feedback: string }>>({});
  const [overallFeedback, setOverallFeedback] = useState('');
  const [auditReason, setAuditReason] = useState('');
  const [publishResults, setPublishResults] = useState(true);

  // Filters
  const [gradeFilter, setGradeFilter] = useState<AcademicGrade | ''>('');
  const [statusFilter, setStatusFilter] = useState<ExamStatus | ''>('');

  // Status
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Exam create/edit modal
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamItem | null>(null);
  const [exCourseId, setExCourseId] = useState<string>('');
  const [exTitleAr, setExTitleAr] = useState('');
  const [exTitleEn, setExTitleEn] = useState('');
  const [exInstructions, setExInstructions] = useState('');
  const [exScheduledAt, setExScheduledAt] = useState('');
  const [exDuration, setExDuration] = useState(45);
  const [exMaxScore, setExMaxScore] = useState(100);
  const [exPassScore, setExPassScore] = useState(60);
  const [exShowAnswers, setExShowAnswers] = useState(false);
  const [exStatus, setExStatus] = useState<ExamStatus>('draft');

  // Question create/edit modal
  const [qModalOpen, setQModalOpen] = useState(false);
  const [editingQ, setEditingQ] = useState<ExamQuestionItem | null>(null);
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [qPromptAr, setQPromptAr] = useState('');
  const [qPromptEn, setQPromptEn] = useState('');
  const [qPoints, setQPoints] = useState(5);
  const [qOptions, setQOptions] = useState<string[]>(['', '', '', '']);
  const [qCorrectIdx, setQCorrectIdx] = useState(0);
  const [qCorrectBool, setQCorrectBool] = useState(true);
  const [qModelAnswer, setQModelAnswer] = useState('');

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'exam'; id: number; title: string } | { kind: 'question'; id: number; title: string } | null
  >(null);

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

  const loadExams = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (gradeFilter) qs.set('grade', gradeFilter);
      if (statusFilter) qs.set('status', statusFilter);
      const res = await apiRequest<{ items: ExamItem[] }>(
        `/api/exams${qs.toString() ? `?${qs.toString()}` : ''}`,
      );
      setExams(res.items);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [gradeFilter, handleError, statusFilter]);

  const loadAllCourses = useCallback(async () => {
    try {
      const progRes = await apiRequest<{ items: ProgramItem[] }>('/api/curriculum/programs');
      const all: CourseItem[] = [];
      for (const prog of progRes.items) {
        const cRes = await apiRequest<{ items: CourseItem[] }>(
          `/api/curriculum/programs/${prog.id}/courses`,
        );
        all.push(...cRes.items);
      }
      setCourses(all);
    } catch {
      // Non-fatal here
    }
  }, []);

  useEffect(() => {
    if (subView === 'list') {
      void loadExams();
      void loadAllCourses();
    }
  }, [loadAllCourses, loadExams, subView]);

  const openExamQuestions = async (examId: number) => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ exam: ExamItem; questions: ExamQuestionItem[] }>(
        `/api/exams/${examId}`,
      );
      setSelectedExam(res.exam);
      setQuestions(res.questions);
      setSubView('questions');
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const openExamPrint = async (examId: number, mode: 'blank' | 'answer_key') => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        mode: 'blank' | 'answer_key';
        exam: ExamItem;
        questions: ExamQuestionItem[];
      }>(`/api/exams/${examId}/print?mode=${mode}`);
      setSelectedExam(res.exam);
      setPrintMode(res.mode);
      setPrintQuestions(res.questions);
      setSubView('print');
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const openExamSubmissions = async (examId: number) => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ exam: ExamItem; items: ExamSubmissionItem[] }>(
        `/api/exams/${examId}/submissions`,
      );
      setSelectedExam(res.exam);
      setSubmissions(res.items);
      setSubView('submissions');
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const openGradeSubmission = async (examId: number, submissionId: number) => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        exam: ExamItem;
        submission: ExamSubmissionItem;
        questions: ExamQuestionItem[];
        answers: ExamAnswerItem[];
        auditHistory: GradeAuditItem[];
      }>(`/api/exams/${examId}/submissions/${submissionId}`);
      setSelectedExam(res.exam);
      setActiveSubmission(res.submission);
      setQuestions(res.questions);
      setActiveAnswers(res.answers);
      setAuditHistory(res.auditHistory);
      const inputs: Record<number, { points: string; feedback: string }> = {};
      for (const q of res.questions) {
        const ans = res.answers.find((a) => a.questionId === q.id);
        inputs[q.id] = {
          points: ans && ans.pointsAwarded !== null ? String(ans.pointsAwarded) : '0',
          feedback: ans?.teacherFeedback ?? '',
        };
      }
      setGradeInputs(inputs);
      setOverallFeedback(res.submission.teacherFeedback ?? '');
      setAuditReason('');
      setPublishResults(Boolean(res.submission.resultsPublishedAt ?? true));
      setSubView('grade');
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const openCreateExam = () => {
    setEditingExam(null);
    setExCourseId(courses[0] ? String(courses[0].id) : '');
    setExTitleAr('');
    setExTitleEn('');
    setExInstructions('');
    setExScheduledAt('');
    setExDuration(45);
    setExMaxScore(100);
    setExPassScore(60);
    setExShowAnswers(false);
    setExStatus('draft');
    setExamModalOpen(true);
  };

  const openEditExam = (exam: ExamItem) => {
    setEditingExam(exam);
    setExCourseId(String(exam.courseId));
    setExTitleAr(exam.titleAr);
    setExTitleEn(exam.titleEn);
    setExInstructions(exam.instructions ?? '');
    setExScheduledAt(exam.scheduledAt ? exam.scheduledAt.slice(0, 16) : '');
    setExDuration(exam.durationMinutes);
    setExMaxScore(exam.maxScore);
    setExPassScore(exam.passScore);
    setExShowAnswers(exam.showAnswersAfterGrading);
    setExStatus(exam.status);
    setExamModalOpen(true);
  };

  const submitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        titleAr: exTitleAr.trim(),
        titleEn: exTitleEn.trim(),
        instructions: exInstructions.trim(),
        scheduledAt: exScheduledAt ? new Date(exScheduledAt).toISOString() : '',
        durationMinutes: Number(exDuration),
        passScore: Number(exPassScore),
        showAnswersAfterGrading: exShowAnswers,
        status: exStatus,
      };
      if (editingExam) {
        await apiRequest(`/api/exams/${editingExam.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        payload.courseId = Number(exCourseId);
        payload.maxScore = Number(exMaxScore);
        await apiRequest('/api/exams', {
          method: 'POST',
          body: payload,
        });
      }
      setExamModalOpen(false);
      setNotice(t.currSavedNotice);
      await loadExams();
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const openCreateQuestion = () => {
    setEditingQ(null);
    setQType('mcq');
    setQPromptAr('');
    setQPromptEn('');
    setQPoints(5);
    setQOptions(['', '', '', '']);
    setQCorrectIdx(0);
    setQCorrectBool(true);
    setQModelAnswer('');
    setQModalOpen(true);
  };

  const openEditQuestion = (q: ExamQuestionItem) => {
    setEditingQ(q);
    setQType(q.questionType);
    setQPromptAr(q.promptAr);
    setQPromptEn(q.promptEn);
    setQPoints(q.points);
    setQOptions(q.options.length >= 2 ? [...q.options] : ['', '', '', '']);
    setQCorrectIdx(q.correctOptionIndex ?? 0);
    setQCorrectBool(q.correctBoolean ?? true);
    setQModelAnswer(q.correctAnswerText ?? '');
    setQModalOpen(true);
  };

  const submitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExam) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const cleanedOpts = qOptions.map((o) => o.trim()).filter(Boolean);
      const body: Record<string, unknown> = {
        questionType: qType,
        promptAr: qPromptAr.trim(),
        promptEn: qPromptEn.trim(),
        points: Number(qPoints),
      };
      if (qType === 'mcq') {
        body.options = cleanedOpts;
        body.correctOptionIndex = Math.min(qCorrectIdx, Math.max(0, cleanedOpts.length - 1));
      } else if (qType === 'true_false') {
        body.correctBoolean = qCorrectBool;
      } else {
        body.correctAnswerText = qModelAnswer.trim();
      }
      if (editingQ) {
        await apiRequest(`/api/exams/${selectedExam.id}/questions/${editingQ.id}`, {
          method: 'PATCH',
          body,
        });
      } else {
        await apiRequest(`/api/exams/${selectedExam.id}/questions`, {
          method: 'POST',
          body,
        });
      }
      setQModalOpen(false);
      setNotice(t.currSavedNotice);
      await openExamQuestions(selectedExam.id);
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const moveQuestion = async (index: number, direction: -1 | 1) => {
    if (!selectedExam) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    const reordered = [...questions];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setError(null);
    try {
      const res = await apiRequest<{ questions: ExamQuestionItem[] }>(
        `/api/exams/${selectedExam.id}/questions/reorder`,
        {
          method: 'POST',
          body: { questionIds: reordered.map((q) => q.id) },
        },
      );
      setQuestions(res.questions);
    } catch (err) {
      handleError(err);
    }
  };

  const saveGrades = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExam || !activeSubmission) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const answerGrades = questions.map((q) => ({
        questionId: q.id,
        pointsAwarded: Number(gradeInputs[q.id]?.points ?? 0),
        teacherFeedback: gradeInputs[q.id]?.feedback ?? '',
      }));
      await apiRequest(`/api/exams/${selectedExam.id}/submissions/${activeSubmission.id}/grade`, {
        method: 'PATCH',
        body: {
          answerGrades,
          teacherFeedback: overallFeedback.trim(),
          publishResults,
          reason: auditReason.trim(),
        },
      });
      setNotice(t.subGradeSaved);
      await openGradeSubmission(selectedExam.id, activeSubmission.id);
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (deleteTarget.kind === 'exam') {
        await apiRequest(`/api/exams/${deleteTarget.id}`, { method: 'DELETE' });
        setDeleteTarget(null);
        setNotice(t.currDeletedNotice);
        await loadExams();
      } else if (selectedExam) {
        await apiRequest(`/api/exams/${selectedExam.id}/questions/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        setDeleteTarget(null);
        setNotice(t.currDeletedNotice);
        await openExamQuestions(selectedExam.id);
      }
      onDataChange?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const statusBadge = (status: ExamStatus) => {
    if (status === 'scheduled') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] px-2.5 py-0.5 rounded-full">
          <CheckCircle2 className="w-3 h-3 text-[#397b59]" />
          {t.exStatusScheduled}
        </span>
      );
    }
    if (status === 'closed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4f6f60] bg-[#f4f6f5] border border-[#d7e0dc] px-2.5 py-0.5 rounded-full">
          {t.exStatusClosed}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#7a2e0e] bg-[#fffbeb] border border-[#f5d27b] px-2.5 py-0.5 rounded-full">
        {t.exStatusDraft}
      </span>
    );
  };

  const qTypeLabel = (type: QuestionType) => {
    if (type === 'true_false') return t.qTypeTf;
    if (type === 'short_answer') return t.qTypeShort;
    if (type === 'essay') return t.qTypeEssay;
    return t.qTypeMcq;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <section className="hj-card p-5 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.exTitle}</h2>
            <p className="text-xs text-[#4f6f60] mt-1 mb-0">{t.exSubtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {subView === 'list' && (
              <>
                <button
                  type="button"
                  onClick={() => void loadExams()}
                  disabled={loading}
                  className="hj-btn-secondary"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  <span>{t.refreshBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={courses.length === 0}
                  onClick={openCreateExam}
                  className="hj-btn-primary disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.exNewBtn}</span>
                </button>
              </>
            )}
            {subView === 'questions' && selectedExam && (
              <button type="button" onClick={openCreateQuestion} className="hj-btn-primary">
                <Plus className="w-4 h-4" />
                <span>{t.qAddBtn}</span>
              </button>
            )}
            {subView === 'print' && selectedExam && (
              <>
                <button
                  type="button"
                  onClick={() => void openExamPrint(selectedExam.id, 'blank')}
                  className={printMode === 'blank' ? 'hj-btn-primary' : 'hj-btn-secondary'}
                >
                  <span>{t.exPrintBlank}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void openExamPrint(selectedExam.id, 'answer_key')}
                  className={printMode === 'answer_key' ? 'hj-btn-primary' : 'hj-btn-secondary'}
                >
                  <span>{t.exPrintKey}</span>
                </button>
                <button type="button" onClick={() => window.print()} className="hj-btn-primary">
                  <Printer className="w-4 h-4" />
                  <span>{t.exDoPrint}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {subView !== 'list' && selectedExam && (
          <div className="pt-3 border-t border-[#dfeee4] flex items-center gap-2 flex-wrap text-xs">
            <button
              type="button"
              onClick={() => {
                setSubView('list');
                setSelectedExam(null);
              }}
              className="inline-flex items-center gap-1 font-bold text-[#397b59] hover:text-[#24573d] bg-transparent border-0 cursor-pointer p-0"
            >
              <BackIcon className="w-3.5 h-3.5" />
              <span>{t.exBackToList}</span>
            </button>
            <span className="text-[#9eb5a8]">/</span>
            <span className="font-bold text-[#1c3a2c]">
              {lang === 'ar' ? selectedExam.titleAr : selectedExam.titleEn}
            </span>
            {subView === 'grade' && activeSubmission && (
              <>
                <span className="text-[#9eb5a8]">/</span>
                <button
                  type="button"
                  onClick={() => void openExamSubmissions(selectedExam.id)}
                  className="font-bold text-[#397b59] bg-transparent border-0 cursor-pointer p-0"
                >
                  {t.exOpenSubmissions}
                </button>
                <span className="text-[#9eb5a8]">/</span>
                <span className="font-bold text-[#1c3a2c]">{activeSubmission.studentFullName}</span>
              </>
            )}
          </div>
        )}
      </section>

      {notice && (
        <div className="print:hidden flex items-center gap-2 text-sm text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-2xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 text-[#397b59] shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="print:hidden text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3"
        >
          {error}
        </div>
      )}

      {/* ==================== EXAM LIST ==================== */}
      {subView === 'list' && (
        <>
          {courses.length === 0 && !loading && (
            <div className="rounded-2xl border border-[#f5d27b] bg-[#fffbeb] px-4 py-3 text-sm text-[#7a2e0e]">
              {t.exNoCoursesWarn}
            </div>
          )}

          <section className="hj-card p-4 flex flex-col sm:flex-row gap-3">
            <select
              className="hj-input sm:w-52"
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
              className="hj-input sm:w-48"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ExamStatus | '')}
            >
              <option value="">{t.filterAllStatuses}</option>
              <option value="draft">{t.exStatusDraft}</option>
              <option value="scheduled">{t.exStatusScheduled}</option>
              <option value="closed">{t.exStatusClosed}</option>
            </select>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {exams.length === 0 ? (
              <div className="hj-card p-8 text-center text-sm text-[#4f6f60] md:col-span-2">
                {loading ? t.loading : t.exEmpty}
              </div>
            ) : (
              exams.map((exam) => (
                <article key={exam.id} className="hj-card p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-[#1c3a2c] m-0 truncate">
                          {lang === 'ar' ? exam.titleAr : exam.titleEn}
                        </h3>
                        <div className="text-xs text-[#4f6f60] mt-0.5 truncate">
                          {lang === 'ar' ? exam.courseTitleAr : exam.courseTitleEn}
                        </div>
                      </div>
                      {statusBadge(exam.status)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#eef6ff] border border-[#d7eade] font-semibold text-[#24573d]">
                        {gradeLabels[lang][exam.academicGrade]}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#4f6f60]">
                        <Clock className="w-3.5 h-3.5" />
                        {exam.durationMinutes} {t.tMinutesWord}
                      </span>
                      <span className="text-[#4f6f60] font-semibold">
                        {exam.questionsCount} {t.exOpenQuestions} · {exam.maxScore} pts
                      </span>
                    </div>
                    {exam.pendingGradingCount > 0 && (
                      <div className="text-xs font-semibold text-[#7a2e0e]">
                        {exam.pendingGradingCount} {t.subSubmitted}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#eef5f0] flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void openExamQuestions(exam.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#397b59] text-white text-xs font-semibold border-0 cursor-pointer hover:bg-[#2f694b]"
                    >
                      <ListChecks className="w-3.5 h-3.5" />
                      <span>{t.exOpenQuestions}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void openExamSubmissions(exam.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#eef6ff] text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer hover:bg-[#dfeeff]"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>{t.exOpenSubmissions} ({exam.submissionsCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void openExamPrint(exam.id, 'blank')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer hover:bg-[#eef7f1]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{t.exPrintBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditExam(exam)}
                      className="p-1.5 rounded-full bg-white text-[#24573d] border border-[#c9ded3] cursor-pointer hover:bg-[#eef7f1]"
                      aria-label={t.exEditBtn}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          kind: 'exam',
                          id: exam.id,
                          title: lang === 'ar' ? exam.titleAr : exam.titleEn,
                        })
                      }
                      className="p-1.5 rounded-full bg-[#fef3f2] text-[#b42318] border border-[#f2c8c4] cursor-pointer hover:bg-[#fee4e2]"
                      aria-label={t.currDeleteBtn}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        </>
      )}

      {/* ==================== QUESTIONS BUILDER ==================== */}
      {subView === 'questions' && selectedExam && (
        <section className="hj-card overflow-hidden">
          {questions.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#4f6f60]">{t.qEmpty}</div>
          ) : (
            <ul className="divide-y divide-[#eef5f0] m-0 p-0 list-none">
              {questions.map((q, idx) => (
                <li
                  key={q.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-[#f8fcf9]"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#eef7f1] border border-[#c9ded3] text-[#24573d] text-xs font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded-full bg-[#eef6ff] border border-[#d7eade] font-semibold text-[#24573d]">
                          {qTypeLabel(q.questionType)}
                        </span>
                        <span className="font-bold text-[#397b59]">
                          {q.points} {t.qPoints}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#1c3a2c] m-0">
                        {lang === 'ar' ? q.promptAr : q.promptEn}
                      </p>
                      {q.questionType === 'mcq' && (
                        <ul className="m-0 p-0 list-none space-y-0.5 text-xs text-[#415e4f]">
                          {q.options.map((opt, oi) => (
                            <li
                              key={`${q.id}-${oi}`}
                              className={oi === q.correctOptionIndex ? 'font-bold text-[#24573d]' : ''}
                            >
                              {oi === q.correctOptionIndex ? '✓ ' : '• '}
                              {opt}
                            </li>
                          ))}
                        </ul>
                      )}
                      {q.questionType === 'true_false' && (
                        <div className="text-xs font-bold text-[#24573d]">
                          {t.qCorrectMark}: {q.correctBoolean ? t.qTrue : t.qFalse}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void moveQuestion(idx, -1)}
                      className="p-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] cursor-pointer disabled:opacity-40"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === questions.length - 1}
                      onClick={() => void moveQuestion(idx, 1)}
                      className="p-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] cursor-pointer disabled:opacity-40"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditQuestion(q)}
                      className="p-1.5 rounded-lg bg-white text-[#24573d] border border-[#c9ded3] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          kind: 'question',
                          id: q.id,
                          title: lang === 'ar' ? q.promptAr : q.promptEn,
                        })
                      }
                      className="p-1.5 rounded-lg bg-[#fef3f2] text-[#b42318] border border-[#f2c8c4] cursor-pointer"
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

      {/* ==================== PRINTABLE EXAM SHEET ==================== */}
      {subView === 'print' && selectedExam && (
        <section className="bg-white rounded-2xl border border-[#d7eade] p-8 space-y-6 print:border-0 print:rounded-none print:p-0">
          <div className="border-b-2 border-[#1c3a2c] pb-4 flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-[#397b59]">HJ Academy</div>
              <h1 className="hj-display text-2xl font-black text-[#1c3a2c] m-0 mt-1">
                {lang === 'ar' ? selectedExam.titleAr : selectedExam.titleEn}
              </h1>
              <div className="text-xs text-[#415e4f] mt-1">
                {lang === 'ar' ? selectedExam.courseTitleAr : selectedExam.courseTitleEn} ·{' '}
                {gradeLabels[lang][selectedExam.academicGrade]} · {selectedExam.durationMinutes}{' '}
                {t.tMinutesWord} · {selectedExam.maxScore} {t.qPoints}
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#eef7f1] border border-[#c9ded3] text-xs font-bold text-[#24573d]">
              {printMode === 'answer_key' ? t.exPrintKey : t.exPrintBlank}
            </span>
          </div>

          {printMode === 'blank' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm text-[#1c3a2c] pb-2">
              <div className="border-b border-dashed border-[#9eb5a8] pb-2">
                {t.fullNameLabel}:
              </div>
              <div className="border-b border-dashed border-[#9eb5a8] pb-2">
                {t.colDate}:
              </div>
            </div>
          )}

          {selectedExam.instructions && (
            <div className="rounded-xl bg-[#f5fbf7] border border-[#d7eade] p-3 text-xs text-[#415e4f]">
              {selectedExam.instructions}
            </div>
          )}

          <ol className="space-y-5 m-0 ps-5">
            {printQuestions.map((q) => (
              <li key={q.id} className="space-y-2 break-inside-avoid">
                <div className="flex items-start justify-between gap-4">
                  <div className="text-sm font-bold text-[#1c3a2c]">
                    {lang === 'ar' ? q.promptAr : q.promptEn}
                  </div>
                  <span className="text-xs font-semibold text-[#4f6f60] shrink-0">
                    ({q.points} {t.qPoints})
                  </span>
                </div>
                {q.questionType === 'mcq' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm text-[#3a5648] ps-2">
                    {q.options.map((opt, oi) => {
                      const isKey = printMode === 'answer_key' && oi === q.correctOptionIndex;
                      return (
                        <div key={oi} className={isKey ? 'font-bold text-[#24573d]' : ''}>
                          {isKey ? '[✓] ' : '[ ] '}
                          {opt}
                        </div>
                      );
                    })}
                  </div>
                )}
                {q.questionType === 'true_false' && (
                  <div className="text-sm text-[#3a5648] ps-2">
                    {printMode === 'answer_key' ? (
                      <span className="font-bold text-[#24573d]">
                        {t.qCorrectMark}: {q.correctBoolean ? t.qTrue : t.qFalse}
                      </span>
                    ) : (
                      <span>
                        [ ] {t.qTrue} &nbsp;&nbsp;&nbsp; [ ] {t.qFalse}
                      </span>
                    )}
                  </div>
                )}
                {(q.questionType === 'short_answer' || q.questionType === 'essay') && (
                  <div className="space-y-2 pt-1">
                    {printMode === 'answer_key' && q.correctAnswerText ? (
                      <div className="text-xs text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-lg p-2">
                        {q.correctAnswerText}
                      </div>
                    ) : (
                      <div className={q.questionType === 'essay' ? 'h-24 border border-dashed border-[#9eb5a8] rounded-lg' : 'h-10 border-b border-dashed border-[#9eb5a8]'} />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* ==================== SUBMISSIONS LIST ==================== */}
      {subView === 'submissions' && selectedExam && (
        <section className="hj-card overflow-hidden">
          {submissions.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#4f6f60]">{t.subEmpty}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[#f5fbf7] text-[#415e4f] text-xs">
                    <th className="text-start font-bold px-5 py-3 border-b border-[#dfeee4]">
                      {t.subColStudent}
                    </th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">
                      {t.subColStatus}
                    </th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">
                      {t.subColScore}
                    </th>
                    <th className="text-start font-bold px-4 py-3 border-b border-[#dfeee4]">
                      {t.subColPublished}
                    </th>
                    <th className="text-start font-bold px-5 py-3 border-b border-[#dfeee4]">
                      {t.colActions}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((sub) => (
                    <tr key={sub.id} className="hover:bg-[#f8fcf9]">
                      <td className="px-5 py-3 border-b border-[#eef5f0]">
                        <div className="font-bold text-[#1c3a2c]">{sub.studentFullName}</div>
                        <div className="text-xs text-[#4f6f60]" dir="ltr">
                          @{sub.studentUsername}
                        </div>
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs font-semibold">
                        {sub.status === 'graded'
                          ? t.subGraded
                          : sub.status === 'submitted'
                            ? t.subSubmitted
                            : t.subInProgress}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs font-bold text-[#24573d]" dir="ltr">
                        {sub.score !== null ? `${sub.score} / ${sub.maxScore}` : '—'}
                      </td>
                      <td className="px-4 py-3 border-b border-[#eef5f0] text-xs">
                        {sub.resultsPublishedAt ? t.subPublishedYes : t.subPublishedNo}
                      </td>
                      <td className="px-5 py-3 border-b border-[#eef5f0]">
                        <button
                          type="button"
                          onClick={() => void openGradeSubmission(selectedExam.id, sub.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#397b59] text-white text-xs font-semibold border-0 cursor-pointer hover:bg-[#2f694b]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{t.subGradeBtn}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ==================== GRADE SUBMISSION VIEW ==================== */}
      {subView === 'grade' && selectedExam && activeSubmission && (
        <form onSubmit={(e) => void saveGrades(e)} className="space-y-4">
          <section className="hj-card p-5 space-y-4">
            {questions.map((q, idx) => {
              const ans = activeAnswers.find((a) => a.questionId === q.id);
              let answerDisplay: string = t.subNoAnswer;
              if (q.questionType === 'mcq' && ans?.selectedOptionIndex !== null && ans?.selectedOptionIndex !== undefined) {
                answerDisplay = q.options[ans.selectedOptionIndex] ?? String(ans.selectedOptionIndex);
              } else if (q.questionType === 'true_false' && ans?.selectedBoolean !== null && ans?.selectedBoolean !== undefined) {
                answerDisplay = ans.selectedBoolean ? t.qTrue : t.qFalse;
              } else if (ans?.answerText) {
                answerDisplay = ans.answerText;
              }

              return (
                <div key={q.id} className="rounded-xl border border-[#dfeee4] bg-[#f8fcf9] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-bold text-[#1c3a2c]">
                      {idx + 1}. {lang === 'ar' ? q.promptAr : q.promptEn}
                    </div>
                    <span className="text-xs font-semibold text-[#4f6f60] shrink-0">
                      / {q.points}
                    </span>
                  </div>
                  <div className="text-xs text-[#415e4f] bg-white rounded-lg border border-[#dfeee4] p-2.5">
                    <strong>{t.subStudentAnswer}:</strong> {answerDisplay}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#24573d] mb-1">
                        {t.qPoints}
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min={0}
                        max={q.points}
                        required
                        className="hj-input"
                        value={gradeInputs[q.id]?.points ?? '0'}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [q.id]: { ...prev[q.id], points: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-bold text-[#24573d] mb-1">
                        {t.subFeedbackLabel}
                      </label>
                      <input
                        type="text"
                        maxLength={1000}
                        className="hj-input"
                        value={gradeInputs[q.id]?.feedback ?? ''}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [q.id]: { ...prev[q.id], feedback: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#dfeee4]">
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.subFeedbackLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c]"
                  value={overallFeedback}
                  onChange={(e) => setOverallFeedback(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.subReasonLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c]"
                  value={auditReason}
                  onChange={(e) => setAuditReason(e.target.value)}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-[#24573d] cursor-pointer">
              <input
                type="checkbox"
                checked={publishResults}
                onChange={(e) => setPublishResults(e.target.checked)}
              />
              <span>{t.subPublishResults}</span>
            </label>

            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="hj-btn-primary">
                {saving ? t.currSaving : t.subSaveGrade}
              </button>
            </div>
          </section>

          {/* Grade Audit History */}
          <section className="hj-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#397b59]" />
              <h3 className="hj-display text-sm font-black text-[#1c3a2c] m-0">
                {t.subAuditTitle}
              </h3>
            </div>
            {auditHistory.length === 0 ? (
              <p className="text-xs text-[#4f6f60] m-0">{t.auditEmpty}</p>
            ) : (
              <ul className="divide-y divide-[#eef5f0] m-0 p-0 list-none text-xs">
                {auditHistory.map((h) => (
                  <li key={h.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#1c3a2c]" dir="ltr">
                        {h.actorUsername ?? h.actorRole}
                      </span>
                      <span className="text-[#4f6f60] mx-2">
                        {h.previousScore ?? '—'} → {h.newScore ?? '—'}
                      </span>
                      {h.reason && <span className="text-[#415e4f]">({h.reason})</span>}
                    </div>
                    <span className="text-[#4f6f60]" dir="ltr">
                      {new Date(h.createdAt).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </form>
      )}

      {/* ==================== EXAM MODAL ==================== */}
      {examModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {editingExam ? t.exEditBtn : t.exNewBtn}
              </h3>
              <button
                type="button"
                onClick={() => setExamModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4f6f60] bg-transparent border-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitExam(e)} className="space-y-3.5">
              {!editingExam && (
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1">
                    {t.exCourseLabel}
                  </label>
                  <select
                    required
                    className="hj-input"
                    value={exCourseId}
                    onChange={(e) => setExCourseId(e.target.value)}
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'ar' ? c.titleAr : c.titleEn} ({gradeLabels[lang][c.academicGrade]})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1">{t.currTitleAr}</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  className="hj-input"
                  value={exTitleAr}
                  onChange={(e) => setExTitleAr(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1">{t.currTitleEn}</label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  minLength={2}
                  maxLength={150}
                  className="hj-input"
                  value={exTitleEn}
                  onChange={(e) => setExTitleEn(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1">
                    {t.exDurationLabel}
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={360}
                    required
                    className="hj-input"
                    value={exDuration}
                    onChange={(e) => setExDuration(Number(e.target.value))}
                  />
                </div>
                {!editingExam && (
                  <div>
                    <label className="block text-xs font-bold text-[#24573d] mb-1">
                      {t.exMaxScoreLabel}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      required
                      className="hj-input"
                      value={exMaxScore}
                      onChange={(e) => setExMaxScore(Number(e.target.value))}
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1">
                    {t.exPassScoreLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    required
                    className="hj-input"
                    value={exPassScore}
                    onChange={(e) => setExPassScore(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1">
                    {t.exScheduleLabel}
                  </label>
                  <input
                    type="datetime-local"
                    dir="ltr"
                    className="hj-input"
                    value={exScheduledAt}
                    onChange={(e) => setExScheduledAt(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1">{t.currStatus}</label>
                  <select
                    className="hj-input"
                    value={exStatus}
                    onChange={(e) => setExStatus(e.target.value as ExamStatus)}
                  >
                    <option value="draft">{t.exStatusDraft}</option>
                    <option value="scheduled">{t.exStatusScheduled}</option>
                    <option value="closed">{t.exStatusClosed}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1">
                  {t.exInstructionsLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c]"
                  value={exInstructions}
                  onChange={(e) => setExInstructions(e.target.value)}
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#24573d] cursor-pointer">
                <input
                  type="checkbox"
                  checked={exShowAnswers}
                  onChange={(e) => setExShowAnswers(e.target.checked)}
                />
                <span>{t.exShowAnswersLabel}</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExamModalOpen(false)} className="hj-btn-secondary">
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

      {/* ==================== QUESTION MODAL ==================== */}
      {qModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="hj-card max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {editingQ ? t.qEditTitle : t.qAddBtn}
              </h3>
              <button
                type="button"
                onClick={() => setQModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4f6f60] bg-transparent border-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitQuestion(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1">{t.qTypeLabel}</label>
                  <select
                    className="hj-input"
                    value={qType}
                    onChange={(e) => setQType(e.target.value as QuestionType)}
                  >
                    <option value="mcq">{t.qTypeMcq}</option>
                    <option value="true_false">{t.qTypeTf}</option>
                    <option value="short_answer">{t.qTypeShort}</option>
                    <option value="essay">{t.qTypeEssay}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1">{t.qPoints}</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={1000}
                    required
                    className="hj-input"
                    value={qPoints}
                    onChange={(e) => setQPoints(Number(e.target.value))}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1">{t.qPromptAr}</label>
                <textarea
                  rows={2}
                  required
                  minLength={2}
                  maxLength={2000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c]"
                  value={qPromptAr}
                  onChange={(e) => setQPromptAr(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1">{t.qPromptEn}</label>
                <textarea
                  rows={2}
                  dir="ltr"
                  required
                  minLength={2}
                  maxLength={2000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c]"
                  value={qPromptEn}
                  onChange={(e) => setQPromptEn(e.target.value)}
                />
              </div>

              {qType === 'mcq' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#24573d]">{t.qOptionsLabel}</label>
                    {qOptions.length < 6 && (
                      <button
                        type="button"
                        onClick={() => setQOptions((prev) => [...prev, ''])}
                        className="text-xs font-bold text-[#397b59] bg-transparent border-0 cursor-pointer"
                      >
                        + {t.qAddOption}
                      </button>
                    )}
                  </div>
                  {qOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correctOpt"
                        checked={qCorrectIdx === idx}
                        onChange={() => setQCorrectIdx(idx)}
                      />
                      <input
                        type="text"
                        required={idx < 2}
                        className="hj-input"
                        value={opt}
                        onChange={(e) =>
                          setQOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              {qType === 'true_false' && (
                <div className="flex items-center gap-4 text-sm font-semibold text-[#1c3a2c]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={qCorrectBool}
                      onChange={() => setQCorrectBool(true)}
                    />
                    <span>{t.qTrue}</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={!qCorrectBool}
                      onChange={() => setQCorrectBool(false)}
                    />
                    <span>{t.qFalse}</span>
                  </label>
                </div>
              )}

              {(qType === 'short_answer' || qType === 'essay') && (
                <div>
                  <label className="block text-xs font-bold text-[#24573d] mb-1">
                    {t.qModelAnswer}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={3000}
                    className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c]"
                    value={qModelAnswer}
                    onChange={(e) => setQModelAnswer(e.target.value)}
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setQModalOpen(false)} className="hj-btn-secondary">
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
              {deleteTarget.kind === 'exam' ? t.exDeleteWarn : t.qDeleteWarn}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="hj-btn-secondary">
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
