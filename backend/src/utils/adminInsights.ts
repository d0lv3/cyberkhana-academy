/* ─── The admin dashboard's Content and Members tabs ───
 *
 * Totals worked out from records the Academy already keeps. Nothing here
 * says who: a row is a path, a module, a rating average or a university,
 * never a member.
 */

import User from '../models/User';
import Progress from '../models/Progress';
import Certificate from '../models/Certificate';
import Feedback from '../models/Feedback';
import ContentBucket from '../models/ContentBucket';
import {
  MIN_RATINGS,
  type ContentHealth,
  type ContentModuleRow,
  type ContentPathRow,
  type MemberMakeup,
} from '../shared/adminOverview';
import { isPlainObject, isPublishedItem, type AnyItem } from './contentStatus';
import { getXpCatalog, type XpCatalog } from './xpCatalog';
import { cachedForAMinute } from './adminOverview';

const DAY_MS = 24 * 60 * 60 * 1000;
const LOWEST_SHOWN = 6;

type Title = { en: string; ar: string };

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const list = (v: unknown): AnyItem[] => (Array.isArray(v) ? v.filter(isPlainObject) : []);

/** A content title in either shape the Studio has saved: `{ en, ar }` or a
 *  plain string. Null when there is nothing to show. */
function titleOf(v: unknown): Title | null {
  if (typeof v === 'string') return v.trim() ? { en: v.trim(), ar: '' } : null;
  if (isPlainObject(v)) {
    const en = str(v.en).trim();
    const ar = str(v.ar).trim();
    return en || ar ? { en, ar } : null;
  }
  return null;
}

/**
 * Titles for what the Studio has published: modules and their lessons, and
 * programming modules and their lessons, by id. Built-in content that no
 * admin has edited has no title on the server; its rows get null and the page
 * names them from their key.
 */
async function publishedTitles() {
  const docs = await ContentBucket.find({
    bucket: { $in: ['os-modules', 'cybersecurity-modules', 'standalone-modules', 'programming-patches', 'paths'] },
  })
    .sort({ _id: 1 })
    .select('bucket ownerId items')
    .lean();

  const modules = new Map<string, Title | null>();
  const stops = new Map<string, Title | null>();
  const paths: { owner: string; item: AnyItem }[] = [];
  const keep = (map: Map<string, Title | null>, id: string, title: Title | null) => {
    if (id && !map.has(id)) map.set(id, title);
  };

  for (const doc of docs) {
    if (doc.bucket === 'paths') {
      for (const item of list(doc.items)) if (isPublishedItem(item)) paths.push({ owner: String(doc.ownerId), item });
    } else if (doc.bucket === 'programming-patches') {
      for (const patch of list(doc.items)) {
        for (const mod of list(patch.newModules)) keep(modules, str(mod.id), titleOf(mod.title));
        if (isPlainObject(patch.newConcepts)) {
          for (const concepts of Object.values(patch.newConcepts)) {
            for (const c of list(concepts)) keep(stops, str(c.id), titleOf(c.title));
          }
        }
      }
    } else {
      for (const mod of list(doc.items)) {
        if (!isPublishedItem(mod)) continue;
        keep(modules, str(mod.id), titleOf(mod.title));
        const course = isPlainObject(mod.courseData) ? mod.courseData : {};
        for (const chapter of list(course.modules)) {
          for (const lecture of list(chapter.lectures)) keep(stops, str(lecture.id), titleOf(lecture.title));
        }
      }
    }
  }
  return { modules, stops, paths };
}

/** One module's tally while the progress records stream past. */
interface ModuleTally {
  group: XpCatalog['groups'][number];
  order: string[];
  inGroup: Set<string>;
  started: number;
  finished: number;
  waiting: number[];
}

async function computeContentHealth(now: Date): Promise<ContentHealth> {
  const since30 = new Date(now.getTime() - 30 * DAY_MS);
  const [catalog, titles, certificates, ratingAll, rating30, lowest] = await Promise.all([
    getXpCatalog(),
    publishedTitles(),
    Certificate.aggregate<{ _id: { owner: unknown; path: string }; n: number }>([
      { $match: { revokedAt: null } },
      { $group: { _id: { owner: '$ownerId', path: '$pathId' }, n: { $sum: 1 } } },
    ]),
    Feedback.aggregate<{ avg: number; n: number }>([{ $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]),
    Feedback.aggregate<{ avg: number; n: number }>([
      { $match: { createdAt: { $gte: since30 } } },
      { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } },
    ]),
    Feedback.aggregate<{ _id: { id: string; track: string }; avg: number; n: number; title: string }>([
      // Oldest first, so $last below is the most recent title it was rated under.
      { $sort: { createdAt: 1 } },
      { $group: { _id: { id: '$contextId', track: '$track' }, avg: { $avg: '$rating' }, n: { $sum: 1 }, title: { $last: '$contextTitle' } } },
      { $match: { n: { $gte: MIN_RATINGS } } },
      { $sort: { avg: 1, n: -1 } },
      { $limit: LOWEST_SHOWN },
    ]),
  ]);

  const tallies: ModuleTally[] = catalog.groups
    .filter((g) => g.finishBonus && g.stops.length > 0 && g.source.kind !== 'networking')
    .map((group) => {
      const order = group.stops.map((s) => s.id);
      return { group, order, inGroup: new Set(order), started: 0, finished: 0, waiting: new Array<number>(order.length).fill(0) };
    });
  const enrolled = new Map<string, number>();
  const finishedPaths = new Map<string, number>();

  /* One pass over every member's progress, streamed, so memory stays the same
     however many members there are. For paths: who enrolled and who finished.
     For modules: who started, who finished, and where the rest are waiting,
     which is the first lesson, in order, that they have not done. */
  const stream = Progress.find(
    {},
    { _id: 0, enrolledPaths: 1, completedPaths: 1, osModules: 1, programming: 1, finishedModules: 1 }
  )
    .lean()
    .cursor({ batchSize: 500 });
  for await (const p of stream) {
    for (const id of new Set(Array.isArray(p.enrolledPaths) ? p.enrolledPaths : [])) {
      enrolled.set(String(id), (enrolled.get(String(id)) ?? 0) + 1);
    }
    for (const c of Array.isArray(p.completedPaths) ? p.completedPaths : []) {
      const key = `${c.owner}\u0000${c.path}`;
      finishedPaths.set(key, (finishedPaths.get(key) ?? 0) + 1);
    }
    for (const t of tallies) {
      const { source } = t.group;
      const raw =
        source.kind === 'module'
          ? isPlainObject(p.osModules) ? p.osModules[source.slug] : undefined
          : source.kind === 'programming' && isPlainObject(p.programming) ? p.programming[source.language] : undefined;
      if (!Array.isArray(raw) || raw.length === 0) continue;
      const done = new Set(raw.map(String).filter((id) => t.inGroup.has(id)));
      if (done.size === 0) continue;
      t.started += 1;
      const recorded = Array.isArray(p.finishedModules) && p.finishedModules.includes(t.group.key);
      if (recorded || done.size === t.order.length) {
        t.finished += 1;
        continue;
      }
      const next = t.order.findIndex((id) => !done.has(id));
      if (next >= 0) t.waiting[next] += 1;
    }
  }

  /* Paths, with the certificates still standing. */
  const certified = new Map(certificates.map((c) => [`${String(c._id.owner)}\u0000${c._id.path}`, c.n]));
  const seenPaths = new Set<string>();
  const paths: ContentPathRow[] = [];
  for (const { owner, item } of titles.paths) {
    const id = str(item.id);
    if (!id || seenPaths.has(id)) continue;
    seenPaths.add(id);
    paths.push({
      id,
      title: titleOf(item.title) ?? { en: id, ar: '' },
      enrolled: enrolled.get(id) ?? 0,
      finished: finishedPaths.get(`${owner}\u0000${id}`) ?? 0,
      certificates: certified.get(`${owner}\u0000${id}`) ?? 0,
    });
  }
  paths.sort((a, b) => b.enrolled - a.enrolled || b.finished - a.finished);

  const modules: ContentModuleRow[] = tallies.map((t) => {
    const { source } = t.group;
    const most = Math.max(0, ...t.waiting);
    const index = most > 0 ? t.waiting.indexOf(most) : -1;
    return {
      key: t.group.key,
      kind: source.kind === 'programming' ? 'programming' : 'module',
      ...(source.kind === 'programming' ? { language: source.language } : {}),
      title: (t.group.contentId ? titles.modules.get(t.group.contentId) : null) ?? null,
      stops: t.order.length,
      started: t.started,
      finished: t.finished,
      stall:
        index >= 0
          ? { index, id: t.order[index], title: titles.stops.get(t.order[index]) ?? null, learners: most }
          : null,
    };
  });
  modules.sort((a, b) => b.started - a.started || b.finished - a.finished);

  const round = (n: number | undefined) => (typeof n === 'number' ? Math.round(n * 100) / 100 : null);
  return {
    generatedAt: now.toISOString(),
    paths,
    modules,
    ratings: {
      average: round(ratingAll[0]?.avg),
      count: ratingAll[0]?.n ?? 0,
      average30: round(rating30[0]?.avg),
      count30: rating30[0]?.n ?? 0,
      lowest: lowest.map((r) => ({
        contextId: str(r._id.id),
        title: str(r.title),
        track: str(r._id.track),
        average: round(r.avg) ?? 0,
        count: r.n,
      })),
    },
  };
}

async function computeMemberMakeup(now: Date): Promise<MemberMakeup> {
  const [total, roles, languages, universities, universityUnset] = await Promise.all([
    User.countDocuments({}),
    User.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
    User.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$preferredLang', n: { $sum: 1 } } }]),
    User.aggregate<{ _id: string; n: number }>([
      { $match: { university: { $type: 'string', $ne: '' } } },
      { $group: { _id: '$university', n: { $sum: 1 } } },
      { $sort: { n: -1, _id: 1 } },
    ]),
    User.countDocuments({ $or: [{ university: { $exists: false } }, { university: null }, { university: '' }] }),
  ]);
  const count = (rows: { _id: string; n: number }[], key: string) => rows.find((r) => r._id === key)?.n ?? 0;
  return {
    generatedAt: now.toISOString(),
    total,
    roles: { user: count(roles, 'user'), creator: count(roles, 'creator'), admin: count(roles, 'admin') },
    // An account saved before the setting existed reads as English, its default.
    languages: { en: total - count(languages, 'ar'), ar: count(languages, 'ar') },
    universities: universities.map((u) => ({ name: u._id, count: u.n })),
    universityUnset,
  };
}

/** The Content tab, at most a minute old. */
export function getContentHealth(): Promise<ContentHealth> {
  return cachedForAMinute('content', () => computeContentHealth(new Date()));
}

/** The Members tab, at most a minute old. */
export function getMemberMakeup(): Promise<MemberMakeup> {
  return cachedForAMinute('members', () => computeMemberMakeup(new Date()));
}
