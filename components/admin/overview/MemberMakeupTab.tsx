import React, { useState } from 'react';
import EnhancedCard from '../../ui/EnhancedCard';
import type { MemberMakeup } from '../../../backend/src/shared/adminOverview';
import { IRAQ_UNIVERSITIES, NOT_ENROLLED, universityLabel } from '../../../data/iraqUniversities';
import { ROLE_META } from '../../../services/roles';
import { CHART, fmtNum } from './chartKit';
import { useAdminFetch } from './useAdminFetch';
import { CardHead, Meter, TabError, TabLoading, sharePct } from './TabStates';

const UNIVERSITIES_SHOWN = 10;
/** Two-part splits: the first two categorical hues, checked for colour-blind
 *  separation on the card surface. "Not on the list" stays neutral. */
const SPLIT = ['#3987e5', '#d95926', '#4a5872'] as const;

interface Part {
  label: string;
  count: number;
}

/** One whole in parts, as a thin bar with a legend that carries the numbers. */
const Split: React.FC<{ title: string; parts: Part[]; ar: boolean }> = ({ title, parts, ar }) => {
  const total = parts.reduce((s, p) => s + p.count, 0);
  const shown = parts.filter((p) => p.count > 0);
  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-[#d2d7e3]">{title}</p>
      <div
        className="flex h-2 gap-0.5 overflow-hidden rounded-full"
        role="img"
        aria-label={`${title}: ${parts.map((p) => `${p.label} ${p.count}`).join(ar ? '، ' : ', ')}`}
      >
        {total === 0 ? (
          <div className="h-full w-full bg-[#1a2332]" />
        ) : (
          shown.map((p) => (
            <div
              key={p.label}
              className="h-full"
              style={{ width: `${(p.count / total) * 100}%`, backgroundColor: SPLIT[parts.indexOf(p)] }}
            />
          ))
        )}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#9aa5bf]">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-2 rounded-sm" style={{ backgroundColor: SPLIT[i] }} />
            {p.label}
            <span dir="ltr" className="font-semibold text-[#d2d7e3]">{fmtNum(p.count)}</span>
            <span>{sharePct(p.count, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const MemberMakeupTab: React.FC<{ ar: boolean; refreshKey?: number }> = ({ ar, refreshKey = 0 }) => {
  const { data, loading, error, reload } = useAdminFetch<MemberMakeup>('/admin/overview/members', refreshKey);
  const [allUnis, setAllUnis] = useState(false);

  if (!data) return error ? <TabError ar={ar} error={error} onRetry={() => void reload()} /> : <TabLoading ar={ar} />;

  const lang = ar ? 'ar' : 'en';
  const notEnrolled = data.universities.find((u) => u.name === NOT_ENROLLED)?.count ?? 0;
  const named = data.universities.filter((u) => u.name !== NOT_ENROLLED);
  const withUni = named.reduce((s, u) => s + u.count, 0);
  const top = named[0]?.count ?? 0;
  const shown = allUnis ? named : named.slice(0, UNIVERSITIES_SHOWN);

  // Public or private, federal or Kurdistan Region, from the picker's own list.
  const meta = new Map(IRAQ_UNIVERSITIES.map((u) => [u.name, u]));
  const tally = { public: 0, private: 0, federal: 0, kurdistan: 0, unlisted: 0 };
  for (const u of named) {
    const m = meta.get(u.name);
    if (!m) {
      tally.unlisted += u.count;
      continue;
    }
    tally[m.type] += u.count;
    tally[m.region] += u.count;
  }
  const unlistedLabel = ar ? 'ليست في القائمة' : 'Not on the list';

  return (
    <div className={`space-y-6 transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <div className="grid gap-6 lg:grid-cols-2">
        <EnhancedCard padding="lg" className="min-w-0">
          <CardHead title={ar ? 'الأدوار' : 'Roles'} sub={ar ? 'كل الحسابات، بحسب الدور.' : 'Every account, by role.'} />
          <ul className="grid grid-cols-3 gap-3">
            {(['user', 'creator', 'admin'] as const).map((r) => {
              const m = ROLE_META[r];
              return (
                <li key={r} className="rounded-xl bg-[#0d1421] px-3 py-3">
                  <p className="flex items-center gap-1.5 text-xs text-[#9aa5bf]">
                    <m.icon size={12} aria-hidden style={{ color: m.color }} />
                    {m.label[lang]}
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-[#f3f6ff]">
                    <span dir="ltr">{fmtNum(data.roles[r])}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        </EnhancedCard>

        <EnhancedCard padding="lg" className="min-w-0">
          <CardHead title={ar ? 'اللغة' : 'Language'} sub={ar ? 'اللغة التي يستخدم بها كل عضو الأكاديمية.' : 'The language each member uses the Academy in.'} />
          <Split
            title={ar ? 'لغة الواجهة' : 'Interface language'}
            ar={ar}
            parts={[
              { label: 'English', count: data.languages.en },
              { label: 'العربية', count: data.languages.ar },
            ]}
          />
        </EnhancedCard>
      </div>

      <EnhancedCard padding="lg">
        <CardHead
          title={ar ? 'الجامعات' : 'Universities'}
          sub={
            ar ? (
              <>عدد من اختاروا جامعة: <span dir="ltr">{fmtNum(withUni)}</span> من أصل <span dir="ltr">{fmtNum(data.total)}</span>.</>
            ) : (
              <><span dir="ltr">{fmtNum(withUni)}</span> of <span dir="ltr">{fmtNum(data.total)}</span> members picked a university.</>
            )
          }
        />
        {named.length === 0 ? (
          <p className="text-xs text-[#8592ad]">{ar ? 'لم يختر أحد جامعة بعد.' : 'Nobody has picked a university yet.'}</p>
        ) : (
          <ol className="space-y-3">
            {shown.map((u) => (
              <li key={u.name}>
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="min-w-0 text-[#d2d7e3]" dir="auto">{universityLabel(u.name, lang).text}</span>
                  <span dir="ltr" className="flex-shrink-0 tabular-nums">
                    <span className="font-semibold text-[#f3f6ff]">{fmtNum(u.count)}</span>
                    <span className="ms-2 text-[#9aa5bf]">{sharePct(u.count, withUni)}</span>
                  </span>
                </div>
                <div className="mt-1.5">
                  {/* Scaled to the largest, so the top university fills the row. */}
                  <Meter share={top ? u.count / top : 0} color={CHART.visited} />
                </div>
              </li>
            ))}
          </ol>
        )}
        {named.length > UNIVERSITIES_SHOWN && (
          <button
            type="button"
            onClick={() => setAllUnis((v) => !v)}
            className="mt-3 min-h-tap text-xs font-semibold text-[#8592ad] hover:text-[#d2d7e3]"
          >
            {allUnis ? (ar ? 'عرض أقل' : 'Show fewer') : ar ? `عرض الكل (${named.length})` : `Show all ${named.length}`}
          </button>
        )}
        <p className="mt-4 text-[11px] text-[#9aa5bf]">
          {ar ? 'قالوا إنهم غير مسجّلين في جامعة: ' : 'Said they are not at a university: '}
          <span dir="ltr" className="font-semibold text-[#d2d7e3]">{fmtNum(notEnrolled)}</span>
          {' · '}
          {ar ? 'لم يجيبوا: ' : 'Have not answered: '}
          <span dir="ltr" className="font-semibold text-[#d2d7e3]">{fmtNum(data.universityUnset)}</span>
        </p>
        {withUni > 0 && (
          <div className="mt-5 grid gap-5 border-t border-[#263248]/60 pt-5 sm:grid-cols-2">
            <Split
              title={ar ? 'حكومية أم أهلية' : 'Public or private'}
              ar={ar}
              parts={[
                { label: ar ? 'حكومية' : 'Public', count: tally.public },
                { label: ar ? 'أهلية' : 'Private', count: tally.private },
                { label: unlistedLabel, count: tally.unlisted },
              ]}
            />
            <Split
              title={ar ? 'المنطقة' : 'Region'}
              ar={ar}
              parts={[
                { label: ar ? 'العراق الاتحادي' : 'Federal Iraq', count: tally.federal },
                { label: ar ? 'إقليم كردستان' : 'Kurdistan Region', count: tally.kurdistan },
                { label: unlistedLabel, count: tally.unlisted },
              ]}
            />
          </div>
        )}
      </EnhancedCard>
    </div>
  );
};

export default MemberMakeupTab;
