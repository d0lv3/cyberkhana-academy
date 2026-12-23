import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, Plus, RotateCcw, Search } from 'lucide-react';
import { useLang } from '../../../contexts/LangContext';
import { STATUS_META, type ContentStatus } from '../../../services/creatorTypes';
import StatusBadge from '../StatusBadge';
import { capital, timeAgo } from './format';
import type { StudioType } from './studioTypes';
import { btnPrimary, btnQuiet, btnSecond, cardCls, controlCls, MoreMenu, Segments, type MenuAction } from './ui';

/* ─── Every list in the Studio ───
 *
 * Networking, Programming, the three kinds of module and Paths are all this
 * page. Each says what its rows are and what can be done to them (the pages in
 * pages/creators); where things stand, how they are narrowed down and how they
 * are opened is decided once, here.
 *
 * Whose content is shown is a tab, not a section further down the page, so
 * nothing is listed twice and nothing is a long scroll away.
 */

export interface ListRow {
  key: string;
  title: string;
  /** A line under the title: what it is about, or whose it is. */
  subtitle?: string;
  icon?: React.ElementType;
  color?: string;
  /** How long it takes. */
  length?: string;
  updatedAt?: string;
  /** Shown where the date would be, for content that has none. */
  dateText?: string;
  status: ContentStatus;
  /** The editor's address, or how to open it when it first has to be fetched. */
  to?: string;
  open?: () => void | Promise<unknown>;
  actions?: MenuAction[];
  /** More to search on than what is shown. */
  words?: string;
  /** Here because of what it sits in, and not counted as one of these. */
  guest?: boolean;
}

export interface ListGroup {
  key: string;
  /** What the group sits inside: "Python /". */
  parent?: string;
  name?: string;
  meta?: string;
  status?: ContentStatus;
  /** Opens the group itself. */
  edit?: { label: string; to?: string; open?: () => void | Promise<unknown> };
  actions?: MenuAction[];
  rows: ListRow[];
  add?: { label: string; to: string };
  /** Above the group's name. */
  before?: React.ReactNode;
  /** Said when it has no rows. */
  emptyText?: string;
}

export type ScopeId = 'mine' | 'shared' | 'builtin' | 'everyone';

export interface ListScope {
  id: ScopeId;
  groups: ListGroup[];
  state?: 'loading' | 'failed' | 'ready';
  retry?: () => void;
  /** What this tab is, when it is not plain from its name. */
  note?: string;
  /** Nothing here at all. */
  empty: { title: string; text?: string; action?: React.ReactNode };
}

interface StudioListProps {
  type: StudioType;
  scopes: ListScope[];
  /** Beside the main button: Share, and what groups the content. */
  controls?: React.ReactNode;
  primary?: { label: string; to?: string; onClick?: () => void };
}

const SCOPE_NAME: Record<ScopeId, { en: string; ar: string }> = {
  mine: { en: 'Mine', ar: 'محتواي' },
  shared: { en: 'Shared with me', ar: 'مُشارَك معي' },
  builtin: { en: 'Built-in', ar: 'مدمج' },
  everyone: { en: 'Everyone', ar: 'الجميع' },
};

const STATUSES: ContentStatus[] = ['draft', 'in_review', 'published'];

/** A title that opens its editor. */
const Opener: React.FC<{ to?: string; open?: () => void | Promise<unknown>; className: string; children: React.ReactNode }> = ({
  to,
  open,
  className,
  children,
}) =>
  to ? (
    <Link to={to} className={className}>
      {children}
    </Link>
  ) : open ? (
    <button type="button" onClick={() => void open()} className={`text-start ${className}`}>
      {children}
    </button>
  ) : (
    <span className={className.replace(/\bafter:\S+/g, '')}>{children}</span>
  );

const Row: React.FC<{ row: ListRow; type: StudioType }> = ({ row, type }) => {
  const { lang } = useLang();
  const Icon = row.icon ?? type.icon;
  const date = row.updatedAt ? capital(timeAgo(row.updatedAt, lang)) : row.dateText ?? '';
  return (
    <li className="group relative flex items-center gap-3 border-b border-[#1f2a3e] py-2.5 pe-2 ps-4 transition-colors last:border-b-0 hover:bg-[#162034] sm:gap-4">
      <Icon size={18} aria-hidden className="flex-shrink-0" style={{ color: row.color ?? type.color }} />
      <div className="min-w-0 flex-1">
        {/* The title's link covers the row, so all of it opens the item and it
            is still one link to a screen reader. The menu sits above it. */}
        <Opener
          to={row.to}
          open={row.open}
          className="block max-w-full truncate text-sm font-semibold text-[#f3f6ff] outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[#00a859]"
        >
          <bdi>{row.title}</bdi>
        </Opener>
        {row.subtitle && (
          <p className="truncate text-[13px] text-[#9aa5bf]">
            <bdi>{row.subtitle}</bdi>
          </p>
        )}
      </div>
      <span className="hidden w-16 flex-shrink-0 text-[13px] text-[#9aa5bf] lg:block">{row.length}</span>
      <span className="hidden w-28 flex-shrink-0 text-[13px] text-[#9aa5bf] md:block">{date}</span>
      <span className="flex flex-shrink-0 justify-start sm:w-[104px]">
        <StatusBadge status={row.status} />
      </span>
      <span className="w-11 flex-shrink-0">{!!row.actions?.length && <MoreMenu actions={row.actions} of={row.title} />}</span>
    </li>
  );
};

const StudioList: React.FC<StudioListProps> = ({ type, scopes, controls, primary }) => {
  const { lang } = useLang();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  /* The tab and the status are part of the address, so coming back from an
     editor finds the list as it was left. */
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');

  const scope = scopes.find((s) => s.id === params.get('from')) ?? scopes[0];
  const wanted = params.get('status') as ContentStatus | null;
  const status = wanted && STATUSES.includes(wanted) ? wanted : 'all';

  const put = (name: 'from' | 'status', value: string, plain: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === plain) next.delete(name);
        else next.set(name, value);
        return next;
      },
      { replace: true, state: { samePage: true } }
    );

  const words = query.trim().toLowerCase();
  const narrowed = words !== '' || status !== 'all';
  const groups = useMemo(() => {
    if (!narrowed) return scope.groups;
    return scope.groups
      .map((group) => {
        const inGroupName = words !== '' && `${group.parent ?? ''} ${group.name ?? ''}`.toLowerCase().includes(words);
        return {
          ...group,
          add: undefined,
          rows: group.rows.filter(
            (row) =>
              (status === 'all' || row.status === status) &&
              (words === '' || inGroupName || `${row.title} ${row.subtitle ?? ''} ${row.words ?? ''}`.toLowerCase().includes(words))
          ),
        };
      })
      .filter((group) => group.rows.length > 0 || (words === '' && group.status === status));
  }, [scope, words, status, narrowed]);

  const sizeOf = (s: ListScope) => s.groups.reduce((n, g) => n + g.rows.filter((r) => !r.guest).length, 0);
  const Icon = type.icon;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-[1_1_340px] items-center gap-4">
          <Icon size={26} aria-hidden className="flex-shrink-0" style={{ color: type.color }} />
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight text-[#f3f6ff] sm:text-[26px]">{type.title[lang]}</h1>
            <p className="mt-0.5 text-sm text-[#9aa5bf]">{type.description[lang]}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {controls}
          {primary &&
            (primary.to ? (
              <Link to={primary.to} className={btnPrimary}>
                <Plus size={17} aria-hidden /> {primary.label}
              </Link>
            ) : (
              <button type="button" onClick={primary.onClick} className={btnPrimary}>
                <Plus size={17} aria-hidden /> {primary.label}
              </button>
            ))}
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segments
          label={t('Whose content', 'محتوى مَن')}
          options={scopes.map((s) => ({ id: s.id, label: SCOPE_NAME[s.id][lang], count: s.state === 'loading' ? undefined : sizeOf(s) }))}
          value={scope.id}
          onChange={(id) => put('from', id, scopes[0].id)}
        />
        <div className="flex w-full gap-2.5 sm:w-auto">
          <select
            aria-label={t('Status', 'الحالة')}
            value={status}
            onChange={(e) => put('status', e.target.value, 'all')}
            className={`${controlCls} px-3`}
          >
            <option value="all">{t('Any status', 'كل الحالات')}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {lang === 'ar' ? STATUS_META[s].labelAr : STATUS_META[s].label}
              </option>
            ))}
          </select>
          <div className="relative min-w-0 flex-1 sm:w-60 sm:flex-none">
            <Search size={15} aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[#7c8aa6]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={type.search[lang]}
              placeholder={type.search[lang]}
              className={`${controlCls} w-full pe-3 ps-10`}
            />
          </div>
        </div>
      </div>

      {scope.note && <p className="-mt-2 text-[13px] leading-relaxed text-[#9aa5bf]">{scope.note}</p>}

      {scope.state === 'loading' ? (
        <p role="status" className={`${cardCls} flex items-center justify-center gap-3 px-6 py-12 text-sm text-[#9aa5bf]`}>
          <Loader2 size={17} aria-hidden className="animate-spin" /> {t('Loading', 'جارٍ التحميل')}
        </p>
      ) : scope.state === 'failed' ? (
        <div role="alert" className={`${cardCls} px-6 py-10 text-center`}>
          <p className="text-sm text-[#d2d7e3]">{t("This list couldn't be loaded. Check your connection.", 'تعذّر تحميل هذه القائمة. تحقق من اتصالك.')}</p>
          <button type="button" onClick={scope.retry} className={`${btnSecond} mt-4`}>
            <RotateCcw size={15} aria-hidden /> {t('Try again', 'أعد المحاولة')}
          </button>
        </div>
      ) : groups.length === 0 ? (
        <div className={`${cardCls} px-6 py-12 text-center`}>
          {narrowed && scope.groups.length > 0 ? (
            <p className="text-sm text-[#9aa5bf]">{t('Nothing matches. Try another status or word.', 'لا نتائج. جرّب حالة أو كلمة أخرى.')}</p>
          ) : (
            <>
              <p className="text-[15px] font-semibold text-[#f3f6ff]">{scope.empty.title}</p>
              {scope.empty.text && <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#9aa5bf]">{scope.empty.text}</p>}
              {scope.empty.action && <div className="mt-5 flex justify-center">{scope.empty.action}</div>}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.key} aria-label={group.name} className="space-y-2.5">
              {group.before}
              {group.name && (
                <div className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h2 className="flex min-w-0 items-baseline gap-2 text-[17px] font-semibold text-[#f3f6ff]">
                    {group.parent && <span className="flex-shrink-0 font-medium text-[#9aa5bf]">{group.parent} /</span>}
                    <bdi className="min-w-0 break-words">{group.name}</bdi>
                  </h2>
                  {group.meta && <span className="text-[13px] text-[#9aa5bf]">{group.meta}</span>}
                  {group.status && <StatusBadge status={group.status} />}
                  <span className="ms-auto flex items-center gap-1">
                    {group.edit && (
                      <Opener to={group.edit.to} open={group.edit.open} className={btnQuiet}>
                        {group.edit.label}
                      </Opener>
                    )}
                    {!!group.actions?.length && <MoreMenu actions={group.actions} of={group.name} />}
                  </span>
                </div>
              )}
              <div className={group.rows.length || group.add || group.name ? cardCls : ''}>
                {group.rows.length > 0 ? (
                  <ul className="[&>li:first-child]:rounded-t-2xl [&>li:last-child]:rounded-b-2xl">
                    {group.rows.map((row) => (
                      <Row key={row.key} row={row} type={type} />
                    ))}
                  </ul>
                ) : (
                  !group.add && <p className={`text-sm text-[#9aa5bf] ${group.name ? 'px-4 py-4' : 'py-1'}`}>{group.emptyText ?? t('Nothing in here yet.', 'لا يوجد شيء هنا بعد.')}</p>
                )}
                {group.add && (
                  <Link
                    to={group.add.to}
                    className={`flex min-h-[48px] items-center gap-4 rounded-b-2xl px-4 text-sm font-medium text-[#9aa5bf] outline-none transition-colors hover:bg-[#162034] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a859] ${
                      group.rows.length > 0 ? 'border-t border-[#1f2a3e]' : 'rounded-t-2xl'
                    }`}
                  >
                    <Plus size={18} aria-hidden /> {group.add.label}
                  </Link>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

export default StudioList;
