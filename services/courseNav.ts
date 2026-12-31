import { ISLANDS, islandOf, type IslandKey } from '../data/fundamentalsIslands';
import { getFundamentalsByCategory, moduleLessonPath, modulePath, type FundamentalModule } from '../data/fundamentalsData';
import linuxCourse from '../data/linuxCourseData';
import { linuxTitlesAr } from '../data/linuxTitlesArabic';
import { getProgrammingLanguages } from '../data/programming';
import { courseSteps, stepPath } from '../data/programming/courseMap';
import type { Crumb } from '../components/ui/Breadcrumbs';
import { moduleText } from './contentLang';
import { getLastActivity, getOSModuleDone, getProgrammingDone, getTrackProgress } from './progressService';

/* ─── Moving through a course ───
 *
 * The rules every kind of lesson follows, whichever island it is on: which
 * lesson "Continue" opens, what comes after the last one, and the trail back
 * up to Fundamentals. They live here so that no page can answer differently.
 */

type Lang = 'en' | 'ar';
type Text = { en: string; ar: string };

const FUNDAMENTALS: Text = { en: 'Fundamentals', ar: 'الأساسيات' };
const MODULES: Text = { en: 'Modules', ar: 'الوحدات' };

/* ── Where Continue goes ── */

/** The first lesson not finished yet, in the course's own order. One skipped
 *  on the way comes back here, so nothing is ever left behind unseen. */
export function firstUnfinished<T extends { id: string }>(stops: T[], done: { has(id: string): boolean }): T | null {
  return stops.find((s) => !done.has(s.id)) ?? null;
}

export interface ModuleStop {
  id: string;
  title: Text;
}

/** A module's lessons and labs, in order, whatever chapters they sit in. */
export function moduleStops(mod: Pick<FundamentalModule, 'courseData'>): ModuleStop[] {
  const chapters = (mod.courseData?.modules ?? []) as { lectures?: { id: string; title: string; titleAr?: string }[] }[];
  // The built-in Linux course keeps its Arabic apart from the lessons.
  const apart = mod.courseData === linuxCourse ? linuxTitlesAr : {};
  return chapters.flatMap((c) =>
    (c.lectures ?? []).map((l) => ({ id: l.id, title: { en: l.title, ar: l.titleAr?.trim() || (apart[l.id] ?? '') } }))
  );
}

/** How far through a module the learner is, counted against the lessons it
 *  has now: one taken out since would otherwise push the count past the end. */
export function moduleProgress(mod: Pick<FundamentalModule, 'courseData' | 'slug'>) {
  const stops = moduleStops(mod);
  const done = new Set(getOSModuleDone(mod.slug));
  return { stops, done, count: stops.filter((s) => done.has(s.id)).length, total: stops.length };
}

/** One course on an island: what it is called, how far it has got, and the
 *  first lesson in it not finished. */
export interface CourseStanding {
  name: Text;
  /** The course's own page. */
  route: string;
  count: number;
  total: number;
  next: { title: Text; route: string } | null;
}

export function languageStandings(): CourseStanding[] {
  return getProgrammingLanguages()
    .filter((l) => l.available)
    .map((language) => {
      const steps = courseSteps(language).map((step) => ({ ...step, id: step.concept.id }));
      const done = getProgrammingDone(language.slug);
      const next = firstUnfinished(steps, done);
      return {
        name: { en: language.name, ar: language.name },
        route: `/fundamentals/programming/${language.slug}`,
        count: steps.filter((s) => done.has(s.id)).length,
        total: steps.length,
        next: next && { title: next.concept.title, route: stepPath(language.slug, next) },
      };
    });
}

export function moduleStandings(modules: FundamentalModule[]): CourseStanding[] {
  return modules.map((mod) => {
    const { stops, done, count, total } = moduleProgress(mod);
    const next = firstUnfinished(stops, done);
    return {
      name: mod.title,
      route: modulePath(mod),
      count,
      total,
      next: next && { title: next.title, route: moduleLessonPath(mod, next.id) },
    };
  });
}

/** Of several courses, the one to carry on with: the last one opened, failing
 *  that the one furthest along, and with none underway the first that has
 *  lessons left. Null when every one of them is finished. */
export function carryOn(courses: CourseStanding[]): CourseStanding | null {
  const open = courses.filter((c) => c.count < c.total);
  const underway = open.filter((c) => c.count > 0);
  const last = getLastActivity()?.route ?? '';
  return (
    open.find((c) => last.startsWith(`${c.route}/`)) ??
    [...underway].sort((a, b) => b.count / b.total - a.count / a.total)[0] ??
    open[0] ??
    null
  );
}

/* ── After the last lesson ── */

export interface WayOn {
  title: Text;
  route: string;
}

/** Another module on the same island with lessons left, or the next island
 *  that is not finished, going round once. Null when there is none. */
export function afterCourse(island: IslandKey, moduleSlug?: string): WayOn | null {
  if (moduleSlug) {
    const sibling = getFundamentalsByCategory(island).find((m) => {
      if (m.slug === moduleSlug) return false;
      const { count, total } = moduleProgress(m);
      return total > 0 && count < total;
    });
    if (sibling) return { title: sibling.title, route: modulePath(sibling) };
  }
  const progress = new Map(getTrackProgress().map((t) => [t.key, t]));
  const at = ISLANDS.findIndex((i) => i.key === island);
  const round = [...ISLANDS.slice(at + 1), ...ISLANDS.slice(0, at)];
  const next = round.find((i) => {
    const t = progress.get(i.trackKey);
    return !!t && t.total > 0 && t.done < t.total;
  });
  return next ? { title: next.title, route: next.route } : null;
}

/* ── The trail ── */

export const fundamentalsCrumb = (lang: Lang): Crumb => ({ label: FUNDAMENTALS[lang], to: '/fundamentals' });

/** Fundamentals, then the island. */
export function islandTrail(key: IslandKey, lang: Lang): Crumb[] {
  const island = islandOf(key)!;
  return [fundamentalsCrumb(lang), { label: island.title[lang], to: island.route }];
}

/** Down to a module's own page. One that is not on an island hangs off the
 *  Modules page, which is where the learner found it. */
export function moduleTrail(mod: FundamentalModule, lang: Lang, to?: string): Crumb[] {
  const island = islandOf(mod.category);
  const above = island ? islandTrail(island.key, lang) : [{ label: MODULES[lang], to: '/modules' }];
  return [...above, { label: moduleText(mod, mod.title, lang), to }];
}
