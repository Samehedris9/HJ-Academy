import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  apiRequest,
  setCsrfToken,
  type AuthSessionResponse,
  type AuthStatusResponse,
  type AuthUser,
  type SetupStep,
} from './lib/api.ts';
import { copy, readInitialLang, saveLang, type Lang } from './lib/i18n.ts';
import { AdminHomeView } from './components/AdminHomeView.tsx';
import { EmailVerifyStep } from './components/EmailVerifyStep.tsx';
import { LoginView } from './components/LoginView.tsx';
import { PasswordChangeStep } from './components/PasswordChangeStep.tsx';
import { PasswordResetView } from './components/PasswordResetView.tsx';
import { PortalShell } from './components/PortalShell.tsx';
import { StudentPortalView } from './components/StudentPortalView.tsx';
import { StudentRegisterView } from './components/StudentRegisterView.tsx';
import { TeacherHomeView } from './components/TeacherHomeView.tsx';

export default function App() {
  const [lang, setLang] = useState<Lang>(() => readInitialLang());
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'login' | 'reset' | 'register'>('login');
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [nextStep, setNextStep] = useState<SetupStep>('ready');
  const [smtpConfigured, setSmtpConfigured] = useState(false);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    saveLang(lang);
  }, [lang]);

  const bootstrapSession = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, meRes] = await Promise.all([
        apiRequest<AuthStatusResponse>('/api/auth/status'),
        apiRequest<AuthSessionResponse>('/api/auth/me'),
      ]);
      setStatus(statusRes);
      setSmtpConfigured(Boolean(meRes.smtpConfigured ?? statusRes.smtpConfigured));
      if (meRes.authenticated && meRes.user) {
        setUser(meRes.user);
        setNextStep(meRes.nextStep ?? 'ready');
      } else {
        setUser(null);
        setCsrfToken(null);
      }
    } catch {
      setUser(null);
      setCsrfToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  const handleToggleLang = () => {
    setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
  };

  const handleAuthenticated = (session: AuthSessionResponse) => {
    if (session.user) {
      setUser(session.user);
      setNextStep(session.nextStep ?? 'ready');
      if (typeof session.smtpConfigured === 'boolean') {
        setSmtpConfigured(session.smtpConfigured);
      }
      setStatus((prev) =>
        prev ? { ...prev, adminBootstrapped: true, needsInitialSetup: false } : prev,
      );
      setView('login');
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local state regardless
    }
    setUser(null);
    setCsrfToken(null);
    setNextStep('ready');
    setView('login');
  };

  const t = copy[lang];
  const isWide = Boolean(user && nextStep === 'ready');

  return (
    <PortalShell
      lang={lang}
      onToggleLang={handleToggleLang}
      onLogout={user ? handleLogout : undefined}
      wide={isWide}
    >
      {loading ? (
        <div className="hj-card p-10 text-center flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 text-[#397b59] animate-spin" />
          <p className="text-sm text-[#415e4f] m-0">{t.loading}</p>
        </div>
      ) : !user ? (
        view === 'reset' ? (
          <PasswordResetView lang={lang} onBack={() => setView('login')} />
        ) : view === 'register' ? (
          <StudentRegisterView
            lang={lang}
            smtpConfigured={smtpConfigured}
            onBack={() => setView('login')}
          />
        ) : (
          <LoginView
            lang={lang}
            needsInitialSetup={Boolean(status?.needsInitialSetup)}
            onAuthenticated={handleAuthenticated}
            onOpenReset={() => setView('reset')}
            onOpenRegister={() => setView('register')}
          />
        )
      ) : nextStep === 'verify_email' ? (
        <EmailVerifyStep
          lang={lang}
          pendingEmail={user.pendingEmail}
          smtpConfigured={smtpConfigured}
          onVerified={(res) => {
            if (res.user) setUser(res.user);
            setNextStep(res.nextStep ?? 'change_password');
          }}
        />
      ) : nextStep === 'change_password' ? (
        <PasswordChangeStep
          lang={lang}
          username={user.username}
          onChanged={(res) => {
            if (res.user) setUser(res.user);
            setNextStep(res.nextStep ?? 'ready');
          }}
        />
      ) : user.role === 'admin' ? (
        <AdminHomeView
          lang={lang}
          user={user}
          onSessionExpired={() => {
            setUser(null);
            setCsrfToken(null);
          }}
        />
      ) : user.role === 'teacher' ? (
        <TeacherHomeView
          lang={lang}
          user={user}
          onSessionExpired={() => {
            setUser(null);
            setCsrfToken(null);
          }}
          onUserUpdated={(fullName) => {
            setUser((prev) => (prev ? { ...prev, fullName } : prev));
          }}
        />
      ) : (
        <StudentPortalView
          lang={lang}
          user={user}
          onSessionExpired={() => {
            setUser(null);
            setCsrfToken(null);
          }}
          onUserUpdated={(fullName) => {
            setUser((prev) => (prev ? { ...prev, fullName } : prev));
          }}
        />
      )}
    </PortalShell>
  );
}
