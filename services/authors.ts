/* ─── The people named on a piece of content ───
 * An item stores only the account ids of its co-authors (`coAuthorIds`). Who
 * they are comes from the server: on published content as `_coAuthors`, and
 * for the studio by asking. Everyone found is kept for the visit, so an item
 * can be shown with its authors the moment they are chosen.
 */

import { api, ApiError } from './api';
import type { PublicAuthor } from './creatorTypes';

/** How many people can be named beside the owner. The server holds saves to it
 *  (backend/src/utils/credits.ts). */
export const MAX_CO_AUTHORS = 9;

const known = new Map<string, PublicAuthor>();
const remember = (people: PublicAuthor[]): PublicAuthor[] => {
  for (const person of people) known.set(person.id, person);
  return people;
};

export type AuthorProblem = 'invalid' | 'missing' | 'not-creator' | 'failed';

/** The creator with this username, or why they cannot be named. */
export async function findAuthor(username: string): Promise<PublicAuthor | AuthorProblem> {
  try {
    const { authors } = await api.get<{ authors: PublicAuthor[] }>(
      `/collab/authors?username=${encodeURIComponent(username)}`
    );
    return remember(authors)[0] ?? 'missing';
  } catch (err) {
    const code = err instanceof ApiError ? err.body.code : undefined;
    if (code === 'INVALID_USERNAME') return 'invalid';
    if (code === 'NOT_FOUND') return 'missing';
    if (code === 'NOT_A_CREATOR') return 'not-creator';
    return 'failed';
  }
}

/** Look up whoever among these is not known yet. An account that no longer
 *  exists is not in the answer. */
export async function loadAuthors(ids: string[]): Promise<void> {
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length === 0) return;
  const { authors } = await api.get<{ authors: PublicAuthor[] }>(`/collab/authors?ids=${unknown.join(',')}`);
  remember(authors);
}

/** These people in this order, leaving out anyone not known. `published` is
 *  the credit the server last sent out with the same item. */
export function authorsById(ids: string[] | undefined, published: PublicAuthor[] = []): PublicAuthor[] {
  return (ids ?? []).flatMap((id) => known.get(id) ?? published.find((p) => p.id === id) ?? []);
}
