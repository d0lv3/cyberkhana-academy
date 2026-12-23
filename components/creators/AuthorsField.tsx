import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, UserPlus, X } from 'lucide-react';
import Avatar from '../ui/Avatar';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { authorsById, findAuthor, loadAuthors, MAX_CO_AUTHORS, type AuthorProblem } from '../../services/authors';
import type { ContentCredit } from '../../services/creatorTypes';

/* ── Who made this ──
 *
 * The owner of the item, who always comes first and cannot be taken off, and
 * then whoever they made it with. People are added by username, one at a time,
 * the way a tab is shared (ShareTab), and only creators can be named.
 *
 * It holds account ids and nothing else. Being named is credit: it opens
 * nothing, which the note under the field says, since "author" could easily be
 * read as "may edit".
 */

interface AuthorsFieldProps {
  /** `coAuthorIds` of the item being edited. */
  value: string[];
  onChange: (ids: string[]) => void;
  /** Whose item it is, when it is not the signed-in creator's own. */
  owner?: { ownerId: string; ownerName: string } | null;
}

const chipCls =
  'inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-[10px] border border-[#263248] bg-[#0a0f18] ps-1.5 text-sm text-[#d2d7e3]';

const AuthorsField: React.FC<AuthorsFieldProps> = ({ value, onChange, owner }) => {
  const { user } = useAuth();
  const { lang } = useLang();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const id = useId();

  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Whether everyone named so far has been looked up. */
  const [lookup, setLookup] = useState<'loading' | 'done' | 'failed'>('loading');

  const mine = !owner || owner.ownerId === user?._id;
  const ownerId = owner?.ownerId ?? user?._id;

  /* The latest list, for an answer that arrives after someone was removed. */
  const latest = useRef(value);
  latest.current = value;

  const wanted = [...(mine ? [] : [ownerId]), ...value].join(',');
  useEffect(() => {
    let cancelled = false;
    const ids = wanted.split(',').filter(Boolean);
    loadAuthors(ids)
      .then(() => !cancelled && setLookup('done'))
      .catch(() => !cancelled && setLookup('failed'));
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  const first: ContentCredit = mine
    ? { displayName: user?.displayName ?? 'CyberKhana', username: user?.username, avatarUrl: user?.avatarUrl }
    : authorsById([owner.ownerId])[0] ?? { displayName: owner.ownerName };
  const others = authorsById(value);
  const full = others.length >= MAX_CO_AUTHORS;

  const problemText = (problem: AuthorProblem, handle: string): string => {
    switch (problem) {
      case 'invalid':
        return t(
          'A username is 3 to 20 letters, numbers or underscores.',
          'يتكوّن اسم المستخدم من ٣ إلى ٢٠ حرفًا لاتينيًا أو رقمًا أو شرطة سفلية.'
        );
      case 'missing':
        return t(`Nobody here has the username "${handle}".`, `لا يوجد أحد باسم المستخدم "${handle}".`);
      case 'not-creator':
        return t(
          `"${handle}" is not a creator yet. An admin can make them one in Members.`,
          `"${handle}" ليس مُنشِئ محتوى بعد. يستطيع المشرف منحه هذا الدور من صفحة الأعضاء.`
        );
      default:
        return t('Could not look that up. Try again.', 'تعذّر البحث. حاول مرة أخرى.');
    }
  };

  const add = async () => {
    const handle = username.trim().replace(/^@/, '').toLowerCase();
    if (!handle || busy || full) return;
    setBusy(true);
    setError(null);
    const found = await findAuthor(handle);
    setBusy(false);
    if (typeof found === 'string') {
      setError(problemText(found, handle));
      return;
    }
    if (found.id === ownerId || latest.current.includes(found.id)) {
      setError(t(`${found.displayName} is already listed.`, `${found.displayName} مُدرج بالفعل.`));
      return;
    }
    /* Someone whose account has closed is no longer shown, so they are left
       out here too, but only once it is certain that is why. */
    const kept = lookup === 'done' ? authorsById(latest.current).map((a) => a.id) : latest.current;
    onChange([...kept, found.id]);
    setUsername('');
  };

  const remove = (authorId: string) => {
    setError(null);
    onChange(value.filter((other) => other !== authorId));
  };

  const person = (credit: ContentCredit) => (
    <>
      <Avatar
        avatarUrl={credit.avatarUrl}
        name={credit.displayName}
        className="h-6 w-6 rounded-full"
        initialClassName="text-[10px]"
      />
      <bdi className="truncate font-semibold">{credit.displayName}</bdi>
      {credit.username && (
        <span className="truncate font-mono text-xs text-[#8592ad]" dir="ltr">
          @{credit.username}
        </span>
      )}
    </>
  );

  return (
    <div role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="mb-1.5 block text-[13px] font-semibold text-[#b4bcd0]">
        {t('Authors', 'المؤلفون')}
      </span>

      <ul className="flex flex-wrap items-center gap-2">
        <li className={`${chipCls} pe-3`}>
          {person(first)}
          <span className="flex-shrink-0 text-xs text-[#8592ad]">{mine ? t('You', 'أنت') : t('Owner', 'المالك')}</span>
        </li>
        {others.map((other) => (
          <li key={other.id} className={chipCls}>
            {person(other)}
            <button
              type="button"
              onClick={() => remove(other.id)}
              aria-label={t(`Remove ${other.displayName}`, `إزالة ${other.displayName}`)}
              className="flex h-[42px] w-[42px] flex-shrink-0 items-center justify-center rounded-lg text-[#8592ad] outline-none transition-colors hover:text-red-400 focus-visible:ring-2 focus-visible:ring-[#00a859]"
            >
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
        {lookup === 'loading' && others.length < value.length && (
          <li className="flex items-center">
            <Loader2 size={16} className="animate-spin text-[#8592ad]" aria-label={t('Loading', 'جارٍ التحميل')} />
          </li>
        )}
      </ul>

      {full ? (
        <p className="mt-2 text-[13px] text-[#8592ad]">
          {t(
            `That is the most one item can name: you can remove someone to add another.`,
            'هذا أقصى عدد يمكن ذكره. أزل أحدهم لتضيف غيره.'
          )}
        </p>
      ) : (
        <div className="mt-2 flex max-w-md gap-2">
          <input
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              void add();
            }}
            aria-label={t('Username of another author', 'اسم المستخدم لمؤلف آخر')}
            aria-describedby={error ? `${id}-error` : `${id}-hint`}
            aria-invalid={!!error}
            placeholder={t('Another author’s username', 'اسم المستخدم لمؤلف آخر')}
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
            maxLength={21}
            className="min-h-[44px] w-full min-w-0 rounded-[10px] border border-[#263248] bg-[#0a0f18] px-3 text-sm text-[#d2d7e3] transition-colors placeholder:text-[#7c8aa6] focus:border-[#00a859]/50 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void add()}
            disabled={busy || !username.trim()}
            className="inline-flex min-h-[44px] flex-shrink-0 items-center gap-2 rounded-[10px] border border-[#263248] bg-[#1a2332] px-4 text-sm font-semibold text-[#d2d7e3] outline-none transition-colors hover:border-[#354562] hover:bg-[#202b3e] focus-visible:ring-2 focus-visible:ring-[#00a859] disabled:cursor-default disabled:opacity-50"
          >
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <UserPlus size={15} aria-hidden />}
            {t('Add', 'إضافة')}
          </button>
        </div>
      )}

      <div aria-live="polite">
        {error && (
          <p id={`${id}-error`} className="mt-1.5 text-[13px] text-red-400">
            <span dir="auto">{error}</span>
          </p>
        )}
        {lookup === 'failed' && value.length > others.length && (
          <p className="mt-1.5 text-[13px] text-[#f3a43a]">
            {t(
              'Some authors could not be loaded just now. They are still on this item.',
              'تعذّر تحميل بعض المؤلفين الآن. ما زالت أسماؤهم محفوظة هنا.'
            )}
          </p>
        )}
      </div>
      <p id={`${id}-hint`} className="mt-1.5 text-[13px] leading-relaxed text-[#8592ad]">
        {t(
          'Learners see everyone listed here. It is credit only: to let someone edit, use Share on the list page.',
          'يرى المتعلمون كل من تذكره هنا. هذا ذكر للاسم فقط: لتسمح لأحد بالتعديل استخدم «مشاركة» في صفحة القائمة.'
        )}
      </p>
    </div>
  );
};

export default AuthorsField;
