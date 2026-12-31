import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';

/* ─── Where you are ───
 *
 * Fundamentals, Programming, C++, this lesson: every page above the one on
 * screen, each a press away. The last one is the page itself, so it is said
 * rather than linked.
 *
 * On a page it is a line that wraps if it has to. In a lesson's top bar there
 * is no second line to wrap onto, so on a narrow screen the trail folds behind
 * the lesson's own title and opens as a short list under it.
 */

export interface Crumb {
  label: string;
  /** Where it leads. Left out for the page being looked at. */
  to?: string;
}

const NAV = { en: 'Where you are', ar: 'موقعك الحالي' };

const Separator = () => <ChevronRight size={13} className="rtl-flip flex-shrink-0 text-[#4d5a73]" aria-hidden />;

const linkClass =
  'rounded text-[#8592ad] transition-colors hover:text-[#f3f6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]';

/** The trail above a page's title. */
export const Breadcrumbs: React.FC<{ items: Crumb[]; className?: string }> = ({ items, className = '' }) => {
  const { lang } = useLang();
  return (
    <nav aria-label={NAV[lang]} className={className}>
      <ol className="flex flex-wrap items-center gap-x-1.5 text-sm">
        {items.map((c, i) => (
          <li key={`${i}:${c.label}`} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <Separator />}
            {c.to && i < items.length - 1 ? (
              <Link to={c.to} className={`${linkClass} inline-flex items-center touch:min-h-tap`}>
                <span dir="auto">{c.label}</span>
              </Link>
            ) : (
              <span aria-current="page" dir="auto" className="min-w-0 truncate font-semibold text-[#d2d7e3]">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
};

/** The same trail in a lesson's top bar, on one line whatever the width. */
export const HeaderTrail: React.FC<{ items: Crumb[] }> = ({ items }) => {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const here = items[items.length - 1];
  const above = items.slice(0, -1);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <nav aria-label={NAV[lang]} className="min-w-0 flex-1">
      {/* ── Room for all of it ── */}
      <ol className="hidden min-w-0 items-center gap-1.5 text-sm lg:flex">
        {above.map((c, i) => (
          <li key={`${i}:${c.label}`} className="flex flex-shrink-0 items-center gap-1.5">
            <Link to={c.to ?? '#'} className={`${linkClass} block max-w-[15rem] truncate`}>
              <span dir="auto">{c.label}</span>
            </Link>
            <Separator />
          </li>
        ))}
        <li className="min-w-0">
          <h1 aria-current="page" dir="auto" className="truncate text-sm font-semibold text-[#f3f6ff]">
            {here.label}
          </h1>
        </li>
      </ol>

      {/* ── Folded behind the title ── */}
      <div ref={boxRef} className="relative min-w-0 lg:hidden">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={listId}
          className="flex min-h-tap max-w-full items-center gap-1 rounded text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]"
        >
          <span dir="auto" className="min-w-0 truncate text-sm font-semibold text-[#f3f6ff]">
            {here.label}
          </span>
          <ChevronDown
            size={15}
            aria-hidden
            className={`flex-shrink-0 text-[#8592ad] transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
        {open && (
          <ol
            id={listId}
            className="absolute start-0 top-full z-50 w-64 max-w-[70vw] rounded-xl border border-[#263248] bg-[#121a2a] p-1.5 shadow-lg shadow-black/50"
          >
            {items.map((c, i) => (
              <li key={`${i}:${c.label}`}>
                {i < items.length - 1 ? (
                  <Link
                    to={c.to ?? '#'}
                    onClick={() => setOpen(false)}
                    className="flex min-h-tap items-center rounded-lg pe-3 text-sm text-[#c4cad6] transition-colors hover:bg-[#1a2332] hover:text-[#f3f6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a859]"
                    style={{ paddingInlineStart: `${0.75 + i * 0.75}rem` }}
                  >
                    <span dir="auto" className="min-w-0 truncate">{c.label}</span>
                  </Link>
                ) : (
                  <span
                    aria-current="page"
                    className="flex min-h-tap items-center rounded-lg bg-[#1a2332] pe-3 text-sm font-semibold text-[#f3f6ff]"
                    style={{ paddingInlineStart: `${0.75 + i * 0.75}rem` }}
                  >
                    <span dir="auto" className="min-w-0 truncate">{c.label}</span>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </nav>
  );
};

export default Breadcrumbs;
