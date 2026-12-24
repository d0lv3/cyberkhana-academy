import React, { useEffect, useState } from 'react';
import EnhancedCard from '../../ui/EnhancedCard';
import type { AdminLogEntry } from '../../../backend/src/shared/adminOverview';
import { ROLE_META, type Role } from '../../../services/roles';
import { api } from '../../../services/api';
import { dateLocale, fmtNum } from './chartKit';
import { useAdminFetch } from './useAdminFetch';
import { CardHead, TabError, TabLoading } from './TabStates';

interface Page {
  entries: AdminLogEntry[];
  next: string | null;
}

/** A name someone typed for themselves: shown as written, in its own direction. */
const Name: React.FC<{ who: { name: string } | null | undefined; ar: boolean; fallback: 'actor' | 'target' }> = ({
  who,
  ar,
  fallback,
}) =>
  who ? (
    <bdi className="font-semibold text-[#f3f6ff]">{who.name || (ar ? 'بلا اسم' : 'no name')}</bdi>
  ) : (
    <span className="italic text-[#9aa5bf]">
      {fallback === 'actor' ? (ar ? 'مشرف سابق' : 'a former admin') : ar ? 'حساب محذوف' : 'a deleted account'}
    </span>
  );

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const roleLabel = (v: unknown, ar: boolean) =>
  ROLE_META[v as Role] ? ROLE_META[v as Role].label[ar ? 'ar' : 'en'] : str(v);

/** What the entry says was done. Built from parts, never from HTML strings:
 *  names and reasons are text people typed. */
function describe(e: AdminLogEntry, ar: boolean): { what: React.ReactNode; note?: string } {
  const t = <Name who={e.target} ar={ar} fallback="target" />;
  const d = e.details;
  const path = <bdi>{str(d.path)}</bdi>;
  switch (e.action) {
    case 'role_changed':
      return {
        what: ar ? (
          <>تغيير دور {t} من {roleLabel(d.from, ar)} إلى {roleLabel(d.to, ar)}</>
        ) : (
          <>Changed {t}&rsquo;s role from {roleLabel(d.from, ar)} to {roleLabel(d.to, ar)}</>
        ),
      };
    case 'ban_changed':
      return d.banned
        ? { what: ar ? <>حظر {t}</> : <>Banned {t}</> }
        : { what: ar ? <>رفع الحظر عن {t}</> : <>Lifted the ban on {t}</> };
    case 'account_deleted':
      return { what: ar ? <>حذف حساب</> : <>Deleted an account</> };
    case 'permissions_changed': {
      const n = Array.isArray(d.permissions) ? d.permissions.length : 0;
      return {
        what: ar ? (
          <>تعديل صلاحيات {t} كمنشئ محتوى (عدد الصلاحيات الآن: <span dir="ltr">{n}</span>)</>
        ) : (
          <>Changed {t}&rsquo;s creator permissions ({n} now)</>
        ),
      };
    }
    case 'points_reset':
      return {
        what: ar ? (
          <>تصفير لوحة الصدارة (عدد الحسابات: <span dir="ltr">{fmtNum(num(d.affected))}</span>)</>
        ) : (
          <>Reset the leaderboard for {fmtNum(num(d.affected))} accounts</>
        ),
      };
    case 'points_awarded': {
      const amount = num(d.amount);
      const abs = <span dir="ltr">{fmtNum(Math.abs(amount))}</span>;
      return {
        what:
          amount >= 0
            ? ar ? <>منح {t} {abs} XP</> : <>Gave {t} {abs} XP</>
            : ar ? <>خصم {abs} XP من {t}</> : <>Took {abs} XP from {t}</>,
        note: str(d.reason),
      };
    }
    case 'tags_changed': {
      const tags = Array.isArray(d.tags) ? d.tags.map(str).filter(Boolean) : [];
      return tags.length
        ? { what: ar ? <>تعيين وسوم {t}: <bdi>{tags.join('، ')}</bdi></> : <>Set {t}&rsquo;s tags: <bdi>{tags.join(', ')}</bdi></> }
        : { what: ar ? <>إزالة وسوم {t}</> : <>Removed {t}&rsquo;s tags</> };
    }
    case 'picture_removed':
      return { what: ar ? <>إزالة صورة {t}</> : <>Removed {t}&rsquo;s picture</> };
    case 'certificate_revoked':
      return {
        what: ar ? <>سحب شهادة {t} في مسار {path}</> : <>Withdrew {t}&rsquo;s certificate for {path}</>,
        note: str(d.reason),
      };
    case 'certificate_restored':
      return { what: ar ? <>إعادة شهادة {t} في مسار {path}</> : <>Restored {t}&rsquo;s certificate for {path}</> };
    case 'certificate_reissued':
      return {
        what: ar ? (
          <>إعادة إصدار شهادة {t} في مسار {path} باسم <bdi>{str(d.name)}</bdi></>
        ) : (
          <>Reissued {t}&rsquo;s certificate for {path} as <bdi>{str(d.name)}</bdi></>
        ),
      };
    case 'spotlight_changed': {
      if (d.cleared) return { what: ar ? <>إزالة المختار للأعضاء</> : <>Removed the spotlight</> };
      const title = <bdi>{str(d.title) || str(d.id)}</bdi>;
      return { what: ar ? <>وضع {title} في المختار للأعضاء</> : <>Put {title} in the spotlight</> };
    }
    case 'start_here_changed':
      return d.kind === 'fundamentals'
        ? { what: ar ? <>إعادة نقطة البداية للأعضاء الجدد إلى الأساسيات</> : <>Set new members to start with Fundamentals again</> }
        : {
            what: ar ? (
              <>جعل {<bdi>{str(d.title) || str(d.id)}</bdi>} نقطة البداية للأعضاء الجدد</>
            ) : (
              <>Set new members to start with {<bdi>{str(d.title) || str(d.id)}</bdi>}</>
            ),
          };
    default:
      return { what: str(e.action) };
  }
}

/** What admins have done, newest first, grouped by day. */
const AdminLogTab: React.FC<{ ar: boolean; refreshKey?: number }> = ({ ar, refreshKey = 0 }) => {
  const first = useAdminFetch<Page>('/admin/log', refreshKey);
  const [more, setMore] = useState<{ entries: AdminLogEntry[]; next: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  // A refresh starts again from the newest page.
  useEffect(() => {
    setMore(null);
    setMoreError(null);
  }, [refreshKey]);

  if (!first.data) {
    return first.error ? <TabError ar={ar} error={first.error} onRetry={() => void first.reload()} /> : <TabLoading ar={ar} />;
  }

  const entries = [...first.data.entries, ...(more?.entries ?? [])];
  const next = more ? more.next : first.data.next;

  const loadMore = async () => {
    if (!next) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await api.get<Page>(`/admin/log?cursor=${encodeURIComponent(next)}`);
      setMore((m) => ({ entries: [...(m?.entries ?? []), ...page.entries], next: page.next }));
    } catch (err) {
      setMoreError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const dayOf = (iso: string) =>
    new Date(iso).toLocaleDateString(dateLocale(ar), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const timeOf = (iso: string) =>
    new Date(iso).toLocaleTimeString(dateLocale(ar), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  const groups: { day: string; items: AdminLogEntry[] }[] = [];
  for (const e of entries) {
    const day = dayOf(e.at);
    if (groups[groups.length - 1]?.day !== day) groups.push({ day, items: [] });
    groups[groups.length - 1].items.push(e);
  }

  return (
    <EnhancedCard padding="lg">
      <CardHead
        title={ar ? 'سجل الإدارة' : 'Admin log'}
        sub={
          ar
            ? 'ما غيّره المشرفون بأدوات الإدارة: الأدوار والحظر والصلاحيات ونقاط الخبرة والوسوم والصور والشهادات وحذف الحسابات والمختار للأعضاء.'
            : 'What admins changed with the admin tools: roles, bans, permissions, XP, tags, pictures, certificates, deleted accounts and the spotlight.'
        }
      />
      {entries.length === 0 ? (
        <p className="text-xs text-[#8592ad]">
          {ar ? 'لا شيء بعد. ما يغيّره المشرفون من الآن سيظهر هنا.' : 'Nothing yet. Changes admins make from now on will show here.'}
        </p>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.day}>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#8592ad]">{g.day}</h3>
              <ul className="divide-y divide-[#263248]/60">
                {g.items.map((e) => {
                  const { what, note } = describe(e, ar);
                  return (
                    <li key={e.id} className="py-2.5">
                      <p className="text-sm leading-relaxed text-[#d2d7e3]">{what}</p>
                      {note && (
                        <p className="mt-0.5 text-xs text-[#9aa5bf]">
                          {ar ? 'السبب: ' : 'Reason: '}
                          <bdi>{note}</bdi>
                        </p>
                      )}
                      <p className="mt-0.5 text-[11px] text-[#8592ad]">
                        <Name who={e.actor} ar={ar} fallback="actor" />
                        {' · '}
                        <time dateTime={e.at} dir="ltr">{timeOf(e.at)}</time>
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      {moreError && (
        <p className="mt-3 text-xs text-red-300">
          {ar ? 'تعذّر تحميل المزيد.' : "Couldn't load more."} <span dir="auto">{moreError}</span>
        </p>
      )}
      {next && (
        <button
          type="button"
          onClick={() => void loadMore()}
          disabled={loadingMore}
          className="mt-4 min-h-tap rounded-lg border border-[#263248] px-4 text-xs font-semibold text-[#d2d7e3] hover:border-[#00a859]/40 disabled:opacity-60"
        >
          {loadingMore ? (ar ? 'جارٍ التحميل...' : 'Loading...') : ar ? 'المزيد' : 'Show older'}
        </button>
      )}
    </EnhancedCard>
  );
};

export default AdminLogTab;
