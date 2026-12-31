import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import LessonLanguageSwitcher from '../ui/LessonLanguageSwitcher';
import { HeaderTrail, type Crumb } from '../ui/Breadcrumbs';
import type { PinAt } from '../CourseViewerSidebar';

/* ─── A lesson's top bar ───
 *
 * The same one on every island: out to the course, the course contents, where
 * this lesson sits, and the language it is read in. A page with a second pane
 * passes the button that puts it away, and that is all that differs.
 *
 * The arrow leads to the course's own page, always. Lessons replace each other
 * in the history, so "back one page" could be the dashboard, a search result
 * or another site, and an arrow has to go somewhere a reader can predict.
 */

interface LessonHeaderProps {
  /** Down to this lesson: the one before last is the course's own page. */
  trail: Crumb[];
  onOpenContents: () => void;
  contentsHidden: boolean;
  onToggleContents: () => void;
  /** Where the contents sit beside the lesson instead of in a drawer. */
  pinAt?: PinAt;
  children?: React.ReactNode;
}

const iconButton =
  'flex-shrink-0 items-center justify-center rounded text-[#9aa5bf] transition-colors hover:text-[#f3f6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]';

const LessonHeader: React.FC<LessonHeaderProps> = ({
  trail,
  onOpenContents,
  contentsHidden,
  onToggleContents,
  pinAt = 'md',
  children,
}) => {
  const navigate = useNavigate();
  const { lang } = useLang();
  const ar = lang === 'ar';
  const course = trail[trail.length - 2];
  const backLabel = ar ? `العودة إلى ${course.label}` : `Back to ${course.label}`;
  const toggleLabel = contentsHidden
    ? ar ? 'إظهار محتويات المنهج' : 'Show course contents'
    : ar ? 'إخفاء محتويات المنهج' : 'Hide course contents';

  return (
    <header className="z-20 flex h-14 flex-shrink-0 items-center justify-between gap-2 border-b border-[#263248] bg-[#121a2a] px-3 md:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
        <button
          type="button"
          onClick={() => navigate(course.to ?? '/fundamentals')}
          title={backLabel}
          aria-label={backLabel}
          className={`inline-flex -ms-2 touch:min-h-tap touch:min-w-tap ${iconButton}`}
        >
          <ArrowLeft className="rtl-flip h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onOpenContents}
          title={ar ? 'محتويات المنهج' : 'Course contents'}
          aria-label={ar ? 'محتويات المنهج' : 'Course contents'}
          className={`inline-flex min-h-tap min-w-tap ${pinAt === 'lg' ? 'lg:hidden' : 'md:hidden'} ${iconButton}`}
        >
          <Menu className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onToggleContents}
          title={toggleLabel}
          aria-label={toggleLabel}
          aria-pressed={!contentsHidden}
          className={`hidden ${pinAt === 'lg' ? 'lg:inline-flex' : 'md:inline-flex'} ${iconButton}`}
        >
          {contentsHidden ? <PanelLeftOpen className="rtl-flip h-5 w-5" /> : <PanelLeftClose className="rtl-flip h-5 w-5" />}
        </button>
        <HeaderTrail items={trail} />
      </div>
      <div className="flex flex-shrink-0 items-center gap-2 sm:gap-3">
        {children}
        <LessonLanguageSwitcher />
      </div>
    </header>
  );
};

export default LessonHeader;
