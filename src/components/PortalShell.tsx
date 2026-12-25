import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Globe, LogOut, ShieldCheck } from 'lucide-react';
import { copy, type Lang } from '../lib/i18n.ts';

interface PortalShellProps {
  lang: Lang;
  onToggleLang: () => void;
  onLogout?: () => void;
  children: ReactNode;
  wide?: boolean;
}

export function PortalShell({
  lang,
  onToggleLang,
  onLogout,
  children,
  wide = false,
}: PortalShellProps) {
  const t = copy[lang];
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-screen flex flex-col bg-[#f5fbf7] text-[#1c3a2c]">
      <header className="sticky top-0 z-20 border-b border-[#dfeee4] bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a
            href="/dashboard"
            className="flex items-center gap-3 text-[#1c3a2c] no-underline group"
          >
            <div className="w-10 h-10 rounded-xl bg-[#397b59] text-white flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:-translate-y-0.5">
              <ShieldCheck className="w-5 h-5" strokeWidth={2.2} />
            </div>
            <div className="leading-tight">
              <div className="hj-display font-black text-base tracking-tight text-[#24573d]">
                HJ Academy
              </div>
              <div className="text-xs text-[#4f6f60]">{t.brandSubtitle}</div>
            </div>
          </a>

          <div className="flex items-center gap-2 sm:gap-3">
            <a
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#397b59] hover:text-[#24573d] px-3 py-2 rounded-full hover:bg-[#eef7f1] transition-colors"
            >
              <BackIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t.backToSite}</span>
            </a>

            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-[#c9ded3] bg-white text-xs font-bold text-[#24573d] hover:bg-[#eef7f1] cursor-pointer transition-colors"
              aria-label="Switch language"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{t.langSwitch}</span>
            </button>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-[#f2c8c4] bg-[#fef3f2] text-xs font-semibold text-[#b42318] hover:bg-[#fee4e2] cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.signOut}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full px-4 sm:px-6 py-8 sm:py-12">
        <div className={`mx-auto ${wide ? 'max-w-6xl' : 'max-w-lg'}`}>
          {children}
        </div>
      </main>

      <footer className="border-t border-[#dfeee4] bg-white py-4 px-6 text-center text-xs text-[#4f6f60]">
        © {new Date().getFullYear()} HJ Academy — Sameh Edris
      </footer>
    </div>
  );
}
