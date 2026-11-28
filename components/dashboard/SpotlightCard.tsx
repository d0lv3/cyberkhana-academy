import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Layers, Lock, Route, Sparkles, Star, X } from 'lucide-react';
import type { Spotlight } from '../../backend/src/shared/spotlight';
import type { SpotlightTarget } from './spotlightTarget';

const LABEL = {
  new: { en: 'New', ar: 'جديد', color: '#9fef00', icon: Sparkles },
  recommended: { en: 'Recommended', ar: 'مقترح', color: '#60a5fa', icon: Star },
} as const;

interface Props {
  spotlight: Pick<Spotlight, 'label' | 'message'>;
  target: SpotlightTarget;
  lang: 'en' | 'ar';
  /** Close it for good. Absent in the admin's preview. */
  onDismiss?: () => void;
  /** Drawn in the admin editor: no link, no motion. */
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
  const label = LABEL[spotlight.label];
  const LabelIcon = label.icon;
  const KindIcon = target.kind === 'path' ? Route : Layers;
  const message = pick(spotlight.message, lang) || pick(target.description, lang);
  const action = target.locked
    ? ar ? 'عرض الخطط' : 'See plans'
    : target.state === 'started'
      ? ar ? 'تابع' : 'Continue'
      : ar ? 'ابدأ' : 'Start';

  const body = (
    <>
      <span
        className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl"
        style={{ backgroundColor: `${target.color}15`, border: `1px solid ${target.color}30` }}
      >
        <KindIcon size={18} style={{ color: target.color }} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
            style={{ color: label.color, backgroundColor: `${label.color}14`, border: `1px solid ${label.color}33` }}
          >
            <LabelIcon size={10} aria-hidden />
            {label[lang]}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8592ad]">
            {target.kind === 'path' ? (ar ? 'مسار' : 'Path') : ar ? 'وحدة' : 'Module'}
          </span>
          {target.state === 'started' && target.progress.total > 0 && (
            <span className="text-[11px] text-[#8592ad]" dir="ltr">
              {target.progress.done}/{target.progress.total}
            </span>
          )}
        </span>
        {/* Direction on an inner span: the block keeps the page's alignment,
            the text gets its own direction (an English title in Arabic). */}
        <span className="mt-1 block truncate text-base font-bold text-[#f3f6ff]">
          <span dir="auto">{pick(target.title, lang)}</span>
        </span>
        {message && (
          <span className="mt-0.5 block text-xs leading-relaxed text-[#9aa5bf] line-clamp-2">
            <span dir="auto">{message}</span>
          </span>
        )}
      </span>
      <span
        className="hidden flex-shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold sm:inline-flex"
        style={{ color: target.locked ? '#f3a43a' : '#00a859', backgroundColor: target.locked ? '#f3a43a14' : '#00a85914' }}
      >
        {target.locked && <Lock size={12} aria-hidden />}
        {action}
        {!target.locked && <ArrowRight size={14} className="rtl-flip" aria-hidden />}
      </span>
    </>
  );

  const shell =
    'group flex w-full items-center gap-4 rounded-2xl border border-[#263248] bg-[#121a2a] p-4 pe-12 text-start transition-all sm:p-5 sm:pe-14';

  return (
    <motion.section
      aria-label={ar ? 'مختار للأعضاء' : 'Spotlight'}
      className="relative"
      initial={preview ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.12, duration: 0.4 }}
    >
      {preview ? (
        <div className={shell}>{body}</div>
      ) : (
        <Link
          to={target.route}
          className={`${shell} hover:border-[#00a859]/40 hover:bg-[#141d2e] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50`}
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
          className="absolute end-2 top-2 flex h-9 w-9 items-center justify-center rounded-lg text-[#7c8aa6] transition-colors hover:bg-[#182235] hover:text-[#d2d7e3] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 touch:h-11 touch:w-11"
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </motion.section>
  );
};

export default SpotlightCard;
