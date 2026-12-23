import React, { useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useLang } from '../../../contexts/LangContext';
import { useSyncStatus } from '../../../hooks/useSyncStatus';
import type { StudioType } from './studioTypes';
import { btnPrimary, cardCls } from './ui';

/**
 * One sitting with one item.
 *
 * An editor's address changes under it when a new draft is first saved, and it
 * carries on as if nothing had happened. Any other change of address is another
 * item, and starts from a clean page.
 */
export const EditorSession: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname, state } = useLocation();
  const session = useRef({ pathname, n: 0 });
  if (session.current.pathname !== pathname) {
    const same = (state as { samePage?: boolean } | null)?.samePage === true;
    session.current = { pathname, n: session.current.n + (same ? 0 : 1) };
  }
  return <React.Fragment key={session.current.n}>{children}</React.Fragment>;
};

/** Said in place of the editor when what it was asked for is not here. */
export const MissingItem: React.FC<{ type: StudioType; foreign?: boolean }> = ({ type, foreign }) => {
  const { lang } = useLang();
  const { loading } = useSyncStatus();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  if (loading) {
    return (
      <p role="status" className={`${cardCls} flex items-center justify-center gap-3 px-6 py-16 text-sm text-[#9aa5bf]`}>
        <Loader2 size={17} aria-hidden className="animate-spin" /> {t('Opening', 'جارٍ الفتح')}
      </p>
    );
  }
  return (
    <section className={`${cardCls} px-6 py-14 text-center`}>
      <h1 className="text-lg font-semibold text-[#f3f6ff]">{t("This isn't here any more", 'لم يعد هذا العنصر هنا')}</h1>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#9aa5bf]">
        {foreign
          ? t(
              "Someone else's content opens from the list, so open it from there again.",
              'يُفتح محتوى الآخرين من القائمة، فافتحه منها مجددًا.'
            )
          : t('It may have been deleted, or the link to it may have changed.', 'ربما حُذف، أو تغيّر رابطه.')}
      </p>
      <Link to={type.route} className={`${btnPrimary} mt-6`}>
        {t('Back to the list', 'العودة إلى القائمة')}
      </Link>
    </section>
  );
};
