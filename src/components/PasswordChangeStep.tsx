import { type FormEvent, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { ApiError, apiRequest, type AuthSessionResponse } from '../lib/api.ts';
import { copy, formatApiError, type Lang } from '../lib/i18n.ts';
import { PasswordChecklist } from './PasswordChecklist.tsx';

interface PasswordChangeStepProps {
  lang: Lang;
  username: string;
  onChanged: (res: AuthSessionResponse) => void;
}

export function PasswordChangeStep({
  lang,
  username,
  onChanged,
}: PasswordChangeStepProps) {
  const t = copy[lang];
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<AuthSessionResponse>('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword, confirmPassword },
      });
      onChanged(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(formatApiError(lang, err.payload.error, err.payload));
      } else {
        setError(formatApiError(lang, 'network_error'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="hj-card p-6 sm:p-8">
      <div className="mb-6">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#397b59] bg-[#eef7f1] border border-[#d7eade] px-3 py-1 rounded-full mb-3">
          <KeyRound className="w-3.5 h-3.5" />
          <span>{t.pwEyebrow}</span>
        </span>
        <h1 className="hj-display text-2xl sm:text-3xl font-black text-[#1c3a2c] m-0">
          {t.pwTitle}
        </h1>
        <p className="text-sm text-[#415e4f] mt-2 mb-0 leading-relaxed">{t.pwSubtitle}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="hj-cur-pw" className="block text-sm font-semibold text-[#264436] mb-1.5">
            {t.currentPwLabel}
          </label>
          <div className="relative">
            <input
              id="hj-cur-pw"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="current-password"
              dir="ltr"
              className="hj-input pe-11 text-start"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="absolute inset-y-0 end-0 px-3 flex items-center text-[#4f6f60] hover:text-[#1c3a2c] cursor-pointer"
              aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
            >
              {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="hj-new-pw" className="block text-sm font-semibold text-[#264436] mb-1.5">
            {t.newPwLabel}
          </label>
          <input
            id="hj-new-pw"
            type={showPasswords ? 'text' : 'password'}
            autoComplete="new-password"
            dir="ltr"
            className="hj-input text-start"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="hj-confirm-pw" className="block text-sm font-semibold text-[#264436] mb-1.5">
            {t.confirmNewPwLabel}
          </label>
          <input
            id="hj-confirm-pw"
            type={showPasswords ? 'text' : 'password'}
            autoComplete="new-password"
            dir="ltr"
            className="hj-input text-start"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </div>

        <PasswordChecklist lang={lang} password={newPassword} username={username} />

        {error && (
          <p
            role="alert"
            className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-xl px-3.5 py-2.5 m-0"
          >
            {error}
          </p>
        )}

        <button type="submit" disabled={submitting} className="hj-btn-primary w-full">
          <ShieldCheck className="w-4 h-4" />
          <span>{submitting ? t.updatingPw : t.updatePwBtn}</span>
        </button>
      </form>
    </section>
  );
}
