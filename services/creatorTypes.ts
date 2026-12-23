/* ─── Creator Platform Types ─── */

import type { NetworkingLesson } from '../components/network-sim/types';
import type { ProgrammingLanguage, ProgrammingModule, ProgrammingConcept, TestCase } from '../data/programming/types';
import type { FundamentalModule } from '../data/fundamentalsData';
import type { QuizQuestion, QuizKind } from '../data/linuxQuizData';
import type { ModuleLab } from './labTypes';
import type { Lang } from './contentLang';
import type { Difficulty } from '../types';
import type { ExamInfo, PathCertificate, PathExam } from '../backend/src/shared/exam';

/* ── Localized markdown ──
 * Lesson bodies are bilingual: { en, ar } with an English fallback. Legacy
 * content was a single string, so reads tolerate both shapes. */
export type LocalizedMarkdown = string | { en: string; ar: string };

export function mdFor(value: LocalizedMarkdown | undefined | null, lang: 'en' | 'ar'): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value[lang] || value.en || value.ar || '';
}

export function toLocalizedMarkdown(value: LocalizedMarkdown | undefined | null): { en: string; ar: string } {
  if (!value) return { en: '', ar: '' };
  if (typeof value === 'string') return { en: value, ar: '' };
  return { en: value.en || '', ar: value.ar || '' };
}

/* ── Content lifecycle ──
 * A community/Ambassador platform needs a quality gate, not a binary toggle.
 *   draft       → work in progress, only the author sees it
 *   in_review   → submitted, awaiting an editor/admin to approve
 *   published   → live for all students
 */
export type ContentStatus = 'draft' | 'in_review' | 'published';

export const STATUS_META: Record<
  ContentStatus,
  { label: string; labelAr: string; color: string }
> = {
  draft: { label: 'Draft', labelAr: 'مسودة', color: '#6e7a94' },
  in_review: { label: 'In Review', labelAr: 'قيد المراجعة', color: '#f3a43a' },
  published: { label: 'Published', labelAr: 'منشور', color: '#00a859' },
};

/* ── Metadata added to all creator content ── */
export interface CreatorMeta {
  /** Marks content as creator-authored (vs built-in static data) */
  isCreatorContent: true;
  /** Kept in sync with status === 'published' for backward-compatible merges */
  isPublished: boolean;
  /** Lifecycle stage */
  status: ContentStatus;
  /** Display name of the creator who authored this */
  authorName: string;
  /** The accounts of the people it was made with, in the order they are shown
   *  after its owner. Credit only: it gives nobody the right to edit. */
  coAuthorIds?: string[];
  createdAt: string;
  updatedAt: string;
}

/* ── Author credit ──
 * Published content reaches students credited to the account that owns it:
 * the server adds `_author` to every published item as it sends it, read
 * fresh from that account, and never stores it. `authorName` is only the name
 * saved on the item when it was first written, kept as the fallback for
 * built-in content and for an account that no longer exists. The people named
 * in `coAuthorIds` come the same way, as `_coAuthors`. */
export interface PublicAuthor {
  /** The owning account. */
  id: string;
  displayName: string;
  username?: string;
  /** A built-in `avatar:<id>`, a photo URL, or absent for the initial. */
  avatarUrl?: string;
}

/** Who a piece of content is credited to, resolved for display. `id` is
 *  present only when the credit came from a real account. */
export interface ContentCredit {
  displayName: string;
  id?: string;
  username?: string;
  avatarUrl?: string;
}

/** An account's credit, or null when there is no name to show. */
function accountCredit(a: Partial<PublicAuthor> | null | undefined): ContentCredit | null {
  if (!a || typeof a.displayName !== 'string' || !a.displayName) return null;
  return {
    displayName: a.displayName,
    id: typeof a.id === 'string' ? a.id : undefined,
    username: typeof a.username === 'string' && a.username ? a.username : undefined,
    avatarUrl: typeof a.avatarUrl === 'string' && a.avatarUrl ? a.avatarUrl : undefined,
  };
}

/** The first author of any content item: the owning account when the server
 *  supplied one, else the name saved on the item, else CyberKhana. */
export function creditOf(item: unknown): ContentCredit {
  const it = (item ?? {}) as {
    _author?: Partial<PublicAuthor>;
    authorName?: unknown;
    author?: unknown;
  };
  const owner = accountCredit(it._author);
  if (owner) return owner;
  const saved =
    (typeof it.authorName === 'string' && it.authorName) ||
    (typeof it.author === 'string' && it.author) ||
    'CyberKhana';
  return { displayName: saved };
}

/** Everyone to credit for an item, its owner first. Never empty. */
export function creditsOf(item: unknown): ContentCredit[] {
  const first = creditOf(item);
  const named = (item as { _coAuthors?: unknown } | null | undefined)?._coAuthors;
  const others = (Array.isArray(named) ? named : [])
    .map((a) => accountCredit(a as Partial<PublicAuthor>))
    .filter((c): c is ContentCredit => !!c && c.id !== first.id);
  return [first, ...others];
}

/* ── Networking ── */
export type CreatorNetworkingLesson = NetworkingLesson & CreatorMeta;

/* ── Networking units ──
 * An ordered run of networking lessons, arranged by the creator who made the
 * unit (the lessons in it may be anyone's). The Networking page lays the
 * published units out as a path; a lesson no unit lists is still shown after
 * them, so publishing a lesson never makes it disappear. */
export interface NetworkingUnit extends CreatorMeta {
  id: string;
  title: { en: string; ar: string };
  description: { en: string; ar: string };
  /** Position on the Networking page, lowest first. */
  order: number;
  /** Lesson ids, in the order they are taken. */
  lessonIds: string[];
}

/* ── Programming ── */
export type CreatorProgrammingConcept = ProgrammingConcept & CreatorMeta;

export type CreatorProgrammingModule = Omit<ProgrammingModule, 'concepts'> & {
  concepts: (ProgrammingConcept | CreatorProgrammingConcept)[];
} & Partial<CreatorMeta>;

/* ── OS / Modules ──
 * A creator module is divided into chapters → sections, mirroring the Linux
 * course structure (course → modules → lectures). Each section carries its
 * own markdown (and optional video). On save this is also flattened into
 * `courseData` so the existing module viewer can render it. */
export interface CreatorModuleSection {
  id: string;
  title: string;
  titleAr?: string;
  subtitle?: string;
  subtitleAr?: string;
  /** Optional YouTube video id shown above the markdown */
  videoId?: string;
  /** The video's length in minutes, which its XP is timed from. Unset counts
   *  as a short video (EFFORT.unknownVideo in backend/src/shared/xp.ts). */
  videoMinutes?: number;
  /** The section's markdown body (bilingual) */
  markdownContent: LocalizedMarkdown;
  /** Optional end-of-section quiz (MCQ and/or written-answer questions). */
  quiz?: LocalizedQuizQuestion[];
}

export type { QuizQuestion, QuizKind };

/** A question with its Arabic wording beside the English (services/contentLang.ts).
 *  The options line up one to one, so the right answer is marked once for both;
 *  a typed question may be answered in either language. */
export type LocalizedQuizQuestion = QuizQuestion & {
  questionAr?: string;
  /** Same length and order as `options`. */
  optionsAr?: string[];
  answerAr?: string;
};

export interface CreatorModuleChapter {
  id: string;
  title: string;
  titleAr?: string;
  sections: CreatorModuleSection[];
}

export type CreatorFundamentalModule = FundamentalModule & CreatorMeta & {
  /** If true, also appears on the Modules page */
  showInModules: boolean;
  /** The languages the module is written in, the main one first. Absent on a
   *  module saved before this was asked (services/contentLang.ts reads those). */
  languages?: Lang[];
  /** Structured, section-divided content (source of truth for editing) */
  chapters?: CreatorModuleChapter[];
  /**
   * The module's hands-on work. Source of truth for editing, the same way
   * chapters are: on save each lab is also flattened into `courseData` as a
   * stop in the course so the viewer needs no separate route for it.
   */
  labs?: ModuleLab[];
  /** Legacy single-blob markdown (pre-sections modules) */
  markdownContent?: LocalizedMarkdown;
  /** Legacy single video id */
  videoId?: string;
};

/* ── Learning Paths ──
 * A path is an ordered curriculum: the creator picks existing content
 * (modules, networking lessons, programming modules) and sequences them.
 * Each step is denormalized so the consumer can render without resolving. */
export type PathStepKind = 'os-module' | 'networking' | 'programming-module';

export interface PathStep {
  kind: PathStepKind;
  /** Stable id of the referenced content */
  refId: string;
  /** Denormalized title for display */
  title: string;
  /** Short context line (difficulty, length, etc.) */
  subtitle?: string;
  /** Precomputed consumer route to open this step */
  route: string;
  /** Accent color of the underlying content type */
  accent: string;
  /** Cover of the referenced content, resolved live from the catalog (module
   * steps only). Not persisted on stored steps — used for the journey map. */
  coverImage?: string;
}

export interface CreatorPath extends CreatorMeta {
  id: string;
  slug: string;
  title: { en: string; ar: string };
  description: { en: string; ar: string };
  difficulty: Difficulty;
  /** Accent color for the path card */
  color: string;
  /** Optional cover shown on the path card. Either an uploaded raster URL
   * (PNG/JPEG/WebP/GIF) or raw SVG markup. Render via coverImageSrc() so SVG
   * is sandboxed. When absent, the generated "roadmap" art is drawn instead. */
  coverImage?: string;
  tags: string[];
  estimatedHours: number;
  steps: PathStep[];
  /** The path's final exam: its last stop, open to whoever has finished the
   *  rest. Only the author's own copy carries it; what students are sent has
   *  `examInfo` in its place (backend/src/utils/redact.ts). */
  exam?: PathExam;
  /** Whether passing that exam awards a certificate of achievement. */
  certificate?: PathCertificate;
  /** The figures a path page shows beside its exam, worked out by the server. */
  examInfo?: ExamInfo;
}

/* ── localStorage Keys ── */
export const STORAGE_KEYS = {
  NETWORKING_LESSONS: 'creator-networking-lessons',
  NETWORKING_UNITS: 'creator-networking-units',
  PROGRAMMING_PATCHES: 'creator-programming-patches',
  OS_MODULES: 'creator-os-modules',
  STANDALONE_MODULES: 'creator-standalone-modules',
  PATHS: 'creator-paths',
} as const;

/* ── Published cache (read-only mirror of everyone's published content,
 * hydrated from the server). The creator-* keys above stay strictly OWN
 * content; these hold what other creators have published. ── */
export const PUBLISHED_CACHE_KEYS = {
  NETWORKING_LESSONS: 'published-networking-lessons',
  NETWORKING_UNITS: 'published-networking-units',
  PROGRAMMING_PATCHES: 'published-programming-patches',
  OS_MODULES: 'published-os-modules',
  STANDALONE_MODULES: 'published-standalone-modules',
  PATHS: 'published-paths',
} as const;

/** Server bucket names, keyed by the local creator-* storage key. */
export const SERVER_BUCKET_BY_STORAGE_KEY: Record<string, string> = {
  [STORAGE_KEYS.NETWORKING_LESSONS]: 'networking-lessons',
  [STORAGE_KEYS.NETWORKING_UNITS]: 'networking-units',
  [STORAGE_KEYS.PROGRAMMING_PATCHES]: 'programming-patches',
  [STORAGE_KEYS.OS_MODULES]: 'os-modules',
  [STORAGE_KEYS.STANDALONE_MODULES]: 'standalone-modules',
  [STORAGE_KEYS.PATHS]: 'paths',
};

/* ── Creator-defined programming language ──
 * A whole new language in the catalog (vs. the built-in Python/C/Bash). Stored
 * on its patch as `newLanguage`; the patch's languageSlug IS the new language.
 * Requires the 'programming-languages' permission to author. */
export interface CreatorProgrammingLanguage extends CreatorMeta {
  slug: string;
  name: string;
  /** Accent color for the language card. */
  color: string;
  description: { en: string; ar: string };
}

/* ── Programming patches structure ── */
export interface ProgrammingPatch {
  /** Which language this patch targets (e.g. 'python') */
  languageSlug: string;
  /** New modules to add to this language */
  newModules: (ProgrammingModule & Partial<CreatorMeta>)[];
  /** New concepts to add to existing modules. Key = moduleSlug */
  newConcepts: Record<string, CreatorProgrammingConcept[]>;
  /** Creator override for the language card's cover art (SVG markup or image URL). */
  languageCoverSvg?: string;
  /** Present when this patch DEFINES a creator-authored language, OR when it
   *  overrides a BUILT-IN one's name/color/description (an admin edit, reusing
   *  the built-in's own slug — the slug and modules never move). Unlike a
   *  creator's own new language, a built-in override applies as soon as it is
   *  saved: there is no draft stage to hide it, since `languageHidden` already
   *  covers that. */
  newLanguage?: CreatorProgrammingLanguage;
  /** Admin-only: hides a BUILT-IN language from every student, regardless of
   *  `newLanguage`'s status — a built-in has no "draft" of its own visibility,
   *  only visible or hidden. Ignored for creator-authored languages, whose
   *  visibility is already governed by `newLanguage.status`. */
  languageHidden?: boolean;
}

/* ── Unified content item (for the studio overview / recent activity) ── */
export type StudioContentKind =
  | 'networking'
  | 'networking-unit'
  | 'programming-concept'
  | 'programming-module'
  | 'os-module'
  | 'module'
  | 'path';

export interface StudioContentItem {
  kind: StudioContentKind;
  kindLabel: string;
  id: string;
  title: string;
  subtitle?: string;
  status: ContentStatus;
  author: string;
  updatedAt: string;
  /** Route to open this item in its editor */
  editPath: string;
  /** Accent color for the content type */
  accent: string;
}

/* ── Helper to generate creator metadata ── */
export function makeCreatorMeta(
  status: ContentStatus = 'draft',
  authorName = 'CyberKhana'
): CreatorMeta {
  const now = new Date().toISOString();
  return {
    isCreatorContent: true,
    isPublished: status === 'published',
    status,
    authorName,
    createdAt: now,
    updatedAt: now,
  };
}

/* ── Normalizers (handle legacy data without status/author) ── */
export function statusOf(item: Partial<CreatorMeta> | undefined | null): ContentStatus {
  if (!item) return 'draft';
  if (item.status) return item.status;
  return item.isPublished ? 'published' : 'draft';
}

export function authorOf(item: Partial<CreatorMeta> | undefined | null): string {
  return item?.authorName || 'CyberKhana';
}

/* ── Type guard ── */
export function isCreatorContent(item: any): item is { isCreatorContent: true } {
  return item && item.isCreatorContent === true;
}
