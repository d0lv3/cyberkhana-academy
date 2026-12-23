import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, Inbox, Pencil, Plus, Search } from 'lucide-react';
import StatusBadge from '../../components/creators/StatusBadge';
import CheckLines from '../../components/creators/studio/CheckLines';
import { blockers } from '../../components/creators/studio/checks';
import { capital, timeAgo } from '../../components/creators/studio/format';
import { ownItems, type OwnItem } from '../../components/creators/studio/ownItems';
import { STUDIO_TYPES, studioType, type StudioTypeId } from '../../components/creators/studio/studioTypes';
import { btnPrimary, btnSecond, cardCls, controlCls, Menu, Segments, type MenuAction } from '../../components/creators/studio/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import { CONTENT_EVENT } from '../../services/contentEvents';
import { fetchReviewQueue, type ReviewQueue } from '../../services/creatorDataService';
import type { ContentStatus } from '../../services/creatorTypes';
import { heldEdits, loadHeldEdits, subscribeHeldEdits } from '../../services/heldEdits';
import { hasPerm } from '../../services/permissions';

/** Rows shown before the rest are asked for. */
const FIRST_ROWS = 20;
/** More than this and "Needs you" stops being a short list. */
const MAX_NEEDS = 5;

interface Need {
  key: string;
  icon: React.ElementType;
  color: string;
  title: string;
  why: string;
  to: string;
}

/** Studio home: what I was writing, what is waiting on me, and all of it. */
const CreatorDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang } = useLang();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const isAdmin = user?.role === 'admin';

  /* Content arrives after the page does on a new device, and changes under it
     while another tab saves. */
  const { revision, loading } = useSyncStatus();
  const [edits, setEdits] = useState(0);
  useEffect(() => {
    const again = () => setEdits((n) => n + 1);
    window.addEventListener(CONTENT_EVENT, again);
    return () => window.removeEventListener(CONTENT_EVENT, again);
  }, []);
  useEffect(() => {
    void loadHeldEdits();
  }, [user?._id]);
  const held = useSyncExternalStore(subscribeHeldEdits, heldEdits);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => ownItems(lang), [lang, revision, loading, edits]);
  /* Only while they still fit what is published. Once that has moved on they
     are dropped, the next time the item is opened. */
  const unpublished = useMemo(() => {
    const bases = new Map(held.map((h) => [h.key, h.base]));
    return new Set(items.filter((i) => i.status === 'published' && bases.get(i.key) === i.base).map((i) => i.key));
  }, [held, items]);

  /* What others have sent for review, for an admin to look at. */
  const [queue, setQueue] = useState<ReviewQueue>({});
  useEffect(() => {
    if (!isAdmin || !user?._id) return;
    let gone = false;
    fetchReviewQueue(user._id)
      .then((next) => !gone && setQueue(next))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [isAdmin, user?._id]);

  /* ── Pick up where you left off ── */
  const current: OwnItem | undefined =
    items.find((i) => i.status !== 'published' || unpublished.has(i.key)) ?? items[0];
  const currentChecks = current?.checks() ?? [];
  const currentHeld = !!current && unpublished.has(current.key);

  /* ── Needs you ──
   * What is wrong, or finished and waiting for a decision. A draft that is
   * simply unfinished is not news to the person writing it. */
  const needs = useMemo<Need[]>(() => {
    const list: (Need & { rank: number })[] = [];
    for (const id of Object.keys(queue) as StudioTypeId[]) {
      const n = queue[id] ?? 0;
      if (!n) continue;
      const type = studioType(id);
      list.push({
        rank: 3,
        key: `review-${id}`,
        icon: Inbox,
        color: type.color,
        title: type.title[lang],
        why: t(`${n} sent for review`, `بانتظار المراجعة: ${n}`),
        to: `${type.route}?from=everyone&status=in_review`,
      });
    }
    for (const item of items) {
      const say = (rank: number, why: string, to = item.to) =>
        list.push({ rank, key: item.key, icon: item.icon, color: item.color, title: item.title, why, to });
      if (unpublished.has(item.key)) {
        say(1, t("You have changes that aren't live yet", 'لديك تغييرات لم تُنشر بعد'));
        continue;
      }
      const checks = item.checks();
      const stops = blockers(checks);
      const failing = checks.find((c) => c.id === 'solution' && !c.ok && c.failed);
      if (failing) say(2, failing.text);
      else if (item.status !== 'draft' && stops.length) say(4, stops[0].text);
      else if (item.status !== 'draft' && checks.some((c) => (c.id === 'hidden' || c.id === 'waiting') && !c.ok)) {
        say(5, checks.find((c) => (c.id === 'hidden' || c.id === 'waiting') && !c.ok)!.text);
      } else if (item.status === 'draft' && !stops.length && item.key !== current?.key) {
        say(6, t('Ready to publish', 'جاهز للنشر'), `${item.to}?publish=1`);
      }
    }
    return list.sort((a, b) => a.rank - b.rank);
  }, [items, unpublished, queue, lang, current?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Your content ── */
  const [status, setStatus] = useState<'all' | ContentStatus>('all');
  const [type, setType] = useState<'all' | StudioTypeId>('all');
  const [query, setQuery] = useState('');
  const [everything, setEverything] = useState(false);
  const words = query.trim().toLowerCase();
  const typed = items.filter(
    (i) => (type === 'all' || i.type === type) && (!words || `${i.title} ${i.about} ${i.kindName} ${i.words}`.toLowerCase().includes(words))
  );
  const rows = typed.filter((i) => status === 'all' || i.status === status);
  const shown = everything || rows.length <= FIRST_ROWS + 3 ? rows : rows.slice(0, FIRST_ROWS);
  const having = (s: ContentStatus) => typed.filter((i) => i.status === s).length;
  const typesHere = STUDIO_TYPES.filter((x) => items.some((i) => i.type === x.id));

  const creatable = STUDIO_TYPES.filter((x) => hasPerm(user, x.permission));
  const createActions: MenuAction[] = creatable.map((x) => ({
    id: x.id,
    label: x.one[lang],
    icon: x.icon,
    iconColor: x.color,
    run: () => navigate(x.newRoute),
  }));

  const createButton = (align: 'start' | 'end') => (
    <Menu
      actions={createActions}
      width={264}
      align={align}
      trigger={({ open: _open, ...props }) => (
        <button type="button" {...props} className={btnPrimary}>
          <Plus size={17} aria-hidden /> {t('Create', 'إنشاء')} <ChevronDown size={15} aria-hidden />
        </button>
      )}
    />
  );

  return (
    <div className="space-y-9">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight text-[#f3f6ff] sm:text-[28px]">{t('Content Studio', 'استوديو المحتوى')}</h1>
          <p className="mt-1 text-sm text-[#9aa5bf]">
            {t('Everything you are writing, and what each piece still needs.', 'كل ما تكتبه، وما ينقص كل عنصر منه.')}
          </p>
        </div>
        {creatable.length > 0 && items.length > 0 && createButton('end')}
      </header>

      {!items.length ? (
        <section className={`${cardCls} px-6 py-12 text-center`}>
          {loading ? (
            <p role="status" className="text-sm text-[#9aa5bf]">
              {t('Loading your content', 'جارٍ تحميل محتواك')}
            </p>
          ) : creatable.length ? (
            <>
              <h2 className="text-lg font-semibold text-[#f3f6ff]">{t('What will you write first?', 'ماذا ستكتب أولًا؟')}</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#9aa5bf]">
                {t(
                  'It saves itself as a draft while you write. Learners see nothing until you publish it.',
                  'يُحفظ تلقائيًا كمسودة أثناء الكتابة، ولا يرى المتعلمون شيئًا حتى تنشره.'
                )}
              </p>
              <div className="mx-auto mt-6 flex max-w-3xl flex-wrap justify-center gap-2.5">
                {creatable.map((x) => (
                  <Link key={x.id} to={x.newRoute} className={`${btnSecond} min-w-[220px] !justify-start max-sm:w-full`}>
                    <x.icon size={18} aria-hidden style={{ color: x.color }} /> {x.one[lang]}
                  </Link>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold text-[#f3f6ff]">{t('Nothing to write yet', 'لا شيء لتكتبه بعد')}</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#9aa5bf]">
                {t(
                  "An admin hasn't chosen what you can create yet. Content that others share with you still opens from the menu.",
                  'لم يحدّد المشرف ما يمكنك إنشاؤه بعد. يمكنك فتح ما يشاركه الآخرون معك من القائمة.'
                )}
              </p>
            </>
          )}
        </section>
      ) : null}

      {(current || needs.length > 0) && (
        <section className="flex flex-wrap gap-4">
          {current && (
            <div className={`${cardCls} flex min-w-0 flex-[3_1_440px] flex-col gap-5 p-5 max-sm:basis-full sm:p-6`}>
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[#9aa5bf]">{t('Pick up where you left off', 'تابع من حيث توقفت')}</p>
                <h2 className="mt-1.5 break-words text-[22px] font-semibold leading-snug text-[#f3f6ff]">
                  <bdi>{current.title}</bdi>
                </h2>
                <p className="mt-1.5 text-[13px] text-[#9aa5bf]">
                  <bdi>{[current.kindName, current.place].filter(Boolean).join(t(', ', '، '))}</bdi>
                  {current.updatedAt && <>. {t(`Edited ${timeAgo(current.updatedAt, lang)}.`, `آخر تعديل ${timeAgo(current.updatedAt, lang)}.`)}</>}
                </p>
              </div>
              <div>
                <p className="mb-2 text-[13px] font-semibold text-[#d2d7e3]">
                  {currentHeld
                    ? t('Before you update it', 'قبل التحديث')
                    : current.status === 'published'
                      ? t('Learners see this now', 'يراه المتعلمون الآن')
                      : t('Before you publish', 'قبل النشر')}
                </p>
                {currentHeld ? (
                  <p className="text-sm leading-6 text-[#e5e9f0]">
                    {t(
                      "You changed it since it was published, and learners don't see the changes yet.",
                      'عدّلته بعد نشره، ولا يرى المتعلمون التعديلات بعد.'
                    )}
                  </p>
                ) : (
                  <CheckLines checks={currentChecks} />
                )}
              </div>
              <div className="mt-auto">
                <Link to={current.to} className={btnPrimary}>
                  <Pencil size={15} aria-hidden /> {current.status === 'published' ? t('Open it', 'افتحه') : t('Continue writing', 'تابع الكتابة')}
                </Link>
              </div>
            </div>
          )}
          <div className={`${cardCls} flex min-w-0 flex-[2_1_320px] flex-col gap-1.5 px-2 pb-2 pt-5 max-sm:basis-full sm:px-3 sm:pb-3`}>
            <h2 className="px-3 pb-1 text-base font-semibold text-[#f3f6ff]">{t('Needs you', 'بانتظارك')}</h2>
            {needs.slice(0, MAX_NEEDS).map((need) => (
              <Link
                key={need.key}
                to={need.to}
                className="flex min-h-[60px] items-center gap-3.5 rounded-xl px-3 py-2 outline-none transition-colors hover:bg-[#182235] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a859]"
              >
                <need.icon size={18} aria-hidden className="flex-shrink-0" style={{ color: need.color }} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-[#f3f6ff]">
                    <bdi>{need.title}</bdi>
                  </span>
                  <span className="block text-[13px] leading-snug text-[#9aa5bf]">{need.why}</span>
                </span>
              </Link>
            ))}
            {needs.length > MAX_NEEDS && (
              <p className="px-3 py-2 text-[13px] text-[#9aa5bf]">
                {t(`And ${needs.length - MAX_NEEDS} more`, `و${needs.length - MAX_NEEDS} غيرها`)}
              </p>
            )}
            {!needs.length && (
              <p className="px-3 pb-3 text-sm leading-relaxed text-[#9aa5bf]">
                {t(
                  "Nothing right now. Changes that aren't live, failing challenges and finished drafts show up here.",
                  'لا شيء الآن. تظهر هنا التغييرات غير المنشورة والتحديات التي لا تجتاز اختباراتها والمسودات الجاهزة.'
                )}
              </p>
            )}
          </div>
        </section>
      )}

      {items.length > 0 && (
        <section aria-label={t('Your content', 'محتواك')} className="space-y-3.5">
          <h2 className="text-lg font-semibold text-[#f3f6ff]">{t('Your content', 'محتواك')}</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segments
              label={t('Status', 'الحالة')}
              value={status}
              onChange={setStatus}
              options={[
                { id: 'all', label: t('All', 'الكل'), count: typed.length },
                { id: 'draft', label: t('Drafts', 'المسودات'), count: having('draft') },
                { id: 'in_review', label: t('In Review', 'قيد المراجعة'), count: having('in_review') },
                { id: 'published', label: t('Published', 'المنشور'), count: having('published') },
              ]}
            />
            <div className="flex w-full flex-wrap gap-2.5 sm:w-auto">
              {typesHere.length > 1 && (
                <select
                  aria-label={t('Type', 'النوع')}
                  value={type}
                  onChange={(e) => setType(e.target.value as typeof type)}
                  className={`${controlCls} px-3 max-sm:flex-1`}
                >
                  <option value="all">{t('Every type', 'كل الأنواع')}</option>
                  {typesHere.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nav[lang]}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative min-w-0 flex-1 basis-44 sm:w-60 sm:flex-none sm:basis-auto">
                <Search size={15} aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[#7c8aa6]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label={t('Search your content', 'ابحث في محتواك')}
                  placeholder={t('Search your content', 'ابحث في محتواك')}
                  className={`${controlCls} w-full pe-3 ps-10`}
                />
              </div>
            </div>
          </div>

          {rows.length ? (
            <div className={`${cardCls} overflow-hidden`}>
              <table className="w-full table-fixed text-start">
                <thead>
                  <tr className="border-b border-[#263248] text-[13px] text-[#9aa5bf]">
                    <th scope="col" className="px-4 py-3 text-start font-medium sm:px-[18px]">{t('Title', 'العنوان')}</th>
                    <th scope="col" className="hidden w-[21%] px-4 py-3 text-start font-medium lg:table-cell">{t('Type', 'النوع')}</th>
                    <th scope="col" className="hidden w-[132px] px-4 py-3 text-start font-medium md:table-cell">{t('Edited', 'آخر تعديل')}</th>
                    <th scope="col" className="w-[124px] px-3 py-3 text-start font-medium sm:w-[140px] sm:px-4">{t('Status', 'الحالة')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((item) => (
                    <tr key={item.key} className="relative border-b border-[#1f2a3e] transition-colors last:border-b-0 hover:bg-[#162034]">
                      <th scope="row" className="px-4 py-[11px] text-start font-normal sm:px-[18px]">
                        <div className="flex min-w-0 items-center gap-3.5">
                          <item.icon size={18} aria-hidden className="flex-shrink-0" style={{ color: item.color }} />
                          <div className="min-w-0">
                            <Link
                              to={item.to}
                              className="block truncate text-sm font-semibold text-[#f3f6ff] outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[#00a859]"
                            >
                              <bdi>{item.title}</bdi>
                            </Link>
                            {item.about && (
                              <p className="truncate text-[13px] text-[#9aa5bf]">
                                <bdi>{item.about}</bdi>
                              </p>
                            )}
                          </div>
                        </div>
                      </th>
                      <td className="hidden px-4 py-[11px] text-[13px] text-[#b4bcd0] lg:table-cell">{item.kindName}</td>
                      <td className="hidden px-4 py-[11px] text-[13px] text-[#9aa5bf] md:table-cell">{capital(timeAgo(item.updatedAt, lang))}</td>
                      <td className="px-3 py-[11px] sm:px-4">
                        <StatusBadge status={item.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length < rows.length && (
                <button
                  type="button"
                  onClick={() => setEverything(true)}
                  className="flex min-h-[48px] w-full items-center justify-center border-t border-[#1f2a3e] text-sm font-medium text-[#b4bcd0] outline-none transition-colors hover:bg-[#162034] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a859]"
                >
                  {t(`Show all ${rows.length}`, `اعرض الكل (${rows.length})`)}
                </button>
              )}
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-[#9aa5bf]">
              {t('Nothing matches. Try another status, type or word.', 'لا نتائج. جرّب حالة أو نوعًا أو كلمة أخرى.')}
            </p>
          )}
        </section>
      )}
    </div>
  );
};

export default CreatorDashboard;
