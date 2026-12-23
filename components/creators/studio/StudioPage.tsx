import React from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../../../contexts/LangContext';

/** The top of a Studio page that is neither a list nor an editor, set the way
 *  those two set theirs: where it sits, its icon, its name. */
const StudioPage: React.FC<{
  icon: React.ElementType;
  color: string;
  title: string;
  subtitle?: string;
  /** The page it belongs to. */
  parent?: { label: string; to: string };
  children: React.ReactNode;
}> = ({ icon: Icon, color, title, subtitle, parent, children }) => {
  const { lang } = useLang();
  return (
    <div className="space-y-6">
      <header>
        {parent && (
          <nav aria-label={lang === 'ar' ? 'موقع الصفحة' : 'Where you are'} className="mb-3 text-[13px] text-[#9aa5bf]">
            <Link to={parent.to} className="rounded py-1 outline-none transition-colors hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859]">
              {parent.label}
            </Link>
          </nav>
        )}
        <div className="flex min-w-0 items-center gap-4">
          <Icon size={26} aria-hidden className="flex-shrink-0" style={{ color }} />
          <div className="min-w-0">
            <h1 className="break-words text-xl font-bold leading-tight text-[#f3f6ff] sm:text-[26px]">{title}</h1>
            {subtitle && <p className="mt-0.5 text-sm text-[#9aa5bf]">{subtitle}</p>}
          </div>
        </div>
      </header>
      {children}
    </div>
  );
};

export default StudioPage;
