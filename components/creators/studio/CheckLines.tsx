import React from 'react';
import { CircleAlert, CircleCheck, CircleDashed } from 'lucide-react';
import { useLang } from '../../../contexts/LangContext';
import type { Check } from './checks';

/** The checks, one to a line. What must be done is amber, what is only worth
 *  knowing is grey and says so, and what is done is green. */
const CheckLines: React.FC<{ checks: Check[]; action?: (check: Check) => React.ReactNode; className?: string }> = ({
  checks,
  action,
  className = '',
}) => {
  const { lang } = useLang();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  return (
    <ul className={`space-y-1 ${className}`}>
      {checks.map((check) => {
        const Icon = check.ok ? CircleCheck : check.required ? CircleAlert : CircleDashed;
        const extra = !check.ok && action?.(check);
        return (
          <li key={check.id} className={`flex items-start gap-2.5 text-sm leading-6 ${extra ? 'min-h-[44px] items-center' : ''}`}>
            <Icon
              size={17}
              aria-hidden
              className={`flex-shrink-0 ${extra ? '' : 'mt-[3px]'}`}
              style={{ color: check.ok ? '#2fbf7d' : check.required ? '#f3a43a' : '#8592ad' }}
            />
            <span className={`min-w-0 flex-1 ${check.ok ? 'text-[#b4bcd0]' : 'text-[#e5e9f0]'}`}>
              {check.text}
              {!check.ok && !check.required && <span className="text-[#8592ad]"> ({t('optional', 'اختياري')})</span>}
              <span className="sr-only">
                {check.ok ? t('. Done', '. مكتمل') : check.required ? t('. Needed before publishing', '. مطلوب قبل النشر') : ''}
              </span>
            </span>
            {extra}
          </li>
        );
      })}
    </ul>
  );
};

export default CheckLines;
