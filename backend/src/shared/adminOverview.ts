/* ─── The admin dashboard's payload ───
 *
 * Shared by the server, which builds it (utils/adminOverview.ts), and the
 * page that draws it (pages/admin/AdminOverviewPage.tsx). Types only, so the
 * browser bundle takes nothing from here but the list of ranges.
 */

/** The periods the dashboard can show, in days. 365 is labelled "12 months". */
export const OVERVIEW_RANGES = [30, 90, 365] as const;
export type OverviewRange = (typeof OVERVIEW_RANGES)[number];

export interface OverviewDay {
  /** 'YYYY-MM-DD' on the reporting clock (`AdminOverview.timeZone`). */
  day: string;
  /** Members who made a signed-in request that day. Null before tracking
   *  began, which is not the same as nobody. */
  visited: number | null;
  /** Members who completed at least one activity that day. */
  learned: number;
  /** Accounts created that day. */
  joined: number;
}

export interface OverviewFunnel {
  joined: number;
  enrolled: number;
  started: number;
  finishedModule: number;
  finishedPath: number;
  certified: number;
}

export interface OverviewRecentMember {
  id: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  role: 'user' | 'creator' | 'admin';
  /** The later of their last signed-in request and their last sign-in. */
  seenAt: string;
}

export interface AdminOverview {
  generatedAt: string;
  /** The IANA zone the days are counted in. */
  timeZone: string;
  range: OverviewRange;
  /** Today on the reporting clock, 'YYYY-MM-DD'. */
  today: string;
  /** The first day with any visit recorded, or null if there is none yet. */
  trackingSince: string | null;
  totals: {
    members: number;
    /** Joined in the last 7 days (today included), and the 7 before that. */
    joined7: number;
    joinedPrev7: number;
    /** Distinct members who visited: today, the last 7 days, the last 30. */
    active: { today: number; d7: number; d30: number };
    /** Distinct members who completed something, over the same windows. */
    learned: { today: number; d7: number; d30: number };
    onlineNow: number;
  };
  /** Every day of the range, oldest first, with no gaps. */
  days: OverviewDay[];
  /** Members who joined inside the range, and how far each got. Not a strict
   *  funnel: a member can finish a lesson without enrolling in anything. */
  funnel: OverviewFunnel;
  recent: OverviewRecentMember[];
  /** Ten weekly cohorts of new members, oldest first, and how many came back. */
  returning: ReturnCohort[];
  attention: OverviewAttention;
}

/* ── Return rate ── */

/** The weeks after joining that the return-rate table shows. Week 1 is days
 *  7 to 13 after a member's join day, week 2 days 14 to 20, and so on. */
export const RETURN_WEEKS = [1, 2, 4, 8] as const;

export interface ReturnCohort {
  /** First and last join day of the cohort, 'YYYY-MM-DD'. */
  from: string;
  to: string;
  size: number;
  /** For each of RETURN_WEEKS: how many came back and completed something
   *  that week. Null while that week has not finished for every member. */
  learned: (number | null)[];
  /** The same for opening the Academy. Also null for weeks that began before
   *  visits were counted. */
  visited: (number | null)[];
}

/* ── Needs attention ── */

export interface OverviewAttention {
  /** Accounts waiting out their 7 days before deletion. */
  deletionsPending: number;
  nextDeletionAt: string | null;
  banned: number;
  /** Members with no handle, who cannot be found by one. */
  noUsername: number;
  /** Creators who have not accepted the current Creator Agreement, so the
   *  Studio is locked for them. A few by name, and how many in all. */
  creatorsWithoutAgreement: { count: number; some: { id: string; displayName: string; username?: string }[] };
  /** Content items submitted for review and not yet decided. */
  inReview: number;
  /** Ratings of 1 or 2 stars in the last 7 days. */
  lowRatings7: number;
}

/* ── Content health ── */

export interface ContentPathRow {
  id: string;
  title: { en: string; ar: string };
  enrolled: number;
  finished: number;
  certificates: number;
}

export interface ContentModuleRow {
  key: string;
  /** Where it lives: a module, or a programming language's module. */
  kind: 'module' | 'programming';
  /** The language, for a programming module. */
  language?: string;
  /** Null when the server has no title for it (a built-in module); the page
   *  then names it from `key`. */
  title: { en: string; ar: string } | null;
  stops: number;
  started: number;
  finished: number;
  /** The lesson most learners who started but did not finish have reached
   *  and not done, and how many are there. */
  stall: { index: number; id: string; title: { en: string; ar: string } | null; learners: number } | null;
}

export interface ContentRatingRow {
  contextId: string;
  title: string;
  track: string;
  average: number;
  count: number;
}

export interface ContentHealth {
  generatedAt: string;
  paths: ContentPathRow[];
  modules: ContentModuleRow[];
  ratings: {
    average: number | null;
    count: number;
    average30: number | null;
    count30: number;
    /** Lowest average first, among items with at least MIN_RATINGS ratings. */
    lowest: ContentRatingRow[];
  };
}

/** An item needs this many ratings before it can be called low-rated. */
export const MIN_RATINGS = 3;

/* ── Who members are ── */

export interface MemberMakeup {
  generatedAt: string;
  total: number;
  roles: { user: number; creator: number; admin: number };
  languages: { en: number; ar: number };
  /** Every university value stored, with how many members gave it. The
   *  "not enrolled" answer is its own value (data/iraqUniversities.ts). */
  universities: { name: string; count: number }[];
  universityUnset: number;
}

/* ── The admin log ── */

export const ADMIN_ACTIONS = [
  'role_changed',
  'ban_changed',
  'account_deleted',
  'permissions_changed',
  'points_reset',
  'points_awarded',
  'tags_changed',
  'picture_removed',
  'certificate_revoked',
  'certificate_restored',
  'certificate_reissued',
  'spotlight_changed',
  'start_here_changed',
] as const;
export type AdminActionKind = (typeof ADMIN_ACTIONS)[number];

export interface AdminLogEntry {
  id: string;
  at: string;
  action: AdminActionKind;
  /** Null once the admin's own account has been deleted. */
  actor: { id: string; name: string } | null;
  /** Absent for an action aimed at everybody; null once the member it was
   *  aimed at has been deleted. */
  target?: { id: string; name: string } | null;
  details: Record<string, unknown>;
}
