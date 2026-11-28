/* ─── The Spotlight: one course an admin puts in front of every member ───
 *
 * Shared by the server (utils/spotlight.ts, routes/spotlight.ts, the admin
 * routes) and the pages that show and edit it. Types and limits only.
 */

/** What can be put in the spotlight, or picked as the place to start. */
export const SPOTLIGHT_KINDS = ['path', 'module'] as const;
export type SpotlightKind = (typeof SPOTLIGHT_KINDS)[number];

/** The word on the card. */
export const SPOTLIGHT_LABELS = ['new', 'recommended'] as const;
export type SpotlightLabel = (typeof SPOTLIGHT_LABELS)[number];

/** Longest message, per language, after spaces are tidied. */
export const SPOTLIGHT_MESSAGE_MAX = 160;
/** Furthest ahead an end date may be set. */
export const SPOTLIGHT_MAX_DAYS = 366;

export interface SpotlightRef {
  kind: SpotlightKind;
  /** The path's or module's id, as the published content names it. */
  id: string;
}

export interface Spotlight extends SpotlightRef {
  /** Changes when the content does, so a member who dismissed one spotlight
   *  sees the next. Editing the message of the same course keeps it. */
  key: string;
  label: SpotlightLabel;
  /** Plain text. Either may be empty; the card then shows the course's own
   *  description. */
  message: { en: string; ar: string };
  /** When it stops showing, or null to keep it until an admin removes it. */
  endsAt: string | null;
}

/** Where a member with nothing started is sent first. */
export type StartHere = { kind: 'fundamentals' } | SpotlightRef;

/** What GET /api/spotlight gives a member. */
export interface MemberSpotlight {
  /** Null when there is none, or it has ended. */
  spotlight: Spotlight | null;
  /** This member closed this spotlight. */
  dismissed: boolean;
  startHere: StartHere;
}

/** What the admin editor reads. */
export interface AdminSpotlight {
  spotlight: (Spotlight & { setAt: string; title: string | null }) | null;
  /** The spotlight is set but its end date has passed. */
  ended: boolean;
  startHere: StartHere & { title?: string | null };
}
