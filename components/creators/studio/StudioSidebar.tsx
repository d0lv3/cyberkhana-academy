import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, LayoutDashboard, MessageSquare } from 'lucide-react';
import BrandLogo from '../../ui/BrandLogo';
import Avatar from '../../ui/Avatar';
import { useAuth } from '../../../contexts/AuthContext';
import { useLang } from '../../../contexts/LangContext';
import { StudioBadge, StudioMark } from './StudioMark';
import { useStudioCounts, useStudioTypes } from './useStudioNav';

/* ─── The Studio's own menu ───
 *
 * It takes the place of the Academy's menu on every Studio page. A creator in
 * the middle of a lesson has no use for the leaderboard, and what they do need,
 * the other things they are writing, used to be two pages away. Same column,
 * same rows and the same lit tile, so it reads as another floor of the same
 * building. The first link leads back.
 */

interface StudioSidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

const StudioSidebar: React.FC<StudioSidebarProps> = ({ collapsed, onToggle }) => {
  const { t, lang } = useLang();
  const { user } = useAuth();
  const types = useStudioTypes();
  const counts = useStudioCounts();
  const ar = lang === 'ar';

  const row = (to: string, Icon: React.ElementType, label: string, opts: { end?: boolean; count?: number } = {}) => (
    <NavLink
      key={to}
      to={to}
      end={opts.end}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={({ isActive }) =>
        [
          'group relative flex h-11 items-center rounded-xl outline-none transition-colors duration-150',
          'focus-visible:ring-2 focus-visible:ring-[#00a859]/60',
          collapsed ? 'justify-center' : 'gap-3 ps-1.5 pe-3',
          collapsed ? '' : isActive ? 'bg-[#101826]' : 'hover:bg-[#0f1622]',
        ].join(' ')
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span aria-hidden className="absolute -start-3 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-e-full bg-[#9fef00]" />
          )}
          <span
            className={`flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center rounded-[11px] transition-colors duration-150 ${
              isActive ? 'bg-[#00a859] text-[#04140c]' : 'text-[#7f8ca8] group-hover:bg-[#182235] group-hover:text-[#dfe5f2]'
            }`}
          >
            <Icon size={18} aria-hidden />
          </span>
          {!collapsed && (
            <>
              <span
                className={`min-w-0 flex-1 truncate text-[13.5px] transition-colors ${
                  isActive ? 'font-semibold text-[#f3f6ff]' : 'font-medium text-[#9aa5bf] group-hover:text-[#e3e8f4]'
                }`}
              >
                {label}
              </span>
              {!!opts.count && <span className="text-xs font-medium text-[#8592ad]">{opts.count}</span>}
            </>
          )}
        </>
      )}
    </NavLink>
  );

  const heading = (text: string) =>
    collapsed ? (
      <div aria-hidden className="mx-auto my-3 h-px w-6 bg-[#1e293b]" />
    ) : (
      <p className="pb-1.5 ps-2.5 pt-5 text-xs font-semibold text-[#8592ad]">{text}</p>
    );

  return (
    <aside
      className={`sticky top-0 z-20 hidden h-screen flex-shrink-0 flex-col border-e border-[#1a2334] bg-[#0a0e15] transition-[width] duration-300 ease-in-out md:flex ${
        collapsed ? 'w-[72px]' : 'w-64'
      }`}
    >
      {/* The Academy's logo, and what this part of it is called */}
      <Link
        to="/creators"
        aria-label={ar ? 'استوديو المحتوى في أكاديمية سايبرخانة' : 'CyberKhana Academy Content Studio'}
        className={`flex h-[72px] flex-shrink-0 items-center border-b border-[#1a2334] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a859]/60 ${
          collapsed ? 'justify-center' : 'gap-3 px-4'
        }`}
      >
        {collapsed ? (
          <span className="relative inline-flex">
            <BrandLogo variant="collapsed" loading="eager" className="h-8 w-8 object-contain" />
            <StudioBadge />
          </span>
        ) : (
          <>
            <BrandLogo variant="full" loading="eager" className="h-auto w-[112px] flex-shrink-0 object-contain" />
            <span aria-hidden className="h-8 w-px flex-shrink-0 bg-[#263248]" />
            <StudioMark />
          </>
        )}
      </Link>

      <nav aria-label={ar ? 'استوديو المحتوى' : 'Content Studio'} className="relative flex-1 space-y-1 overflow-y-auto px-3 py-3">
        <Link
          to="/dashboard"
          title={collapsed ? (ar ? 'العودة إلى الأكاديمية' : 'Back to Academy') : undefined}
          className={`mb-2 flex h-10 items-center rounded-xl text-[13px] font-medium text-[#9aa5bf] outline-none transition-colors hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859]/60 ${
            collapsed ? 'justify-center' : 'gap-2.5 ps-2.5'
          }`}
        >
          <ArrowLeft size={16} className="rtl-flip flex-shrink-0" aria-hidden />
          <span className={collapsed ? 'sr-only' : ''}>{ar ? 'العودة إلى الأكاديمية' : 'Back to Academy'}</span>
        </Link>

        {row('/creators', LayoutDashboard, ar ? 'الرئيسية' : 'Home', { end: true })}
        {types.length > 0 && heading(ar ? 'المحتوى' : 'Content')}
        {types.map((type) => row(type.route, type.icon, type.nav[lang], { count: counts[type.id] }))}
        {heading(ar ? 'من المتعلمين' : 'From learners')}
        {row('/creators/feedback', MessageSquare, ar ? 'الملاحظات' : 'Feedback')}
      </nav>

      {user && (
        <Link
          to="/profile"
          title={collapsed ? user.displayName : undefined}
          className={`flex flex-shrink-0 items-center border-t border-[#1a2334] outline-none transition-colors hover:bg-[#0f1622] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a859]/60 ${
            collapsed ? 'justify-center py-3' : 'gap-3 px-4 py-3.5'
          }`}
        >
          <Avatar avatarUrl={user.avatarUrl} name={user.displayName} className="h-9 w-9 flex-shrink-0 rounded-[10px]" initialClassName="text-sm" />
          {!collapsed && (
            <span className="min-w-0">
              <span dir="auto" className="block truncate text-[13px] font-semibold text-[#f3f6ff]">
                {user.displayName}
              </span>
              <span className="block truncate text-xs text-[#8592ad]">
                {user.role === 'admin' ? t('studio.adminRole') : t('studio.creatorRole')}
              </span>
            </span>
          )}
        </Link>
      )}

      <button
        type="button"
        onClick={onToggle}
        aria-label={collapsed ? (ar ? 'توسيع القائمة' : 'Expand sidebar') : ar ? 'طي القائمة' : 'Collapse sidebar'}
        title={collapsed ? (ar ? 'توسيع القائمة' : 'Expand sidebar') : ar ? 'طي القائمة' : 'Collapse sidebar'}
        className="absolute -end-3 top-[60px] z-40 flex h-6 w-6 items-center justify-center rounded-full border border-[#263248] bg-[#121a2a] text-[#8592ad] shadow-md shadow-black/40 transition-all duration-200 hover:scale-110 hover:border-[#00a859]/60 hover:bg-[#0e1626] hover:text-[#00a859] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50"
      >
        {collapsed ? <ChevronRight size={14} className="rtl-flip" /> : <ChevronLeft size={14} className="rtl-flip" />}
      </button>
    </aside>
  );
};

export default StudioSidebar;
