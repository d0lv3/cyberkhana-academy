import React from 'react';
import { Check } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';

/* ─── Progress on a card ───
 *
 * The same two marks on every card in Fundamentals: a line that fills while a
 * course is underway, and a tick in the corner once it is finished. A course
 * not started yet carries neither, so the cards that say something are the
 * ones the learner has been in.
 */

/** The tick in the corner of a finished lesson, module or language. */
export const DoneMark: React.FC = () => {
  const { lang } = useLang();
  const label = lang === 'ar' ? 'مكتمل' : 'Completed';
  return (
    <span
      role="img"
      className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#00a859] text-[#0d1117]"
      title={label}
      aria-label={label}
    >
      <Check size={14} strokeWidth={3} />
    </span>
  );
};

/** How far through a course that has been started and not finished. */
const CardProgress: React.FC<{ count: number; total: number }> = ({ count, total }) => {
  const { lang } = useLang();
  if (count <= 0 || count >= total) return null;
  return (
    <div className="mt-3 flex items-center gap-2.5">
      <span
        role="progressbar"
        aria-label={lang === 'ar' ? 'الدروس المكتملة' : 'Lessons finished'}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={count}
        className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#263248]"
      >
        <span
          className="block h-full rounded-full bg-gradient-to-r from-[#00a859] to-[#9fef00]"
          style={{ width: `${(count / total) * 100}%` }}
        />
      </span>
      <span className="text-[11px] font-semibold tabular-nums text-[#d2d7e3]" dir="ltr">
        {count}/{total}
      </span>
    </div>
  );
};

export default CardProgress;
