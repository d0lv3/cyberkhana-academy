import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, Minus, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import EnhancedCard from '../../components/ui/EnhancedCard';
import { PageLoader } from '../../components/ui/LiquidLogoLoader';
import ActivityChart from '../../components/admin/overview/ActivityChart';
import SignupsChart from '../../components/admin/overview/SignupsChart';
import ReachChart from '../../components/admin/overview/ReachChart';
import RecentlyActive from '../../components/admin/overview/RecentlyActive';
import NeedsAttention from '../../components/admin/overview/NeedsAttention';
import ReturnRate from '../../components/admin/overview/ReturnRate';
import ContentHealthTab from '../../components/admin/overview/ContentHealthTab';
import MemberMakeupTab from '../../components/admin/overview/MemberMakeupTab';
import AdminLogTab from '../../components/admin/overview/AdminLogTab';
import SpotlightEditor from '../../components/admin/overview/SpotlightEditor';
import { CardHead } from '../../components/admin/overview/TabStates';
import { dateLocale, fmtDay, fmtNum, shiftDayKey } from '../../components/admin/overview/chartKit';
import { useLang } from '../../contexts/LangContext';
import { api } from '../../services/api';
import {
  OVERVIEW_RANGES,
  type AdminOverview,
  type OverviewRange,
} from '../../backend/src/shared/adminOverview';

const RANGE_LABEL: Record<OverviewRange, { en: string; ar: string }> = {
  30: { en: '30 days', ar: '30 يومًا' },
  90: { en: '90 days', ar: '90 يومًا' },
  365: { en: '12 months', ar: '12 شهرًا' },
};

const PERIOD_PHRASE: Record<OverviewRange, { en: string; ar: string }> = {
  30: { en: 'in the last 30 days', ar: 'خلال آخر 30 يومًا' },
  90: { en: 'in the last 90 days', ar: 'خلال آخر 90 يومًا' },
  365: { en: 'in the last 12 months', ar: 'خلال آخر 12 شهرًا' },
};

const TABS = [
  { id: 'activity', en: 'Activity', ar: 'النشاط' },
  { id: 'content', en: 'Content', ar: 'المحتوى' },
  { id: 'members', en: 'Members', ar: 'الأعضاء' },
  { id: 'log', en: 'Admin log', ar: 'سجل الإدارة' },
] as const;
type TabId = (typeof TABS)[number]['id'];
const isTab = (v: string | null): v is TabId => TABS.some((t) => t.id === v);

const StatTile: React.FC<{ label: string; value: number; children?: React.ReactNode }> = ({
  label,
  value,
  children,
}) => (
  <EnhancedCard padding="lg" className="min-w-0">
    <p className="text-xs text-[#9aa5bf]">{label}</p>
    <p className="mt-1.5 text-3xl font-semibold leading-tight text-[#f3f6ff]">
      <span dir="ltr">{fmtNum(value)}</span>
    </p>
    {children && <div className="mt-1.5 space-y-0.5 text-[11px] leading-snug text-[#9aa5bf]">{children}</div>}
  </EnhancedCard>
);

/** Joined this week against the week before, with the direction in words and
 *  an icon as well as colour. */
const JoinedDelta: React.FC<{ now: number; before: number; ar: boolean }> = ({ now, before, ar }) => {
  if (now === before) {
    return (
      <p className="flex items-center gap-1">
        <Minus size={12} aria-hidden />
        {ar ? 'مثل الأيام السبعة التي قبلها' : 'Same as the 7 days before'}
      </p>
    );
  }
  const up = now > before;
  const Icon = up ? TrendingUp : TrendingDown;
  const amount = before ? `${Math.round((Math.abs(now - before) / before) * 100)}%` : fmtNum(Math.abs(now - before));
  return (
    <p className="flex items-center gap-1" style={{ color: up ? '#2fbf5b' : '#e66767' }}>
      <Icon size={12} aria-hidden />
      <span>
        {ar
          ? `${up ? 'أكثر' : 'أقل'} بـ ${amount} من الأيام السبعة التي قبلها`
          : `${up ? 'Up' : 'Down'} ${amount} on the 7 days before`}
      </span>
    </p>
  );
};

const AdminOverviewPage: React.FC = () => {
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [range, setRange] = useState<OverviewRange>(30);
  /* The open tab lives in the address, so a link can point at one. Tabs once
     opened stay mounted (hidden), which keeps their data and scroll state. */
  const [params, setParams] = useSearchParams();
  const tab: TabId = isTab(params.get('tab')) ? (params.get('tab') as TabId) : 'activity';
  const [opened, setOpened] = useState<Set<TabId>>(() => new Set([tab]));
  /** Goes up with each press of Refresh, so the open tabs fetch again too. */
  const [refreshKey, setRefreshKey] = useState(0);
  const openTab = (next: TabId) => {
    setOpened((s) => (s.has(next) ? s : new Set(s).add(next)));
    setParams(next === 'activity' ? {} : { tab: next }, { replace: true });
  };
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    // Tabs follow the reading direction: in Arabic, the next tab is to the left.
    const forward = ar ? 'ArrowLeft' : 'ArrowRight';
    const back = ar ? 'ArrowRight' : 'ArrowLeft';
    const to = e.key === forward ? i + 1 : e.key === back ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = TABS[(to + TABS.length) % TABS.length].id;
    openTab(next);
    document.getElementById(`admin-tab-${next}`)?.focus();
  };
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Counts the requests sent, so an answer to an older one is dropped. */
  const ticket = useRef(0);

  const load = useCallback(async (r: OverviewRange) => {
    const mine = ++ticket.current;
    setLoading(true);
    setError(null);
    try {
      const next = await api.get<AdminOverview>(`/admin/overview?range=${r}`);
      if (mine === ticket.current) setData(next);
    } catch (err) {
      if (mine === ticket.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [load, range]);

  const header = (
    <PageHeader
      iconNode={<Activity size={38} strokeWidth={1.7} className="flex-shrink-0 text-[#9fef00]" />}
      title={ar ? 'لوحة الإدارة' : 'Admin dashboard'}
      subtitle={ar ? 'كيف يستخدم الأعضاء الأكاديمية.' : 'How members are using the Academy.'}
    >
      <div className="flex items-center gap-3">
        {data && (
          <span className="text-xs text-[#8592ad]">
            {ar ? 'محدّث' : 'Updated'}{' '}
            <span dir="ltr">
              {new Date(data.generatedAt).toLocaleTimeString(dateLocale(ar), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
            </span>
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            void load(range);
            setRefreshKey((k) => k + 1);
          }}
          disabled={loading}
          aria-label={ar ? 'تحديث' : 'Refresh'}
          title={ar ? 'تحديث' : 'Refresh'}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg border border-[#263248] bg-[#121a2a] text-[#8390ac] transition-all hover:border-[#00a859]/40 hover:text-[#00a859] disabled:opacity-60"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>
    </PageHeader>
  );

  if (!data) {
    return (
      <div className="space-y-6">
        {header}
        <EnhancedCard padding="xl" className="text-center">
          {error ? (
            <div className="space-y-3">
              <p className="text-sm text-red-300">
                {ar ? 'تعذّر تحميل لوحة الإدارة.' : "Couldn't load the dashboard."} <span dir="auto">{error}</span>
              </p>
              <button
                type="button"
                onClick={() => void load(range)}
                className="min-h-tap rounded-lg border border-[#263248] px-4 text-sm font-semibold text-[#d2d7e3] hover:border-[#00a859]/40"
              >
                {ar ? 'حاول مرة أخرى' : 'Try again'}
              </button>
            </div>
          ) : (
            <PageLoader label={ar ? 'جارٍ تحميل لوحة الإدارة' : 'Loading the dashboard'} className="py-6" />
          )}
        </EnhancedCard>
      </div>
    );
  }

  const { totals, today, trackingSince } = data;
  /** A note for a window that began before visits were counted. */
  const partialSince = (windowStart: string) =>
    trackingSince && trackingSince > windowStart ? (
      <p className="text-[#7c8aa6]">
        {ar ? 'تُعدّ الزيارات منذ ' : 'Visits counted since '}
        {fmtDay(trackingSince, ar, { day: 'numeric', month: 'short' })}
      </p>
    ) : null;
  const learnedLine = (n: number) => (
    <p>
      <span dir="ltr" className="font-semibold text-[#d2d7e3]">{fmtNum(n)}</span>{' '}
      {ar ? 'أكملوا نشاطًا' : 'completed something'}
    </p>
  );
  const period = PERIOD_PHRASE[data.range][ar ? 'ar' : 'en'];
  const joinedInRange = data.days.reduce((s, d) => s + d.joined, 0);
  const refetching = loading && data.range !== range;

  return (
    <div className="space-y-6">
      {header}

      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {ar ? 'تعذّر التحديث، والأرقام أدناه من آخر تحميل ناجح.' : "Couldn't refresh. The figures below are from the last successful load."}
        </p>
      )}

      {/* Headline figures. Each names its own period, so the range control
          further down does not apply to them. */}
      <section aria-label={ar ? 'الأرقام الرئيسية' : 'Headline figures'} className="grid grid-cols-1 gap-3 xs:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
        <StatTile label={ar ? 'الأعضاء' : 'Members'} value={totals.members}>
          <p className="flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-2 rounded-full bg-[#0ca30c]" />
            <span>
              <span dir="ltr" className="font-semibold text-[#d2d7e3]">{fmtNum(totals.onlineNow)}</span>{' '}
              {ar ? 'متصلون الآن' : 'online now'}
            </span>
          </p>
        </StatTile>
        <StatTile label={ar ? 'انضموا خلال آخر 7 أيام' : 'Joined, last 7 days'} value={totals.joined7}>
          <JoinedDelta now={totals.joined7} before={totals.joinedPrev7} ar={ar} />
        </StatTile>
        <StatTile label={ar ? 'نشطون اليوم' : 'Active today'} value={totals.active.today}>
          {learnedLine(totals.learned.today)}
          {partialSince(today)}
        </StatTile>
        <StatTile label={ar ? 'نشطون خلال آخر 7 أيام' : 'Active, last 7 days'} value={totals.active.d7}>
          {learnedLine(totals.learned.d7)}
          {partialSince(shiftDayKey(today, -6))}
        </StatTile>
        <StatTile label={ar ? 'نشطون خلال آخر 30 يومًا' : 'Active, last 30 days'} value={totals.active.d30}>
          {learnedLine(totals.learned.d30)}
          {partialSince(shiftDayKey(today, -29))}
        </StatTile>
      </section>

      <NeedsAttention attention={data.attention} ar={ar} />

      <div
        role="tablist"
        aria-label={ar ? 'أقسام لوحة الإدارة' : 'Dashboard sections'}
        className="-mx-1 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[#263248] px-1"
        onKeyDown={onTabKey}
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`admin-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`admin-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => openTab(t.id)}
            className={`-mb-px min-h-tap flex-shrink-0 border-b-2 px-4 text-sm font-semibold transition-colors ${
              tab === t.id
                ? 'border-[#00a859] text-[#f3f6ff]'
                : 'border-transparent text-[#8592ad] hover:text-[#d2d7e3]'
            }`}
          >
            {t[ar ? 'ar' : 'en']}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id="admin-panel-activity"
        aria-labelledby="admin-tab-activity"
        hidden={tab !== 'activity'}
        className="space-y-6"
      >
      <EnhancedCard padding="lg">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#f3f6ff]">{ar ? 'آخر من دخلوا' : 'Recently active'}</h2>
          <Link to="/admin/members" className="text-xs font-semibold text-[#9fef00] hover:underline">
            {ar ? 'كل الأعضاء' : 'All members'}
          </Link>
        </div>
        <RecentlyActive members={data.recent} generatedAt={data.generatedAt} ar={ar} />
      </EnhancedCard>

      {/* Fixed at the last ten weeks, so it sits above the period control,
          which scopes only what comes after it. */}
      <EnhancedCard padding="lg">
        <CardHead
          title={ar ? 'هل يعودون؟' : 'Do they come back?'}
          sub={
            ar
              ? 'من انضموا في كل أسبوع من الأسابيع العشرة الأخيرة، وكم منهم عاد بعد أسبوع وأسبوعين وأربعة وثمانية.'
              : 'Members who joined in each of the last ten weeks, and how many came back one, two, four and eight weeks later.'
          }
        />
        <ReturnRate cohorts={data.returning} ar={ar} />
      </EnhancedCard>

      {/* Range: one control, scoping everything below it. */}
      <div className="space-y-2">
        <div role="group" aria-label={ar ? 'الفترة' : 'Period'} className="inline-flex rounded-lg border border-[#263248] bg-[#0d1421] p-1">
          {OVERVIEW_RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`min-h-9 rounded-md px-3.5 text-xs font-semibold transition-colors touch:min-h-tap ${
                range === r ? 'bg-[#1a2332] text-[#f3f6ff]' : 'text-[#8592ad] hover:text-[#d2d7e3]'
              }`}
            >
              {RANGE_LABEL[r][ar ? 'ar' : 'en']}
            </button>
          ))}
        </div>
        <p className="text-[11px] leading-relaxed text-[#7c8aa6]">
          {ar
            ? `الأيام بتوقيت بغداد. ${trackingSince ? `تُعدّ الزيارات منذ ${fmtDay(trackingSince, ar, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'يبدأ عدّ الزيارات مع أول زيارة'}، أما الأنشطة المكتملة فلها سجل يمتد سنة.`
            : `Days run on Baghdad time. ${trackingSince ? `Visits are counted from ${fmtDay(trackingSince, ar, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Visits are counted from the next one'}; completed activities go back a year.`}
        </p>
      </div>

      {/* While another range loads, the charts keep their last picture, dimmed,
          rather than jumping to a spinner. */}
      <div className={`space-y-6 transition-opacity ${refetching ? 'opacity-50' : ''}`} aria-busy={refetching}>
        <EnhancedCard padding="lg">
          <h2 className="text-sm font-semibold text-[#f3f6ff]">{ar ? 'النشاط اليومي' : 'Daily activity'}</h2>
          <p className="mb-4 mt-0.5 text-xs text-[#9aa5bf]">
            {ar ? 'عدد الأعضاء في كل يوم.' : 'Members per day.'}
          </p>
          <ActivityChart days={data.days} trackingSince={trackingSince} ar={ar} />
        </EnhancedCard>

        <div className="grid gap-6 lg:grid-cols-2">
          <EnhancedCard padding="lg" className="min-w-0">
            <h2 className="text-sm font-semibold text-[#f3f6ff]">{ar ? 'الأعضاء الجدد' : 'New members'}</h2>
            <p className="mb-4 mt-0.5 text-xs text-[#9aa5bf]">
              {ar ? (
                <>عدد المنضمين {period}: <span dir="ltr">{fmtNum(joinedInRange)}</span>.</>
              ) : (
                <><span dir="ltr">{fmtNum(joinedInRange)}</span> joined {period}.</>
              )}
            </p>
            <SignupsChart days={data.days} ar={ar} />
          </EnhancedCard>

          <EnhancedCard padding="lg" className="min-w-0">
            <h2 className="text-sm font-semibold text-[#f3f6ff]">{ar ? 'إلى أين يصل الأعضاء' : 'How far members get'}</h2>
            <p className="mb-4 mt-0.5 text-xs text-[#9aa5bf]">
              {ar ? (
                <>من الأعضاء الذين انضموا {period}، وعددهم <span dir="ltr">{fmtNum(data.funnel.joined)}</span>.</>
              ) : (
                <>Of the <span dir="ltr">{fmtNum(data.funnel.joined)}</span> members who joined {period}.</>
              )}
            </p>
            <ReachChart funnel={data.funnel} ar={ar} />
            <p className="mt-4 text-[11px] leading-relaxed text-[#7c8aa6]">
              {ar
                ? 'يمكن للعضو أن يُكمل درسًا دون أن يسجّل في شيء، لذلك قد يكون صفّ أطول من الذي فوقه.'
                : 'A member can finish a lesson without enrolling in anything, so a row can be longer than the one above it.'}
            </p>
          </EnhancedCard>
        </div>
      </div>
      </div>

      {(['content', 'members', 'log'] as const).map((id) =>
        opened.has(id) ? (
          <div key={id} role="tabpanel" id={`admin-panel-${id}`} aria-labelledby={`admin-tab-${id}`} hidden={tab !== id}>
            {id === 'content' && (
              <div className="space-y-6">
                <SpotlightEditor ar={ar} refreshKey={refreshKey} />
                <ContentHealthTab ar={ar} refreshKey={refreshKey} />
              </div>
            )}
            {id === 'members' && <MemberMakeupTab ar={ar} refreshKey={refreshKey} />}
            {id === 'log' && <AdminLogTab ar={ar} refreshKey={refreshKey} />}
          </div>
        ) : null
      )}
    </div>
  );
};

export default AdminOverviewPage;
