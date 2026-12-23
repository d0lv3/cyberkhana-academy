import React, { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, MessageSquare } from 'lucide-react';
import { useLang } from '../../../contexts/LangContext';
import { useStudioCounts, useStudioTypes } from './useStudioNav';

/**
 * The Studio's menu on a phone: the sidebar's rows, laid in one line along the
 * top of the page. The bar at the bottom of the screen stays the Academy's, so
 * the way out is where it always is.
 */
const StudioNavStrip: React.FC = () => {
  const { lang } = useLang();
  const { pathname } = useLocation();
  const types = useStudioTypes();
  const counts = useStudioCounts();
  const strip = useRef<HTMLElement>(null);
  const ar = lang === 'ar';

  /* The place you are is brought into view; on a narrow phone half of the row
     is off its edge. Scrolls the strip only, never the page. */
  useEffect(() => {
    const box = strip.current;
    const here = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !here) return;
    const gap = here.getBoundingClientRect().left + here.offsetWidth / 2 - (box.getBoundingClientRect().left + box.clientWidth / 2);
    box.scrollBy({ left: gap });
  }, [pathname, lang]);

  const link = (to: string, Icon: React.ElementType, label: string, opts: { end?: boolean; count?: number } = {}) => (
    <NavLink
      key={to}
      to={to}
      end={opts.end}
      className={({ isActive }) =>
        `flex min-h-tap flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#00a859]/60 ${
          isActive
            ? 'border-[#1c5a40] bg-[#10271f] font-semibold text-[#74dfac]'
            : 'border-transparent font-medium text-[#9aa5bf]'
        }`
      }
    >
      <Icon size={16} aria-hidden />
      {label}
      {!!opts.count && <span className="text-xs font-medium text-[#8592ad]">{opts.count}</span>}
    </NavLink>
  );

  return (
    <nav
      ref={strip}
      aria-label={ar ? 'استوديو المحتوى' : 'Content Studio'}
      className="scroll-x -mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-[#1a2334] px-3 pb-3 sm:-mx-6 sm:px-5 md:hidden"
    >
      {link('/creators', LayoutDashboard, ar ? 'الرئيسية' : 'Home', { end: true })}
      {types.map((type) => link(type.route, type.icon, type.nav[lang], { count: counts[type.id] }))}
      {link('/creators/feedback', MessageSquare, ar ? 'الملاحظات' : 'Feedback')}
    </nav>
  );
};

export default StudioNavStrip;
