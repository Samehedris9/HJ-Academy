import { type FormEvent, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api.ts';
import { copy, formatApiError, type Lang } from '../lib/i18n.ts';
import { PasswordChecklist } from './PasswordChecklist.tsx';

interface PasswordResetViewProps {
  lang: Lang;
  onBack: () => void;
}

export function PasswordResetView({ lang, onBack }: PasswordResetViewProps) {
  const t = copy[lang];
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const [step, setStep] = useState<'request' | 'confirm' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/auth/password-reset/request', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setStep('confirm');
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

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: { email: email.trim(), code: code.trim(), newPassword, confirmPassword },
      });
      setStep('done');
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
          <span>{t.resetEyebrow}</span>
        </span>
        <h1 className="hj-display text-2xl sm:text-3xl font-black text-[#1c3a2c] m-0">
          {t.resetTitle}
        </h1>
        <p className="text-sm text-[#415e4f] mt-2 mb-0 leading-relaxed">{t.resetSubtitle}</p>
      </div>

      {step === 'request' && (
        <form onSubmit={handleRequest} className="space-y-4">
          <div>
            <label htmlFor="hj-reset-email" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.emailLabel}
            </label>
            <input
              id="hj-reset-email"
              type="email"
              dir="ltr"
              className="hj-input text-start"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-xl px-3.5 py-2.5 m-0">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting} className="hj-btn-primary w-full">
            <Mail className="w-4 h-4" />
            <span>{submitting ? t.sendingOtp : t.resetRequestBtn}</span>
          </button>
        </form>
      )}

      {step === 'confirm' && (
        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="text-sm text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-xl px-3.5 py-2.5">
            {t.resetRequestedNotice}
          </div>

          <div>
            <label htmlFor="hj-reset-code" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.otpLabel}
            </label>
            <input
              id="hj-reset-code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              dir="ltr"
              className="hj-input text-center font-mono text-xl tracking-[0.45em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
          </div>

          <div>
            <label htmlFor="hj-reset-new" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.newPwLabel}
            </label>
            <input
              id="hj-reset-new"
              type="password"
              dir="ltr"
              className="hj-input text-start"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="hj-reset-confirm" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.confirmNewPwLabel}
            </label>
            <input
              id="hj-reset-confirm"
              type="password"
              dir="ltr"
              className="hj-input text-start"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <PasswordChecklist lang={lang} password={newPassword} />

          {error && (
            <p role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-xl px-3.5 py-2.5 m-0">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting} className="hj-btn-primary w-full">
            <CheckCircle2 className="w-4 h-4" />
            <span>{submitting ? t.updatingPw : t.resetConfirmBtn}</span>
          </button>
        </form>
      )}

      {step === 'done' && (
        <div className="space-y-4 text-center py-2">
          <div className="w-12 h-12 rounded-2xl bg-[#eef7f1] text-[#397b59] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <p className="text-sm text-[#24573d] leading-relaxed m-0">{t.resetSuccessNotice}</p>
        </div>
      )}

      <div className="mt-5 pt-4 border-t border-[#dfeee4] text-center">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#397b59] hover:text-[#24573d] bg-transparent border-0 cursor-pointer"
        >
          <BackIcon className="w-4 h-4" />
          <span>{t.backToLogin}</span>
        </button>
      </div>
    </section>
  );
}
