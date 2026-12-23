import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Share2, X, Trash2, Loader2, UserPlus } from 'lucide-react';
import { btnPrimary, btnSecond, controlCls, useWindow } from './studio/ui';
import { confirmDialog } from '../ui/ConfirmHost';
import { useLang } from '../../contexts/LangContext';
import {
  fetchGrants,
  shareBucket,
  revokeGrant,
  type CollabBucket,
  type GrantGiven,
} from '../../services/collabService';

interface ShareTabProps {
  /** Which studio tab (and therefore which bucket) is being shared. */
  bucket: CollabBucket;
  /** Human name of the tab, for the dialog copy. */
  label: string;
  /** Called after a share or revoke, so the page can refresh its lists. */
  onChange?: () => void;
}

/**
 * "Share" control for a studio tab.
 *
 * Sharing is per tab, not per item, because that is how the content is stored:
 * one bucket per (owner, tab). Handing someone a tab hands them everything in
 * it, now and in future, with the same rights the owner has.
 */
const ShareTab: React.FC<ShareTabProps> = ({ bucket, label, onChange }) => {
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [open, setOpen] = useState(false);
  const [grants, setGrants] = useState<GrantGiven[]>([]);
  const [loading, setLoading] = useState(false);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useWindow(open, box, close);

  const load = useCallback(() => {
    setLoading(true);
    fetchGrants()
      .then(({ given }) => setGrants(given.filter((g) => g.bucket === bucket)))
      .catch(() => setGrants([]))
      .finally(() => setLoading(false));
  }, [bucket]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const handle = username.trim();
    if (!handle) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const grant = await shareBucket(bucket, handle);
      setGrants((prev) => [...prev.filter((g) => g.id !== grant.id), grant]);
      setUsername('');
      setNotice(
        ar
          ? `تمت مشاركة ${label} مع ${grant.grantee?.displayName ?? handle}.`
          : `Shared ${label} with ${grant.grantee?.displayName ?? handle}.`
      );
      onChange?.();
    } catch (err) {
      // The server owns the wording here: it is the only side that knows
      // whether the handle exists, and whether that person may author this.
      setError(err instanceof Error ? err.message : ar ? 'تعذّرت المشاركة.' : 'Could not share.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (grant: GrantGiven) => {
    const who = grant.grantee?.displayName ?? (ar ? 'هذا المستخدم' : 'this user');
    const ok = await confirmDialog({
      title: ar ? 'إلغاء الوصول؟' : 'Remove access?',
      message: ar
        ? `لن يعود بإمكان ${who} فتح أو تعديل ${label}. يبقى كل المحتوى كما هو لديك.`
        : `${who} will no longer be able to open or edit ${label}. All of the content stays with you.`,
      confirmLabel: ar ? 'إلغاء الوصول' : 'Remove access',
    });
    if (!ok) return;

    try {
      await revokeGrant(grant.id);
      setGrants((prev) => prev.filter((g) => g.id !== grant.id));
      onChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : ar ? 'تعذّر الإلغاء.' : 'Could not revoke.');
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecond}>
        <Share2 size={15} aria-hidden /> {ar ? 'مشاركة' : 'Share'}
      </button>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(false)}>
            <div
              ref={box}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${id}-title`}
              tabIndex={-1}
              dir={ar ? 'rtl' : 'ltr'}
              className="custom-scrollbar max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-[#2f3d57] bg-[#121a2a] text-start shadow-[0_18px_40px_rgba(0,0,0,0.5)] outline-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#263248] py-4 pe-3 ps-5">
                <div className="min-w-0">
                  <h2 id={`${id}-title`} className="text-lg font-bold leading-snug text-[#f3f6ff]">
                    {ar ? `مشاركة ${label}` : `Share ${label}`}
                  </h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#9aa5bf]">
                    {ar
                      ? 'يستطيع من تضيفه التعديل والنشر والحذف هنا، تمامًا مثلك. ويبقى اسم المؤلف الأصلي على المحتوى.'
                      : 'Whoever you add can edit, publish and delete here, exactly as you can. The original author stays on the content.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={ar ? 'إغلاق' : 'Close'}
                  className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[10px] text-[#9aa5bf] outline-none transition-colors hover:bg-[#1f2a3e] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859]"
                >
                  <X size={18} aria-hidden />
                </button>
              </div>

              <div className="space-y-5 p-5">
                <form onSubmit={submit}>
                  <label htmlFor={`${id}-name`} className="mb-1.5 block text-[13px] font-semibold text-[#b4bcd0]">
                    {ar ? 'اسم المستخدم' : 'Username'}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id={`${id}-name`}
                      data-first-focus
                      dir="ltr"
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        setError(null);
                      }}
                      spellCheck={false}
                      autoCapitalize="off"
                      autoComplete="off"
                      className={`${controlCls} w-full min-w-0 px-3.5`}
                    />
                    <button type="submit" disabled={busy || !username.trim()} className={btnPrimary}>
                      {busy ? <Loader2 size={16} aria-hidden className="animate-spin" /> : <UserPlus size={16} aria-hidden />}
                      {ar ? 'إضافة' : 'Add'}
                    </button>
                  </div>
                  <div aria-live="polite">
                    {error && <p className="mt-2 text-[13px] text-[#ff9a9a]">{error}</p>}
                    {notice && <p className="mt-2 text-[13px] text-[#74dfac]">{notice}</p>}
                  </div>
                </form>

                <section aria-labelledby={`${id}-who`}>
                  <h3 id={`${id}-who`} className="text-[13px] font-semibold text-[#b4bcd0]">
                    {ar ? 'لديهم وصول' : 'Who has access'}
                  </h3>
                  {loading ? (
                    <p className="mt-2 text-sm text-[#9aa5bf]">{ar ? 'جارٍ التحميل…' : 'Loading…'}</p>
                  ) : grants.length === 0 ? (
                    <p className="mt-2 text-sm text-[#9aa5bf]">{ar ? 'لم تشارك هذا مع أحد بعد.' : 'You have not shared this with anyone yet.'}</p>
                  ) : (
                    <ul className="mt-1">
                      {grants.map((g) => {
                        const who = g.grantee?.displayName ?? (ar ? 'مستخدم محذوف' : 'Removed user');
                        return (
                          <li key={g.id} className="flex min-h-[56px] items-center justify-between gap-3 border-b border-[#1f2a3e] last:border-b-0">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#f3f6ff]">
                                <bdi>{who}</bdi>
                              </p>
                              {g.grantee?.username && (
                                <p className="truncate text-start text-[13px] text-[#9aa5bf]">
                                  <bdi dir="ltr">@{g.grantee.username}</bdi>
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => void revoke(g)}
                              aria-label={ar ? `إلغاء وصول ${who}` : `Remove access for ${who}`}
                              className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[10px] text-[#9aa5bf] outline-none transition-colors hover:bg-red-500/10 hover:text-[#ff9a9a] focus-visible:ring-2 focus-visible:ring-[#00a859]"
                            >
                              <Trash2 size={17} aria-hidden />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default ShareTab;
