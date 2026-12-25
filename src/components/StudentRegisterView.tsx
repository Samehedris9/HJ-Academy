import { type FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Mail,
  Send,
  UserPlus,
} from 'lucide-react';
import { ApiError, apiRequest, type AcademicGrade } from '../lib/api.ts';
import { copy, formatApiError, gradeLabels, type Lang } from '../lib/i18n.ts';
import { PasswordChecklist } from './PasswordChecklist.tsx';

const GRADES: AcademicGrade[] = ['prep_1', 'prep_2', 'prep_3', 'sec_1', 'sec_2', 'sec_3'];

interface StudentRegisterViewProps {
  lang: Lang;
  smtpConfigured: boolean;
  onBack: () => void;
}

export function StudentRegisterView({
  lang,
  smtpConfigured,
  onBack,
}: StudentRegisterViewProps) {
  const t = copy[lang];
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const [step, setStep] = useState<'form' | 'verify' | 'pending'>('form');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [mobilePhone, setMobilePhone] = useState('');
  const [academicGrade, setAcademicGrade] = useState<AcademicGrade | ''>('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const res = await apiRequest<{ ok: boolean; email: string; cooldownSec: number }>(
        '/api/auth/student/register',
        {
          method: 'POST',
          body: {
            fullName: fullName.trim(),
            username: username.trim(),
            email: email.trim(),
            mobilePhone: mobilePhone.trim(),
            academicGrade,
            password,
            confirmPassword,
          },
        },
      );
      setEmail(res.email);
      setCooldown(res.cooldownSec || 60);
      setNotice(t.otpSentNotice);
      setStep('verify');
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

  const handleResend = async () => {
    if (!email.trim()) return;
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      const res = await apiRequest<{ ok: boolean; cooldownSec: number }>(
        '/api/auth/student/resend-otp',
        {
          method: 'POST',
          body: { email: email.trim() },
        },
      );
      setCooldown(res.cooldownSec || 60);
      setNotice(t.otpSentNotice);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.payload.error === 'otp_cooldown' && err.payload.retryAfterSec) {
          setCooldown(err.payload.retryAfterSec);
        }
        setError(formatApiError(lang, err.payload.error, err.payload));
      } else {
        setError(formatApiError(lang, 'network_error'));
      }
    } finally {
      setResending(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/auth/student/verify-email', {
        method: 'POST',
        body: { email: email.trim(), code: otpCode.trim() },
      });
      setStep('pending');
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
          {step === 'verify' ? (
            <Mail className="w-3.5 h-3.5" />
          ) : step === 'pending' ? (
            <Clock className="w-3.5 h-3.5" />
          ) : (
            <UserPlus className="w-3.5 h-3.5" />
          )}
          <span>{t.regEyebrow}</span>
        </span>
        <h1 className="hj-display text-2xl sm:text-3xl font-black text-[#1c3a2c] m-0">
          {step === 'verify'
            ? t.regVerifyTitle
            : step === 'pending'
              ? t.regPendingTitle
              : t.regTitle}
        </h1>
        <p className="text-sm text-[#415e4f] mt-2 mb-0 leading-relaxed">
          {step === 'verify'
            ? t.regVerifySubtitle
            : step === 'pending'
              ? t.regPendingDesc
              : t.regSubtitle}
        </p>
      </div>

      {!smtpConfigured && step !== 'pending' && (
        <div className="mb-5 rounded-xl border border-[#f5d27b] bg-[#fffbeb] p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#b54708] shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed text-[#7a2e0e]">
            <div className="font-bold mb-1">{t.smtpWarningTitle}</div>
            <div>{t.smtpWarningDesc}</div>
          </div>
        </div>
      )}

      {step === 'form' && (
        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label htmlFor="reg-fullname" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.fullNameLabel}
            </label>
            <input
              id="reg-fullname"
              type="text"
              className="hj-input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t.fullNamePlaceholder}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-username" className="block text-sm font-semibold text-[#264436] mb-1.5">
                {t.regUsernameLabel}
              </label>
              <input
                id="reg-username"
                type="text"
                autoComplete="username"
                dir="ltr"
                className="hj-input text-start"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t.regUsernamePlaceholder}
                required
              />
            </div>

            <div>
              <label htmlFor="reg-mobile" className="block text-sm font-semibold text-[#264436] mb-1.5">
                {t.mobileLabel}
              </label>
              <input
                id="reg-mobile"
                type="tel"
                dir="ltr"
                className="hj-input text-start"
                value={mobilePhone}
                onChange={(e) => setMobilePhone(e.target.value)}
                placeholder={t.mobilePlaceholder}
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.emailLabel}
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              dir="ltr"
              className="hj-input text-start"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              required
            />
          </div>

          <div>
            <label htmlFor="reg-grade" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.gradeLabel}
            </label>
            <select
              id="reg-grade"
              className="hj-input"
              value={academicGrade}
              onChange={(e) => setAcademicGrade(e.target.value as AcademicGrade)}
              required
            >
              <option value="">{t.gradeSelectPlaceholder}</option>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {gradeLabels[lang][g]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-pw" className="block text-sm font-semibold text-[#264436] mb-1.5">
                {t.passwordLabel}
              </label>
              <input
                id="reg-pw"
                type="password"
                autoComplete="new-password"
                dir="ltr"
                className="hj-input text-start"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="reg-confirm" className="block text-sm font-semibold text-[#264436] mb-1.5">
                {t.confirmPasswordLabel}
              </label>
              <input
                id="reg-confirm"
                type="password"
                autoComplete="new-password"
                dir="ltr"
                className="hj-input text-start"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <PasswordChecklist lang={lang} password={password} username={username} />

          {error && (
            <p role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-xl px-3.5 py-2.5 m-0">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting} className="hj-btn-primary w-full">
            <UserPlus className="w-4 h-4" />
            <span>{submitting ? t.regSubmitting : t.regSubmitBtn}</span>
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep('verify');
              }}
              className="text-xs font-semibold text-[#397b59] hover:text-[#24573d] hover:underline bg-transparent border-0 cursor-pointer"
            >
              {t.haveVerifyCodeBtn}
            </button>
          </div>
        </form>
      )}

      {step === 'verify' && (
        <form onSubmit={handleVerify} className="space-y-4">
          {notice && (
            <div className="flex items-center gap-2 text-sm text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-xl px-3.5 py-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#397b59] shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div>
            <label htmlFor="verify-student-email" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.emailLabel}
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="verify-student-email"
                type="email"
                dir="ltr"
                className="hj-input flex-1 text-start"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={handleResend}
                disabled={resending || cooldown > 0 || !email.trim()}
                className="hj-btn-secondary shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>
                  {resending
                    ? t.sendingOtp
                    : cooldown > 0
                      ? `${t.resendIn} ${cooldown}${t.seconds}`
                      : t.resendOtpBtn}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="verify-student-otp" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.otpLabel}
            </label>
            <input
              id="verify-student-otp"
              type="text"
              inputMode="numeric"
              maxLength={6}
              dir="ltr"
              className="hj-input text-center font-mono text-xl tracking-[0.45em]"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={t.otpPlaceholder}
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-xl px-3.5 py-2.5 m-0">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting || otpCode.length !== 6} className="hj-btn-primary w-full">
            <CheckCircle2 className="w-4 h-4" />
            <span>{submitting ? t.verifyingOtp : t.verifyOtpBtn}</span>
          </button>
        </form>
      )}

      {step === 'pending' && (
        <div className="text-center py-4 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#eef7f1] text-[#397b59] flex items-center justify-center mx-auto border border-[#d7eade]">
            <Clock className="w-7 h-7" />
          </div>
          <div className="text-sm text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-xl px-4 py-3 leading-relaxed">
            {t.regPendingDesc}
          </div>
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
