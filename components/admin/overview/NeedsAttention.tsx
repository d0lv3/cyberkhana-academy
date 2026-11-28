import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Ban, Clock, FileClock, Info, Star } from 'lucide-react';
import type { OverviewAttention } from '../../../backend/src/shared/adminOverview';
import { dateLocale, fmtNum } from './chartKit';

interface Item {
  key: string;
  icon: React.ElementType;
  /** Something an admin is expected to act on, or only worth knowing. */
  tone: 'act' | 'note';
  text: React.ReactNode;
  link?: { to: string; label: string };
}

const N: React.FC<{ n: number }> = ({ n }) => (
  <span dir="ltr" className="font-semibold text-[#f3f6ff]">
    {fmtNum(n)}
  </span>
);

/** What wants an admin's attention today. Only the lines that apply are shown. */
const NeedsAttention: React.FC<{ attention: OverviewAttention; ar: boolean }> = ({ attention: a, ar }) => {
  const items: Item[] = [];
  const day = (iso: string) => new Date(iso).toLocaleDateString(dateLocale(ar), { day: 'numeric', month: 'short' });

  if (a.inReview > 0) {
    items.push({
      key: 'review',
      icon: FileClock,
      tone: 'act',
      text: ar ? <>محتوى ينتظر المراجعة: <N n={a.inReview} />.</> : <><N n={a.inReview} /> {a.inReview === 1 ? 'item is' : 'items are'} waiting for review.</>,
      link: { to: '/creators', label: ar ? 'افتح الاستوديو' : 'Open the Studio' },
    });
  }
  if (a.lowRatings7 > 0) {
    items.push({
      key: 'ratings',
      icon: Star,
      tone: 'act',
      text: ar
        ? <>تقييمات بنجمة أو نجمتين خلال آخر 7 أيام: <N n={a.lowRatings7} />.</>
        : <><N n={a.lowRatings7} /> {a.lowRatings7 === 1 ? 'rating' : 'ratings'} of 1 or 2 stars in the last 7 days.</>,
      link: { to: '/creators/feedback', label: ar ? 'اقرأ التقييمات' : 'Read feedback' },
    });
  }
  if (a.creatorsWithoutAgreement.count > 0) {
    const names = a.creatorsWithoutAgreement.some;
    items.push({
      key: 'agreement',
      icon: AlertTriangle,
      tone: 'act',
      text: (
        <>
          {ar
            ? <>منشئو محتوى لم يقبلوا اتفاقية المنشئين الحالية، فالاستوديو مقفل لهم: <N n={a.creatorsWithoutAgreement.count} />.</>
            : <><N n={a.creatorsWithoutAgreement.count} /> {a.creatorsWithoutAgreement.count === 1 ? "creator hasn't" : "creators haven't"} accepted the current Creator Agreement, so the Studio is locked for them.</>}{' '}
          {names.length > 0 && (
            <span className="text-[#9aa5bf]">
              {names.map((n, i) => (
                <React.Fragment key={n.id}>
                  {i > 0 && (ar ? '، ' : ', ')}
                  <span dir="auto">{n.displayName}</span>
                </React.Fragment>
              ))}
              {a.creatorsWithoutAgreement.count > names.length && (ar ? ' وغيرهم' : ' and others')}
            </span>
          )}
        </>
      ),
    });
  }
  if (a.deletionsPending > 0) {
    items.push({
      key: 'deletions',
      icon: Clock,
      tone: 'note',
      text: ar ? (
        <>حسابات تنتظر الحذف: <N n={a.deletionsPending} />.{a.nextDeletionAt && <> أقربها يُحذف في <span dir="ltr">{day(a.nextDeletionAt)}</span>.</>}</>
      ) : (
        <><N n={a.deletionsPending} /> {a.deletionsPending === 1 ? 'account is' : 'accounts are'} waiting to be deleted.{a.nextDeletionAt && <> The next goes on {day(a.nextDeletionAt)}.</>}</>
      ),
      link: { to: '/admin/members?filter=leaving', label: ar ? 'اعرضها' : 'Show them' },
    });
  }
  if (a.banned > 0) {
    items.push({
      key: 'banned',
      icon: Ban,
      tone: 'note',
      text: ar ? <>حسابات محظورة: <N n={a.banned} />.</> : <><N n={a.banned} /> {a.banned === 1 ? 'account is' : 'accounts are'} banned.</>,
    });
  }
  if (a.noUsername > 0) {
    items.push({
      key: 'username',
      icon: Info,
      tone: 'note',
      text: ar
        ? <>أعضاء بلا اسم مستخدم، فلا يمكن العثور عليهم به: <N n={a.noUsername} />.</>
        : <><N n={a.noUsername} /> {a.noUsername === 1 ? 'member has' : 'members have'} no username, so nobody can find them by one.</>,
    });
  }

  if (!items.length) {
    return (
      <p className="rounded-2xl border border-[#263248] bg-[#121a2a] px-5 py-3 text-xs text-[#9aa5bf]">
        {ar ? 'لا شيء يحتاج انتباهك الآن.' : 'Nothing needs your attention right now.'}
      </p>
    );
  }

  return (
    <section aria-label={ar ? 'يحتاج انتباهك' : 'Needs attention'} className="rounded-2xl border border-[#263248] bg-[#121a2a] p-5">
      <h2 className="mb-3 text-sm font-semibold text-[#f3f6ff]">{ar ? 'يحتاج انتباهك' : 'Needs attention'}</h2>
      <ul className="divide-y divide-[#263248]/60">
        {items.map((item) => (
          <li key={item.key} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0">
            <item.icon
              size={15}
              aria-hidden
              className="mt-0.5 flex-shrink-0"
              style={{ color: item.tone === 'act' ? '#fab219' : '#8390ac' }}
            />
            <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#d2d7e3]">{item.text}</p>
            {item.link && (
              <Link to={item.link.to} className="flex-shrink-0 text-xs font-semibold text-[#9fef00] hover:underline">
                {item.link.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default NeedsAttention;
