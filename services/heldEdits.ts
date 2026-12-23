/* ─── Changes to live content that are not live yet ───
 *
 * A draft saves itself. Something learners can already see does not: it changes
 * for them only when its author presses Update. Until then the changes would
 * exist nowhere but in an open page, so a closed tab or a dead battery took them.
 *
 * They are kept here instead, on this device and per account, and the editor
 * puts them back the next time the item is opened. Leaving an editor on purpose
 * asks first, and discarding them there removes them from here.
 *
 * A copy says which version of the item it was made from. If the item has been
 * published again since, from another device or by someone else, the copy no
 * longer fits it and is dropped rather than laid over newer work.
 */

import { cacheDelete, cacheEntries, cacheSet } from './localCache';
import { signedInAccountId } from './syncService';

export interface HeldEdit {
  /** `kind:id`, with the owner in front when it is someone else's item. */
  key: string;
  /** When the item it was made from was last saved. */
  base: string;
  /** The editor's fields, as the editor wrote them down. */
  fields: string;
  heldAt: string;
}

const HELD_EVENT = 'academy-held-edits';
const prefixFor = (account: string) => `held:${account}:`;

let account: string | null = null;
let loading: Promise<void> | null = null;
const held = new Map<string, HeldEdit>();
/** Handed to useSyncExternalStore, so it is a new list only when one changed. */
let snapshot: HeldEdit[] = [];

function changed(): void {
  snapshot = [...held.values()];
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(HELD_EVENT));
}

/** Read this account's copies off the device, once a session. */
export function loadHeldEdits(): Promise<void> {
  const current = signedInAccountId();
  if (current !== account) {
    account = current;
    loading = null;
    if (held.size) {
      held.clear();
      changed();
    }
  }
  if (!current) return Promise.resolve();
  if (!loading) {
    loading = cacheEntries<HeldEdit>(prefixFor(current)).then((entries) => {
      if (account !== current) return;
      for (const [, entry] of entries) if (entry?.key && !held.has(entry.key)) held.set(entry.key, entry);
      if (entries.length) changed();
    });
  }
  return loading;
}

export const heldEdits = (): HeldEdit[] => snapshot;

export function subscribeHeldEdits(listener: () => void): () => void {
  window.addEventListener(HELD_EVENT, listener);
  return () => window.removeEventListener(HELD_EVENT, listener);
}

/** The changes kept for this item, if they still fit the version it is at.
 *
 *  An editor can open from this device's own copy before the account's has
 *  arrived, and that copy can be the older one. The changes are ahead of it,
 *  not behind, so they are left alone until the page is drawn again. */
export async function heldEditFor(key: string, base: string): Promise<HeldEdit | null> {
  await loadHeldEdits();
  const entry = held.get(key);
  if (!entry) return null;
  if (entry.base === base) return entry;
  const ahead = Date.parse(entry.base) > Date.parse(base);
  if (!ahead) dropHeldEdit(key);
  return null;
}

export function holdEdit(key: string, base: string, fields: string): void {
  const current = signedInAccountId();
  if (!current) return;
  // Settles whose copies these are, and that the ones already here are read.
  if (current !== account) void loadHeldEdits();
  const entry: HeldEdit = { key, base, fields, heldAt: new Date().toISOString() };
  const known = held.has(key);
  held.set(key, entry);
  void cacheSet(prefixFor(current) + key, entry);
  // Which items have changes waiting is what others listen for, not each key press.
  if (!known) changed();
}

export function dropHeldEdit(key: string): void {
  if (!account || !held.delete(key)) return;
  void cacheDelete(prefixFor(account) + key);
  changed();
}
