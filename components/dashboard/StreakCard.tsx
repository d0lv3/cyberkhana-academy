import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { STREAK_BREAKPOINTS, type StreakInfo } from '../../services/streakService';
import { dayCount } from './counts';
import { Panel, TextButton } from './Panel';
import StreakDays from './StreakDays';

/* ─── The daily streak ───
 *
 * How long the run is, what today still needs, this week, and the goal the
 * learner set. The month and the goals to choose from open when asked for.
 */

/** What today still needs. Neither language says "more" before there is
 *  anything to be more than, or "keep" before there is a streak to keep. */
function todayLine(ar: boolean, { current, todayCount, todayDone, dailyGoal }: StreakInfo): string {
  if (todayDone) return ar ? 'اكتمل نشاط اليوم.' : 'Today is done.';
  const left = dailyGoal - todayCount;
  const more = todayCount > 0;
  if (ar) {
    const what: Record<number, string> = {
      1: more ? 'نشاطا واحدا آخر' : 'نشاطا واحدا',
      2: more ? 'نشاطين آخرين' : 'نشاطين',
      3: 'ثلاثة أنشطة',
    };
    return `أكمل ${what[left] ?? `${left} أنشطة`} اليوم ${current > 0 ? 'للحفاظ على التتابع' : 'لتبدأ التتابع'}.`;
  }
  return `Finish ${left}${more ? ' more' : ''} ${left === 1 ? 'activity' : 'activities'} today to ${current > 0 ? 'keep it going' : 'start a streak'}.`;
}

function goalLine(ar: boolean, current: number, goal: number): string {
  if (current >= goal) return ar ? `بلغت هدفك: ${dayCount('ar', goal)}` : `${goal}-day goal reached`;
  return ar ? `الهدف ${dayCount('ar', goal)}، بقي ${dayCount('ar', goal - current)}` : `${goal}-day goal, ${goal - current} to go`;
}

const StreakCard: React.FC<{ streak: StreakInfo }> = ({ streak }) => {
  const { lang } = useLang();
  const { user, updateProfile } = useAuth();
  const ar = lang === 'ar';
  const goal = user?.streakGoal ?? null;
  const [month, setMonth] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);

  const chooseGoal = async (days: number) => {
    setSaving(true);
    try {
      await updateProfile({ streakGoal: days });
      setPicking(false);
    } catch {
      /* The server refused it: the goal stays what it was. */
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel
      title={ar ? 'التتابع اليومي' : 'Daily streak'}
      action={
        <TextButton onClick={() => setMonth((m) => !m)} aria-expanded={month}>
          {month ? (ar ? 'هذا الأسبوع' : 'This week') : ar ? 'الشهر كاملا' : 'Full month'}
        </TextButton>
      }
    >
      <p className="text-2xl font-black leading-none text-[#f3f6ff]">{dayCount(lang, streak.current)}</p>
      <p className="mt-2 text-sm text-[#8592ad]">{todayLine(ar, streak)}</p>

      <div className="mt-5">
        <StreakDays week={streak.week} days={streak.days} month={month} lang={lang} />
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-4 text-sm text-[#8592ad]">
        <p>{picking ? (ar ? 'اختر هدفك' : 'Pick a goal') : goal === null ? (ar ? 'لم تحدد هدفا' : 'No goal set') : goalLine(ar, streak.current, goal)}</p>
        <TextButton onClick={() => setPicking((p) => !p)} aria-expanded={picking}>
          {picking ? (ar ? 'إلغاء' : 'Cancel') : goal === null ? (ar ? 'حدد هدفا' : 'Set a goal') : ar ? 'تغيير' : 'Change'}
        </TextButton>
      </div>
      {picking && (
        <ul className="mt-2 divide-y divide-[#1b2539]">
          {STREAK_BREAKPOINTS.map((b) => (
            <li key={b.days}>
              <button
                type="button"
                disabled={saving}
                aria-pressed={goal === b.days}
                onClick={() => chooseGoal(b.days)}
                className={`flex w-full items-baseline justify-between rounded-md py-2.5 text-sm transition-colors hover:text-[#f3f6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 disabled:opacity-50 ${
                  goal === b.days ? 'font-semibold text-[#f3f6ff]' : 'text-[#d2d7e3]'
                }`}
              >
                {dayCount(lang, b.days)}
                <span dir="ltr" className="tabular-nums text-[#8592ad]">
                  +{b.points.toLocaleString('en-US')} XP
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};

export default StreakCard;
