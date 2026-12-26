import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DAILY_ACTIVITY_GOAL, dayKeyOf, type StudyDays } from '../../backend/src/shared/streak';
import type { StreakInfo } from '../../services/streakService';

/* ─── The streak's days ───
 *
 * One calendar with two sizes: this week's row, and the whole month when it is
 * asked for. The month steps back through the record, which the server keeps
 * for 400 days, and stops at the current one.
 *
 * A calendar is a layout Arabic has its own version of, so it follows the
 * page: the week starts on the right and the arrows swap over with it.
 */

const MONTHS: Record<'en' | 'ar', string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
};

/** Monday first. */
const WEEKDAYS: Record<'en' | 'ar', string[]> = {
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  ar: ['ن', 'ث', 'ر', 'خ', 'ج', 'س', 'ح'],
};

/** How far back the record goes, as a count of whole months. */
const MONTHS_BACK = 13;

interface Day {
  key: string;
  count: number;
  isToday: boolean;
  isFuture: boolean;
}

/** Three states and no more: a day that counted, one that was started, and one
 *  that was not used. A day still to come has no tile. */
const tile = (d: Day) =>
  d.isFuture
    ? 'text-[#5b6884]'
    : d.count >= DAILY_ACTIVITY_GOAL
      ? 'bg-[#00a859] font-semibold text-[#06210e]'
      : d.count > 0
        ? 'bg-[#12402c] text-[#d2d7e3]'
        : 'bg-[#1b2539] text-[#8592ad]';

const activities = (ar: boolean, n: number) => (ar ? `${n} نشاط` : `${n} ${n === 1 ? 'activity' : 'activities'}`);

const StreakDays: React.FC<{ week: StreakInfo['week']; days: StudyDays; month: boolean; lang: 'en' | 'ar' }> = ({ week, days, month, lang }) => {
  const ar = lang === 'ar';
  /** Months back from the current one; 0 is this month. */
  const [back, setBack] = useState(0);

  const view = useMemo(() => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const todayKey = dayKeyOf(now);
    /* Day 0 of the next month is the last day of this one. */
    const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return {
      name: MONTHS[lang][first.getMonth()],
      year: first.getFullYear(),
      /* Blanks before the 1st, so the month starts on its real weekday. */
      leading: (first.getDay() + 6) % 7,
      cells: Array.from({ length }, (_, i): Day => {
        const key = dayKeyOf(new Date(first.getFullYear(), first.getMonth(), i + 1));
        return { key, count: days[key] ?? 0, isToday: key === todayKey, isFuture: key > todayKey };
      }),
    };
  }, [days, back, lang]);

  const step = (by: number, label: string, Icon: React.ElementType, disabled: boolean) => (
    <button
      type="button"
      onClick={() => setBack((b) => b + by)}
      disabled={disabled}
      aria-label={label}
      className="flex h-8 w-8 items-center justify-center rounded-md text-[#8592ad] transition-colors hover:text-[#f3f6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 disabled:opacity-30 disabled:hover:text-[#8592ad] touch:h-11 touch:w-11"
    >
      <Icon size={16} aria-hidden />
    </button>
  );

  return (
    <div>
      {month && (
        <div className="-me-2 mb-2 flex items-center justify-between">
          <p className="text-sm font-medium text-[#d2d7e3]">
            {view.name} <span dir="ltr">{view.year}</span>
          </p>
          <div className="flex">
            {step(1, ar ? 'الشهر السابق' : 'Previous month', ar ? ChevronRight : ChevronLeft, back >= MONTHS_BACK)}
            {step(-1, ar ? 'الشهر التالي' : 'Next month', ar ? ChevronLeft : ChevronRight, back === 0)}
          </div>
        </div>
      )}
      <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
        {WEEKDAYS[lang].map((d) => (
          <span key={d} className="pb-0.5 text-[#8592ad]">
            {d}
          </span>
        ))}
        {month && Array.from({ length: view.leading }, (_, i) => <span key={`blank-${i}`} />)}
        {(month ? view.cells : week).map((d) => (
          <span
            key={d.key}
            title={`${d.key}: ${activities(ar, d.count)}`}
            aria-current={d.isToday ? 'date' : undefined}
            className={`flex h-9 items-center justify-center rounded-lg tabular-nums ${tile(d)}`}
            /* Drawn inside the tile, so marking today cannot nudge the grid. */
            style={d.isToday ? { boxShadow: 'inset 0 0 0 2px #f3f6ff' } : undefined}
          >
            <span dir="ltr">{Number(d.key.slice(8))}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

export default StreakDays;
