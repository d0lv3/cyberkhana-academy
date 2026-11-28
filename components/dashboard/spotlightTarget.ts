/* ─── What a Spotlight points at, read from this browser's own content ───
 *
 * The server only stores which path or module it is. The title, the page to
 * open and how far this member has got all come from the content and progress
 * the app already holds, the same ones the rest of the dashboard reads. So the
 * card can never show a course a member could not open: if it is not in the
 * published content here, there is no card.
 */

import { getAllModules } from '../../data/modulesData';
import { getMergedFundamentalModules, modulePath, type FundamentalModule } from '../../data/fundamentalsData';
import { getPublishedCreatorPaths } from '../../services/creatorDataService';
import { getEnrolledPaths, getOSModuleDoneCount, getPathProgress } from '../../services/progressService';
import type { SpotlightKind, SpotlightRef } from '../../backend/src/shared/spotlight';

type Localized = { en: string; ar: string };

/** A title or description in whatever shape it was saved: `{ en, ar }`, a
 *  plain string, or missing altogether (older Studio items have no
 *  description). Always two strings, so nothing downstream has to check. */
function loc(v: unknown): Localized {
  if (typeof v === 'string') return { en: v, ar: '' };
  if (v && typeof v === 'object') {
    const o = v as { en?: unknown; ar?: unknown };
    return { en: typeof o.en === 'string' ? o.en : '', ar: typeof o.ar === 'string' ? o.ar : '' };
  }
  return { en: '', ar: '' };
}

export interface SpotlightTarget {
  kind: SpotlightKind;
  id: string;
  route: string;
  title: Localized;
  description: Localized;
  color: string;
  /** The member's plan does not include it; the button goes to the plans. */
  locked: boolean;
  progress: { done: number; total: number };
  state: 'fresh' | 'started' | 'finished';
}

/** Set by the plans work on content a member's plan does not cover. Read
 *  loosely, so this works whether or not that field exists. */
const isLocked = (item: unknown): boolean =>
  (item as { _access?: { allowed?: boolean } })._access?.allowed === false;

/** Lessons in a module's course, for an item saved without its count. */
function lectureCount(courseData: unknown): number {
  const chapters = (courseData as { modules?: unknown } | null)?.modules;
  if (!Array.isArray(chapters)) return 0;
  return chapters.reduce(
    (sum: number, c) => sum + (Array.isArray((c as { lectures?: unknown })?.lectures) ? (c as { lectures: unknown[] }).lectures.length : 0),
    0
  );
}

function findModule(id: string): FundamentalModule | undefined {
  return getAllModules().find((m) => m.id === id) ?? getMergedFundamentalModules().find((m) => m.id === id);
}

/** The card's content, or null when there is nothing a member could open.
 *  Never throws: a malformed item costs the card, not the dashboard. */
export function resolveSpotlightTarget(ref: SpotlightRef): SpotlightTarget | null {
  try {
    return resolve(ref);
  } catch {
    return null;
  }
}

/** A title with something in it: the id stands in when both are empty. */
function titled(v: unknown, id: string): Localized {
  const t = loc(v);
  return t.en || t.ar ? t : { en: id, ar: id };
}

function resolve(ref: SpotlightRef): SpotlightTarget | null {
  if (ref.kind === 'module') {
    const mod = findModule(ref.id);
    if (!mod) return null;
    const total = Number(mod.totalLessons) || lectureCount(mod.courseData);
    const raw = getOSModuleDoneCount(mod.slug);
    const done = total > 0 ? Math.min(raw, total) : raw;
    const locked = isLocked(mod);
    return {
      kind: 'module',
      id: mod.id,
      route: locked ? '/subscription' : modulePath(mod),
      title: titled(mod.title, mod.id),
      description: loc(mod.description),
      color: mod.iconColor || '#00a859',
      locked,
      progress: { done, total },
      state: total > 0 && done >= total ? 'finished' : done > 0 ? 'started' : 'fresh',
    };
  }
  const path = getPublishedCreatorPaths().find((p) => p.id === ref.id);
  if (!path) return null;
  const progress = getPathProgress(Array.isArray(path.steps) ? path.steps : []);
  const locked = isLocked(path);
  const enrolled = getEnrolledPaths().has(path.id);
  return {
    kind: 'path',
    id: path.id,
    route: locked ? '/subscription' : `/paths/${path.slug}`,
    title: titled(path.title, path.id),
    description: loc(path.description),
    color: path.color || '#00a859',
    locked,
    progress: { done: progress.completed, total: progress.total },
    state:
      progress.total > 0 && progress.completed >= progress.total
        ? 'finished'
        : enrolled || progress.completed > 0
          ? 'started'
          : 'fresh',
  };
}

/** Everything an admin can put in the spotlight: published paths, then
 *  modules, each once. */
export function spotlightChoices(): { kind: SpotlightKind; id: string; title: Localized }[] {
  const seen = new Set<string>();
  const out: { kind: SpotlightKind; id: string; title: Localized }[] = [];
  for (const p of getPublishedCreatorPaths()) {
    if (seen.has(`path:${p.id}`)) continue;
    seen.add(`path:${p.id}`);
    out.push({ kind: 'path', id: p.id, title: titled(p.title, p.id) });
  }
  for (const m of [...getAllModules(), ...getMergedFundamentalModules()]) {
    if (seen.has(`module:${m.id}`)) continue;
    seen.add(`module:${m.id}`);
    out.push({ kind: 'module', id: m.id, title: titled(m.title, m.id) });
  }
  return out;
}
