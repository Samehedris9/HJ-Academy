import { type FormEvent, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import { ApiError, apiRequest, type AuthSessionResponse } from '../lib/api.ts';
import { copy, formatApiError, type Lang } from '../lib/i18n.ts';
import { PasswordChecklist } from './PasswordChecklist.tsx';

interface LoginViewProps {
  lang: Lang;
  needsInitialSetup: boolean;
  onAuthenticated: (session: AuthSessionResponse) => void;
  onOpenReset: () => void;
  onOpenRegister: () => void;
}

export function LoginView({
  lang,
  needsInitialSetup,
  onAuthenticated,
  onOpenReset,
  onOpenRegister,
}: LoginViewProps) {
  const t = copy[lang];
  const [username, setUsername] = useState('Supersameh');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (needsInitialSetup) {
        const res = await apiRequest<AuthSessionResponse>('/api/auth/bootstrap-claim', {
          method: 'POST',
          body: { password, confirmPassword },
        });
        onAuthenticated(res);
      } else {
        const res = await apiRequest<AuthSessionResponse>('/api/auth/login', {
          method: 'POST',
          body: { username: username.trim(), password },
        });
        onAuthenticated(res);
      }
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
          {needsInitialSetup ? <ShieldAlert className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          <span>{needsInitialSetup ? t.setupBannerTitle : t.loginEyebrow}</span>
        </span>
        <h1 className="hj-display text-2xl sm:text-3xl font-black text-[#1c3a2c] m-0 leading-tight">
          {needsInitialSetup ? t.setupBannerTitle : t.loginTitle}
        </h1>
        <p className="text-sm text-[#415e4f] mt-2 mb-0 leading-relaxed">
          {needsInitialSetup ? t.setupBannerDesc : t.loginSubtitle}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {!needsInitialSetup ? (
          <div>
            <label htmlFor="hj-username" className="block text-sm font-semibold text-[#264436] mb-1.5">
              {t.usernameLabel}
            </label>
            <input
              id="hj-username"
              type="text"
              autoComplete="username"
              dir="ltr"
              className="hj-input text-start"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t.usernamePlaceholder}
              required
            />
          </div>
        ) : (
          <div className="rounded-xl border border-[#d7eade] bg-[#eef7f1] px-4 py-3 text-sm text-[#24573d]">
            <span className="font-semibold">Admin Username:</span>{' '}
            <span dir="ltr" className="font-mono font-bold">
              Supersameh
            </span>
          </div>
        )}

        <div>
          <label htmlFor="hj-password" className="block text-sm font-semibold text-[#264436] mb-1.5">
            {t.passwordLabel}
          </label>
          <div className="relative">
            <input
              id="hj-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={needsInitialSetup ? 'new-password' : 'current-password'}
              dir="ltr"
              className="hj-input pe-11 text-start"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.passwordPlaceholder}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 end-0 px-3 flex items-center text-[#4f6f60] hover:text-[#1c3a2c] cursor-pointer"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {needsInitialSetup && (
          <>
            <div>
              <label htmlFor="hj-confirm" className="block text-sm font-semibold text-[#264436] mb-1.5">
                {t.confirmPasswordLabel}
              </label>
              <input
                id="hj-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                dir="ltr"
                className="hj-input text-start"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
            <PasswordChecklist lang={lang} password={password} username="Supersameh" />
          </>
        )}

        {error && (
          <p
            role="alert"
            className="text-sm text-[#b42318] bg-[#fef3f2] border border-[#f2c8c4] rounded-xl px-3.5 py-2.5 m-0"
          >
            {error}
          </p>
        )}

        <button type="submit" disabled={submitting} className="hj-btn-primary w-full">
          <KeyRound className="w-4 h-4" />
          <span>
            {submitting
              ? t.signingIn
              : needsInitialSetup
                ? t.setupBtn
                : t.signInBtn}
          </span>
        </button>

        {!needsInitialSetup && (
          <div className="pt-2 space-y-2 text-center">
            <button
              type="button"
              onClick={onOpenReset}
              className="text-sm font-medium text-[#397b59] hover:text-[#24573d] hover:underline cursor-pointer bg-transparent border-0"
            >
              {t.forgotPassword}
            </button>
            <div className="pt-2 border-t border-[#dfeee4]">
              <button
                type="button"
                onClick={onOpenRegister}
                className="text-sm font-bold text-[#24573d] hover:text-[#397b59] hover:underline cursor-pointer bg-transparent border-0"
              >
                {t.registerStudentLink}
              </button>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}
