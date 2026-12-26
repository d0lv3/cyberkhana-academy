import React from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import type { Spotlight } from '../../backend/src/shared/spotlight';
import { secondaryButton } from './Panel';
import type { SpotlightTarget } from './spotlightTarget';

const LABEL = {
  new: { path: { en: 'New path', ar: 'مسار جديد' }, module: { en: 'New module', ar: 'وحدة جديدة' } },
  recommended: { path: { en: 'Recommended path', ar: 'مسار مقترح' }, module: { en: 'Recommended module', ar: 'وحدة مقترحة' } },
} as const;

interface Props {
  spotlight: Pick<Spotlight, 'label' | 'message'>;
  target: SpotlightTarget;
  lang: 'en' | 'ar';
  /** Close it for good. Absent in the admin's preview. */
  onDismiss?: () => void;
  /** Drawn in the admin editor: no link. */
  preview?: boolean;
}

const pick = (t: { en?: string; ar?: string } | undefined, lang: 'en' | 'ar') =>
  (lang === 'ar' ? t?.ar || t?.en : t?.en || t?.ar) ?? '';

/**
 * The course an admin has put in front of every member. One line of their
 * own words, or the course's description when they wrote none, and a button
 * that says what this member would do next: start it, carry on, or see the
 * plans that include it.
 */
const SpotlightCard: React.FC<Props> = ({ spotlight, target, lang, onDismiss, preview }) => {
  const ar = lang === 'ar';
  const label = LABEL[spotlight.label][target.kind === 'path' ? 'path' : 'module'];
  const message = pick(spotlight.message, lang) || pick(target.description, lang);
  const action = target.locked
    ? ar ? 'عرض الخطط' : 'See plans'
    : target.state === 'started'
      ? ar ? 'تابع' : 'Continue'
      : ar ? 'ابدأ' : 'Start';

  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-[#8592ad]">{label[lang]}</span>
        {/* Direction on an inner span: the block keeps the page's alignment,
            the text gets its own direction (an English title in Arabic). */}
        <span className="mt-1 block truncate text-base font-bold text-[#f3f6ff]">
          <span dir="auto">{pick(target.title, lang)}</span>
        </span>
        {message && (
          <span className="mt-1 line-clamp-2 text-sm text-[#8592ad]">
            <span dir="auto">{message}</span>
          </span>
        )}
      </span>
      <span className={`${secondaryButton} max-sm:hidden group-hover:border-[#8592ad]`}>{action}</span>
    </>
  );

  /* The one box on the dashboard, because it is the one thing on it that
     somebody else put there. */
  const shell =
    'group flex w-full items-center gap-6 rounded-2xl border border-[#263248] bg-[#121a2a] p-5 pe-14 text-start transition-colors';

  return (
    <section aria-label={ar ? 'مختار للأعضاء' : 'Spotlight'} className="relative">
      {preview ? (
        <div className={shell}>{body}</div>
      ) : (
        <Link
          to={target.route}
          className={`${shell} focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50`}
          aria-label={`${action}: ${pick(target.title, lang)}`}
        >
          {body}
        </Link>
      )}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={ar ? 'إغلاق' : 'Close'}
          title={ar ? 'إغلاق' : 'Close'}
          className="absolute end-2 top-2 flex h-9 w-9 items-center justify-center rounded-lg text-[#8592ad] transition-colors hover:text-[#f3f6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 touch:h-11 touch:w-11"
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </section>
  );
};

export default SpotlightCard;
