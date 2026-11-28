import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type { OverviewRecentMember } from '../../../backend/src/shared/adminOverview';
import Avatar from '../../ui/Avatar';
import { ROLE_META } from '../../../services/roles';
import { dateLocale } from './chartKit';

/** Seen this recently shows as online. Matches the server's window. */
const ONLINE_MS = 10 * 60 * 1000;
/** On a phone the list is one column, so it starts with this many. */
const PHONE_ROWS = 8;

function seenText(iso: string, now: number, ar: boolean): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const rtf = new Intl.RelativeTimeFormat(dateLocale(ar), { numeric: 'auto' });
  const min = Math.floor(diff / 60_000);
  if (min < 1) return rtf.format(0, 'second');
  if (min < 60) return rtf.format(-min, 'minute');
  const hours = Math.floor(min / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 30) return rtf.format(-days, 'day');
  return new Date(iso).toLocaleDateString(dateLocale(ar), { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The members on most recently, newest first, with who is online now. */
const RecentlyActive: React.FC<{ members: OverviewRecentMember[]; generatedAt: string; ar: boolean }> = ({
  members,
  generatedAt,
  ar,
}) => {
  /* Measured against when the figures were worked out, not the viewer's clock,
     so a minute-old cached answer does not show everyone as online. */
  const now = new Date(generatedAt).getTime();
  const [expanded, setExpanded] = useState(false);
  if (!members.length) {
    return <p className="text-sm text-[#8592ad]">{ar ? 'لا أحد بعد.' : 'Nobody yet.'}</p>;
  }
  return (
    <>
    <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-4">
      {members.map((m, i) => {
        const online = now - new Date(m.seenAt).getTime() < ONLINE_MS;
        const meta = ROLE_META[m.role];
        const body = (
          <>
            <span className="relative flex-shrink-0">
              <Avatar avatarUrl={m.avatarUrl} name={m.displayName} className="h-9 w-9 rounded-full" initialClassName="text-xs" />
              {online && (
                <span
                  className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-[#121a2a] bg-[#0ca30c]"
                  aria-hidden
                />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span dir="auto" className="truncate text-sm font-semibold text-[#f3f6ff]">
                  {m.displayName}
                </span>
                {m.role !== 'user' && (
                  <meta.icon size={11} className="flex-shrink-0" style={{ color: meta.color }} aria-label={meta.label[ar ? 'ar' : 'en']} />
                )}
              </span>
              <span className="block truncate text-[11px] text-[#8592ad]">
                {online ? (
                  <span className="font-semibold text-[#2fbf5b]">{ar ? 'متصل الآن' : 'Online now'}</span>
                ) : (
                  <time dateTime={m.seenAt} title={new Date(m.seenAt).toLocaleString(dateLocale(ar))}>
                    {seenText(m.seenAt, now, ar)}
                  </time>
                )}
                {m.username && (
                  <>
                    <span aria-hidden> · </span>
                    <span dir="ltr" className="font-mono">@{m.username}</span>
                  </>
                )}
              </span>
            </span>
          </>
        );
        return (
          <li key={m.id} className={!expanded && i >= PHONE_ROWS ? 'max-sm:hidden' : undefined}>
            {m.username ? (
              <Link
                to={`/u/${m.username}`}
                className="-mx-2 flex min-h-tap items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-[#182235]"
              >
                {body}
              </Link>
            ) : (
              <div className="-mx-2 flex min-h-tap items-center gap-3 px-2 py-1.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
    {!expanded && members.length > PHONE_ROWS && (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="mt-2 min-h-tap text-xs font-semibold text-[#8592ad] hover:text-[#d2d7e3] sm:hidden"
      >
        {ar ? `عرض الجميع (${members.length})` : `Show all ${members.length}`}
      </button>
    )}
    </>
  );
};

export default RecentlyActive;
