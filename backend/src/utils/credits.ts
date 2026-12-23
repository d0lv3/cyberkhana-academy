import type { Types } from 'mongoose';
import ContentBucket from '../models/ContentBucket';
import ContentItemVersion from '../models/ContentItemVersion';
import User from '../models/User';
import type { ContentBucketKey } from '../types';
import { isPlainObject, type AnyItem } from './contentStatus';

/* ── Who made a piece of content ──
 *
 * The first author is always the account that owns the bucket. The people it
 * was made with are kept on the item as `coAuthorIds`, a list of account ids in
 * the order they are shown, and nothing else about them is stored: names and
 * pictures are read from the accounts as content goes out, so a member who
 * renames themselves is renamed everywhere at once, and one who deletes their
 * account is no longer named.
 *
 * Being named is credit and nothing more. It gives no right to open or change
 * the item: that is what sharing is for (routes/collab.ts).
 */

export interface PublicAuthor {
  id: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
}

/** How many people can be named beside the owner. Mirrored in the studio's
 *  field (services/authors.ts). */
export const MAX_CO_AUTHORS = 9;

const ACCOUNT_ID = /^[a-f0-9]{24}$/;

/** What may be said in public about whoever made something. An account waiting
 *  to be deleted has no profile to link to, so it is left out. */
export async function publicAuthorsFor(ids: string[]): Promise<Map<string, PublicAuthor>> {
  if (ids.length === 0) return new Map();
  const people = await User.find({ _id: { $in: ids }, deletionScheduledFor: { $exists: false } })
    .select('displayName username avatarUrl')
    .lean();
  return new Map(
    people.map((u) => [
      String(u._id),
      {
        id: String(u._id),
        displayName: u.displayName,
        ...(u.username ? { username: u.username } : {}),
        ...(u.avatarUrl ? { avatarUrl: u.avatarUrl } : {}),
      },
    ])
  );
}

/** The co-authors named on one item: valid ids only, each once. */
export function coAuthorIdsOf(item: unknown): string[] {
  if (!isPlainObject(item) || !Array.isArray(item.coAuthorIds)) return [];
  return [...new Set(item.coAuthorIds.filter((id): id is string => typeof id === 'string' && ACCOUNT_ID.test(id)))];
}

/** The parts of a stored item that carry credits of their own: the item
 *  itself, or each module in a programming patch. */
function creditedParts(bucket: ContentBucketKey, item: unknown): AnyItem[] {
  if (!isPlainObject(item)) return [];
  if (bucket !== 'programming-patches') return [item];
  return (Array.isArray(item.newModules) ? item.newModules : []).filter(isPlainObject);
}

/** Every co-author named anywhere in a stored item. */
export function coAuthorIdsIn(bucket: ContentBucketKey, item: unknown): string[] {
  return [...new Set(creditedParts(bucket, item).flatMap(coAuthorIdsOf))];
}

/** What is wrong with the shape of an item's co-authors, or null. */
export function coAuthorProblem(bucket: ContentBucketKey, item: unknown): string | null {
  for (const part of creditedParts(bucket, item)) {
    const ids = part.coAuthorIds;
    if (ids === undefined) continue;
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !ACCOUNT_ID.test(id))) {
      return 'Co-authors must be a list of account ids';
    }
    if (ids.length > MAX_CO_AUTHORS) return `You can name at most ${MAX_CO_AUTHORS} people beside the owner`;
  }
  return null;
}

/** Who may be newly named: people who make content here. */
export const CREDITABLE = {
  role: { $in: ['creator', 'admin'] },
  isBanned: false,
  deletionScheduledFor: { $exists: false },
};

export async function creditableIds(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const people = await User.find({ _id: { $in: ids }, ...CREDITABLE }).select('_id').lean();
  return new Set(people.map((u) => String(u._id)));
}

/**
 * The item with its co-authors settled, ready to store: the owner is never
 * listed (they come first anyway), nobody is listed twice, and a name is only
 * new if that account may be named. Someone already on the item stays even
 * after they stop being a creator, since the work is still theirs. An id that
 * does not pass is dropped rather than refused, so an account that closed while
 * an editor was open never blocks a save.
 */
export function settleCoAuthors(
  bucket: ContentBucketKey,
  item: AnyItem,
  opts: { before: unknown; ownerId: string; creditable: Set<string> }
): AnyItem {
  const already = new Set(coAuthorIdsIn(bucket, opts.before));
  const settle = (part: AnyItem): AnyItem =>
    part.coAuthorIds === undefined
      ? part
      : {
          ...part,
          coAuthorIds: coAuthorIdsOf(part).filter(
            (id) => id !== opts.ownerId && (already.has(id) || opts.creditable.has(id))
          ),
        };
  if (bucket !== 'programming-patches') return settle(item);
  if (!Array.isArray(item.newModules)) return item;
  return { ...item, newModules: item.newModules.map((m) => (isPlainObject(m) ? settle(m) : m)) };
}

/** Take someone's name off everything they were named on, for an account that
 *  is being deleted. Each update is atomic, so it cannot undo a save landing at
 *  the same moment. */
export async function forgetCoAuthor(userId: Types.ObjectId): Promise<number> {
  const id = String(userId);
  const [flat, nested] = await Promise.all([
    ContentBucket.updateMany(
      { 'items.coAuthorIds': id },
      { $pull: { 'items.$[item].coAuthorIds': id }, $inc: { revision: 1 } } as never,
      { arrayFilters: [{ 'item.coAuthorIds': id }] }
    ),
    ContentBucket.updateMany(
      { 'items.newModules.coAuthorIds': id },
      { $pull: { 'items.$[patch].newModules.$[mod].coAuthorIds': id }, $inc: { revision: 1 } } as never,
      { arrayFilters: [{ 'patch.newModules.coAuthorIds': id }, { 'mod.coAuthorIds': id }] }
    ),
    ContentItemVersion.updateMany({ 'data.coAuthorIds': id }, { $pull: { 'data.coAuthorIds': id } } as never),
    ContentItemVersion.updateMany(
      { 'data.newModules.coAuthorIds': id },
      { $pull: { 'data.newModules.$[mod].coAuthorIds': id } } as never,
      { arrayFilters: [{ 'mod.coAuthorIds': id }] }
    ),
  ]);
  return flat.modifiedCount + nested.modifiedCount;
}
