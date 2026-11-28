import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import EnhancedCard from '../../ui/EnhancedCard';
import type { ContentHealth, ContentModuleRow } from '../../../backend/src/shared/adminOverview';
import { MIN_RATINGS } from '../../../backend/src/shared/adminOverview';
import { CHART, fmtNum } from './chartKit';
import { useAdminFetch } from './useAdminFetch';
import { CardHead, Meter, TabError, TabLoading, sharePct } from './TabStates';

const MODULES_SHOWN = 10;

const LANGUAGE_NAMES: Record<string, string> = {
  python: 'Python',
  cpp: 'C++',
  c: 'C',
  javascript: 'JavaScript',
  bash: 'Bash',
  java: 'Java',
  go: 'Go',
  rust: 'Rust',
};

const TRACKS: Record<string, { en: string; ar: string }> = {
  programming: { en: 'Programming', ar: 'البرمجة' },
  networking: { en: 'Networking', ar: 'الشبكات' },
  'os-modules': { en: 'Modules', ar: 'الوحدات' },
  'cybersecurity-modules': { en: 'Cybersecurity', ar: 'الأمن السيبراني' },
};

/** "linux-for-cybersecurity" as "Linux for cybersecurity". */
function fromSlug(slug: string): string {
  const words = slug.replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : slug;
}

const languageName = (slug: string) => LANGUAGE_NAMES[slug] ?? fromSlug(slug);

function moduleName(m: ContentModuleRow, ar: boolean): string {
  const t = m.title ? (ar ? m.title.ar || m.title.en : m.title.en || m.title.ar) : '';
  if (t) return t;
  // Keys are `os:<slug>` or `prog:<language>:<slug>` (shared/xp.ts groupKey).
  const parts = m.key.split(':');
  return fromSlug(parts[parts.length - 1] ?? m.key);
}

const pick = (t: { en: string; ar: string }, ar: boolean) => (ar ? t.ar || t.en : t.en || t.ar);

const Stars: React.FC<{ value: number }> = ({ value }) => (
  <span className="inline-flex items-center gap-1 font-semibold text-[#f3f6ff] tabular-nums" dir="ltr">
    <Star size={12} aria-hidden className="fill-[#fab219] text-[#fab219]" />
    {value.toFixed(1)}
  </span>
);

const ContentHealthTab: React.FC<{ ar: boolean; refreshKey?: number }> = ({ ar, refreshKey = 0 }) => {
  const { data, loading, error, reload } = useAdminFetch<ContentHealth>('/admin/overview/content', refreshKey);
  const [allModules, setAllModules] = useState(false);

  if (!data) return error ? <TabError ar={ar} error={error} onRetry={() => void reload()} /> : <TabLoading ar={ar} />;

  const { ratings, paths, modules } = data;
  const shownModules = allModules ? modules : modules.slice(0, MODULES_SHOWN);

  return (
    <div className={`space-y-6 transition-opacity ${loading ? 'opacity-60' : ''}`}>
      {/* Ratings */}
      <EnhancedCard padding="lg">
        <CardHead
          title={ar ? 'التقييمات' : 'Ratings'}
          sub={ar ? 'ما يقوله المتعلمون بعد إنهاء المحتوى.' : 'What learners say when they finish something.'}
          action={
            <Link to="/creators/feedback" className="text-xs font-semibold text-[#9fef00] hover:underline">
              {ar ? 'كل التقييمات' : 'All feedback'}
            </Link>
          }
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { label: ar ? 'كل الأوقات' : 'All time', avg: ratings.average, n: ratings.count },
            { label: ar ? 'آخر 30 يومًا' : 'Last 30 days', avg: ratings.average30, n: ratings.count30 },
          ].map((r) => (
            <div key={r.label} className="rounded-xl bg-[#0d1421] px-4 py-3">
              <p className="text-xs text-[#9aa5bf]">{r.label}</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-semibold text-[#f3f6ff]" dir="ltr">
                  {r.avg === null ? '0' : r.avg.toFixed(1)}
                </span>
                <span className="text-xs text-[#9aa5bf]">
                  {ar ? 'من 5، عدد التقييمات: ' : 'out of 5, from '}
                  <span dir="ltr">{fmtNum(r.n)}</span>
                  {ar ? '' : r.n === 1 ? ' rating' : ' ratings'}
                </span>
              </p>
            </div>
          ))}
        </div>

        <h3 className="mb-2 mt-5 text-xs font-semibold text-[#d2d7e3]">{ar ? 'الأقل تقييمًا' : 'Lowest rated'}</h3>
        {ratings.lowest.length === 0 ? (
          <p className="text-xs text-[#8592ad]">
            {ar
              ? `لا شيء بعد: يحتاج المحتوى ${MIN_RATINGS} تقييمات على الأقل ليظهر هنا.`
              : `Nothing yet: an item needs at least ${MIN_RATINGS} ratings to show here.`}
          </p>
        ) : (
          <ul className="divide-y divide-[#263248]/60">
            {ratings.lowest.map((r) => (
              <li key={`${r.track}:${r.contextId}`} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-[#f3f6ff]" dir="auto">{r.title || r.contextId}</p>
                  <p className="text-[11px] text-[#8592ad]">{TRACKS[r.track] ? pick(TRACKS[r.track], ar) : r.track}</p>
                </div>
                <div className="flex-shrink-0 text-end">
                  <Stars value={r.average} />
                  <p className="text-[11px] text-[#8592ad]">
                    <span dir="ltr">{fmtNum(r.count)}</span> {ar ? 'تقييمات' : r.count === 1 ? 'rating' : 'ratings'}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </EnhancedCard>

      {/* Paths */}
      <EnhancedCard padding="lg">
        <CardHead
          title={ar ? 'المسارات' : 'Paths'}
          sub={ar ? 'من سجّل في كل مسار منشور، ومن أنهاه.' : 'Who enrolled in each published path, and who finished it.'}
        />
        {paths.length === 0 ? (
          <p className="text-xs text-[#8592ad]">{ar ? 'لا توجد مسارات منشورة.' : 'No published paths.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-xs">
              <thead className="text-[#9aa5bf]">
                <tr>
                  <th scope="col" className="py-2 pe-3 text-start font-semibold">{ar ? 'المسار' : 'Path'}</th>
                  <th scope="col" className="px-3 py-2 text-end font-semibold">{ar ? 'سجّلوا' : 'Enrolled'}</th>
                  <th scope="col" className="px-3 py-2 text-end font-semibold">{ar ? 'أنهوا' : 'Finished'}</th>
                  <th scope="col" className="w-40 px-3 py-2 text-start font-semibold">{ar ? 'نسبة الإنهاء' : 'Finish rate'}</th>
                  <th scope="col" className="ps-3 py-2 text-end font-semibold">{ar ? 'الشهادات' : 'Certificates'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263248]/60 text-[#d2d7e3]">
                {paths.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pe-3 text-[#f3f6ff]"><span dir="auto">{pick(p.title, ar)}</span></td>
                    <td className="px-3 py-2.5 text-end tabular-nums">{fmtNum(p.enrolled)}</td>
                    <td className="px-3 py-2.5 text-end tabular-nums">{fmtNum(p.finished)}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="flex-1"><Meter share={p.enrolled ? p.finished / p.enrolled : 0} color={CHART.learned} /></div>
                        <span className="w-9 text-end tabular-nums">{sharePct(p.finished, p.enrolled)}</span>
                      </div>
                    </td>
                    <td className="ps-3 py-2.5 text-end tabular-nums">{fmtNum(p.certificates)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </EnhancedCard>

      {/* Modules */}
      <EnhancedCard padding="lg">
        <CardHead
          title={ar ? 'الوحدات' : 'Modules'}
          sub={
            ar
              ? 'من بدأ كل وحدة، ومن أنهاها، والدرس الذي يتوقف عنده أكثر من لم يُنهوها.'
              : "Who started each module, who finished it, and the lesson where most of those who haven't finished are stuck."
          }
        />
        {modules.length === 0 ? (
          <p className="text-xs text-[#8592ad]">{ar ? 'لا توجد وحدات.' : 'No modules.'}</p>
        ) : (
          <>
            <ul className="divide-y divide-[#263248]/60">
              {shownModules.map((m) => (
                <li key={m.key} className="py-3 first:pt-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="min-w-0 text-sm font-semibold text-[#f3f6ff]">
                      <span dir="auto">{moduleName(m, ar)}</span>
                      <span className="ms-2 text-[11px] font-normal text-[#8592ad]">
                        {m.kind === 'programming' && m.language
                          ? `${ar ? 'برمجة' : 'Programming'} · ${languageName(m.language)}`
                          : ar ? 'وحدة' : 'Module'}
                        {' · '}
                        <span dir="ltr">{fmtNum(m.stops)}</span> {ar ? 'دروس' : m.stops === 1 ? 'lesson' : 'lessons'}
                      </span>
                    </p>
                    <p className="flex-shrink-0 text-xs text-[#9aa5bf]">
                      {ar ? 'بدأوا ' : 'Started '}
                      <span dir="ltr" className="font-semibold text-[#d2d7e3]">{fmtNum(m.started)}</span>
                      {' · '}
                      {ar ? 'أنهوا ' : 'Finished '}
                      <span dir="ltr" className="font-semibold text-[#d2d7e3]">{fmtNum(m.finished)}</span>
                      <span className="ms-1">({sharePct(m.finished, m.started)})</span>
                    </p>
                  </div>
                  <div className="mt-2">
                    <Meter share={m.started ? m.finished / m.started : 0} color={CHART.learned} />
                  </div>
                  {m.stall && (
                    <p className="mt-1.5 text-[11px] text-[#9aa5bf]">
                      {ar ? 'يتوقف أكثرهم عند: ' : 'Most are stuck at: '}
                      <span className="text-[#d2d7e3]" dir="auto">
                        {m.stall.title
                          ? pick(m.stall.title, ar)
                          : ar
                            ? `الدرس ${m.stall.index + 1} من ${m.stops}`
                            : `lesson ${m.stall.index + 1} of ${m.stops}`}
                      </span>
                      {' · '}
                      <span dir="ltr">{fmtNum(m.stall.learners)}</span> {ar ? 'متعلمين' : m.stall.learners === 1 ? 'learner' : 'learners'}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {modules.length > MODULES_SHOWN && (
              <button
                type="button"
                onClick={() => setAllModules((v) => !v)}
                className="mt-3 min-h-tap text-xs font-semibold text-[#8592ad] hover:text-[#d2d7e3]"
              >
                {allModules
                  ? ar ? 'عرض أقل' : 'Show fewer'
                  : ar ? `عرض الكل (${modules.length})` : `Show all ${modules.length}`}
              </button>
            )}
          </>
        )}
      </EnhancedCard>
    </div>
  );
};

export default ContentHealthTab;
