import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Play,
  RefreshCw,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AuthUser,
  type ExamAnswerItem,
  type ExamQuestionItem,
  type StudentExamListItem,
} from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';

interface StudentExamsViewProps {
  lang: Lang;
  user: AuthUser;
  embedded?: boolean;
  onSessionExpired: () => void;
}

interface ActiveAttempt {
  exam: {
    id: number;
    titleAr: string;
    titleEn: string;
    instructions: string | null;
    durationMinutes: number;
    maxScore: number;
  };
  submission: {
    id: number;
    deadlineAt: string;
  };
  questions: ExamQuestionItem[];
}

interface ExamResultView {
  exam: {
    id: number;
    titleAr: string;
    titleEn: string;
    maxScore: number;
    passScore: number;
    showAnswersAfterGrading: boolean;
  };
  submission: {
    id: number;
    status: string;
    submittedAt: string;
    resultsPublished: boolean;
    score: number | null;
    maxScore: number;
    teacherFeedback: string | null;
  };
  questions: ExamQuestionItem[];
  answers: ExamAnswerItem[];
}

export function StudentExamsView({ lang, user, embedded = false, onSessionExpired }: StudentExamsViewProps) {
  const t = copy[lang];
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const [exams, setExams] = useState<StudentExamListItem[]>([]);
  const [grade, setGrade] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Taking state
  const [active, setActive] = useState<ActiveAttempt | null>(null);
  const [answers, setAnswers] = useState<
    Record<number, { selectedOptionIndex?: number; selectedBoolean?: boolean; answerText?: string }>
  >({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Result state
  const [result, setResult] = useState<ExamResultView | null>(null);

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
      const res = await apiRequest<{ academicGrade: string; items: StudentExamListItem[] }>(
        '/api/student/exams',
      );
      setGrade(res.academicGrade);
      setExams(res.items);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError]);

  useEffect(() => {
    if (!active && !result) {
      void loadExams();
    }
  }, [active, loadExams, result]);

  useEffect(() => {
    if (!active) {
      setSecondsLeft(null);
      return;
    }
    const deadlineMs = new Date(active.submission.deadlineAt).getTime();
    const tick = () => {
      const diff = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const startExam = async (examId: number) => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<ActiveAttempt>(`/api/student/exams/${examId}/start`, {
        method: 'POST',
      });
      setAnswers({});
      setResult(null);
      setActive(res);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const openResult = async (examId: number) => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<ExamResultView>(`/api/student/exams/${examId}/result`);
      setActive(null);
      setResult(res);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const submitExam = async () => {
    if (!active) return;
    setSaving(true);
    setError(null);
    try {
      const payload = active.questions.map((q) => {
        const a = answers[q.id] ?? {};
        return {
          questionId: q.id,
          selectedOptionIndex: a.selectedOptionIndex ?? null,
          selectedBoolean: typeof a.selectedBoolean === 'boolean' ? a.selectedBoolean : null,
          answerText: a.answerText ?? '',
        };
      });
      const examId = active.exam.id;
      await apiRequest(`/api/student/exams/${examId}/submit`, {
        method: 'POST',
        body: { answers: payload },
      });
      setConfirmOpen(false);
      setActive(null);
      await openResult(examId);
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  // ==================== TAKING VIEW ====================
  if (active) {
    return (
      <div className="space-y-5">
        <section className="hj-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-br from-white to-[#eef7f1]">
          <div>
            <h1 className="hj-display text-xl font-black text-[#1c3a2c] m-0">
              {lang === 'ar' ? active.exam.titleAr : active.exam.titleEn}
            </h1>
            {active.exam.instructions && (
              <p className="text-xs text-[#415e4f] mt-1 mb-0">{active.exam.instructions}</p>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {secondsLeft !== null && (
              <div
                className={`px-3.5 py-2 rounded-full border text-sm font-black inline-flex items-center gap-1.5 ${
                  secondsLeft < 60
                    ? 'bg-[#fef3f2] border-[#f2c8c4] text-[#b42318]'
                    : 'bg-white border-[#c9ded3] text-[#24573d]'
                }`}
                dir="ltr"
              >
                <Clock className="w-4 h-4" />
                <span>{formatTimer(secondsLeft)}</span>
              </div>
            )}
          </div>
        </section>

        {error && (
          <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {active.questions.map((q, idx) => (
            <article key={q.id} className="hj-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="text-sm font-bold text-[#1c3a2c]">
                  {idx + 1}. {lang === 'ar' ? q.promptAr : q.promptEn}
                </div>
                <span className="text-xs font-semibold text-[#397b59] shrink-0">
                  {q.points} {t.qPoints}
                </span>
              </div>

              {q.questionType === 'mcq' && (
                <div className="space-y-2">
                  {q.options.map((opt, oi) => (
                    <label
                      key={oi}
                      className={`flex items-center gap-2.5 p-3 rounded-xl border text-sm cursor-pointer transition-colors ${
                        answers[q.id]?.selectedOptionIndex === oi
                          ? 'bg-[#eef7f1] border-[#397b59] font-semibold text-[#1c3a2c]'
                          : 'bg-white border-[#dfeee4] text-[#3a5648] hover:bg-[#f8fcf9]'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        checked={answers[q.id]?.selectedOptionIndex === oi}
                        onChange={() =>
                          setAnswers((prev) => ({
                            ...prev,
                            [q.id]: { selectedOptionIndex: oi },
                          }))
                        }
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              )}

              {q.questionType === 'true_false' && (
                <div className="flex flex-wrap gap-3">
                  {[
                    { value: true, label: t.qTrue },
                    { value: false, label: t.qFalse },
                  ].map((opt) => (
                    <label
                      key={String(opt.value)}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm cursor-pointer ${
                        answers[q.id]?.selectedBoolean === opt.value
                          ? 'bg-[#eef7f1] border-[#397b59] font-bold text-[#1c3a2c]'
                          : 'bg-white border-[#dfeee4] text-[#3a5648]'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        checked={answers[q.id]?.selectedBoolean === opt.value}
                        onChange={() =>
                          setAnswers((prev) => ({
                            ...prev,
                            [q.id]: { selectedBoolean: opt.value },
                          }))
                        }
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              )}

              {(q.questionType === 'short_answer' || q.questionType === 'essay') && (
                <textarea
                  rows={q.questionType === 'essay' ? 5 : 2}
                  maxLength={5000}
                  className="w-full rounded-xl border-[1.5px] border-[#c9ded3] p-3 text-sm text-[#1c3a2c] focus:outline-none focus:border-[#397b59]"
                  value={answers[q.id]?.answerText ?? ''}
                  onChange={(e) =>
                    setAnswers((prev) => ({
                      ...prev,
                      [q.id]: { answerText: e.target.value },
                    }))
                  }
                />
              )}
            </article>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActive(null)}
            className="hj-btn-secondary"
          >
            <BackIcon className="w-4 h-4" />
            <span>{t.sBackToExams}</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="hj-btn-primary"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>{t.sSubmitExam}</span>
          </button>
        </div>

        {confirmOpen && (
          <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="hj-card max-w-md w-full p-6 space-y-4">
              <h3 className="hj-display text-lg font-black text-[#1c3a2c] m-0">
                {t.sSubmitConfirmTitle}
              </h3>
              <p className="text-sm text-[#415e4f] m-0 leading-relaxed">{t.sSubmitConfirmDesc}</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="hj-btn-secondary"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submitExam()}
                  className="hj-btn-primary"
                >
                  {saving ? t.currSaving : t.sSubmitExam}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== RESULT VIEW ====================
  if (result) {
    const passed =
      result.submission.resultsPublished &&
      result.submission.score !== null &&
      result.submission.score >= result.exam.passScore;

    return (
      <div className="space-y-5">
        <section className="hj-card p-6 space-y-4 bg-gradient-to-br from-white to-[#eef7f1]">
          <button
            type="button"
            onClick={() => setResult(null)}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#397b59] bg-transparent border-0 cursor-pointer p-0"
          >
            <BackIcon className="w-3.5 h-3.5" />
            <span>{t.sBackToExams}</span>
          </button>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="hj-display text-xl font-black text-[#1c3a2c] m-0">
                {lang === 'ar' ? result.exam.titleAr : result.exam.titleEn}
              </h1>
              {!result.submission.resultsPublished && (
                <p className="text-sm font-semibold text-[#7a2e0e] mt-2 mb-0">
                  {t.sPendingResult}
                </p>
              )}
            </div>
            {result.submission.resultsPublished && result.submission.score !== null && (
              <div className="rounded-2xl border border-[#c9ded3] bg-white px-5 py-3 text-center">
                <div className="text-xs font-semibold text-[#4f6f60]">{t.sYourGrade}</div>
                <div className="hj-display text-2xl font-black text-[#24573d]" dir="ltr">
                  {result.submission.score} / {result.submission.maxScore}
                </div>
                <div className={`text-xs font-bold mt-0.5 ${passed ? 'text-[#24573d]' : 'text-[#b42318]'}`}>
                  {passed ? t.sPassed : t.sNeedsReview}
                </div>
              </div>
            )}
          </div>
          {result.submission.resultsPublished && result.submission.teacherFeedback && (
            <div className="rounded-xl border border-[#d7eade] bg-white p-3 text-sm text-[#1c3a2c]">
              <strong className="text-[#24573d]">{t.subFeedbackLabel}: </strong>
              {result.submission.teacherFeedback}
            </div>
          )}
        </section>

        {result.submission.resultsPublished && (
          <div className="space-y-3">
            {result.questions.map((q, idx) => {
              const ans = result.answers.find((a) => a.questionId === q.id);
              let answerLabel: string = t.subNoAnswer;
              if (q.questionType === 'mcq' && ans?.selectedOptionIndex !== null && ans?.selectedOptionIndex !== undefined) {
                answerLabel = q.options[ans.selectedOptionIndex] ?? String(ans.selectedOptionIndex);
              } else if (q.questionType === 'true_false' && ans?.selectedBoolean !== null && ans?.selectedBoolean !== undefined) {
                answerLabel = ans.selectedBoolean ? t.qTrue : t.qFalse;
              } else if (ans?.answerText) {
                answerLabel = ans.answerText;
              }
              return (
                <article key={q.id} className="hj-card p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-bold text-[#1c3a2c]">
                      {idx + 1}. {lang === 'ar' ? q.promptAr : q.promptEn}
                    </div>
                    <span className="text-xs font-bold text-[#24573d] shrink-0" dir="ltr">
                      {ans?.pointsAwarded ?? 0} / {q.points}
                    </span>
                  </div>
                  <div className="text-xs text-[#415e4f]">
                    <strong>{t.subStudentAnswer}:</strong> {answerLabel}
                  </div>
                  {result.exam.showAnswersAfterGrading && q.questionType === 'mcq' && q.correctOptionIndex !== undefined && q.correctOptionIndex !== null && (
                    <div className="text-xs font-semibold text-[#24573d]">
                      {t.qCorrectMark}: {q.options[q.correctOptionIndex]}
                    </div>
                  )}
                  {result.exam.showAnswersAfterGrading && q.questionType === 'true_false' && q.correctBoolean !== undefined && q.correctBoolean !== null && (
                    <div className="text-xs font-semibold text-[#24573d]">
                      {t.qCorrectMark}: {q.correctBoolean ? t.qTrue : t.qFalse}
                    </div>
                  )}
                  {ans?.teacherFeedback && (
                    <div className="text-xs text-[#24573d] bg-[#eef7f1] rounded-lg p-2">
                      {ans.teacherFeedback}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ==================== LIST VIEW ====================
  return (
    <div className="space-y-6">
      {!embedded && (
        <section className="hj-card p-6 sm:p-8 bg-gradient-to-br from-white to-[#eef7f1]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#397b59] bg-white border border-[#d7eade] px-3 py-1 rounded-full mb-3">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {t.studentHomeEyebrow}
                  {grade ? ` · ${gradeLabels[lang][grade] ?? grade}` : ''}
                </span>
              </span>
              <h1 className="hj-display text-2xl font-black text-[#1c3a2c] m-0">
                {t.studentHomeTitle} {user.fullName}
              </h1>
              <p className="text-sm text-[#415e4f] mt-1.5 mb-0">{t.sExamsSubtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadExams()}
              disabled={loading}
              className="hj-btn-secondary shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{t.refreshBtn}</span>
            </button>
          </div>
        </section>
      )}

      {error && (
        <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-[#397b59]" />
          <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.sExamsTitle}</h2>
        </div>

        {exams.length === 0 ? (
          <div className="hj-card p-8 text-center text-sm text-[#4f6f60]">
            {loading ? t.loading : t.sExamsEmpty}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {exams.map((exam) => (
              <article key={exam.id} className="hj-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-[#1c3a2c] m-0">
                    {lang === 'ar' ? exam.titleAr : exam.titleEn}
                  </h3>
                  <div className="text-xs text-[#4f6f60]">
                    {lang === 'ar' ? exam.courseTitleAr : exam.courseTitleEn}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#4f6f60] pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {exam.durationMinutes} {t.tMinutesWord}
                    </span>
                    <span>
                      {exam.questionsCount} {t.exOpenQuestions} · {exam.maxScore} pts
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#eef5f0] flex items-center justify-between gap-2">
                  {!exam.attempt ? (
                    exam.status === 'scheduled' ? (
                      <button
                        type="button"
                        onClick={() => void startExam(exam.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#397b59] text-white text-xs font-semibold border-0 cursor-pointer hover:bg-[#2f694b]"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{t.sStartExam}</span>
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-[#4f6f60]">{t.exStatusClosed}</span>
                    )
                  ) : exam.attempt.status === 'in_progress' ? (
                    <button
                      type="button"
                      onClick={() => void startExam(exam.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#397b59] text-white text-xs font-semibold border-0 cursor-pointer hover:bg-[#2f694b]"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{t.sResumeExam}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void openResult(exam.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#eef6ff] text-[#24573d] border border-[#c9ded3] text-xs font-semibold cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>{t.sViewResult}</span>
                      </button>
                      {exam.attempt.resultsPublished && exam.attempt.score !== null ? (
                        <span className="text-xs font-bold text-[#24573d]" dir="ltr">
                          {exam.attempt.score} / {exam.attempt.maxScore}
                        </span>
                      ) : (
                        <span className="text-xs text-[#7a2e0e] font-semibold">
                          {t.subSubmitted}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
