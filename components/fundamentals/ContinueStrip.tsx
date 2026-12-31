import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, PlayCircle } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import { useProgressTick } from '../../hooks/useCourseProgress';
import { carryOn, type CourseStanding } from '../../services/courseNav';
import ModuleActionButton from './ModuleActionButton';

/* ─── Where you are, and the way on ───
 *
 * At the top of every island and every course: how far the learner has come,
 * and one button to the first lesson they have not finished. It is worked out
 * from the progress the server holds, so it opens the same lesson on every
 * device.
 */

/** A title short enough to sit in a button beside the summary. */
const shortTitle = (s: string, max = 40) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

interface ContinueStripProps {
  /** The line that says how far: counts, units, XP, whatever the page keeps. */
  children: React.ReactNode;
  count: number;
  total: number;
  /** The first lesson not finished. Null once there is none. */
  next: { title: string; route: string } | null;
  /** Said in place of the button once there is nothing left. */
  doneLabel: string;
}

const ContinueStrip: React.FC<ContinueStripProps> = ({ children, count, total, next, doneLabel }) => {
  const navigate = useNavigate();
  const { lang } = useLang();
  const ar = lang === 'ar';
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[#263248] bg-[#121a2a] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-[#9aa5bf]">{children}</p>
        <div
          className="mt-2.5 h-2 max-w-md overflow-hidden rounded-full bg-[#0a0f18]"
          role="progressbar"
          aria-label={ar ? 'التقدم' : 'Progress'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#00a859] to-[#9fef00] transition-all duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      {next ? (
        <ModuleActionButton onClick={() => navigate(next.route)} icon={<PlayCircle size={17} />}>
          {count === 0 ? (ar ? 'ابدأ: ' : 'Start: ') : ar ? 'تابع: ' : 'Continue: '}
          <span dir="auto">{shortTitle(next.title)}</span>
        </ModuleActionButton>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#00a859]">
          <Check size={16} /> {doneLabel}
        </span>
      )}
    </div>
  );
};

/** The dot between two parts of the summary. */
export const StripDot = () => <span className="mx-2 text-[#4d5a73]" aria-hidden>·</span>;

/**
 * The strip for an island that holds several courses. It speaks for one of
 * them: the one last opened, or the first with lessons left when none is
 * underway. Nothing is drawn on an island with no lessons in it.
 */
export const IslandContinue: React.FC<{ read: () => CourseStanding[] }> = ({ read }) => {
  const { lang } = useLang();
  const ar = lang === 'ar';
  useProgressTick();
  const courses = read().filter((c) => c.total > 0);
  if (courses.length === 0) return null;

  const course = carryOn(courses);
  const all = {
    count: courses.reduce((n, c) => n + c.count, 0),
    total: courses.reduce((n, c) => n + c.total, 0),
  };
  const { count, total } = course ?? all;

  return (
    <ContinueStrip
      count={count}
      total={total}
      next={course?.next ? { title: course.next.title[lang] || course.next.title.en, route: course.next.route } : null}
      doneLabel={ar ? 'أكملت كل ما هنا' : 'Everything here is done'}
    >
      {course && (
        <>
          <span className="font-semibold text-[#f3f6ff]" dir="auto">{course.name[lang] || course.name.en}</span>
          <StripDot />
        </>
      )}
      {ar ? (
        <>
          الدروس: <span className="font-semibold text-[#f3f6ff]">{count}</span> من {total}
        </>
      ) : (
        <>
          <span className="font-semibold text-[#f3f6ff]">{count}</span> of {total} lessons
        </>
      )}
    </ContinueStrip>
  );
};

export default ContinueStrip;
