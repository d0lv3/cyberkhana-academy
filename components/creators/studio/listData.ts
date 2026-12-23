import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, LogOut, Trash2 } from 'lucide-react';
import { confirmDialog } from '../../ui/ConfirmHost';
import type { Lang } from '../../../services/contentLang';
import { fetchSharedWithMe, revokeGrant, type CollabBucket, type CollabPerson } from '../../../services/collabService';
import type { ContentStatus } from '../../../services/creatorTypes';
import { blockers, type Check } from './checks';
import { whyFailed } from './format';
import type { MenuAction } from './ui';

/* What the Studio's lists have in common behind the page: fetching what is not
   mine, and publishing or deleting straight from a row. */

export interface Remote<T> {
  data: T;
  state: 'loading' | 'failed' | 'ready';
  reload: () => void;
}

/** Something fetched for a tab. A reload keeps showing what is there until the
 *  new copy arrives; `load` null means this person has no such tab. */
export function useRemote<T>(load: (() => Promise<T>) | null, empty: T): Remote<T> {
  const [data, setData] = useState(empty);
  const [state, setState] = useState<Remote<T>['state']>(load ? 'loading' : 'ready');
  const loadRef = useRef(load);
  loadRef.current = load;
  const turn = useRef(0);
  const wanted = !!load;

  const reload = useCallback(() => {
    const run = loadRef.current;
    if (!run) return;
    const mine = ++turn.current;
    setState((s) => (s === 'failed' ? 'loading' : s));
    run()
      .then((next) => {
        if (mine !== turn.current) return;
        setData(next);
        setState('ready');
      })
      .catch(() => {
        if (mine === turn.current) setState('failed');
      });
  }, []);

  useEffect(() => {
    if (wanted) reload();
    return () => {
      turn.current++;
    };
  }, [wanted, reload]);

  return { data, state, reload };
}

export interface Share<T> {
  grantId: string;
  owner: CollabPerson | null;
  items: T[];
}

/** What other creators have shared with me in one bucket. */
export const loadShares = <T,>(bucket: CollabBucket) => async (): Promise<Share<T>[]> =>
  (await fetchSharedWithMe<T>())
    .filter((b) => b.bucket === bucket)
    .map((b) => ({ grantId: b.grantId, owner: b.owner, items: b.items }));

export const ownerName = (owner: CollabPerson | null, lang: Lang): string =>
  owner?.displayName ?? (lang === 'ar' ? 'مستخدم محذوف' : 'a removed user');

export async function leaveShare(share: Share<unknown>, what: string, lang: Lang): Promise<boolean> {
  const who = ownerName(share.owner, lang);
  const ok = await confirmDialog({
    title: lang === 'ar' ? 'مغادرة المشاركة؟' : 'Leave this share?',
    message:
      lang === 'ar'
        ? `لن يظهر لك ما شاركه ${who} في ${what}. لن يُحذف أي محتوى، ويمكنه مشاركتها معك مجددًا.`
        : `You will no longer see what ${who} shared in ${what}. Nothing is deleted, and they can share it with you again.`,
    confirmLabel: lang === 'ar' ? 'مغادرة' : 'Leave',
    cancelLabel: lang === 'ar' ? 'إلغاء' : 'Cancel',
  });
  if (!ok) return false;
  await revokeGrant(share.grantId);
  return true;
}

/** Said when something could not be done, in the same dialog as everything else. */
export async function sayFailed(err: unknown, lang: Lang): Promise<void> {
  await confirmDialog({
    title: lang === 'ar' ? 'لم يتم ذلك' : "That didn't go through",
    message: whyFailed(err, lang),
    confirmLabel: lang === 'ar' ? 'حسنًا' : 'OK',
    cancelLabel: lang === 'ar' ? 'إغلاق' : 'Close',
    tone: 'default',
  });
}

/**
 * Publish or unpublish from a row's menu. Going out asks the same questions the
 * editor does: if something required is missing it says what, and offers the
 * way there instead.
 */
export async function switchPublished(opts: {
  title: string;
  status: ContentStatus;
  checks: Check[];
  save: (status: ContentStatus) => void | Promise<void>;
  openEditor: () => void | Promise<unknown>;
  lang: Lang;
  /** Already asked about. */
  sure?: boolean;
  /** An edited copy of something that ships with the Academy. */
  original?: boolean;
}): Promise<boolean> {
  const { title, status, checks, save, openEditor, lang, sure, original } = opts;
  const ar = lang === 'ar';
  if (status !== 'published') {
    const missing = blockers(checks);
    if (missing.length) {
      const open = await confirmDialog({
        title: ar ? `«${title}» ليس جاهزًا بعد` : `"${title}" isn't ready yet`,
        message: missing.map((c) => c.text.replace(/[.。]$/, '')).join(ar ? '. ' : '. ') + '.',
        confirmLabel: ar ? 'افتحه لإصلاحه' : 'Open it to fix this',
        cancelLabel: ar ? 'ليس الآن' : 'Not now',
        tone: 'default',
      });
      if (open) await openEditor();
      return false;
    }
  }
  if (status === 'published' && !sure) {
    const ok = await confirmDialog({
      title: ar ? `إلغاء نشر «${title}»؟` : `Unpublish "${title}"?`,
      message: original
        ? ar
          ? 'يعود المتعلمون إلى النسخة الأصلية المرفقة بالأكاديمية، وتصبح هذه النسخة مسودة. لن يضيع شيء مما كُتب.'
          : 'Learners go back to the original that came with the Academy, and this version becomes a draft. Nothing written is lost.'
        : ar
          ? 'لن يراه المتعلمون بعد ذلك، ويعود مسودة. لن يضيع شيء مما كُتب.'
          : 'Learners stop seeing it, and it goes back to being a draft. Nothing written is lost.',
      confirmLabel: ar ? 'إلغاء النشر' : 'Unpublish',
      cancelLabel: ar ? 'إبقاؤه منشورًا' : 'Keep it live',
    });
    if (!ok) return false;
  }
  try {
    await save(status === 'published' ? 'draft' : 'published');
    return true;
  } catch (err) {
    await sayFailed(err, lang);
    return false;
  }
}

export const publishAction = (status: ContentStatus, lang: Lang, run: () => Promise<unknown>): MenuAction =>
  status === 'published'
    ? { id: 'unpublish', label: lang === 'ar' ? 'إلغاء النشر' : 'Unpublish', icon: EyeOff, run }
    : { id: 'publish', label: lang === 'ar' ? 'نشر' : 'Publish', icon: Eye, run };

export const deleteAction = (lang: Lang, run: () => Promise<unknown>, label?: string): MenuAction => ({
  id: 'delete',
  label: label ?? (lang === 'ar' ? 'حذف' : 'Delete'),
  icon: Trash2,
  danger: true,
  run,
});

export const leaveAction = (lang: Lang, run: () => Promise<unknown>): MenuAction => ({
  id: 'leave',
  label: lang === 'ar' ? 'مغادرة المشاركة' : 'Leave this share',
  icon: LogOut,
  run,
});

/**
 * An admin publishing or taking down something from the Everyone tab. Someone
 * else's draft is private to them, so taking their work down also takes it off
 * the admin's list, and that is said before it happens.
 */
export async function switchAnyone(opts: Parameters<typeof switchPublished>[0] & { mine: boolean; author: string }): Promise<boolean> {
  const { mine, author, title, status, lang } = opts;
  const ar = lang === 'ar';
  if (!mine && status === 'published') {
    const ok = await confirmDialog({
      title: ar ? `إلغاء نشر «${title}»؟` : `Unpublish "${title}"?`,
      message: ar
        ? `لن يراه المتعلمون بعد ذلك، ويعود إلى ${author} كمسودة. المسودات خاصة بأصحابها، لذا سيختفي من هذه القائمة.`
        : `Learners stop seeing it, and it goes back to ${author} as a draft. Drafts are private, so it leaves this list.`,
      confirmLabel: ar ? 'إلغاء النشر' : 'Unpublish',
      cancelLabel: ar ? 'إبقاؤه منشورًا' : 'Keep it live',
    });
    if (!ok) return false;
  }
  return switchPublished({ ...opts, sure: !mine });
}

/** The same item at another stage. */
export const withStatus = <T extends object>(item: T, status: ContentStatus): T & { status: ContentStatus; isPublished: boolean; updatedAt: string } => ({
  ...item,
  status,
  isPublished: status === 'published',
  updatedAt: new Date().toISOString(),
});

/** An item from the Everyone tab without what the server wrote on it for the
 *  list. None of that belongs in what is saved back. */
export function withoutOwner<T extends { _ownerId: string; _ownerName: string; _bucket?: string }>(
  item: T
): Omit<T, '_ownerId' | '_ownerName' | '_bucket'> {
  const { _ownerId, _ownerName, _bucket, ...clean } = item;
  return clean;
}

export async function confirmDelete(opts: { title: string; message: string; lang: Lang }): Promise<boolean> {
  return confirmDialog({
    title: opts.title,
    message: opts.message,
    confirmLabel: opts.lang === 'ar' ? 'حذف' : 'Delete',
    cancelLabel: opts.lang === 'ar' ? 'إلغاء' : 'Cancel',
  });
}

/** In review first: that is the queue an admin came to work through. */
export const pendingFirst = (a: { status: ContentStatus }, b: { status: ContentStatus }): number =>
  Number(b.status === 'in_review') - Number(a.status === 'in_review');

export const byNewest = (a: { updatedAt?: string }, b: { updatedAt?: string }): number =>
  (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
