import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ContentStatus } from '../../../services/creatorTypes';
import { dropHeldEdit, heldEditFor, holdEdit } from '../../../services/heldEdits';
import { itemSaveState, noteEditorOpen, signedInAccountId, subscribeItemSaves, type ItemSaveState } from '../../../services/syncService';
import { useLang } from '../../../contexts/LangContext';
import { whyFailed } from './format';
import { useLeaveGuard } from './useLeaveGuard';

/* ─── How every editor saves ───
 *
 * One set of rules, whatever is being edited:
 *
 *  - What learners cannot see yet saves itself, a moment after each change.
 *  - What they can see changes for them only when its author presses Update.
 *    Until then the changes are kept on this device (services/heldEdits.ts) and
 *    are back when the item is next opened.
 *  - Leaving never loses anything without asking.
 *
 * An editor brings its fields as one string (`snapshot`), a way to put such a
 * string back (`restore`), and a way to save (`persist`). When to do any of it
 * is decided here.
 */

/** Long enough not to save mid-word, short enough to be saved by the time
 *  anyone looks up. A save that goes straight to the server waits longer. */
const SETTLE_MS = 1200;
const SETTLE_REMOTE_MS = 2500;
/** Someone who never pauses is still saved this often. */
const LONGEST_MS = 12_000;
const HOLD_MS = 700;

export interface Saved {
  updatedAt: string;
  /** Where the item is edited from now on, when that is not where we are. */
  path?: string;
}

export interface StudioEditorOptions {
  /** Every field that is saved, serialized. Nothing that only affects the page. */
  snapshot: string;
  restore: (snapshot: string) => void;
  /** Save the fields as they stand, at this stage. Throws when it cannot. */
  persist: (status: ContentStatus) => Promise<Saved> | Saved;
  /** This opens on something that exists, so it waits to be told what. */
  existing: boolean;
  /** Something has been written worth keeping. Until then a new item is not
   *  made, so opening one and leaving again leaves nothing behind. */
  worthKeeping: boolean;
  /** False when making it is a decision of its own: a language's address is
   *  what its content hangs on, and cannot be a guess that is saved mid-word. */
  createsItself?: boolean;
  /** Where the item is stored, to tell when it has reached the server. Not for
   *  someone else's item, which is saved there directly. */
  stored?: { bucket: string; key: string } | null;
  /** Someone else's item, saved through the server. */
  remote?: boolean;
  /** What unpublished changes are kept under. */
  heldKey?: string | null;
}

export type SavePhase =
  /** New, with nothing in it. */
  | 'empty'
  /** New, waiting for its author to create it. */
  | 'uncreated'
  | 'saving'
  | 'saved'
  /** On this device, and will reach the account when the connection allows. */
  | 'retrying'
  /** It did not save, and `error` says why. */
  | 'failed'
  /** Learners see exactly this. */
  | 'live'
  /** Learners see an older version. */
  | 'ahead';

export interface StudioEditor {
  status: ContentStatus;
  /** The item is on the page, and safe to type into. */
  ready: boolean;
  phase: SavePhase;
  error: string | null;
  /** A publish, an update or a create is on its way. */
  busy: boolean;
  dirty: boolean;
  created: boolean;
  /** When the changes on the page were made, if they are from an earlier visit. */
  restoredAt: string | null;
  /** The editor has put an existing item's fields on the page. Call it in the
   *  same breath as setting them. */
  loaded: (item: { status: ContentStatus; updatedAt: string }) => void;
  /** Save at this stage. True when it went through. */
  save: (status: ContentStatus) => Promise<boolean>;
  discard: () => void;
  retry: () => void;
  /** Someone is leaving with something that would be lost. */
  leaving: boolean;
  leave: (how: 'save' | 'discard' | 'stay') => Promise<void>;
  /** Navigate without being asked about it. */
  pass: (go: () => void) => void;
}

const NEVER = () => () => undefined;

export function useStudioEditor(options: StudioEditorOptions): StudioEditor {
  const { snapshot, existing, worthKeeping, createsItself = true, stored, remote = false, heldKey } = options;
  const navigate = useNavigate();

  const [status, setStatus] = useState<ContentStatus>('draft');
  const [created, setCreated] = useState(existing);
  /** The fields as they were last saved, or null until there are any. */
  const [base, setBase] = useState<string | null>(existing ? null : snapshot);
  const [arrived, setArrived] = useState<{ status: ContentStatus; updatedAt: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { lang } = useLang();
  const langRef = useRef(lang);
  langRef.current = lang;
  const [restoredAt, setRestoredAt] = useState<string | null>(null);
  const [exit, setExit] = useState<(() => void) | null>(null);

  /* What the page holds now, for everything that runs after it was drawn. */
  const now = useRef({ options, status, created, base });
  now.current = { options, status, created, base };
  const updatedAt = useRef('');
  const inFlight = useRef<Promise<boolean> | null>(null);
  const onPage = useRef(true);
  /** Leaving without it was the answer, so nothing is saved on the way out. */
  const letGo = useRef(false);
  /** Changes to a live item have been on the page, so undoing them by hand is
   *  a reason to forget the kept copy. Merely opening the item is not. */
  const touched = useRef(false);
  const [account] = useState(signedInAccountId);

  const ready = base !== null;
  const dirty = ready && snapshot !== base;
  const live = status === 'published';

  /* Another tab's saves wait while a form made from this revision is open. */
  useEffect(() => noteEditorOpen(), []);

  const loaded = useCallback((item: { status: ContentStatus; updatedAt: string }) => setArrived(item), []);

  /* The fields and the announcement land in one render, so what is on the page
     when it arrives is what was saved. */
  useEffect(() => {
    if (!arrived) return;
    updatedAt.current = arrived.updatedAt;
    touched.current = false;
    setStatus(arrived.status);
    setCreated(true);
    setBase(now.current.options.snapshot);
    setError(null);
    setArrived(null);
    const key = now.current.options.heldKey;
    if (!key) return;
    if (arrived.status !== 'published') {
      dropHeldEdit(key);
      return;
    }
    void heldEditFor(key, arrived.updatedAt).then((entry) => {
      if (!entry || !onPage.current) return;
      if (entry.fields === now.current.options.snapshot) {
        dropHeldEdit(key);
        return;
      }
      now.current.options.restore(entry.fields);
      setRestoredAt(entry.heldAt);
    });
  }, [arrived]);

  const passRef = useRef<(go: () => void) => void>((go) => go());

  /** One save at a time: a second waits for the first, then saves what is on
   *  the page by then. */
  const run = useCallback(
    async (next: ContentStatus, how: { quiet?: boolean; leaving?: boolean } = {}): Promise<boolean> => {
      while (inFlight.current) await inFlight.current;
      const attempt = async (): Promise<boolean> => {
        const { options: at } = now.current;
        const fields = at.snapshot;
        setSaving(true);
        if (!how.quiet) setBusy(true);
        setError(null);
        try {
          const saved = await at.persist(next);
          if (at.heldKey) dropHeldEdit(at.heldKey);
          updatedAt.current = saved.updatedAt;
          now.current = { ...now.current, base: fields, status: next, created: true };
          setBase(fields);
          setStatus(next);
          setCreated(true);
          setRestoredAt(null);
          if (saved.path && onPage.current && !how.leaving) {
            const path = saved.path;
            passRef.current(() => navigate(path, { replace: true, state: { samePage: true } }));
          }
          return true;
        } catch (err) {
          setError(whyFailed(err, langRef.current));
          return false;
        } finally {
          setSaving(false);
          if (!how.quiet) setBusy(false);
        }
      };
      inFlight.current = attempt();
      try {
        return await inFlight.current;
      } finally {
        inFlight.current = null;
      }
    },
    [navigate]
  );
  const save = useCallback((next: ContentStatus) => run(next), [run]);

  /* ── Leaving ──
   * A draft of mine saves itself on the way out, so there is nothing to ask
   * about. What is asked about is what cannot: changes to a live item, someone
   * else's item, and one that is made only when its author says so. */
  const uncreated = !created && !createsItself && worthKeeping;
  const { pass } = useLeaveGuard({
    armed: dirty && (live || (remote && created) || uncreated || error !== null),
    onAttempt: (go) => {
      const { status: at, created: exists, options: o } = now.current;
      if (at !== 'published' && exists && o.remote) {
        void run(at, { quiet: true, leaving: true }).then((ok) => (ok ? passRef.current(go) : setExit(() => go)));
      } else {
        setExit(() => go);
      }
    },
    // Changes to a live item are kept on this device, so closing loses nothing.
    warnOnClose: dirty && (created || worthKeeping) && !(live && heldKey),
  });
  passRef.current = pass;

  const leave = useCallback(
    async (how: 'save' | 'discard' | 'stay') => {
      const go = exit;
      setExit(null);
      if (!go || how === 'stay') return;
      if (how === 'save') {
        if (!(await run(now.current.status, { leaving: true }))) return;
      } else {
        const key = now.current.options.heldKey;
        if (key) dropHeldEdit(key);
        letGo.current = true;
      }
      passRef.current(go);
    },
    [exit, run]
  );

  /* ── Drafts save themselves ── */
  const savesItself = ready && !live && (created || (createsItself && worthKeeping));
  const unsavedSince = useRef(0);
  useEffect(() => {
    if (!dirty) unsavedSince.current = 0;
    if (!savesItself || !dirty || saving || error !== null) return;
    if (!unsavedSince.current) unsavedSince.current = Date.now();
    const settle = remote ? SETTLE_REMOTE_MS : SETTLE_MS;
    const latest = unsavedSince.current + LONGEST_MS - Date.now();
    const timer = setTimeout(
      () => {
        unsavedSince.current = 0;
        void run(now.current.status, { quiet: true });
      },
      Math.max(0, Math.min(settle, latest))
    );
    return () => clearTimeout(timer);
  }, [snapshot, savesItself, dirty, saving, error, remote, run]);

  /* It failed. The next change is worth another try; the same one is not. */
  const failedOn = useRef<string | null>(null);
  useEffect(() => {
    if (error === null) failedOn.current = null;
    else if (failedOn.current === null) failedOn.current = snapshot;
    else if (failedOn.current !== snapshot) setError(null);
  }, [error, snapshot]);

  /* ── Changes to what is live are kept, not published ── */
  useEffect(() => {
    if (!live || !ready || !heldKey) return;
    if (!dirty) {
      if (touched.current) dropHeldEdit(heldKey);
      touched.current = false;
      return;
    }
    touched.current = true;
    const timer = setTimeout(() => holdEdit(heldKey, updatedAt.current, snapshot), HOLD_MS);
    return () => clearTimeout(timer);
  }, [live, ready, dirty, heldKey, snapshot]);

  /* ── On the way out ──
   * By any road, including the page being redrawn around new content. Not when
   * they have been signed out: what is here is no longer theirs to save. */
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
      const { options: at, base: saved, status: stage, created: exists } = now.current;
      if (!account || signedInAccountId() !== account) return;
      if (saved === null || at.snapshot === saved || letGo.current) return;
      if (stage === 'published') {
        if (at.heldKey) holdEdit(at.heldKey, updatedAt.current, at.snapshot);
      } else if ((exists || (at.createsItself !== false && at.worthKeeping)) && !inFlight.current) {
        // Called now, not a moment later: if this page is only being redrawn,
        // the next one reads what this one leaves.
        try {
          const saving = at.persist(stage);
          if (saving instanceof Promise) saving.catch(() => undefined);
        } catch {
          /* there is nowhere left to say so */
        }
      }
    };
  }, [account]);

  const discard = useCallback(() => {
    const { options: at, base: saved } = now.current;
    if (at.heldKey) dropHeldEdit(at.heldKey);
    setRestoredAt(null);
    setError(null);
    if (saved !== null) at.restore(saved);
  }, []);

  /* Mine is saved on this device at once, and is then on its way to the account. */
  const bucket = stored?.bucket ?? '';
  const key = stored?.key ?? '';
  const sent: ItemSaveState = useSyncExternalStore(bucket ? subscribeItemSaves : NEVER, () =>
    bucket ? itemSaveState(bucket, key) : 'saved'
  );

  let phase: SavePhase;
  if (error !== null) phase = 'failed';
  else if (saving) phase = 'saving';
  else if (!created) phase = !createsItself ? 'uncreated' : worthKeeping && dirty ? 'saving' : 'empty';
  else if (live && dirty) phase = 'ahead';
  else if (dirty || sent === 'waiting') phase = 'saving';
  else if (sent === 'problem') phase = 'failed';
  else if (sent === 'retrying') phase = 'retrying';
  else phase = live ? 'live' : 'saved';

  return {
    status,
    ready,
    phase,
    error,
    busy,
    dirty,
    created,
    restoredAt: dirty ? restoredAt : null,
    loaded,
    save,
    discard,
    retry: useCallback(() => setError(null), []),
    leaving: exit !== null,
    leave,
    pass,
  };
}
