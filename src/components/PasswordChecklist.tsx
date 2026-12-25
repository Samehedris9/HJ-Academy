import { Check, Circle } from 'lucide-react';
import { copy, type Lang } from '../lib/i18n.ts';

interface PasswordChecklistProps {
  lang: Lang;
  password: string;
  username?: string;
}

export function PasswordChecklist({ lang, password, username }: PasswordChecklistProps) {
  const t = copy[lang];
  const rules = [
    { key: 'len', label: t.pwRuleLength, ok: password.length >= 10 },
    { key: 'upper', label: t.pwRuleUpper, ok: /[A-Z]/.test(password) },
    { key: 'lower', label: t.pwRuleLower, ok: /[a-z]/.test(password) },
    { key: 'digit', label: t.pwRuleDigit, ok: /[0-9]/.test(password) },
    { key: 'symbol', label: t.pwRuleSymbol, ok: /[^A-Za-z0-9]/.test(password) },
    {
      key: 'nouser',
      label: t.pwRuleNoUser,
      ok:
        password.length > 0 &&
        (!username || !password.toLowerCase().includes(username.trim().toLowerCase())),
    },
  ];

  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs bg-[#f5fbf7] border border-[#d7eade] rounded-xl p-3 m-0 list-none">
      {rules.map((rule) => (
        <li
          key={rule.key}
          className={`flex items-center gap-1.5 ${
            rule.ok ? 'text-[#24573d] font-medium' : 'text-[#4f6f60]'
          }`}
        >
          {rule.ok ? (
            <Check className="w-3.5 h-3.5 text-[#397b59] shrink-0" strokeWidth={2.5} />
          ) : (
            <Circle className="w-3 h-3 text-[#9cb9a9] shrink-0" />
          )}
          <span>{rule.label}</span>
        </li>
      ))}
    </ul>
  );
}
