import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import type { WayOn } from '../../services/courseNav';
import Button from '../ui/EnhancedButton';

/* ─── After the last lesson ───
 *
 * The end of a course says one of two things. Lessons left behind are listed,
 * each a press away, because reaching the end is not the same as finishing.
 * With none left, the course is done and the next one is offered by name.
 */

export interface LessonLeft {
  id: string;
  title: string;
}

/** Past this the list is a wall, and the course page shows it better. */
const SHOWN = 6;

const leftAr = (n: number) =>
  n === 1 ? 'بقي درس واحد' : n === 2 ? 'بقي درسان' : n <= 10 ? `بقيت ${n} دروس` : `بقي ${n} درسًا`;
const moreAr = (n: number) =>
  n === 1 ? 'ودرس آخر' : n === 2 ? 'ودرسان آخران' : n <= 10 ? `و${n} دروس أخرى` : `و${n} درسًا آخر`;

interface LessonEndingProps {
  course: { title: string; route: string };
  /** Lessons not finished yet, in the course's order. */
  left: LessonLeft[];
  /** What to take up next, once nothing is left. */
  next: WayOn | null;
  onOpen: (id: string) => void;
}

const LessonEnding: React.FC<LessonEndingProps> = ({ course, left, next, onOpen }) => {
  const navigate = useNavigate();
  const { lang } = useLang();
  const ar = lang === 'ar';
  const finished = left.length === 0;
  const hidden = left.length - SHOWN;
  const back = (
    <Button variant={finished && !next ? 'primary' : 'outline'} onClick={() => navigate(course.route)}>
      {ar ? 'صفحة المنهج' : 'Course page'}
    </Button>
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar bg-[#0d1117]">
      <section className="mx-auto flex min-h-full w-full max-w-lg flex-col justify-center px-4 py-10" aria-live="polite">
        {finished ? (
          <div className="text-center">
            <CheckCircle2 size={44} strokeWidth={1.6} className="mx-auto text-[#00a859]" aria-hidden />
            <h2 className="mt-4 text-2xl font-black text-[#f3f6ff]">
              {ar ? 'أكملت ' : 'You finished '}
              <span dir="auto">{course.title}</span>
            </h2>
            <p className="mt-2 text-sm text-[#9aa5bf]">
              {next
                ? ar ? 'لم يبقَ شيء هنا. هذه محطتك التالية.' : 'Nothing left here. This is your next stop.'
                : ar ? 'لم يبقَ شيء هنا.' : 'Nothing left here.'}
            </p>
            <div className="mt-6 flex flex-col-reverse justify-center gap-3 sm:flex-row">
              {back}
              {next && (
                <Button onClick={() => navigate(next.route)} rightIcon={<ChevronRight size={16} className="rtl-flip" />}>
                  {ar ? 'التالي: ' : 'Next: '}
                  <span dir="auto">{next.title[lang] || next.title.en}</span>
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            <h2 className="text-2xl font-black text-[#f3f6ff]">
              {ar ? leftAr(left.length) : `${left.length} ${left.length === 1 ? 'lesson' : 'lessons'} left`}
            </h2>
            <p className="mt-2 text-sm text-[#9aa5bf]">
              {ar ? 'وصلت إلى نهاية ' : 'You reached the end of '}
              <span dir="auto">{course.title}</span>
              {ar ? '، وتجاوزت ما يلي في الطريق.' : ', and skipped these on the way.'}
            </p>
            <ol className="mt-5 divide-y divide-[#263248] border-y border-[#263248]">
              {left.slice(0, SHOWN).map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(l.id)}
                    className="group flex w-full items-center gap-3 py-3 text-start text-sm text-[#d2d7e3] transition-colors hover:text-[#00a859] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859] touch:min-h-tap"
                  >
                    <span dir="auto" className="min-w-0 flex-1 truncate">{l.title}</span>
                    <ChevronRight size={15} className="rtl-flip flex-shrink-0 text-[#4d5a73] group-hover:text-[#00a859]" />
                  </button>
                </li>
              ))}
            </ol>
            {hidden > 0 && (
              <p className="mt-3 text-xs text-[#8592ad]">{ar ? moreAr(hidden) : `and ${hidden} more`}</p>
            )}
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              {back}
              <Button onClick={() => onOpen(left[0].id)}>{ar ? 'ابدأ بالأول' : 'Start with the first'}</Button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

export default LessonEnding;
