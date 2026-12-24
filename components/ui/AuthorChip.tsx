import React from 'react';
import { Link } from 'react-router-dom';
import Avatar from './Avatar';
import type { ContentCredit } from '../../services/creatorTypes';
import { profilePath } from '../../services/profiles';
import { useAuth } from '../../contexts/AuthContext';

/* ── Author credit, as it sits beside content ──
 *
 * One component for every place a lesson, module or unit says who made it, so
 * a creator looks the same on a card, in a unit header and on the lesson page.
 * The credit comes from creditOf(), which prefers the owning account the
 * server attached over any name saved on the item.
 */

interface AuthorChipProps {
  credit: ContentCredit;
  /** 'xs' sits on a card's bottom line; 'sm' belongs in headers. */
  size?: 'xs' | 'sm';
  /** Also show the @handle, where there is room for it. */
  showHandle?: boolean;
  /** Link to the author's public profile. Leave off inside something that is
   *  itself clickable, such as a card: a link inside a link cannot be used. */
  linked?: boolean;
  className?: string;
}

/** The picture to show for someone. Content is credited when it is fetched, so
 *  a member who has just changed their own would still see the old one here. */
function usePictureOf(): (credit: ContentCredit) => string | undefined {
  const { user } = useAuth();
  return (credit) => (user && credit.id === user._id ? user.avatarUrl : credit.avatarUrl);
}

const AVATAR = {
  xs: { frame: 'w-4 h-4 rounded-full', initial: 'text-[8px]' },
  sm: { frame: 'w-6 h-6 rounded-full', initial: 'text-[10px]' },
} as const;

const AuthorChip: React.FC<AuthorChipProps> = ({
  credit,
  size = 'xs',
  showHandle = false,
  linked = false,
  className = '',
}) => {
  const pictureOf = usePictureOf();
  const body = (
    <>
      <Avatar
        avatarUrl={pictureOf(credit)}
        name={credit.displayName}
        className={AVATAR[size].frame}
        initialClassName={AVATAR[size].initial}
      />
      <span className="truncate">{credit.displayName}</span>
      {showHandle && credit.username && (
        <span className="truncate font-mono text-[#8592ad]" dir="ltr">
          @{credit.username}
        </span>
      )}
    </>
  );

  // Only a real account has a profile; built-in content credits CyberKhana.
  const to = linked && credit.id ? profilePath(credit) : null;
  return to ? (
    <Link
      to={to}
      className={`inline-flex min-w-0 items-center gap-1.5 rounded-md transition-colors hover:text-[#00a859] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 ${className}`}
    >
      {body}
    </Link>
  ) : (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>{body}</span>
  );
};

/** The same credit for several people at once: overlapping pictures, then the
 *  names ("Sara and Omar", "Sara, Omar and 2 more"). Duplicates are expected
 *  in the input and collapse to one person. */
export const CreditGroup: React.FC<{
  credits: ContentCredit[];
  lang: 'en' | 'ar';
  /** Each name links to that person's profile (see AuthorChip's `linked`). */
  linked?: boolean;
  /** For three people or more: how many are named before "and 2 more". A card
   *  has room for one. */
  named?: 1 | 2;
  className?: string;
}> = ({ credits, lang, linked = false, named = 2, className = '' }) => {
  const pictureOf = usePictureOf();
  const seen = new Set<string>();
  const people = credits.filter((c) => {
    const key = c.id ?? `name:${c.displayName}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (people.length === 0) return null;
  const everyone = people.map((p) => p.displayName).join(lang === 'ar' ? '، ' : ', ');

  const name = (p: ContentCredit) => {
    const to = linked && p.id ? profilePath(p) : null;
    return to ? (
      <Link
        key={p.id}
        to={to}
        dir="auto"
        className="min-w-0 truncate rounded transition-colors hover:text-[#00a859] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50"
      >
        {p.displayName}
      </Link>
    ) : (
      <span key={p.id ?? p.displayName} dir="auto" className="min-w-0 truncate">
        {p.displayName}
      </span>
    );
  };

  const and = lang === 'ar' ? 'و' : 'and';
  const others = people.length - named;
  const more =
    lang === 'ar'
      ? others === 1
        ? 'وآخر'
        : others === 2
          ? 'واثنين آخرين'
          : `و${others} آخرين`
      : `and ${others} more`;
  // Each name is cut at its own end when the line is short, whichever way it
  // reads, so a Latin name on an Arabic page never loses its first letters.
  const names =
    people.length === 1 ? (
      name(people[0])
    ) : people.length === 2 ? (
      <>
        {name(people[0])} <span className="flex-shrink-0">{and}</span> {name(people[1])}
      </>
    ) : named === 1 ? (
      <>
        {name(people[0])} <span className="flex-shrink-0">{more}</span>
      </>
    ) : (
      <>
        <span className="flex min-w-0">
          {name(people[0])}
          <span className="flex-shrink-0">{lang === 'ar' ? '،' : ','}</span>
        </span>{' '}
        {name(people[1])} <span className="flex-shrink-0">{more}</span>
      </>
    );

  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`} title={everyone}>
      <span className="flex flex-shrink-0 -space-x-1.5 rtl:space-x-reverse">
        {people.slice(0, 3).map((p) => (
          <Avatar
            key={p.id ?? p.displayName}
            avatarUrl={pictureOf(p)}
            name={p.displayName}
            className="w-5 h-5 rounded-full ring-2 ring-[#0d1117]"
            initialClassName="text-[9px]"
          />
        ))}
      </span>
      <span className="flex min-w-0 gap-x-1 whitespace-nowrap">{names}</span>
    </span>
  );
};

/** Everyone credited for one item (creditsOf). One author looks as it always
 *  has. Several share one line on a card. In a header ('sm'), or with `inFull`,
 *  each is written out as an item of the caller's own wrapping row. */
export const AuthorCredits: React.FC<
  Omit<AuthorChipProps, 'credit'> & { credits: ContentCredit[]; lang: 'en' | 'ar'; inFull?: boolean }
> = ({ credits, lang, size = 'xs', inFull = size === 'sm', showHandle, linked, className = '' }) => {
  if (credits.length > 1 && !inFull) {
    return <CreditGroup credits={credits} lang={lang} linked={linked} named={1} className={className} />;
  }
  return (
    <>
      {credits.map((credit) => (
        <AuthorChip
          key={credit.id ?? credit.displayName}
          credit={credit}
          size={size}
          showHandle={showHandle}
          linked={linked}
          className={className}
        />
      ))}
    </>
  );
};

export default AuthorChip;
