/* ─── Creator Data Service ───
 * Manages all creator-authored content, held in memory for the visit
 * (services/contentStore.ts) and saved to the server an item at a time
 * (services/syncService.ts).
 * Merges with static data so consumer pages see everything seamlessly.
 */

import type { NetworkingLesson } from '../components/network-sim/types';
import type { ProgrammingConcept, ProgrammingModule, ProgrammingLanguage } from '../data/programming/types';
import type { FundamentalModule } from '../data/fundamentalsData';
import {
  STORAGE_KEYS,
  PUBLISHED_CACHE_KEYS,
  type CreatorNetworkingLesson,
  type CreatorProgrammingConcept,
  type CreatorProgrammingLanguage,
  type CreatorFundamentalModule,
  type CreatorPath,
  type NetworkingUnit,
  type ProgrammingPatch,
  type ContentStatus,
  type StudioContentItem,
  type CreatorMeta,
  type PublicAuthor,
  statusOf,
  authorOf,
} from './creatorTypes';
import { queueContentChanges } from './syncService';
import { readContent, writeContent } from './contentStore';
import { emitContentChange } from './contentEvents';
import { delegatedBase, rememberRevisions, rememberSaved, type OwnedRevision } from './delegatedRevisions';
import { api } from './api';
import { authorsById } from './authors';

const readStorage = readContent;

/** A copy without `_author` and `_coAuthors`. Credit is the server's to assign
 *  as content goes out, so it is never written back: a stored copy would only
 *  go stale. */
function withoutCredit<T>(item: T): T {
  if (!item || typeof item !== 'object' || !('_author' in item || '_coAuthors' in item)) return item;
  const copy = { ...(item as Record<string, unknown>) };
  delete copy._author;
  delete copy._coAuthors;
  return copy as T;
}

function writeStorage<T>(key: string, data: T[]): void {
  const before = readContent<unknown>(key);
  const clean = data.map(withoutCredit);
  writeContent(key, JSON.stringify(clean));
  // Write-through to the server, item by item (debounced; no-op when signed out).
  queueContentChanges(key, before, clean as unknown[]);
  emitContentChange();
}

/* ── Credit for my own items ──
 * The server credits everyone's published items as it sends them, but my own
 * items are read from my own buckets, which it never annotates. They are mine
 * by definition, so they carry the signed-in account's credit instead. Set by
 * AuthContext whenever the session user changes, cleared on sign-out. */
let ownAuthor: PublicAuthor | null = null;

export function setOwnAuthor(author: PublicAuthor | null): void {
  ownAuthor = author;
}

/** What one of my own items is credited with: me, then whoever I named on it.
 *  `published` is the same item as the server last sent it out. */
function ownCredit(item: object, published: unknown) {
  const others = authorsById((item as Partial<CreatorMeta>).coAuthorIds, (published as { _coAuthors?: PublicAuthor[] } | undefined)?._coAuthors);
  return { ...(ownAuthor ? { _author: ownAuthor } : {}), ...(others.length ? { _coAuthors: others } : {}) };
}

/* ── Published cache: everyone's published content, hydrated from the
 * server. Own items always win on id collisions (e.g. freshly edited). ── */

function readPublishedCache<T extends { id?: string }>(key: string): T[] {
  return readStorage<T>(key);
}

function mergeWithPublishedCache<T extends { id: string }>(own: T[], cacheKey: string): T[] {
  const ownIds = new Set(own.map((item) => item.id));
  const published = readPublishedCache<T>(cacheKey);
  const remote = published.filter((item) => !ownIds.has(item.id));
  const live = new Map(published.map((item) => [item.id, item]));
  const mine = own.map((item) => ({ ...item, ...ownCredit(item, live.get(item.id)) }));
  return [...mine, ...remote];
}

/** Keep the legacy `isPublished` flag in sync with the lifecycle `status`. */
function syncPublished<T extends { status?: ContentStatus; isPublished?: boolean }>(item: T): T {
  if (item.status) {
    return { ...item, isPublished: item.status === 'published' };
  }
  return item;
}

/* ═══════════════════════════════════════════════
 * NETWORKING
 * ═══════════════════════════════════════════════ */

export function getCreatorNetworkingLessons(): CreatorNetworkingLesson[] {
  return readStorage<CreatorNetworkingLesson>(STORAGE_KEYS.NETWORKING_LESSONS);
}

export function getPublishedCreatorNetworkingLessons(): CreatorNetworkingLesson[] {
  return mergeWithPublishedCache(
    getCreatorNetworkingLessons().filter((l) => statusOf(l) === 'published'),
    PUBLISHED_CACHE_KEYS.NETWORKING_LESSONS
  );
}

export function saveNetworkingLesson(lesson: CreatorNetworkingLesson): void {
  const lessons = getCreatorNetworkingLessons();
  const idx = lessons.findIndex((l) => l.id === lesson.id);
  const next = syncPublished({ ...lesson, updatedAt: new Date().toISOString() });
  if (idx >= 0) {
    lessons[idx] = next;
  } else {
    lessons.push(next);
  }
  writeStorage(STORAGE_KEYS.NETWORKING_LESSONS, lessons);
}

export function deleteNetworkingLesson(id: string): void {
  const lessons = getCreatorNetworkingLessons().filter((l) => l.id !== id);
  writeStorage(STORAGE_KEYS.NETWORKING_LESSONS, lessons);
}

export function getNetworkingLessonById(id: string): CreatorNetworkingLesson | undefined {
  return getCreatorNetworkingLessons().find((l) => l.id === id);
}

/**
 * Merge static networking lessons with creator-authored ones.
 * Creator lessons are appended after static ones, sorted by order.
 * If a creator lesson has the same id as a static one, the creator version wins.
 * Where several share an id, the first wins and the rest are dropped, as the
 * server's XP catalog resolves them (backend/src/utils/xpCatalog.ts).
 */
export function mergeNetworkingLessons(staticLessons: NetworkingLesson[]): NetworkingLesson[] {
  const firstById = new Map<string, CreatorNetworkingLesson>();
  for (const lesson of getPublishedCreatorNetworkingLessons()) {
    if (!firstById.has(lesson.id)) firstById.set(lesson.id, lesson);
  }
  const creatorLessons = [...firstById.values()];
  const staticIds = new Set(staticLessons.map((l) => l.id));

  // Creator lessons that don't collide with static ones
  const additional = creatorLessons.filter((l) => !staticIds.has(l.id));

  // Creator lessons that override static ones
  const overrides = new Map(creatorLessons.filter((l) => staticIds.has(l.id)).map((l) => [l.id, l]));

  const merged = staticLessons.map((l) => overrides.get(l.id) ?? l);
  return [...merged, ...additional].sort((a, b) => a.order - b.order);
}

/* ── Networking units ── */

export function getCreatorNetworkingUnits(): NetworkingUnit[] {
  return readStorage<NetworkingUnit>(STORAGE_KEYS.NETWORKING_UNITS);
}

/** Every published unit (mine and everyone else's), in page order. */
export function getPublishedNetworkingUnits(): NetworkingUnit[] {
  return mergeWithPublishedCache(
    getCreatorNetworkingUnits().filter((u) => statusOf(u) === 'published'),
    PUBLISHED_CACHE_KEYS.NETWORKING_UNITS
  )
    .filter((u) => Array.isArray(u.lessonIds))
    .sort(
      (a, b) =>
        (Number(a.order) || 0) - (Number(b.order) || 0) ||
        (a.title?.en ?? '').localeCompare(b.title?.en ?? '')
    );
}

export function getNetworkingUnitById(id: string): NetworkingUnit | undefined {
  return getCreatorNetworkingUnits().find((u) => u.id === id);
}

export function saveNetworkingUnit(unit: NetworkingUnit): void {
  const units = getCreatorNetworkingUnits();
  const idx = units.findIndex((u) => u.id === unit.id);
  const next = syncPublished({ ...unit, updatedAt: new Date().toISOString() });
  if (idx >= 0) {
    units[idx] = next;
  } else {
    units.push(next);
  }
  writeStorage(STORAGE_KEYS.NETWORKING_UNITS, units);
}

export function deleteNetworkingUnit(id: string): void {
  writeStorage(
    STORAGE_KEYS.NETWORKING_UNITS,
    getCreatorNetworkingUnits().filter((u) => u.id !== id)
  );
}

/* ═══════════════════════════════════════════════
 * PROGRAMMING
 * ═══════════════════════════════════════════════ */

export function getCreatorProgrammingPatches(): ProgrammingPatch[] {
  return readStorage<ProgrammingPatch>(STORAGE_KEYS.PROGRAMMING_PATCHES);
}

function saveAllProgrammingPatches(patches: ProgrammingPatch[]): void {
  writeStorage(STORAGE_KEYS.PROGRAMMING_PATCHES, patches);
}

function ensurePatch(patches: ProgrammingPatch[], langSlug: string): ProgrammingPatch {
  let patch = patches.find((p) => p.languageSlug === langSlug);
  if (!patch) {
    patch = { languageSlug: langSlug, newModules: [], newConcepts: {} };
    patches.push(patch);
  }
  return patch;
}

/** Save a new or updated concept to a language+module */
export function saveProgrammingConcept(
  langSlug: string,
  moduleSlug: string,
  concept: CreatorProgrammingConcept
): void {
  const patches = getCreatorProgrammingPatches();
  const patch = ensurePatch(patches, langSlug);

  if (!patch.newConcepts[moduleSlug]) {
    patch.newConcepts[moduleSlug] = [];
  }
  const list = patch.newConcepts[moduleSlug];
  const idx = list.findIndex((c) => c.id === concept.id);
  const next = syncPublished({ ...concept, updatedAt: new Date().toISOString() });
  if (idx >= 0) {
    list[idx] = next;
  } else {
    list.push(next);
  }
  saveAllProgrammingPatches(patches);
}

/** Delete a creator concept */
export function deleteProgrammingConcept(langSlug: string, moduleSlug: string, conceptId: string): void {
  const patches = getCreatorProgrammingPatches();
  const patch = patches.find((p) => p.languageSlug === langSlug);
  if (!patch) return;
  if (patch.newConcepts[moduleSlug]) {
    patch.newConcepts[moduleSlug] = patch.newConcepts[moduleSlug].filter((c) => c.id !== conceptId);
  }
  saveAllProgrammingPatches(patches);
}

/** Set (or clear) the cover art for a language card. Cosmetic — not publish-gated. */
export function saveProgrammingLanguageCoverSvg(langSlug: string, svg: string): void {
  const patches = getCreatorProgrammingPatches();
  const patch = ensurePatch(patches, langSlug);
  patch.languageCoverSvg = svg.trim() || undefined;
  saveAllProgrammingPatches(patches);
}

/* ── Creator-defined languages ──
 * A patch whose `newLanguage` is set defines a whole new catalog language.
 * Gated by the 'programming-languages' permission (client UI + server). */

/** All languages this creator has defined (any status). */
export function getCreatorLanguages(): CreatorProgrammingLanguage[] {
  return getCreatorProgrammingPatches()
    .map((p) => p.newLanguage)
    .filter((l): l is CreatorProgrammingLanguage => !!l);
}

export function getCreatorLanguageBySlug(slug: string): CreatorProgrammingLanguage | undefined {
  return getCreatorLanguages().find((l) => l.slug === slug);
}

/** Create/update a creator language definition on its patch. */
export function saveProgrammingLanguage(langDef: CreatorProgrammingLanguage): void {
  const patches = getCreatorProgrammingPatches();
  const patch = ensurePatch(patches, langDef.slug);
  patch.newLanguage = syncPublished({ ...langDef, updatedAt: new Date().toISOString() });
  saveAllProgrammingPatches(patches);
}

/** Delete a creator language — removes its whole patch (modules/concepts too). */
export function deleteProgrammingLanguage(slug: string): void {
  const patches = getCreatorProgrammingPatches().filter((p) => p.languageSlug !== slug);
  saveAllProgrammingPatches(patches);
}

/**
 * Hide (or restore) a BUILT-IN language from the public catalog. Admin-only —
 * the server independently rejects this for anyone else. Unlike a creator's
 * own language, a built-in can't be deleted (its lessons ship in the bundle),
 * so this is what "delete" means for one: gone from every student's catalog,
 * brought back the same way, its content untouched either way.
 */
export function setBuiltinLanguageHidden(langSlug: string, hidden: boolean): void {
  const patches = getCreatorProgrammingPatches();
  const patch = ensurePatch(patches, langSlug);
  patch.languageHidden = hidden;
  saveAllProgrammingPatches(patches);
}

/** Is this built-in language hidden right now — by me or by another admin?
 *  Reads the same merged view the public catalog does, not just my own
 *  patches, so the studio never shows a language as visible when someone
 *  else has already hidden it. */
export function isBuiltinLanguageHidden(langSlug: string): boolean {
  return !!getAllVisiblePatches().find((p) => p.languageSlug === langSlug)?.languageHidden;
}

/** Build a bare catalog entry from a language definition (modules merge in later). */
function languageToCatalogEntry(def: CreatorProgrammingLanguage, coverSvg?: string): ProgrammingLanguage {
  return {
    id: def.slug,
    slug: def.slug,
    name: def.name,
    color: def.color || '#9fef00',
    available: true,
    description: def.description ?? { en: '', ar: '' },
    coverSvg,
    modules: [],
  };
}

/**
 * Creator languages visible in the CATALOG: my own published + everyone
 * else's published (from the hydrated cache). Own definition wins on slug
 * collisions; static built-ins always win over creator ones.
 */
export function getVisibleCreatorLanguages(staticSlugs: Set<string>): ProgrammingLanguage[] {
  const bySlug = new Map<string, ProgrammingLanguage>();

  for (const patch of getCreatorProgrammingPatches()) {
    const def = patch.newLanguage;
    if (!def || statusOf(def) !== 'published' || staticSlugs.has(def.slug)) continue;
    bySlug.set(def.slug, languageToCatalogEntry(def, patch.languageCoverSvg));
  }

  const remote = readPublishedCache<ProgrammingPatch & { id?: string }>(
    PUBLISHED_CACHE_KEYS.PROGRAMMING_PATCHES
  );
  for (const patch of remote) {
    const def = (patch as ProgrammingPatch).newLanguage;
    if (!def || staticSlugs.has(def.slug) || bySlug.has(def.slug)) continue;
    bySlug.set(def.slug, languageToCatalogEntry(def, patch.languageCoverSvg));
  }

  return [...bySlug.values()];
}

/** Save a new module to a language */
export function saveProgrammingModule(
  langSlug: string,
  mod: ProgrammingModule & Partial<CreatorMeta>
): void {
  const patches = getCreatorProgrammingPatches();
  const patch = ensurePatch(patches, langSlug);
  const idx = patch.newModules.findIndex((m) => m.id === mod.id);
  if (idx >= 0) {
    patch.newModules[idx] = mod;
  } else {
    patch.newModules.push(mod);
  }
  saveAllProgrammingPatches(patches);
}

/** Delete a creator module */
export function deleteProgrammingModule(langSlug: string, moduleId: string): void {
  const patches = getCreatorProgrammingPatches();
  const patch = patches.find((p) => p.languageSlug === langSlug);
  if (!patch) return;
  patch.newModules = patch.newModules.filter((m) => m.id !== moduleId);
  // Also remove any concepts associated with this module
  const mod = patch.newModules.find((m) => m.id === moduleId);
  if (mod) {
    delete patch.newConcepts[mod.slug];
  }
  saveAllProgrammingPatches(patches);
}

/**
 * Own patches combined with the published cache (other creators' published
 * programming content). Own items win on id collisions.
 */
function getAllVisiblePatches(): ProgrammingPatch[] {
  const own = getCreatorProgrammingPatches();
  const remote = readPublishedCache<ProgrammingPatch & { id?: string }>(
    PUBLISHED_CACHE_KEYS.PROGRAMMING_PATCHES
  );
  if (remote.length === 0) return own;

  const byLang = new Map<string, ProgrammingPatch>();
  for (const patch of own) {
    byLang.set(patch.languageSlug, {
      languageSlug: patch.languageSlug,
      newModules: [...patch.newModules],
      newConcepts: Object.fromEntries(
        Object.entries(patch.newConcepts).map(([slug, list]) => [slug, [...list]])
      ),
      languageCoverSvg: patch.languageCoverSvg,
      newLanguage: patch.newLanguage,
      languageHidden: patch.languageHidden,
    });
  }
  for (const patch of remote) {
    if (!patch || typeof patch.languageSlug !== 'string') continue;
    const target = byLang.get(patch.languageSlug);
    if (!target) {
      byLang.set(patch.languageSlug, {
        languageSlug: patch.languageSlug,
        newModules: [...(patch.newModules ?? [])],
        newConcepts: Object.fromEntries(
          Object.entries(patch.newConcepts ?? {}).map(([slug, list]) => [slug, [...list]])
        ),
        languageCoverSvg: patch.languageCoverSvg,
        newLanguage: patch.newLanguage,
        languageHidden: patch.languageHidden,
      });
      continue;
    }
    // Own cover art wins; fall back to a published one if the creator set none.
    if (!target.languageCoverSvg && patch.languageCoverSvg) {
      target.languageCoverSvg = patch.languageCoverSvg;
    }
    // A built-in's metadata override and hidden flag are admin-set and global
    // by nature (see ProgrammingPatch.languageHidden) — own wins, same as cover.
    if (!target.newLanguage && patch.newLanguage) target.newLanguage = patch.newLanguage;
    if (target.languageHidden === undefined && patch.languageHidden !== undefined) {
      target.languageHidden = patch.languageHidden;
    }
    const ownModuleIds = new Set(target.newModules.map((m) => m.id));
    const live = new Map((patch.newModules ?? []).map((m) => [m.id, m]));
    target.newModules = target.newModules.map((m) => ({ ...m, ...ownCredit(m, live.get(m.id)) }));
    target.newModules.push(...(patch.newModules ?? []).filter((m) => !ownModuleIds.has(m.id)));
    for (const [slug, concepts] of Object.entries(patch.newConcepts ?? {})) {
      const ownList = target.newConcepts[slug] ?? [];
      const ownIds = new Set(ownList.map((c) => c.id));
      target.newConcepts[slug] = [...ownList, ...concepts.filter((c) => !ownIds.has(c.id))];
    }
  }
  return [...byLang.values()];
}

/**
 * Merge static programming languages with creator patches.
 *
 * Two things happen here, and the id decides which:
 *  - a patch entry with a NEW id is an addition (a creator's own module/lesson);
 *  - a patch entry REUSING a built-in's id is an override — this is how an admin
 *    edits built-in content (copy-on-write). A module override replaces the
 *    built-in's metadata only; its concepts still come from the static course, so
 *    editing a module title never freezes or duplicates its lesson list.
 *
 * A patch's `newLanguage` reusing the built-in's own SLUG is the same idea one
 * level up: an admin's override of the language's own name, color and
 * description. It applies as soon as it is saved, with no draft stage of its
 * own — `languageHidden` is what an admin has instead, to pull a built-in out
 * of the catalog without touching its content or its lessons' URLs.
 *
 * Modules and lessons stay gated on `status === 'published'`, same as ever.
 * Pass `includeHidden` for the admin studio, which has to see a hidden
 * built-in to bring it back; the public catalog (`getProgrammingLanguages`)
 * never does.
 */
export function mergeProgrammingLanguages(
  staticLanguages: ProgrammingLanguage[],
  opts: { includeHidden?: boolean } = {}
): ProgrammingLanguage[] {
  const patches = getAllVisiblePatches();

  const merged = staticLanguages.map((lang) => {
    const patch = patches.find((p) => p.languageSlug === lang.slug);
    if (!patch) return { lang, hidden: false };

    // Creator-overridden cover art (cosmetic, applies regardless of publish state).
    const coverSvg = patch.languageCoverSvg ?? lang.coverSvg;

    // An admin's override of THIS built-in's own name/color/description —
    // never a different language, and never in place of its modules.
    const langOverride =
      patch.newLanguage && patch.newLanguage.slug === lang.slug ? patch.newLanguage : undefined;

    /** Apply this module's published patch concepts: overrides first, then additions. */
    const withPatchConcepts = (mod: ProgrammingModule): ProgrammingModule => {
      const patchConcepts = (patch.newConcepts[mod.slug] ?? []).filter(
        (c) => statusOf(c) === 'published'
      );
      if (patchConcepts.length === 0) return mod;

      const overrideById = new Map(patchConcepts.map((c) => [c.id, c]));
      const existingIds = new Set(mod.concepts.map((c) => c.id));

      return {
        ...mod,
        concepts: [
          ...mod.concepts.map((c) => overrideById.get(c.id) ?? c),
          ...patchConcepts.filter((c) => !existingIds.has(c.id)),
        ].sort((a, b) => a.order - b.order),
      };
    };

    const publishedPatchModules = patch.newModules.filter((m) => statusOf(m) === 'published');
    const overrideById = new Map(publishedPatchModules.map((m) => [m.id, m]));

    // Built-in modules, with an admin's metadata override applied. The slug and
    // concept list stay the built-in's: concepts are keyed by module slug, and a
    // renamed slug would orphan them along with every existing lesson URL.
    const mergedModules = lang.modules.map((mod) => {
      const override = overrideById.get(mod.id);
      const base = override ? { ...override, slug: mod.slug, concepts: mod.concepts } : mod;
      return withPatchConcepts(base);
    });

    const existingModuleIds = new Set(lang.modules.map((m) => m.id));
    const additionalModules = publishedPatchModules
      .filter((m) => !existingModuleIds.has(m.id))
      .map(withPatchConcepts);

    const withOverride: ProgrammingLanguage = {
      ...lang,
      ...(langOverride && {
        name: langOverride.name,
        color: langOverride.color || lang.color,
        description: langOverride.description,
      }),
      coverSvg,
      modules: [...mergedModules, ...additionalModules].sort((a, b) => a.order - b.order),
    };
    return { lang: withOverride, hidden: !!patch.languageHidden };
  });

  return merged.filter((m) => opts.includeHidden || !m.hidden).map((m) => m.lang);
}

/* ═══════════════════════════════════════════════
 * OS / FUNDAMENTAL MODULES
 * ═══════════════════════════════════════════════ */

export function getCreatorOSModules(): CreatorFundamentalModule[] {
  return readStorage<CreatorFundamentalModule>(STORAGE_KEYS.OS_MODULES);
}

export function getPublishedCreatorOSModules(): CreatorFundamentalModule[] {
  return mergeWithPublishedCache(
    getCreatorOSModules().filter((m) => statusOf(m) === 'published'),
    PUBLISHED_CACHE_KEYS.OS_MODULES
  );
}

export function saveOSModule(mod: CreatorFundamentalModule): void {
  const modules = getCreatorOSModules();
  const idx = modules.findIndex((m) => m.id === mod.id);
  const next = syncPublished({ ...mod, updatedAt: new Date().toISOString() });
  if (idx >= 0) {
    modules[idx] = next;
  } else {
    modules.push(next);
  }
  writeStorage(STORAGE_KEYS.OS_MODULES, modules);
}

export function deleteOSModule(id: string): void {
  const modules = getCreatorOSModules().filter((m) => m.id !== id);
  writeStorage(STORAGE_KEYS.OS_MODULES, modules);
}

export function getOSModuleById(id: string): CreatorFundamentalModule | undefined {
  return getCreatorOSModules().find((m) => m.id === id);
}

/**
 * Merge static fundamental modules with published creator modules:
 * creator OS modules + standalone modules. Standalone modules are placed by
 * their `category`, so the category filter applied downstream surfaces a
 * "networking" module under Fundamentals → Networking, etc.
 */
export function mergeFundamentalModules(staticModules: FundamentalModule[]): FundamentalModule[] {
  const published = [...getPublishedCreatorOSModules(), ...getPublishedStandaloneModules()];

  // A published creator module sharing a built-in's id OVERRIDES the static one
  // (an admin edited the built-in course; the DB copy is now the source).
  const overrideById = new Map(published.map((m) => [m.id, m]));
  const merged = staticModules.map((m) => overrideById.get(m.id) ?? m);

  const staticIds = new Set(staticModules.map((m) => m.id));
  const seen = new Set<string>();
  const additional: FundamentalModule[] = [];
  for (const mod of published) {
    if (staticIds.has(mod.id) || seen.has(mod.id)) continue;
    seen.add(mod.id);
    additional.push(mod);
  }
  return [...merged, ...additional];
}

/* ═══════════════════════════════════════════════
 * STANDALONE MODULES (the "Modules" hub — not tied to OS Fundamentals)
 * ═══════════════════════════════════════════════ */

export function getCreatorStandaloneModules(): CreatorFundamentalModule[] {
  return readStorage<CreatorFundamentalModule>(STORAGE_KEYS.STANDALONE_MODULES);
}

export function getPublishedStandaloneModules(): CreatorFundamentalModule[] {
  return mergeWithPublishedCache(
    getCreatorStandaloneModules().filter((m) => statusOf(m) === 'published'),
    PUBLISHED_CACHE_KEYS.STANDALONE_MODULES
  );
}

export function saveStandaloneModule(mod: CreatorFundamentalModule): void {
  const modules = getCreatorStandaloneModules();
  const idx = modules.findIndex((m) => m.id === mod.id);
  const next = syncPublished({ ...mod, updatedAt: new Date().toISOString() });
  if (idx >= 0) {
    modules[idx] = next;
  } else {
    modules.push(next);
  }
  writeStorage(STORAGE_KEYS.STANDALONE_MODULES, modules);
}

export function deleteStandaloneModule(id: string): void {
  writeStorage(
    STORAGE_KEYS.STANDALONE_MODULES,
    getCreatorStandaloneModules().filter((m) => m.id !== id)
  );
}

export function getStandaloneModuleById(id: string): CreatorFundamentalModule | undefined {
  return getCreatorStandaloneModules().find((m) => m.id === id);
}

/**
 * Get all modules for the Modules page:
 * - Creator OS modules flagged showInModules = true
 * - All published standalone modules
 */
export function getModulesPageData(): FundamentalModule[] {
  const osModules = getPublishedCreatorOSModules().filter((m) => m.showInModules);
  const standalone = getPublishedStandaloneModules();
  return [...osModules, ...standalone];
}

/* ═══════════════════════════════════════════════
 * LEARNING PATHS
 * ═══════════════════════════════════════════════ */

export function getCreatorPaths(): CreatorPath[] {
  return readStorage<CreatorPath>(STORAGE_KEYS.PATHS);
}

export function getPublishedCreatorPaths(): CreatorPath[] {
  return mergeWithPublishedCache(
    getCreatorPaths().filter((p) => statusOf(p) === 'published'),
    PUBLISHED_CACHE_KEYS.PATHS
  );
}

export function getPathById(id: string): CreatorPath | undefined {
  return getCreatorPaths().find((p) => p.id === id);
}

export function getPathBySlug(slug: string): CreatorPath | undefined {
  return getCreatorPaths().find((p) => p.slug === slug);
}

/** Published-only resolver — the student detail page must never surface drafts. */
export function getPublishedPathBySlug(slug: string): CreatorPath | undefined {
  return getPublishedCreatorPaths().find((p) => p.slug === slug);
}

export function savePath(path: CreatorPath): void {
  const paths = getCreatorPaths();
  const idx = paths.findIndex((p) => p.id === path.id);
  const next = syncPublished({ ...path, updatedAt: new Date().toISOString() });
  if (idx >= 0) {
    paths[idx] = next;
  } else {
    paths.push(next);
  }
  writeStorage(STORAGE_KEYS.PATHS, paths);
}

export function deletePath(id: string): void {
  writeStorage(STORAGE_KEYS.PATHS, getCreatorPaths().filter((p) => p.id !== id));
}

/* ═══════════════════════════════════════════════
 * UNIFIED STUDIO LAYER
 * One coherent view across every content kind.
 * ═══════════════════════════════════════════════ */

const ACCENTS = {
  networking: '#60a5fa',
  programming: '#9fef00',
  os: '#f3a43a',
  module: '#34d399',
  path: '#a78bfa',
} as const;

/**
 * Flatten every piece of creator-authored content into a single, sortable list.
 * Powers the studio dashboard's "Your Content" table and recent activity.
 */
export function getAllCreatorContent(): StudioContentItem[] {
  const items: StudioContentItem[] = [];

  // Networking lessons
  for (const lesson of getCreatorNetworkingLessons()) {
    items.push({
      kind: 'networking',
      kindLabel: 'Networking',
      id: lesson.id,
      title: lesson.title.en || 'Untitled lesson',
      subtitle: lesson.description.en,
      status: statusOf(lesson),
      author: authorOf(lesson),
      updatedAt: lesson.updatedAt || lesson.createdAt || '',
      editPath: `/creators/networking/edit/${lesson.id}`,
      accent: ACCENTS.networking,
    });
  }

  // Networking units
  for (const unit of getCreatorNetworkingUnits()) {
    const count = unit.lessonIds?.length ?? 0;
    items.push({
      kind: 'networking-unit',
      kindLabel: 'Unit',
      id: unit.id,
      title: unit.title.en || 'Untitled unit',
      subtitle: `${count} ${count === 1 ? 'lesson' : 'lessons'}`,
      status: statusOf(unit),
      author: authorOf(unit),
      updatedAt: unit.updatedAt || unit.createdAt || '',
      editPath: `/creators/networking/units/edit/${unit.id}`,
      accent: ACCENTS.networking,
    });
  }

  // Programming content (modules + concepts across every language patch)
  for (const patch of getCreatorProgrammingPatches()) {
    for (const mod of patch.newModules) {
      items.push({
        kind: 'programming-module',
        kindLabel: 'Module',
        id: mod.id,
        title: mod.title.en || 'Untitled module',
        subtitle: patch.languageSlug,
        status: statusOf(mod),
        author: authorOf(mod),
        updatedAt: mod.updatedAt || mod.createdAt || '',
        editPath: '/creators/programming',
        accent: ACCENTS.programming,
      });
    }
    for (const [moduleSlug, concepts] of Object.entries(patch.newConcepts)) {
      for (const concept of concepts) {
        items.push({
          kind: 'programming-concept',
          kindLabel: concept.type === 'challenge' ? 'Challenge' : 'Lesson',
          id: concept.id,
          title: concept.title.en || 'Untitled concept',
          subtitle: `${patch.languageSlug} · ${moduleSlug}`,
          status: statusOf(concept),
          author: authorOf(concept),
          updatedAt: concept.updatedAt || concept.createdAt || '',
          editPath: `/creators/programming/${patch.languageSlug}/${moduleSlug}/${concept.slug}`,
          accent: ACCENTS.programming,
        });
      }
    }
  }

  // Learning paths
  for (const path of getCreatorPaths()) {
    items.push({
      kind: 'path',
      kindLabel: 'Path',
      id: path.id,
      title: path.title.en || 'Untitled path',
      subtitle: path.description.en,
      status: statusOf(path),
      author: authorOf(path),
      updatedAt: path.updatedAt || path.createdAt || '',
      editPath: `/creators/paths/edit/${path.id}`,
      accent: ACCENTS.path,
    });
  }

  // OS modules
  for (const mod of getCreatorOSModules()) {
    items.push({
      kind: 'os-module',
      kindLabel: 'OS Module',
      id: mod.id,
      title: mod.title.en || mod.title.ar || 'Untitled module',
      subtitle: mod.description.en || mod.description.ar,
      status: statusOf(mod),
      author: authorOf(mod),
      updatedAt: mod.updatedAt || mod.createdAt || '',
      editPath: `/creators/os-modules/edit/${mod.id}`,
      accent: ACCENTS.os,
    });
  }

  // Standalone modules
  for (const mod of getCreatorStandaloneModules()) {
    items.push({
      kind: 'module',
      kindLabel: 'Module',
      id: mod.id,
      title: mod.title.en || mod.title.ar || 'Untitled module',
      subtitle: mod.description.en || mod.description.ar,
      status: statusOf(mod),
      author: authorOf(mod),
      updatedAt: mod.updatedAt || mod.createdAt || '',
      editPath: `/creators/modules/edit/${mod.id}`,
      accent: ACCENTS.module,
    });
  }

  return items;
}

/* ═══════════════════════════════════════════════
 * ADMIN — cross-author content moderation
 * Admins may edit ANY published content. Editing happens IN PLACE in the
 * original author's bucket (ownership preserved); the server enforces the
 * admin role and that the item already exists, so these calls 403/404
 * for everyone else.
 * ═══════════════════════════════════════════════ */

/** Buckets that store a flat, id-keyed array and share one admin endpoint. */
export type AdminItemBucket =
  | 'os-modules'
  | 'standalone-modules'
  | 'networking-lessons'
  | 'networking-units'
  | 'paths';

/** The two module buckets — the subset the module studio pages care about. */
export type AdminModuleBucket = Extract<AdminItemBucket, 'os-modules' | 'standalone-modules'>;

/** Owner annotations the server adds to every admin-listed item. */
export interface AdminOwned {
  /** Author's user id — the bucket the edit is written back to. */
  _ownerId: string;
  /** Author's display name (for the studio list). */
  _ownerName: string;
}

export interface AdminPublishedModule extends CreatorFundamentalModule, AdminOwned {
  _bucket: AdminModuleBucket;
}

export interface AdminPublishedNetworkingLesson extends CreatorNetworkingLesson, AdminOwned {
  _bucket: 'networking-lessons';
}

export interface AdminPublishedNetworkingUnit extends NetworkingUnit, AdminOwned {
  _bucket: 'networking-units';
}

export interface AdminPublishedPath extends CreatorPath, AdminOwned {
  _bucket: 'paths';
}

type AdminPublishedItem = (CreatorFundamentalModule | CreatorNetworkingLesson | NetworkingUnit | CreatorPath) &
  AdminOwned & { _bucket: AdminItemBucket };

/** Every published or in-review item across all authors, in every flat bucket.
 *  Drafts are never returned — a creator's unfinished work stays private until
 *  they move it to review. */
async function fetchAllPublishedItemsForAdmin(): Promise<AdminPublishedItem[]> {
  const { items, revisions } = await api.get<{ items: AdminPublishedItem[]; revisions?: OwnedRevision[] }>(
    '/content/admin/items'
  );
  rememberRevisions(revisions);
  return items;
}

/** Every published or in-review module across all authors (admin-only). */
export async function fetchAllModeratableModulesForAdmin(): Promise<AdminPublishedModule[]> {
  const items = await fetchAllPublishedItemsForAdmin();
  return items.filter(
    (i): i is AdminPublishedModule =>
      i._bucket === 'os-modules' || i._bucket === 'standalone-modules'
  );
}

/** Every published or in-review networking lesson, and the units that hold
 *  them, across all authors (admin-only). */
export async function fetchNetworkingForAdmin(): Promise<{
  lessons: AdminPublishedNetworkingLesson[];
  units: AdminPublishedNetworkingUnit[];
}> {
  const items = await fetchAllPublishedItemsForAdmin();
  return {
    lessons: items.filter((i): i is AdminPublishedNetworkingLesson => i._bucket === 'networking-lessons'),
    units: items.filter((i): i is AdminPublishedNetworkingUnit => i._bucket === 'networking-units'),
  };
}

/** Every published or in-review path across all authors (admin-only). */
export async function fetchAllModeratablePathsForAdmin(): Promise<AdminPublishedPath[]> {
  const items = await fetchAllPublishedItemsForAdmin();
  return items.filter((i): i is AdminPublishedPath => i._bucket === 'paths');
}

/** Save an admin edit back into the original author's bucket, in place. */
export async function saveItemAsAdmin(
  ownerId: string,
  bucket: AdminItemBucket,
  item: CreatorFundamentalModule | CreatorNetworkingLesson | NetworkingUnit | CreatorPath
): Promise<void> {
  const { revision } = await api.patch<{ revision?: number }>('/content/admin/item', {
    ownerId,
    bucket,
    item,
    baseRevision: delegatedBase(ownerId, bucket, item.id),
  });
  rememberSaved(ownerId, bucket, item.id, revision);
}

/** Module-typed alias of {@link saveItemAsAdmin}, used by the module editors. */
export async function saveModuleAsAdmin(
  ownerId: string,
  bucket: AdminModuleBucket,
  item: CreatorFundamentalModule
): Promise<void> {
  await saveItemAsAdmin(ownerId, bucket, item);
}

/* ── Admin: programming ──
 * Programming content is nested (language → modules / concepts / language
 * definition) rather than a flat id-keyed array, so it gets its own pair. */

export interface AdminProgrammingPatch extends ProgrammingPatch, AdminOwned {}

/** Every author's published or in-review programming patches (admin-only). */
export async function fetchAllModeratableProgrammingForAdmin(): Promise<AdminProgrammingPatch[]> {
  const { items, revisions } = await api.get<{ items: AdminProgrammingPatch[]; revisions?: OwnedRevision[] }>(
    '/content/admin/programming'
  );
  rememberRevisions(revisions);
  return items;
}

/** How many items other people have sent for review, by the list they are in. */
export type ReviewQueue = Partial<
  Record<'networking' | 'programming' | 'module' | 'os' | 'path', number>
>;

const QUEUE_OF: Record<AdminItemBucket, keyof ReviewQueue> = {
  'networking-lessons': 'networking',
  'networking-units': 'networking',
  'standalone-modules': 'module',
  'os-modules': 'os',
  paths: 'path',
};

/** What is waiting for an admin's eye. Their own content is not: that is
 *  already in front of them. */
export async function fetchReviewQueue(meId: string): Promise<ReviewQueue> {
  const [items, patches] = await Promise.all([
    fetchAllPublishedItemsForAdmin(),
    fetchAllModeratableProgrammingForAdmin(),
  ]);
  const queue: ReviewQueue = {};
  const add = (id: keyof ReviewQueue, n: number) => {
    if (n) queue[id] = (queue[id] ?? 0) + n;
  };
  for (const item of items) {
    if (item._ownerId !== meId && statusOf(item) === 'in_review') add(QUEUE_OF[item._bucket], 1);
  }
  for (const patch of patches) {
    if (patch._ownerId === meId) continue;
    const waiting = [
      ...(patch.newLanguage ? [patch.newLanguage] : []),
      ...(patch.newModules ?? []),
      ...Object.values(patch.newConcepts ?? {}).flat(),
    ].filter((item) => statusOf(item) === 'in_review');
    add('programming', waiting.length);
  }
  return queue;
}

/** Replace one module / concept / language inside its author's patch, in place. */
export async function saveProgrammingAsAdmin(args: {
  ownerId: string;
  languageSlug: string;
  kind: 'module' | 'concept' | 'language';
  /** Required when kind is 'concept'. */
  moduleSlug?: string;
  item: unknown;
}): Promise<void> {
  const { revision } = await api.patch<{ revision?: number }>('/content/admin/programming', {
    ...args,
    baseRevision: delegatedBase(args.ownerId, 'programming-patches', args.languageSlug),
  });
  rememberSaved(args.ownerId, 'programming-patches', args.languageSlug, revision);
}

/** Most recently updated content first. */
export function getRecentCreatorContent(limit = 6): StudioContentItem[] {
  return getAllCreatorContent()
    .slice()
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, limit);
}

export interface StudioStats {
  total: number;
  byStatus: Record<ContentStatus, number>;
  byKind: { networking: number; programming: number; os: number; modules: number; paths: number };
}

/** Pipeline + per-kind counts for the studio dashboard. */
export function getStudioStats(): StudioStats {
  const all = getAllCreatorContent();
  const byStatus: Record<ContentStatus, number> = { draft: 0, in_review: 0, published: 0 };
  const byKind = { networking: 0, programming: 0, os: 0, modules: 0, paths: 0 };

  for (const item of all) {
    byStatus[item.status] += 1;
    if (item.kind === 'networking' || item.kind === 'networking-unit') byKind.networking += 1;
    else if (item.kind === 'programming-concept' || item.kind === 'programming-module') byKind.programming += 1;
    else if (item.kind === 'os-module') byKind.os += 1;
    else if (item.kind === 'module') byKind.modules += 1;
    else if (item.kind === 'path') byKind.paths += 1;
  }

  return { total: all.length, byStatus, byKind };
}
