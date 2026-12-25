import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, GraduationCap, Plus, RefreshCw, X } from 'lucide-react';
import {
  ApiError,
  apiRequest,
  type AcademicGrade,
  type TeacherSummary,
} from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';

const GRADES: AcademicGrade[] = ['prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3'];

interface TeachersPanelProps {
  lang: Lang;
  onSessionExpired: () => void;
  onCountChange?: () => void;
}

export function TeachersPanel({ lang, onSessionExpired, onCountChange }: TeachersPanelProps) {
  const t = copy[lang];
  const [teachers, setTeachers] = useState<TeacherSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [selectedGrades, setSelectedGrades] = useState<AcademicGrade[]>([]);
  const [creating, setCreating] = useState(false);
  const [savingTeacherId, setSavingTeacherId] = useState<number | null>(null);
  const [gradeDrafts, setGradeDrafts] = useState<Record<number, AcademicGrade[]>>({});

  const loadTeachers = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ items: TeacherSummary[] }>('/api/admin/teachers');
      setTeachers(res.items);
      const drafts: Record<number, AcademicGrade[]> = {};
      for (const item of res.items) {
        drafts[item.id] = item.assignedGrades;
      }
      setGradeDrafts(drafts);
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
    void loadTeachers();
  }, [loadTeachers]);

  const toggleCreateGrade = (grade: AcademicGrade) => {
    setSelectedGrades((prev) =>
      prev.includes(grade) ? prev.filter((g) => g !== grade) : [...prev, grade],
    );
  };

  const toggleDraftGrade = (teacherId: number, grade: AcademicGrade) => {
    setGradeDrafts((prev) => {
      const current = prev[teacherId] ?? [];
      const next = current.includes(grade)
        ? current.filter((g) => g !== grade)
        : [...current, grade];
      return { ...prev, [teacherId]: next };
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/teachers', {
        method: 'POST',
        body: {
          fullName,
          username,
          email,
          password,
          specialty,
          assignedGrades: selectedGrades,
        },
      });
      setShowCreate(false);
      setFullName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setSpecialty('');
      setSelectedGrades([]);
      setNotice(t.teacherCreatedNotice);
      await loadTeachers();
      onCountChange?.();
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
      setCreating(false);
    }
  };

  const handleSaveGrades = async (teacherId: number) => {
    setSavingTeacherId(teacherId);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/teachers/${teacherId}/grades`, {
        method: 'PUT',
        body: { grades: gradeDrafts[teacherId] ?? [] },
      });
      setNotice(t.teacherGradesUpdated);
      await loadTeachers();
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
      setSavingTeacherId(null);
    }
  };

  return (
    <div className="space-y-5">
      <section className="hj-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="hj-display text-lg font-black text-[#1c3a2c] m-0">{t.teachersTitle}</h2>
          <p className="text-xs text-[#4f6f60] mt-1 mb-0">{t.teachersSubtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadTeachers()}
            disabled={loading}
            className="hj-btn-secondary"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.refreshBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="hj-btn-primary"
          >
            {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showCreate ? t.cancelBtn : t.addTeacherBtn}</span>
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
        <div role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {showCreate && (
        <section className="hj-card p-6">
          <h3 className="hj-display text-base font-black text-[#1c3a2c] m-0 mb-4">
            {t.createTeacherTitle}
          </h3>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.fullNameLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  className="hj-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.regUsernameLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  className="hj-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.emailLabel}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  required
                  className="hj-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.passwordLabel}
                </label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  minLength={10}
                  className="hj-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#24573d] mb-1.5">
                  {t.teacherSpecialtyLabel}
                </label>
                <input
                  type="text"
                  className="hj-input"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#24573d] mb-2">
                {t.tAssignedGradesTitle}
              </label>
              <div className="flex flex-wrap gap-2">
                {GRADES.map((g) => {
                  const active = selectedGrades.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleCreateGrade(g)}
                      className={
                        active
                          ? 'px-3 py-1.5 rounded-full bg-[#397b59] text-white text-xs font-semibold border border-[#397b59] cursor-pointer'
                          : 'px-3 py-1.5 rounded-full bg-white text-[#24573d] text-xs font-semibold border border-[#c9ded3] cursor-pointer hover:bg-[#eef7f1]'
                      }
                    >
                      {gradeLabels[lang][g]}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="submit" disabled={creating} className="hj-btn-primary">
              {creating ? t.creatingTeacher : t.createTeacherBtn}
            </button>
          </form>
        </section>
      )}

      <section className="space-y-4">
        {teachers.length === 0 ? (
          <div className="hj-card p-8 text-center text-sm text-[#4f6f60]">{t.noTeachers}</div>
        ) : (
          teachers.map((teacher) => {
            const draft = gradeDrafts[teacher.id] ?? [];
            return (
              <div key={teacher.id} className="hj-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#eef7f1] border border-[#d7eade] text-[#397b59] flex items-center justify-center shrink-0">
                      <GraduationCap className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[#1c3a2c]">{teacher.fullName}</div>
                      <div className="text-xs text-[#4f6f60]" dir="ltr">
                        @{teacher.username} · {teacher.email ?? '—'}
                      </div>
                      {teacher.specialty && (
                        <div className="text-xs text-[#24573d] font-medium mt-0.5">
                          {teacher.specialty}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={savingTeacherId === teacher.id}
                    onClick={() => void handleSaveGrades(teacher.id)}
                    className="hj-btn-secondary shrink-0"
                  >
                    {t.saveGradesBtn}
                  </button>
                </div>

                <div className="pt-3 border-t border-[#eef5f0] flex flex-wrap gap-2">
                  {GRADES.map((g) => {
                    const active = draft.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleDraftGrade(teacher.id, g)}
                        className={
                          active
                            ? 'px-3 py-1.5 rounded-full bg-[#397b59] text-white text-xs font-semibold border border-[#397b59] cursor-pointer'
                            : 'px-3 py-1.5 rounded-full bg-white text-[#24573d] text-xs font-semibold border border-[#c9ded3] cursor-pointer hover:bg-[#eef7f1]'
                        }
                      >
                        {gradeLabels[lang][g]}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
