import { type FormEvent, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail, Send } from 'lucide-react';
import { ApiError, apiRequest, type AuthSessionResponse } from '../lib/api.ts';
import { copy, formatApiError, type Lang } from '../lib/i18n.ts';

interface EmailVerifyStepProps {
  lang: Lang;
  pendingEmail: string | null;
  smtpConfigured: boolean;
  onVerified: (res: Partial<AuthSessionResponse>) => void;
}

export function EmailVerifyStep({
  lang,
  pendingEmail,
  smtpConfigured,
  onVerified,
}: EmailVerifyStepProps) {
  const t = copy[lang];
  const [email, setEmail] = useState(pendingEmail ?? '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(Boolean(pendingEmail));
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleRequestOtp = async () => {
    setError(null);
    setNotice(null);
    setSending(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        cooldownSec: number;
        targetEmail: string;
      }>('/api/auth/admin/request-email-otp', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setCodeSent(true);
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
      setSending(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setVerifying(true);
    try {
      const res = await apiRequest<AuthSessionResponse>('/api/auth/admin/verify-email-otp', {
        method: 'POST',
        body: { code: code.trim() },
      });
      onVerified(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(formatApiError(lang, err.payload.error, err.payload));
      } else {
        setError(formatApiError(lang, 'network_error'));
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <section className="hj-card p-6 sm:p-8">
      <div className="mb-6">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#397b59] bg-[#eef7f1] border border-[#d7eade] px-3 py-1 rounded-full mb-3">
          <Mail className="w-3.5 h-3.5" />
          <span>{t.verifyEyebrow}</span>
        </span>
        <h1 className="hj-display text-2xl sm:text-3xl font-black text-[#1c3a2c] m-0">
          {t.verifyTitle}
        </h1>
        <p className="text-sm text-[#415e4f] mt-2 mb-0 leading-relaxed">{t.verifySubtitle}</p>
      </div>

      {!smtpConfigured && (
        <div className="mb-5 rounded-xl border border-[#f5d27b] bg-[#fffbeb] p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#b54708] shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed text-[#7a2e0e]">
            <div className="font-bold mb-1">{t.smtpWarningTitle}</div>
            <div>{t.smtpWarningDesc}</div>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label htmlFor="hj-verify-email" className="block text-sm font-semibold text-[#264436] mb-1.5">
            {t.emailLabel}
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="hj-verify-email"
              type="email"
              dir="ltr"
              className="hj-input flex-1 text-start"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              required
            />
            <button
              type="button"
              onClick={handleRequestOtp}
              disabled={sending || cooldown > 0 || !email.trim()}
              className="hj-btn-secondary shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>
                {sending
                  ? t.sendingOtp
                  : cooldown > 0
                    ? `${t.resendIn} ${cooldown}${t.seconds}`
                    : codeSent
                      ? t.resendOtpBtn
                      : t.sendOtpBtn}
              </span>
            </button>
          </div>
        </div>

        {notice && (
          <div className="flex items-center gap-2 text-sm text-[#24573d] bg-[#eef7f1] border border-[#c9ded3] rounded-xl px-3.5 py-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#397b59] shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4 pt-2 border-t border-[#dfeee4]">
          <div>
            <label htmlFor="hj-otp-code" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.otpLabel}
            </label>
            <input
              id="hj-otp-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              dir="ltr"
              className="hj-input text-center font-mono text-xl tracking-[0.45em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={t.otpPlaceholder}
              required
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-xl px-3.5 py-2.5 m-0"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={verifying || code.length !== 6}
            className="hj-btn-primary w-full"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{verifying ? t.verifyingOtp : t.verifyOtpBtn}</span>
          </button>
        </form>
      </div>
    </section>
  );
}
