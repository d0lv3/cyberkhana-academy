/* ─── Sync Service ───
 * Bridges the device's copies with the backend API:
 *  - hydrateFromServer(): on login, pulls everyone's PUBLISHED content into
 *    the published-* caches, takes in the server's record of my progress, and
 *    brings my own creator-* buckets into memory (services/contentStore.ts).
 *  - queueContentChanges()/queueProgressPush(): debounced write-through called
 *    by creatorDataService/progressService on every local write. Content goes
 *    an item at a time, checked against its revision (see "content
 *    write-through"). Progress pushes carry bookmarks only; completions go
 *    through completionService.
 *  - applyServerRecord(): takes in the server's answer to any progress write.
 *  - claimCachesFor() / flushPendingSync() / forgetServerBackedCaches(): keep
 *    the caches to one account at a time (see "Whose caches these are").
 *  - openCachedCopyFor(): brings in the copy this device holds for the account,
 *    if it has one, so the app can open from it while the pull catches up behind
 *    the page (see "Opening from this device's copy").
 *
 * All pushes are no-ops until a session exists, so the app still works fully
 * offline against the local cache.
 */

import { api, ApiError } from './api';
import { PUBLISHED_CACHE_KEYS, SERVER_BUCKET_BY_STORAGE_KEY, STORAGE_KEYS } from './creatorTypes';
import { TOUR_SEEN_KEY } from './tourService';
import { LANG_CHOSEN_KEY } from './languageChoice';
import { levelFor } from '../backend/src/shared/xp';
import { dayKeyOf } from '../backend/src/shared/streak';
import { forgetServerXp, isOvertaken, nextScoreTicket, setServerXp } from './serverXp';
import { getLabProgress, saveLabProgress } from './labProgress';
import { cacheClear, cacheDelete, cacheEntries, cacheSet } from './localCache';
import {
  clearModulePreview,
  forgetStudioContent,
  loadCatalogCopy,
  loadModulePreview,
  readContent,
  saveCatalogCopy,
  writeContent,
} from './contentStore';
import { clearStashes } from './studioStash';

/* Mirrors progressService's event name (defined locally to avoid an import
 * cycle — progressService imports this module for write-through). */
const PROGRESS_EVENT = 'academy-progress-changed';

/** Modules the server has recorded as finished, so their XP bonus stays when a
 *  lesson is added later. Only ever written from the server's answers here;
 *  progressService reads it. */
export const FINISHED_MODULES_KEY = 'academy-finished-modules';

/** The highest level this device has celebrated. The level-up card
 *  (components/levels/LevelUpHost.tsx) shows only when the level passes it. */
export const LEVEL_SEEN_KEY = 'academy-level-seen';

/** Streak breakpoints this device has already celebrated, as a JSON array of
 *  day counts. The server decides what has been PAID; this only decides what
 *  has been SHOWN, so a card is not thrown twice for the same rung. */
export const STREAK_SEEN_KEY = 'academy-streak-seen';

/** The days the server has recorded, as 'YYYY-MM-DD' → activity count. Only
 *  ever written from the server's answers here, because the server is the one
 *  that records a day (backend/src/utils/studyDays.ts); streakService reads it
 *  as a cache so the card draws before the first pull lands. */
export const STUDY_DAYS_KEY = 'academy-study-days';

/** Fired when a push comes back having been paid for a breakpoint, so the
 *  celebration lands on whatever page the learner is on. */
export const STREAK_AWARD_EVENT = 'academy-streak-awarded';

export interface StreakAwardDetail {
  /** Breakpoints paid by that push, in days. */
  days: number[];
  /** XP they came to. */
  xp: number;
  /** The streak that earned them. */
  streak: number;
}

/** Levels the account already had are not news on this device: signing in
 *  on a new one counts the server's level as celebrated, so pulling progress
 *  down never throws a card for a level reached somewhere else. */
function rememberLevelReached(xp: unknown): void {
  if (typeof xp !== 'number') return;
  try {
    const level = levelFor(xp).level.number;
    const seen = Number(localStorage.getItem(LEVEL_SEEN_KEY)) || 0;
    if (level > seen) localStorage.setItem(LEVEL_SEEN_KEY, String(level));
  } catch {
    /* storage unavailable: at worst the card shows once */
  }
}

let syncEnabled = false;
type LoadSection = 'courses' | 'progress' | 'studio';
export interface SyncStatus {
  failedLoads: LoadSection[];
  saveFailed: boolean;
  retrying: boolean;
  /** A whole pull of the account is on its way. The app may already be open
   *  from this device's copy, so whatever must not act on that copy waits on
   *  this: the Studio, a page whose content the copy does not have, and the
   *  cards that celebrate a level or a streak. */
  loading: boolean;
  /** Goes up when a pull finished behind an open page and what it brought
   *  differs from the copy that page was drawn from. Pages are keyed by it,
   *  so they start again from what is true now. */
  revision: number;
  /** Saves that need a decision from their author (components/creators/StudioSaveHost.tsx). */
  problems: SaveProblem[];
  /** Work an earlier visit left on this device that never reached the server. */
  recoverable: RecoverableItem[];
}

export interface SaveProblem {
  id: string;
  title: string;
  /** Another copy got there first, or the server refused this one for a reason. */
  kind: 'conflict' | 'rejected';
  reason?: string;
  code?: string;
}

export interface RecoverableItem {
  id: string;
  title: string;
  savedAt: string;
}
const SYNC_STATUS_EVENT = 'academy-sync-status';
const PENDING_BOOKMARKS_KEY = 'academy-bookmarks-unsaved';
const PENDING_BUCKETS_KEY = 'academy-content-unsaved';
let status: SyncStatus = {
  failedLoads: [],
  saveFailed: false,
  retrying: false,
  loading: false,
  revision: 0,
  problems: [],
  recoverable: [],
};
let account: { id: string; displayName: string } | null = null;
let generation = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelay = 5_000;
let retryInFlight: Promise<void> | null = null;
let hydrationInFlight: Promise<void> | null = null;
let bookmarksDirty = false;
let bookmarkVersion = 0;
/** The server's record has been merged into this device's since the session
 *  began. Until it has, the bookmarks here are the last visit's, and pushing
 *  them would replace whatever another device has added since. */
let recordPulled = false;

export const getSyncStatus = (): SyncStatus => status;
export function subscribeSyncStatus(listener: () => void): () => void {
  window.addEventListener(SYNC_STATUS_EVENT, listener);
  return () => window.removeEventListener(SYNC_STATUS_EVENT, listener);
}

function updateStatus(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch };
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SYNC_STATUS_EVENT));
}

function loadFailed(section: LoadSection, failed: boolean): void {
  updateStatus({ failedLoads: failed
    ? [...new Set([...status.failedLoads, section])]
    : status.failedLoads.filter((item) => item !== section) });
}

function rememberPendingWrites(): void {
  try {
    if (bookmarksDirty) localStorage.setItem(PENDING_BOOKMARKS_KEY, '1');
    else localStorage.removeItem(PENDING_BOOKMARKS_KEY);
  } catch { /* The visible error still offers Retry when storage is unavailable. */ }
}

function scheduleRetry(): void {
  if (!syncEnabled || retryTimer || (!status.failedLoads.length && !status.saveFailed)) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void retrySync();
  }, retryDelay);
  retryDelay = Math.min(60_000, retryDelay * 2);
}

/** Retry only failed reads, then send changes still waiting on this account. */
export function retrySync(): Promise<void> {
  if (!account || !syncEnabled) return Promise.resolve();
  if (retryInFlight) return retryInFlight;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  const owner = account;
  const ticket = generation;
  updateStatus({ retrying: true });
  const current = () => syncEnabled && generation === ticket;
  retryInFlight = (async () => {
    if (status.failedLoads.length) await hydrateFromServer(owner, true);
    if (!current()) return;
    await flushPendingSync();
  })().finally(() => {
    if (!current()) return;
    retryInFlight = null;
    updateStatus({ retrying: false });
    if (!status.failedLoads.length && !status.saveFailed) retryDelay = 5_000;
    scheduleRetry();
  });
  return retryInFlight;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (status.failedLoads.length || status.saveFailed) void retrySync();
  });
}

export function setSyncEnabled(enabled: boolean): void {
  syncEnabled = enabled;
  if (!enabled) {
    generation++;
    account = null;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    retryInFlight = null;
    hydrationInFlight = null;
    recordPulled = false;
    retryDelay = 5_000;
    updateStatus({ failedLoads: [], saveFailed: false, retrying: false, loading: false, problems: [], recoverable: [] });
  }
}

/* ── helpers ── */

function readArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/* ── content write-through ──
 *
 * A creator's work is held in memory for the visit, and goes to the server an
 * item at a time, each saying which revision it was made from. The server
 * refuses a save made from a copy it has moved on from, so no tab, device or
 * collaborator can quietly undo another's work: the author is asked instead.
 *
 * Until the server has an item, this device keeps a backup of that item alone.
 * The next visit compares it with the server and OFFERS it back. It is never
 * pushed on its own: a copy left on a device may be long out of date, and that
 * is exactly how a whole section once vanished from an account. */

interface PendingItem {
  bucket: string;
  key: string;
  /** What to save, or null to delete it. */
  item: unknown | null;
  /** The name it goes by, which a deleted item can no longer say. */
  title: string;
  /** The revision to save against, when it is not simply the last one seen: a
   *  restored backup carries its own, and keeping my version in a conflict uses
   *  the one that beat it. */
  base?: number;
  /** Replacing someone else's work knowingly, so its copy must be kept. */
  overwriting?: boolean;
  problem?: 'conflict' | 'rejected';
  reason?: string;
  code?: string;
  /** The revision that beat this copy, while the author decides. */
  latest?: number;
}

interface BackupRecord {
  bucket: string;
  key: string;
  item: unknown;
  baseRevision: number;
  savedAt: string;
}

const pendingItems = new Map<string, PendingItem>();
/** The revision of each of my items, as last heard from the server. */
const itemRevisions = new Map<string, number>();
const offers = new Map<string, BackupRecord>();
let bucketTimer: ReturnType<typeof setTimeout> | null = null;

const itemIdOf = (bucket: string, key: string) => `${bucket}\u0000${key}`;
const backupKeyOf = (owner: string, id: string) => `backup:${owner}:${id}`;

/** The field that names an item within its bucket (as on the server). */
function itemKeyOf(bucket: string, item: unknown): string | null {
  if (!item || typeof item !== 'object') return null;
  const record = item as { id?: unknown; languageSlug?: unknown };
  const key = bucket === 'programming-patches' ? record.languageSlug : record.id;
  return typeof key === 'string' && key ? key : null;
}

/** The name a creator knows an item by, for the messages about it. */
function titleOf(item: unknown, key: string): string {
  const record = (item ?? {}) as { title?: { en?: string; ar?: string }; newLanguage?: { name?: string } };
  return record.title?.en || record.title?.ar || record.newLanguage?.name || key;
}

/** Put one item into the copy in memory, or take it out. */
function setInMemory(bucket: string, key: string, item: unknown | null): void {
  const storageKey = STORAGE_KEY_BY_BUCKET.get(bucket);
  if (!storageKey) return;
  const items = readContent<unknown>(storageKey);
  const index = items.findIndex((i) => itemKeyOf(bucket, i) === key);
  if (item === null) {
    if (index >= 0) items.splice(index, 1);
  } else if (index >= 0) items[index] = item;
  else items.push(item);
  writeContent(storageKey, JSON.stringify(items));
}

const STORAGE_KEY_BY_BUCKET = new Map(
  Object.entries(SERVER_BUCKET_BY_STORAGE_KEY).map(([storageKey, bucket]) => [bucket, storageKey])
);

function publishProblems(): void {
  const problems: SaveProblem[] = [];
  for (const [id, entry] of pendingItems) {
    if (!entry.problem) continue;
    problems.push({
      id,
      title: entry.title,
      kind: entry.problem,
      reason: entry.reason,
      code: entry.code,
    });
  }
  if (JSON.stringify(problems) !== JSON.stringify(status.problems)) updateStatus({ problems });
}

function publishOffers(): void {
  updateStatus({
    recoverable: [...offers].map(([id, offer]) => ({
      id,
      title: titleOf(offer.item, offer.key),
      savedAt: offer.savedAt,
    })),
  });
}

function dropBackup(id: string): void {
  if (account) void cacheDelete(backupKeyOf(account.id, id));
}

function queueItem(bucket: string, key: string, item: unknown | null, title: string): void {
  const id = itemIdOf(bucket, key);
  const earlier = pendingItems.get(id);
  const entry: PendingItem = {
    bucket,
    key,
    item,
    title,
    base: earlier?.base,
    overwriting: earlier?.overwriting,
    // Editing can fix what the server refused, but not what a conflict is about.
    ...(earlier?.problem === 'conflict'
      ? { problem: 'conflict' as const, latest: earlier.latest }
      : {}),
  };
  pendingItems.set(id, entry);
  if (item === null) dropBackup(id);
  else if (account) {
    const backup: BackupRecord = {
      bucket,
      key,
      item,
      baseRevision: entry.base ?? itemRevisions.get(id) ?? 0,
      savedAt: new Date().toISOString(),
    };
    void cacheSet(backupKeyOf(account.id, id), backup);
  }
}

/** Queue what changed between two copies of a bucket. Called on every write, so
 *  nothing else has to know that saving happens an item at a time. */
export function queueContentChanges(storageKey: string, before: unknown[], after: unknown[]): void {
  const bucket = SERVER_BUCKET_BY_STORAGE_KEY[storageKey];
  if (!bucket || !syncEnabled) return;
  const earlier = new Map<string, string>();
  for (const item of before) {
    const key = itemKeyOf(bucket, item);
    if (key) earlier.set(key, JSON.stringify(item));
  }
  const still = new Set<string>();
  for (const item of after) {
    const key = itemKeyOf(bucket, item);
    if (!key) continue;
    still.add(key);
    if (earlier.get(key) !== JSON.stringify(item)) queueItem(bucket, key, item, titleOf(item, key));
  }
  for (const [key, json] of earlier) {
    if (!still.has(key)) queueItem(bucket, key, null, titleOf(JSON.parse(json), key));
  }
  publishProblems();
  announceItemSaves();
  if (bucketTimer) clearTimeout(bucketTimer);
  bucketTimer = setTimeout(() => {
    bucketTimer = null;
    // Signed out in the meantime: sign-out already pushed what was waiting.
    if (syncEnabled) void flushItems();
    else pendingItems.clear();
  }, 800);
}

/* ── Where one item's save has got to ──
 * An editor says "Saved" when the server has the item, not when this device
 * does. It is told apart from SyncStatus because it changes with every save,
 * and the whole app listens to that. */

const ITEM_SAVES_EVENT = 'academy-item-saves';

function announceItemSaves(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ITEM_SAVES_EVENT));
}

/** 'waiting' is on its way, 'retrying' has failed at least once and will be
 *  tried again, 'problem' needs its author (components/creators/StudioSaveHost.tsx). */
export type ItemSaveState = 'saved' | 'waiting' | 'retrying' | 'problem';

export function itemSaveState(bucket: string, key: string): ItemSaveState {
  const entry = pendingItems.get(itemIdOf(bucket, key));
  if (!entry) return 'saved';
  if (entry.problem) return 'problem';
  return status.saveFailed ? 'retrying' : 'waiting';
}

export function subscribeItemSaves(listener: () => void): () => void {
  window.addEventListener(ITEM_SAVES_EVENT, listener);
  window.addEventListener(SYNC_STATUS_EVENT, listener);
  return () => {
    window.removeEventListener(ITEM_SAVES_EVENT, listener);
    window.removeEventListener(SYNC_STATUS_EVENT, listener);
  };
}

/** Whose Studio this is, or null once they have signed out. */
export const signedInAccountId = (): string | null => (syncEnabled ? account?.id ?? null : null);

const hasUnsentItems = () => [...pendingItems.values()].some((entry) => !entry.problem);

/** Worth another try later. Anything else is the server's considered answer. */
function isPassing(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true;
  return err.status >= 500 || err.status === 401 || err.status === 408 || err.status === 425 || err.status === 429;
}

/* A large item on a slow connection takes more than the usual 20 seconds, and
   giving up early would only send it all over again. */
const ITEM_SAVE_TIMEOUT_MS = 90_000;

async function sendPendingItems(): Promise<void> {
  const ticket = generation;
  for (const [id, entry] of [...pendingItems]) {
    if (!syncEnabled || ticket !== generation) return;
    if (entry.problem) continue;
    const base = entry.base ?? itemRevisions.get(id) ?? 0;
    const owner = account?.id;
    try {
      const { revision, sequence } =
        entry.item === null
          ? await api.delete<{ revision: number; sequence: number }>(`/content/${entry.bucket}/item`, {
              key: entry.key,
              baseRevision: base,
              account: owner,
            })
          : await api.put<{ revision: number; sequence: number }>(
              `/content/${entry.bucket}/item`,
              {
                item: entry.item,
                baseRevision: base,
                account: owner,
                ...(entry.overwriting ? { overwriting: true } : {}),
              },
              ITEM_SAVE_TIMEOUT_MS
            );
      if (ticket !== generation) return;
      if (entry.item === null) itemRevisions.delete(id);
      else itemRevisions.set(id, revision);
      remoteSaves.delete(id);
      announce({ type: 'saved', account: owner, bucket: entry.bucket, key: entry.key, item: entry.item, revision, sequence });
      const current = pendingItems.get(id);
      if (current === entry) {
        pendingItems.delete(id);
        dropBackup(id);
      } else if (current) {
        // Edited again while this was on its way: that edit is made from this one.
        current.base = undefined;
        current.overwriting = undefined;
        flushAgain = true;
      }
    } catch (err) {
      if (ticket !== generation) return;
      const current = pendingItems.get(id);
      if (!current) continue;
      if (err instanceof ApiError && err.status === 409 && err.body.code === 'VERSION_CONFLICT') {
        current.problem = 'conflict';
        current.latest = typeof err.body.revision === 'number' ? err.body.revision : 0;
      } else if (!isPassing(err)) {
        current.problem = 'rejected';
        current.reason = (err as Error).message;
        current.code = typeof (err as ApiError).body.code === 'string' ? ((err as ApiError).body.code as string) : undefined;
      } else {
        console.warn(`[sync] failed to save ${entry.bucket}:`, err);
        updateStatus({ saveFailed: true });
        scheduleRetry();
      }
    }
    announceItemSaves();
  }
}

let flushing: Promise<void> | null = null;
let flushAgain = false;

/** One at a time: a save has to wait for the revision the one before it earns. */
function flushItems(): Promise<void> {
  if (flushing) {
    flushAgain = true;
    return flushing;
  }
  flushing = (async () => {
    do {
      flushAgain = false;
      await sendPendingItems();
    } while (flushAgain && syncEnabled);
  })().finally(() => {
    flushing = null;
    publishProblems();
    if (syncEnabled && status.saveFailed && !bookmarksDirty && !hasUnsentItems()) {
      updateStatus({ saveFailed: false });
    }
  });
  return flushing;
}

/** In a conflict, this version wins. What it replaces stays in the item's history. */
export function keepMyVersion(id: string): void {
  const entry = pendingItems.get(id);
  if (!entry || entry.problem !== 'conflict') return;
  entry.problem = undefined;
  entry.base = entry.latest ?? 0;
  entry.latest = undefined;
  entry.overwriting = true;
  publishProblems();
  void flushItems();
}

/** Drop this device's version of an item, and start again from the server's. */
export async function discardLocalVersion(id: string): Promise<void> {
  pendingItems.delete(id);
  dropBackup(id);
  publishProblems();
  await pullOwnContent();
}

/** Take back work an earlier visit left here. It goes through the same check as
 *  any save, against the revision it was made from, so if the item has moved on
 *  since then the author is asked about that too. */
export function restoreBackup(id: string): void {
  const offer = offers.get(id);
  if (!offer) return;
  offers.delete(id);
  setInMemory(offer.bucket, offer.key, offer.item);
  pendingItems.set(id, {
    bucket: offer.bucket,
    key: offer.key,
    item: offer.item,
    title: titleOf(offer.item, offer.key),
    base: offer.baseRevision,
  });
  publishOffers();
  // Whatever is on screen was drawn without it.
  updateStatus({ revision: status.revision + 1 });
  void flushItems();
}

export function discardBackup(id: string): void {
  offers.delete(id);
  dropBackup(id);
  publishOffers();
}

/* ── Other tabs of this Studio ──
 *
 * Each tab holds its own copy, so a save in one tells the others. They take it
 * in, unless an editor is open: what that editor shows was made from the older
 * revision, and if it is saved the server has to be able to tell. Those wait
 * until the editor closes. */

type TabMessage =
  | {
      type: 'saved';
      account?: string;
      bucket: string;
      key: string;
      item: unknown | null;
      revision: number;
      sequence: number;
    }
  | { type: 'session-ended' };

/* Browsers only. The build loads this file under Node (scripts/build-xp-catalog.mjs),
   which has a BroadcastChannel of its own, and an open one never lets it exit. */
const tabs =
  typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('academy-studio')
    : null;
const remoteSaves = new Map<string, Extract<TabMessage, { type: 'saved' }>>();
let openEditors = 0;

function announce(message: TabMessage): void {
  try {
    tabs?.postMessage(message);
  } catch {
    /* Too large to pass along: that tab's save is still checked by the server. */
  }
}

function takeRemoteSaves(): void {
  if (openEditors > 0) return;
  for (const [id, saved] of remoteSaves) {
    /* A later revision is always a higher number, so this cannot go backwards. */
    if (pendingItems.has(id) || saved.sequence <= (itemRevisions.get(id) ?? 0)) continue;
    setInMemory(saved.bucket, saved.key, saved.item);
    if (saved.item === null) itemRevisions.delete(id);
    else itemRevisions.set(id, saved.revision);
  }
  remoteSaves.clear();
}

/** An editor has opened, holding a form made from the revision in memory now.
 *  Returns what to call when it closes. */
export function noteEditorOpen(): () => void {
  openEditors++;
  return () => {
    openEditors--;
    takeRemoteSaves();
  };
}

if (tabs) {
  tabs.onmessage = (event: MessageEvent<TabMessage>) => {
    const message = event.data;
    if (message.type === 'session-ended') {
      // Whoever this tab was showing is not who the cookie says any more.
      if (account) window.location.reload();
      return;
    }
    if (message.account !== account?.id) return;
    const id = itemIdOf(message.bucket, message.key);
    // It has reached the server, so nothing is waiting to be offered back.
    if (offers.delete(id)) publishOffers();
    remoteSaves.set(id, message);
    takeRemoteSaves();
  };
}

/* ── progress write-through ──
 *
 * The server keeps the record of what has been finished, and only the server
 * adds to it: each stop goes to it on its own, with its work, and is recorded
 * once that checks out (services/completionService.ts). The completions cached
 * here are a copy of its answer, never sent back. What this device still
 * pushes is what only it can know: which paths and modules were bookmarked,
 * and where the learner left off. */

/** The completions the server has recorded, per container. */
export interface Completions {
  programming: Record<string, string[]>;
  osModules: Record<string, string[]>;
  networking: string[];
}

/** A flag the server has accepted, in a lab of a module. */
export interface SolvedFlag {
  module: string;
  lab: string;
  flag: string;
}

/** The learner's record as the server returns it. */
export interface ProgressSnapshot extends Completions {
  enrolledPaths: string[];
  /** Optional so a client still validates against a server that predates it. */
  enrolledModules?: string[];
  /** The server records it, so it is never pushed. */
  finishedModules?: string[];
  /** The server records the days, so a client cannot claim one. Kept locally
   *  as a cache so the streak card draws before the pull. */
  studyDays?: Record<string, number>;
  solvedFlags?: SolvedFlag[];
  lastActivity: unknown | null;
}

/** What this device pushes: its bookmarks, and where it left off. */
export interface BookmarkSnapshot {
  enrolledPaths: string[];
  enrolledModules?: string[];
  /** The pusher's own calendar day, so the streak turns over at their
   *  midnight. The server holds it to a day either side of its own. */
  day?: string;
  lastActivity: unknown | null;
}

/** What the server answers any progress write with: where the account stands
 *  now, scored from exactly the completions it names. */
export interface ServerRecord {
  /** Lifetime XP, award and streak included. */
  xp?: number;
  /** The all-time board's figure, and the reset it counts from. */
  board?: { xp: number; since: string | null };
  completions?: Completions;
  finishedModules?: string[];
  studyDays?: Record<string, number>;
  streak?: number;
  /** Breakpoints this write paid for, in days, so the card can celebrate them. */
  streakAwarded?: number[];
  streakXpGained?: number;
}

/** Completions waiting on the server's pace clock (services/completionService.ts). */
export const PENDING_COMPLETIONS_KEY = 'academy-pending-completions';

/** Fired once a sign-in has pulled the account down, so work that was waiting
 *  on it (completions held by the pace clock) can carry on. */
export const HYDRATED_EVENT = 'academy-sync-hydrated';

export function isSyncEnabled(): boolean {
  return syncEnabled;
}

const PROG_PREFIX = 'academy-prog-';
const OS_PREFIX = 'academy-progress-';
const NET_KEY = 'academy-net';

/** Replace the cached completions with the server's. Nothing the server has
 *  not recorded stays ticked: a tick only ever comes from its answer. */
function writeCompletions(completions: unknown): void {
  if (!completions || typeof completions !== 'object') return;
  const c = completions as Partial<Completions>;
  const lists = (record: unknown): Map<string, string[]> => {
    const out = new Map<string, string[]>();
    if (record && typeof record === 'object' && !Array.isArray(record)) {
      for (const [key, ids] of Object.entries(record)) {
        out.set(key, Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
      }
    }
    return out;
  };
  const programming = lists(c.programming);
  const osModules = lists(c.osModules);
  try {
    // Containers the server has nothing for go, then the rest are rewritten.
    removeKeys(
      (key) =>
        (key.startsWith(OS_PREFIX) && !osModules.has(key.slice(OS_PREFIX.length))) ||
        (!key.startsWith(OS_PREFIX) && key.startsWith(PROG_PREFIX) && !programming.has(key.slice(PROG_PREFIX.length)))
    );
    for (const [lang, ids] of programming) localStorage.setItem(`${PROG_PREFIX}${lang}`, JSON.stringify(ids));
    for (const [slug, ids] of osModules) localStorage.setItem(`${OS_PREFIX}${slug}`, JSON.stringify(ids));
    const net = Array.isArray(c.networking) ? c.networking.filter((id): id is string => typeof id === 'string') : [];
    localStorage.setItem(NET_KEY, JSON.stringify(net));
  } catch {
    /* storage unavailable: the next answer writes it again */
  }
}

/** Keep the flags the server has accepted in each lab's working state, so a
 *  lab reopened on any device shows what was already found, and nothing it
 *  has not accepted. */
function writeSolvedFlags(solved: unknown): void {
  if (!Array.isArray(solved)) return;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith('academy-lab-')) continue;
      const state = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>;
      if (Array.isArray(state.flagsSolved) && state.flagsSolved.length) {
        localStorage.setItem(key, JSON.stringify({ ...state, flagsSolved: [] }));
      }
    }
  } catch {
    /* storage unavailable: nothing cached to correct */
  }
  const byLab = new Map<string, { slug: string; lab: string; flags: string[] }>();
  for (const s of solved as Partial<SolvedFlag>[]) {
    if (typeof s?.module !== 'string' || typeof s.lab !== 'string' || typeof s.flag !== 'string') continue;
    const key = `${s.module}\u0000${s.lab}`;
    const entry = byLab.get(key) ?? { slug: s.module, lab: s.lab, flags: [] };
    entry.flags.push(s.flag);
    byLab.set(key, entry);
  }
  for (const { slug, lab, flags } of byLab.values()) {
    saveLabProgress(slug, lab, { ...getLabProgress(slug, lab), flagsSolved: flags });
  }
}

/**
 * Take in the server's answer to a progress write: its record of what is
 * finished, its XP for exactly that, and the days and rungs it counted. Take
 * the ticket (nextScoreTicket) before sending the request, so a slower, older
 * answer cannot land on top of a newer one.
 */
export function applyServerRecord(ticket: number, result: ServerRecord | null | undefined): void {
  if (!result) return;
  if (result.completions) writeCompletions(result.completions);
  /* The server's figure for exactly these completions. It is what the app
     shows from now on, plus whatever is completed after they were collected. */
  setServerXp(ticket, result.xp, result.board, result.completions ?? collectCompletions());
  rememberFinishedModules(result.finishedModules);
  /* The server has just recounted the days; its answer replaces the cache
     rather than merging, because it is the record. */
  cacheStudyDays(result.studyDays);
  if (result.streakAwarded?.length) announceStreakAward(result);
  window.dispatchEvent(new Event(PROGRESS_EVENT));
}

/** Keep the server's list of finished modules, adding to what is cached. */
function rememberFinishedModules(keys: unknown): void {
  if (!Array.isArray(keys)) return;
  const current = readArray<string>(FINISHED_MODULES_KEY);
  const merged = setUnion(current, keys.filter((k): k is string => typeof k === 'string'));
  if (merged.length === current.length) return;
  try {
    localStorage.setItem(FINISHED_MODULES_KEY, JSON.stringify(merged));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(PROGRESS_EVENT));
}

/** The device's own calendar day, which is the one a streak turns over on. */
function localDayKey(): string {
  return dayKeyOf(new Date());
}

/** Keep the server's record of the days. It replaces rather than merges: the
 *  server counted them, and a local copy has no standing beside it. */
function cacheStudyDays(days: unknown): void {
  if (!days || typeof days !== 'object' || Array.isArray(days)) return;
  const clean: Record<string, number> = {};
  for (const [key, count] of Object.entries(days as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof count === 'number' && count > 0) clean[key] = count;
  }
  try {
    localStorage.setItem(STUDY_DAYS_KEY, JSON.stringify(clean));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(PROGRESS_EVENT));
}

/** Breakpoints the account was already paid for before this device saw it.
 *  Marked as shown without showing anything, the same way a level reached
 *  elsewhere is: arriving on a new browser is not an occasion. */
function rememberStreakAwards(days: unknown): void {
  if (!Array.isArray(days)) return;
  try {
    const seen = readArray<number>(STREAK_SEEN_KEY);
    const merged = setUnion(
      seen,
      days.filter((d): d is number => typeof d === 'number')
    );
    if (merged.length !== seen.length) {
      localStorage.setItem(STREAK_SEEN_KEY, JSON.stringify(merged));
    }
  } catch {
    /* storage unavailable: at worst a card shows once */
  }
}

/** Tell the app a breakpoint was just paid, so its card can be thrown. */
function announceStreakAward(result: ServerRecord): void {
  const detail: StreakAwardDetail = {
    days: result.streakAwarded ?? [],
    xp: result.streakXpGained ?? 0,
    streak: result.streak ?? 0,
  };
  window.dispatchEvent(new CustomEvent<StreakAwardDetail>(STREAK_AWARD_EVENT, { detail }));
}

/** Push the bookmarks, then keep what the server answers with. */
async function pushProgress(): Promise<void> {
  /* Held until the server's record is in (see recordPulled). The change stays
     marked as waiting, and the pull pushes it once it has merged. */
  if (!recordPulled || status.failedLoads.includes('progress')) return;
  const session = generation;
  const version = bookmarkVersion;
  const ticket = nextScoreTicket();
  const result = await api.put<ServerRecord>('/progress', collectBookmarks());
  if (!syncEnabled || generation !== session) return;
  applyServerRecord(ticket, result);
  if (version === bookmarkVersion) bookmarksDirty = false;
  rememberPendingWrites();
}

/** The cached copy of the server's completions. */
export function collectCompletions(): Completions {
  const programming: Record<string, string[]> = {};
  const osModules: Record<string, string[]> = {};

  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    // NOTE: check the longer prefix first, 'academy-progress-' also matches 'academy-prog'.
    if (key.startsWith(OS_PREFIX)) {
      osModules[key.slice(OS_PREFIX.length)] = readArray<string>(key);
    } else if (key.startsWith(PROG_PREFIX)) {
      programming[key.slice(PROG_PREFIX.length)] = readArray<string>(key);
    }
  }
  return { programming, osModules, networking: readArray<string>(NET_KEY) };
}

/** What this device pushes, from the academy-* localStorage keys. */
export function collectBookmarks(): BookmarkSnapshot {
  let lastActivity: unknown | null = null;
  try {
    const raw = localStorage.getItem('academy-last-activity');
    lastActivity = raw ? JSON.parse(raw) : null;
  } catch {
    lastActivity = null;
  }

  return {
    enrolledPaths: readArray<string>('academy-paths-enrolled'),
    enrolledModules: readArray<string>('academy-modules-enrolled'),
    day: localDayKey(),
    lastActivity,
  };
}

let progressTimer: ReturnType<typeof setTimeout> | null = null;

export function queueProgressPush(): void {
  if (!syncEnabled) return;
  bookmarksDirty = true;
  bookmarkVersion++;
  rememberPendingWrites();
  if (progressTimer) clearTimeout(progressTimer);
  progressTimer = setTimeout(async () => {
    progressTimer = null;
    /* The server replaces the bookmarks with what it is sent, so a push made
       after sign-out has cleared the caches would wipe them from the account.
       Sign-out pushes what was waiting itself; a late timer stands down. */
    if (!syncEnabled) return;
    const session = generation;
    try {
      await pushProgress();
      if (session !== generation) return;
      if (!bookmarksDirty && !hasUnsentItems()) updateStatus({ saveFailed: false });
    } catch (err) {
      if (session !== generation) return;
      console.warn('[sync] failed to push progress:', err);
      updateStatus({ saveFailed: true });
      scheduleRetry();
    }
  }, 800);
}

/* ── Whose caches these are ──
 *
 * Everything above lives under fixed localStorage keys, not per account, and
 * is pushed to whichever account is signed in. So the caches must belong to
 * exactly one account at a time. `academy-cache-owner` records which: it is
 * claimed on every sign-in before anything reads or pushes, and nothing
 * cached under one account is ever merged into, or pushed as, another.
 *
 * Device preferences are not account data and are never touched: the
 * interface language, collapsed panels, the terminal dock, `ck.*` layout
 * choices, and the published-* caches, which hold public content that
 * hydration refreshes anyway.
 */

export const CACHE_OWNER_KEY = 'academy-cache-owner';

/* ── Opening from this device's copy ──
 *
 * A pull used to stand between every visit and the app, even on a device that
 * had been given the same account's catalog and record the visit before. Now
 * such a device opens from its copy as soon as the session is confirmed, and
 * the pull lands behind the page (SyncStatus.loading, SyncStatus.revision).
 *
 * `academy-cache-filled` names the account that copy is whole for. It is set
 * when a pull brings down both the catalog and the record, and dropped with
 * the copy itself: at sign-out, and when another account takes the device. A
 * first sign-in here has no copy, so it waits for the pull as it always did.
 * The catalog itself is in IndexedDB, so a browser that has cleared it, or never
 * managed to keep it, waits the same way, whatever this mark says.
 */
const CACHE_FILLED_KEY = 'academy-cache-filled';

/** Does this device hold a whole copy for this account, to open from? If it
 *  does, it is in memory by the time this answers. */
export async function openCachedCopyFor(accountId: string): Promise<boolean> {
  // A preview tab opens onto a draft only the device can hand it.
  if (window.location.hash.includes('__preview__')) await loadModulePreview();
  try {
    if (
      localStorage.getItem(CACHE_OWNER_KEY) !== accountId ||
      localStorage.getItem(CACHE_FILLED_KEY) !== accountId
    ) {
      return false;
    }
  } catch {
    return false;
  }
  return loadCatalogCopy();
}

/** Where a creator's Studio content used to be kept whole. Only read now, to
 *  rescue what was still waiting there (see adoptOldDeviceCopies). */
const CREATOR_KEYS: string[] = Object.keys(SERVER_BUCKET_BY_STORAGE_KEY);

/** Learning progress: the server's record of it, and the bookmarks pushed back. */
function isProgressKey(key: string): boolean {
  return (
    key.startsWith('academy-progress-') ||
    key.startsWith('academy-prog-') ||
    key === 'academy-net' ||
    key === 'academy-paths-enrolled' ||
    key === 'academy-modules-enrolled' ||
    key === 'academy-last-activity' ||
    key === FINISHED_MODULES_KEY ||
    /* The server records the days now, so this is its cache like any other
       and is hydrated back on the next sign-in. */
    key === STUDY_DAYS_KEY
  );
}

/** Account caches the server also holds, so dropping them loses nothing: the
 *  next sign-in hydrates them back. The module preview is a creator's
 *  unsaved draft snapshot and goes with their Studio content. */
function isServerBackedKey(key: string): boolean {
  return CREATOR_KEYS.includes(key) || isProgressKey(key) || key === 'academy-module-preview';
}

/** Account state that only ever lives on this device: the study streak, the
 *  day's activity tally feeding it and the weekly goal, a lab's working
 *  state, completions waiting on the pace clock, which feedback prompts were answered
 *  and any answer still waiting to send, the level and streak milestone last
 *  celebrated, whether
 *  the language question was put and the Academy tour taken, where each
 *  module was left, and the practice terminal's files. It stays through its
 *  owner's own sign-out, so
 *  they find their streak again, and goes the moment another account signs
 *  in. */
function isDeviceOnlyAccountKey(key: string): boolean {
  return (
    key === PENDING_BOOKMARKS_KEY || key === PENDING_BUCKETS_KEY ||
    key.startsWith('academy-lab-') ||
    key === 'academy-feedback-answered' ||
    key === 'academy-feedback-pending' ||
    /* Completions the pace clock is holding: they go to the server as soon
       as it will take them, under the account that finished them. */
    key === PENDING_COMPLETIONS_KEY ||
    key === LEVEL_SEEN_KEY ||
    key === STREAK_SEEN_KEY ||
    key === TOUR_SEEN_KEY ||
    key === LANG_CHOSEN_KEY ||
    key.startsWith('academy-lecture-') ||
    (key.startsWith('academy-shell-') && key !== 'academy-shell-dock')
  );
}

function removeKeys(match: (key: string) => boolean): void {
  // Collected first: removing while walking the keys would skip some.
  const doomed: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && match(key)) doomed.push(key);
  }
  for (const key of doomed) localStorage.removeItem(key);
}

/** A creator's work held for this visit, which goes with the session. Backups
 *  are not part of it: they stay for their owner's next visit. */
function forgetStudioCopies(): void {
  forgetStudioContent();
  itemRevisions.clear();
  remoteSaves.clear();
  offers.clear();
  clearModulePreview();
  clearStashes();
}

/** Queued pushes belong to the session that queued them. */
function discardPendingPushes(): void {
  if (bucketTimer) clearTimeout(bucketTimer);
  bucketTimer = null;
  pendingItems.clear();
  if (progressTimer) clearTimeout(progressTimer);
  progressTimer = null;
  bookmarksDirty = false;
  bookmarkVersion++;
}

/** The names a Studio cache's items are credited to. Programming patches
 *  carry theirs on the modules, lessons and language inside each patch. */
function creditedNames(storageKey: string, items: unknown[]): string[] {
  const names: string[] = [];
  const take = (item: unknown) => {
    const name = (item as { authorName?: unknown } | null)?.authorName;
    names.push(typeof name === 'string' ? name : '');
  };
  for (const item of items) {
    if (storageKey === STORAGE_KEYS.PROGRAMMING_PATCHES) {
      const patch = (item ?? {}) as {
        newModules?: unknown[];
        newConcepts?: Record<string, unknown[]>;
        newLanguage?: unknown;
      };
      (Array.isArray(patch.newModules) ? patch.newModules : []).forEach(take);
      for (const list of Object.values(patch.newConcepts ?? {})) {
        (Array.isArray(list) ? list : []).forEach(take);
      }
      if (patch.newLanguage) take(patch.newLanguage);
    } else {
      take(item);
    }
  }
  return names;
}

/** Is everything in this Studio cache credited to this person? For content
 *  cached before owners were recorded, that is the only evidence there is. */
function creditedTo(storageKey: string, displayName: string): boolean {
  const names = creditedNames(storageKey, readArray(storageKey));
  return !!displayName && names.length > 0 && names.every((name) => name === displayName);
}

/**
 * Make the local caches this account's, before anything reads or pushes them.
 * Called on every sign-in and session restore, ahead of hydration.
 *
 *  - Same owner: nothing to do.
 *  - Another owner: none of it is this person's. Every account cache goes,
 *    device-only state included.
 *  - No owner yet: caches from before owners were recorded, left by whoever
 *    used this browser last. Their progress is already on their account, so
 *    it is dropped rather than merged into this one, and so are a lab's
 *    working state (it can complete a lesson) and feedback still waiting to
 *    send (it would go out under this name). Studio content stays only where
 *    every item is credited to this person, for adoptOldDeviceCopies to look at.
 */
export function claimCachesFor(account: { id: string; displayName: string }): void {
  try {
    const owner = localStorage.getItem(CACHE_OWNER_KEY);
    if (owner === account.id) return;

    localStorage.removeItem(CACHE_FILLED_KEY);
    discardPendingPushes();
    forgetServerXp();
    forgetStudioCopies();
    if (owner) {
      removeKeys((key) => isServerBackedKey(key) || isDeviceOnlyAccountKey(key));
      /* Only for an owner on record. A store too full to hold the mark looks
         like this on every visit, and backups are filed by account anyway. */
      void cacheClear('backup:');
      announce({ type: 'session-ended' });
    } else {
      removeKeys(
        (key) =>
          isProgressKey(key) ||
          key === 'academy-module-preview' ||
          key.startsWith('academy-lab-') ||
          key === 'academy-feedback-pending'
      );
      for (const key of CREATOR_KEYS) {
        if (!creditedTo(key, account.displayName)) localStorage.removeItem(key);
      }
    }
    localStorage.setItem(CACHE_OWNER_KEY, account.id);
  } catch {
    /* Storage unavailable: nothing is cached, so nothing can cross over. */
  }
}

/**
 * Before signing out, while the session can still save: push whatever is
 * still waiting, so it lands on the account that made it. Must run before
 * the caches are cleared (see queueProgressPush for why the order matters).
 */
export async function flushPendingSync(): Promise<void> {
  const ticket = generation;
  if (bucketTimer) clearTimeout(bucketTimer);
  bucketTimer = null;
  const progressWaiting = bookmarksDirty;
  if (progressTimer) clearTimeout(progressTimer);
  progressTimer = null;

  await flushItems();
  if (!syncEnabled || ticket !== generation) return;
  if (progressWaiting && syncEnabled) {
    try {
      await pushProgress();
    } catch (err) {
      if (ticket !== generation) return;
      console.warn('[sync] failed to push progress:', err);
      updateStatus({ saveFailed: true });
      scheduleRetry();
    }
  }
  if (ticket !== generation) return;
  if (!bookmarksDirty && !hasUnsentItems()) updateStatus({ saveFailed: false });
}

/**
 * After signing out: drop the account caches the server holds, and the
 * Studio's per-tab stashes of other creators' items. Device-only state and
 * the owner mark stay, so the same person finds their streak again, and
 * anyone else's sign-in clears them (claimCachesFor).
 */
export function forgetServerBackedCaches(): void {
  // A device copy not yet looked at is still the only copy of what it holds.
  const unsavedBuckets = new Set(readArray<string>(PENDING_BUCKETS_KEY));
  const keepBookmarks = bookmarksDirty;
  discardPendingPushes();
  forgetServerXp();
  try {
    // What is left after this is not a copy to open from.
    localStorage.removeItem(CACHE_FILLED_KEY);
    removeKeys((key) => isServerBackedKey(key)
      && !unsavedBuckets.has(SERVER_BUCKET_BY_STORAGE_KEY[key])
      && !(keepBookmarks && ['academy-paths-enrolled', 'academy-modules-enrolled', 'academy-last-activity'].includes(key)));
  } catch {
    /* Storage unavailable: nothing was cached. */
  }
  forgetStudioCopies();
  announce({ type: 'session-ended' });
}

/* ── hydration ── */

function setUnion<T>(a: T[], b: T[]): T[] {
  return [...new Set([...a, ...b])];
}

/** Take the server's record in. Its completions replace the cache, because
 *  only the server adds to them; the bookmarks merge as a union, so one made
 *  on this device before it synced is not lost.
 *
 *  `overtaken` is a pull that a newer answer beat here: something was
 *  finished while it was on its way, and the server has already said what the
 *  record is now. Its completions and flags are the older picture and are
 *  left out; its bookmarks only ever add, so they still merge. */
function mergeProgress(server: ProgressSnapshot | null, overtaken = false): void {
  if (!overtaken) writeCompletions(server ?? { programming: {}, osModules: {}, networking: [] });
  if (!server) return;
  if (!overtaken) writeSolvedFlags(server.solvedFlags);

  /* A device with no room for these still has an account. The server holds the
     record, so this is never a reason to say the connection failed. */
  const keep = (key: string, value: string[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.warn('[sync] could not keep the record on this device:', err);
    }
  };
  keep('academy-paths-enrolled', setUnion(readArray<string>('academy-paths-enrolled'), server.enrolledPaths ?? []));
  keep('academy-modules-enrolled', setUnion(readArray<string>('academy-modules-enrolled'), server.enrolledModules ?? []));
  keep(FINISHED_MODULES_KEY, setUnion(readArray<string>(FINISHED_MODULES_KEY), server.finishedModules ?? []));

  // Last activity: the newer timestamp wins.
  try {
    const localRaw = localStorage.getItem('academy-last-activity');
    const local = localRaw ? JSON.parse(localRaw) : null;
    const remote = server.lastActivity as { at?: string } | null;
    if (remote && (!local || String(remote.at ?? '') > String(local.at ?? ''))) {
      localStorage.setItem('academy-last-activity', JSON.stringify(remote));
    }
  } catch {
    /* keep local */
  }
}

/** Bring my own buckets into memory. Studio pages wait for this and nothing else
 *  draws a draft, so there is no page to start again when it lands. */
function applyOwnBuckets(
  serverBuckets: Record<string, unknown[] | undefined>,
  revisions: Record<string, { key: string; revision: number }[] | undefined>
): void {
  itemRevisions.clear();
  remoteSaves.clear();
  for (const [storageKey, bucket] of Object.entries(SERVER_BUCKET_BY_STORAGE_KEY)) {
    for (const { key, revision } of revisions[bucket] ?? []) itemRevisions.set(itemIdOf(bucket, key), revision);
    writeContent(storageKey, JSON.stringify(serverBuckets[bucket] ?? []));
  }
  // Anything still on its way is newer than what was just read.
  for (const entry of pendingItems.values()) setInMemory(entry.bucket, entry.key, entry.item);
}

/** Pick up what the previous version of this app left behind: a whole bucket on
 *  the device, and a mark saying which ones had changes the server never took.
 *  Items in those that are ahead of the server become backups, offered like any
 *  other, and then the copies go. A marked bucket may be long out of date, so an
 *  item the server holds a newer version of is not offered. */
async function adoptOldDeviceCopies(
  owner: { id: string },
  serverBuckets: Record<string, unknown[] | undefined>
): Promise<void> {
  const unsaved = new Set(readArray<string>(PENDING_BUCKETS_KEY));
  let allKept = true;
  for (const [storageKey, bucket] of Object.entries(SERVER_BUCKET_BY_STORAGE_KEY)) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(storageKey);
    } catch {
      continue;
    }
    if (raw === null) continue;
    const stored = serverBuckets[bucket];
    let kept = true;
    if (unsaved.has(bucket) || stored === undefined) {
      for (const item of readArray<unknown>(storageKey)) {
        const key = itemKeyOf(bucket, item);
        if (!key) continue;
        const onServer = stored?.find((i) => itemKeyOf(bucket, i) === key);
        if (onServer && JSON.stringify(onServer) === JSON.stringify(item)) continue;
        const mine = (item as { updatedAt?: unknown }).updatedAt;
        const theirs = (onServer as { updatedAt?: unknown } | undefined)?.updatedAt;
        if (typeof mine === 'string' && typeof theirs === 'string' && mine <= theirs) continue;
        const id = itemIdOf(bucket, key);
        const backup: BackupRecord = {
          bucket,
          key,
          item,
          baseRevision: itemRevisions.get(id) ?? 0,
          savedAt: typeof mine === 'string' ? mine : new Date().toISOString(),
        };
        if (!(await cacheSet(backupKeyOf(owner.id, id), backup))) kept = false;
      }
    }
    if (!kept) {
      // Nowhere to put them: the old copy stays until there is.
      allKept = false;
      continue;
    }
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* it goes next time */
    }
  }
  if (allKept) {
    try {
      localStorage.removeItem(PENDING_BUCKETS_KEY);
    } catch {
      /* it goes next time */
    }
  }
}

/** See which backups are still ahead of the server, and offer those. */
async function offerBackups(
  owner: { id: string },
  serverBuckets: Record<string, unknown[] | undefined>
): Promise<void> {
  const prefix = `backup:${owner.id}:`;
  offers.clear();
  for (const [entryKey, backup] of await cacheEntries<BackupRecord>(prefix)) {
    const id = entryKey.slice(prefix.length);
    if (pendingItems.has(id)) continue;
    const onServer = serverBuckets[backup.bucket]?.find((i) => itemKeyOf(backup.bucket, i) === backup.key);
    if (onServer && JSON.stringify(onServer) === JSON.stringify(backup.item)) {
      void cacheDelete(entryKey);
      continue;
    }
    offers.set(id, backup);
  }
  publishOffers();
}

interface MineResponse {
  buckets?: Record<string, unknown[] | undefined>;
  revisions?: Record<string, { key: string; revision: number }[] | undefined>;
}

/** Fetch my buckets again, and have the page start again from them. */
async function pullOwnContent(): Promise<void> {
  try {
    const { buckets, revisions } = await api.get<MineResponse>('/content/mine');
    applyOwnBuckets(buckets ?? {}, revisions ?? {});
    updateStatus({ revision: status.revision + 1 });
  } catch (err) {
    console.warn('[sync] could not reload own content:', err);
    loadFailed('studio', true);
    scheduleRetry();
  }
}

/** What the pages draw from the learner's record, in a form two reads can be
 *  compared by: the same record reads the same whatever order its keys and
 *  ids came in, and a container with nothing in it reads as no container. */
function recordMark(): string {
  const { programming, osModules, networking } = collectCompletions();
  const lists = (record: Record<string, string[]>) =>
    Object.keys(record)
      .filter((key) => record[key].length > 0)
      .sort()
      .map((key) => [key, [...record[key]].sort()]);
  return JSON.stringify([
    lists(programming),
    lists(osModules),
    [...networking].sort(),
    readArray<string>('academy-paths-enrolled').sort(),
    readArray<string>('academy-modules-enrolled').sort(),
    readArray<string>(FINISHED_MODULES_KEY).sort(),
  ]);
}

/**
 * Full hydration after authentication. Failed sections stay visible and retry
 * without replacing their local caches with an empty result.
 */
export async function hydrateFromServer(owner: { id: string; displayName: string }, onlyFailed = false): Promise<void> {
  /* The caller claims the caches before showing the session; confirming it
     here means no path can merge or seed another account's leftovers. */
  if (account?.id !== owner.id) {
    setSyncEnabled(false);
    claimCachesFor(owner);
    account = owner;
    bookmarksDirty = readPendingBookmark();
  }
  setSyncEnabled(true);
  if (hydrationInFlight) return hydrationInFlight;
  const ticket = generation;
  const current = () => syncEnabled && generation === ticket;
  const sections = onlyFailed ? [...status.failedLoads] : ['courses', 'progress', 'studio'];
  if (!onlyFailed) updateStatus({ loading: true });
  /* Whether this pull brought anything the caches did not already hold. A
     page drawn from them before it landed is started again only when it did. */
  let changed = false;
  const put = (key: string, value: unknown) => {
    if (writeContent(key, JSON.stringify(value))) changed = true;
  };
  hydrationInFlight = (async () => {
    await Promise.all([
      (async () => {
        // Everyone's published content → published-* caches (all roles).
        if (!sections.includes('courses')) return;
        try {
          const { buckets } = await api.get<{ buckets: Record<string, unknown[]> }>(
            '/content/published'
          );
          if (!current()) return;
          put(PUBLISHED_CACHE_KEYS.NETWORKING_LESSONS, buckets['networking-lessons'] ?? []);
          put(PUBLISHED_CACHE_KEYS.NETWORKING_UNITS, buckets['networking-units'] ?? []);
          put(PUBLISHED_CACHE_KEYS.PROGRAMMING_PATCHES, buckets['programming-patches'] ?? []);
          put(PUBLISHED_CACHE_KEYS.OS_MODULES, buckets['os-modules'] ?? []);
          put(PUBLISHED_CACHE_KEYS.STANDALONE_MODULES, buckets['standalone-modules'] ?? []);
          put(PUBLISHED_CACHE_KEYS.PATHS, buckets['paths'] ?? []);
          saveCatalogCopy();
          loadFailed('courses', false);
        } catch (err) {
          if (!current()) return;
          console.warn('[sync] could not hydrate published content:', err);
          loadFailed('courses', true);
        }
      })(),

      (async () => {
        // My progress (all roles).
        if (!sections.includes('progress')) return;
        let reachedServer = false;
        try {
          const ticket = nextScoreTicket();
          const { progress, xp, board, streakAwarded } = await api.get<{
            progress: ProgressSnapshot | null;
            xp?: number;
            board?: { xp: number; since: string | null };
            streakAwarded?: number[];
          }>('/progress');
          if (!current()) return;
          reachedServer = true;
          loadFailed('progress', false);
          const before = recordMark();
          /* The app can be in use while this is on its way. A stop finished in
             that time has been answered by the server already, and that answer
             is newer than this one. */
          const overtaken = isOvertaken(ticket);
          rememberLevelReached(xp);
          /* Taken in after the level is marked as seen, so the figure arriving is
             never mistaken for a level just reached. It was scored from exactly the
             progress returned, which becomes this browser's copy just below. */
          setServerXp(ticket, xp, board, progress);
          /* The server's days, and the rungs it has already paid. Both are taken as
             old news on arrival, for the reason rememberLevelReached exists: a
             streak earned on another device is not something to celebrate here. */
          if (!overtaken) cacheStudyDays(progress?.studyDays);
          rememberStreakAwards(streakAwarded);
          const local = collectBookmarks();
          const hadLocal = local.enrolledPaths.length > 0 || (local.enrolledModules?.length ?? 0) > 0;
          mergeProgress(progress, overtaken);
          recordPulled = true;
          if (recordMark() !== before) changed = true;
          // Push the merged bookmarks back so the server has any made here.
          if (hadLocal || progress || bookmarksDirty) queueProgressPush();
        } catch (err) {
          if (!current()) return;
          console.warn('[sync] could not hydrate progress:', err);
          /* The answer came, and keeping it here is what failed. That is no
             reason to tell anyone the connection is down. */
          if (reachedServer) recordPulled = true;
          else loadFailed('progress', true);
        }
      })(),

      (async () => {
        // My creator buckets (creators/admins only — 403 for students is expected).
        if (!sections.includes('studio')) return;
        try {
          const { buckets, revisions } = await api.get<MineResponse>('/content/mine');
          if (!current()) return;
          applyOwnBuckets(buckets ?? {}, revisions ?? {});
          await adoptOldDeviceCopies(owner, buckets ?? {});
          if (!current()) return;
          await offerBackups(owner, buckets ?? {});
          if (!current()) return;
          loadFailed('studio', false);
        } catch (err) {
          if (!current()) return;
          if (!(err instanceof ApiError && err.status === 403)) {
            console.warn('[sync] could not hydrate own content:', err);
            loadFailed('studio', true);
          } else loadFailed('studio', false);
        }
      })(),
    ]);

    if (!current()) return;
    window.dispatchEvent(new Event(PROGRESS_EVENT));
    window.dispatchEvent(new Event(HYDRATED_EVENT));
  })().finally(() => {
    if (!current()) return;
    hydrationInFlight = null;
    if (!status.failedLoads.includes('courses') && !status.failedLoads.includes('progress')) {
      try {
        localStorage.setItem(CACHE_FILLED_KEY, owner.id);
      } catch {
        /* storage unavailable: the next visit waits for its pull instead */
      }
    }
    if (!onlyFailed) {
      updateStatus({ loading: false, revision: changed ? status.revision + 1 : status.revision });
    }
    scheduleRetry();
  });
  return hydrationInFlight;
}

function readPendingBookmark(): boolean {
  try { return localStorage.getItem(PENDING_BOOKMARKS_KEY) === '1'; } catch { return false; }
}
