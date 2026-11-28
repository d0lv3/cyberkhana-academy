/* ─── The admin dashboard's numbers ───
 *
 * Everything the overview page shows, computed here on the server and sent as
 * counts. The only names in it are the short "recently active" list; no email
 * address leaves this file.
 *
 * Where each figure comes from:
 *   - opened the Academy: ActivityDay rows (utils/activity.ts). New, so it
 *     only starts on the day tracking shipped; `trackingSince` says when.
 *   - completed something: Progress.studyDays, which the streak feature has
 *     kept for a year, so this one has history from the first day.
 *   - joined: User.createdAt.
 *   - how far members get: Progress and Certificate, for members who joined
 *     inside the chosen range.
 *
 * Results are cached for a minute per range, and requests that arrive while
 * one is being worked out share it, so a refresh button cannot load the
 * database by being pressed.
 */

import type { PipelineStage } from 'mongoose';
import User from '../models/User';
import Progress from '../models/Progress';
import Certificate from '../models/Certificate';
import ActivityDay from '../models/ActivityDay';
import ContentBucket from '../models/ContentBucket';
import Feedback from '../models/Feedback';
import { shiftDay } from '../shared/streak';
import type { UserRole } from '../types';
import {
  RETURN_WEEKS,
  type AdminOverview,
  type OverviewAttention,
  type OverviewDay,
  type OverviewRange,
  type ReturnCohort,
} from '../shared/adminOverview';
import { CURRENT_CREATOR_AGREEMENT_VERSION } from '../config/legal';
import { REPORT_TIME_ZONE, reportDayKey, startOfReportDay } from './activity';

/** Seen within this long counts as "online now". `lastSeenAt` can lag by up
 *  to five minutes (SEEN_REFRESH_MS), so the window is twice that. */
const ONLINE_WINDOW_MS = 10 * 60 * 1000;
const RECENT_LIMIT = 20;
const CACHE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Accounts that can be on the Academy right now. A banned member, or one
 *  waiting to be deleted, is signed out everywhere, so their last sign-in
 *  must not put them in the "recently active" list or the online count. */
const CAN_SIGN_IN = { isBanned: { $ne: true }, deletionScheduledFor: { $exists: false } };

/* ── Aggregation helpers. Progress fields are loosely typed (Mixed), so every
   size and object read is guarded rather than trusted. ── */

const arraySize = (field: string) => ({ $cond: [{ $isArray: field }, { $size: field }, 0] });

/** True when a map of arrays (`programming`, `osModules`) has any entry. */
const mapHasEntries = (field: string) => ({
  $gt: [
    {
      $size: {
        $filter: {
          input: { $cond: [{ $eq: [{ $type: field }, 'object'] }, { $objectToArray: field }, []] },
          cond: { $gt: [arraySize('$$this.v'), 0] },
        },
      },
    },
    0,
  ],
});

const countWhere = (cond: unknown) => ({ $sum: { $cond: [cond, 1, 0] } });

/** Members per day in the ActivityDay record, and distinct members inside
 *  each window. */
async function visitorsByDay(
  first: string,
  windows: Record<string, string>
): Promise<{ byDay: Map<string, number>; windows: Record<string, number> }> {
  const facets: Record<string, PipelineStage.FacetPipelineStage[]> = {
    byDay: [{ $group: { _id: '$day', n: { $sum: 1 } } }],
  };
  for (const [name, from] of Object.entries(windows)) {
    facets[name] = [{ $match: { day: { $gte: from } } }, { $group: { _id: '$userId' } }, { $count: 'n' }];
  }
  const [out] = await ActivityDay.aggregate<Record<string, { _id?: string; n: number }[]>>([
    { $match: { day: { $gte: first } } },
    { $facet: facets },
  ]);
  return {
    byDay: new Map((out?.byDay ?? []).map((r) => [String(r._id), r.n])),
    windows: Object.fromEntries(Object.keys(windows).map((k) => [k, out?.[k]?.[0]?.n ?? 0])),
  };
}

/** The studyDays record, read the same way as ActivityDay: members per day,
 *  and distinct members inside each window. */
async function learnersByDay(
  first: string,
  windows: Record<string, string>
): Promise<{ byDay: Map<string, number>; windows: Record<string, number> }> {
  const facets: Record<string, PipelineStage.FacetPipelineStage[]> = {
    byDay: [{ $group: { _id: '$d.k', n: { $sum: 1 } } }],
  };
  for (const [name, from] of Object.entries(windows)) {
    facets[name] = [{ $match: { 'd.k': { $gte: from } } }, { $group: { _id: '$_id' } }, { $count: 'n' }];
  }
  const [out] = await Progress.aggregate<Record<string, { _id?: string; n: number }[]>>([
    { $match: { studyDays: { $type: 'object' } } },
    { $project: { d: { $objectToArray: '$studyDays' } } },
    { $unwind: '$d' },
    // Day keys sort as strings. Anything malformed or empty is left out.
    { $match: { 'd.k': { $gte: first, $regex: /^\d{4}-\d{2}-\d{2}$/ }, 'd.v': { $gt: 0 } } },
    { $facet: facets },
  ]);
  return {
    byDay: new Map((out?.byDay ?? []).map((r) => [String(r._id), r.n])),
    windows: Object.fromEntries(Object.keys(windows).map((k) => [k, out?.[k]?.[0]?.n ?? 0])),
  };
}

/* ── Return rate ── */

/** How many weekly cohorts the table shows. Ten weeks back is enough for the
 *  oldest to have a finished week 8. */
const COHORTS = 10;

/** True when any day of `days` falls in the 7 days starting `from`. */
function anyInWeek(days: Set<string> | undefined, from: string): boolean {
  if (!days?.size) return false;
  for (let d = 0; d < 7; d++) if (days.has(shiftDay(from, d))) return true;
  return false;
}

/**
 * Ten cohorts of new members, by the 7-day block they joined in, and for each
 * of RETURN_WEEKS how many came back that week. A week only gets a number
 * once it is over for everyone in the cohort; visits also need the week to
 * start after visits were first counted, or the figure would be too low.
 */
async function returningCohorts(today: string, trackingSince: string | null, now: Date): Promise<ReturnCohort[]> {
  const first = shiftDay(today, -(COHORTS * 7 - 1));
  const joined = await User.find(
    { createdAt: { $gte: new Date(startOfReportDay(now).getTime() - (COHORTS * 7 - 1) * DAY_MS) } },
    { _id: 1, createdAt: 1 }
  ).lean();
  const ids = joined.map((u) => u._id);
  const [visits, progress] = await Promise.all([
    ActivityDay.find({ userId: { $in: ids }, day: { $gte: first } }, { _id: 0, userId: 1, day: 1 }).lean(),
    Progress.find({ userId: { $in: ids } }, { _id: 0, userId: 1, studyDays: 1 }).lean(),
  ]);

  const visitDays = new Map<string, Set<string>>();
  for (const v of visits) {
    const key = String(v.userId);
    if (!visitDays.has(key)) visitDays.set(key, new Set());
    visitDays.get(key)!.add(v.day);
  }
  const learnDays = new Map<string, Set<string>>();
  for (const p of progress) {
    const days = p.studyDays && typeof p.studyDays === 'object' ? p.studyDays : {};
    learnDays.set(
      String(p.userId),
      new Set(Object.entries(days).filter(([, n]) => typeof n === 'number' && n > 0).map(([k]) => k))
    );
  }

  const byJoinDay = joined.map((u) => ({ id: String(u._id), day: reportDayKey(u.createdAt) }));
  const cohorts: ReturnCohort[] = [];
  for (let k = COHORTS - 1; k >= 0; k--) {
    const to = shiftDay(today, -7 * k);
    const from = shiftDay(to, -6);
    const members = byJoinDay.filter((m) => m.day >= from && m.day <= to);
    const learned: (number | null)[] = [];
    const visited: (number | null)[] = [];
    for (const week of RETURN_WEEKS) {
      const over = shiftDay(to, 7 * week + 6) < today;
      learned.push(over ? members.filter((m) => anyInWeek(learnDays.get(m.id), shiftDay(m.day, 7 * week))).length : null);
      const counted = over && !!trackingSince && shiftDay(from, 7 * week) >= trackingSince;
      visited.push(counted ? members.filter((m) => anyInWeek(visitDays.get(m.id), shiftDay(m.day, 7 * week))).length : null);
    }
    cohorts.push({ from, to, size: members.length, learned, visited });
  }
  return cohorts;
}

/* ── Needs attention ── */

const asArray = (v: unknown) => ({ $cond: [{ $isArray: v }, v, []] });

/** How many entries of `list` are waiting for review. `as` names the element
 *  so the expression can sit inside another one that has its own. */
const countReviewing = (list: unknown, as: string) => ({
  $size: { $filter: { input: asArray(list), as, cond: { $eq: ['$$' + as + '.status', 'in_review'] } } },
});

/** Content submitted for review, wherever it sits: a module, lesson or path
 *  item, or inside a programming patch (its language, modules and lessons). */
async function countInReview(): Promise<number> {
  const [plain, patches] = await Promise.all([
    ContentBucket.aggregate<{ n: number }>([
      { $match: { bucket: { $ne: 'programming-patches' } } },
      { $group: { _id: null, n: { $sum: countReviewing('$items', 'item') } } },
    ]),
    ContentBucket.aggregate<{ n: number }>([
      { $match: { bucket: 'programming-patches' } },
      { $unwind: '$items' },
      {
        $project: {
          n: {
            $add: [
              { $cond: [{ $eq: ['$items.newLanguage.status', 'in_review'] }, 1, 0] },
              countReviewing('$items.newModules', 'mod'),
              {
                $reduce: {
                  input: {
                    $cond: [{ $eq: [{ $type: '$items.newConcepts' }, 'object'] }, { $objectToArray: '$items.newConcepts' }, []],
                  },
                  initialValue: 0,
                  in: { $add: ['$$value', countReviewing('$$this.v', 'concept')] },
                },
              },
            ],
          },
        },
      },
      { $group: { _id: null, n: { $sum: '$n' } } },
    ]),
  ]);
  return (plain[0]?.n ?? 0) + (patches[0]?.n ?? 0);
}

async function attentionNow(now: Date): Promise<OverviewAttention> {
  const creatorsLocked = {
    role: 'creator',
    isBanned: { $ne: true },
    $or: [
      { creatorAgreementAcceptedAt: { $exists: false } },
      { creatorAgreementVersion: { $ne: CURRENT_CREATOR_AGREEMENT_VERSION } },
    ],
  };
  const [deletionsPending, nextDeletion, banned, noUsername, lockedCount, lockedSome, lowRatings7, inReview] =
    await Promise.all([
      User.countDocuments({ deletionScheduledFor: { $exists: true } }),
      User.findOne({ deletionScheduledFor: { $exists: true } }, { deletionScheduledFor: 1 })
        .sort({ deletionScheduledFor: 1 })
        .lean(),
      User.countDocuments({ isBanned: true }),
      User.countDocuments({
        ...CAN_SIGN_IN,
        $or: [{ username: { $exists: false } }, { username: null }, { username: '' }],
      }),
      User.countDocuments(creatorsLocked),
      User.find(creatorsLocked, { displayName: 1, username: 1 }).sort({ createdAt: 1 }).limit(5).lean(),
      Feedback.countDocuments({ rating: { $lte: 2 }, createdAt: { $gte: new Date(now.getTime() - 7 * DAY_MS) } }),
      countInReview(),
    ]);
  return {
    deletionsPending,
    nextDeletionAt: nextDeletion?.deletionScheduledFor ? new Date(nextDeletion.deletionScheduledFor).toISOString() : null,
    banned,
    noUsername,
    creatorsWithoutAgreement: {
      count: lockedCount,
      some: lockedSome.map((u) => ({
        id: String(u._id),
        displayName: u.displayName,
        ...(u.username ? { username: u.username } : {}),
      })),
    },
    inReview,
    lowRatings7,
  };
}

async function computeOverview(range: OverviewRange, now: Date): Promise<AdminOverview> {
  const today = reportDayKey(now);
  const first = shiftDay(today, -(range - 1));
  const todayStart = startOfReportDay(now).getTime();
  const rangeStart = new Date(todayStart - (range - 1) * DAY_MS);
  const week = new Date(todayStart - 6 * DAY_MS);
  const prevWeek = new Date(todayStart - 13 * DAY_MS);
  const windows = { today, d7: shiftDay(today, -6), d30: shiftDay(today, -29) };

  const certifiedIds = await Certificate.distinct('userId', { revokedAt: null });

  const [
    members,
    joined7,
    joinedPrev7,
    onlineNow,
    firstTracked,
    visits,
    learning,
    signups,
    funnelRows,
    recentRows,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ createdAt: { $gte: week } }),
    User.countDocuments({ createdAt: { $gte: prevWeek, $lt: week } }),
    User.countDocuments({ ...CAN_SIGN_IN, lastSeenAt: { $gte: new Date(now.getTime() - ONLINE_WINDOW_MS) } }),
    ActivityDay.findOne({}, { day: 1 }).sort({ day: 1 }).lean(),
    visitorsByDay(first, windows),
    learnersByDay(first, windows),
    User.aggregate<{ _id: string; n: number }>([
      { $match: { createdAt: { $gte: rangeStart } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: REPORT_TIME_ZONE } },
          n: { $sum: 1 },
        },
      },
    ]),
    User.aggregate<AdminOverview['funnel']>([
      { $match: { createdAt: { $gte: rangeStart } } },
      { $project: { _id: 1 } },
      { $lookup: { from: Progress.collection.name, localField: '_id', foreignField: 'userId', as: 'p' } },
      { $unwind: { path: '$p', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: null,
          joined: { $sum: 1 },
          enrolled: countWhere({
            $gt: [{ $add: [arraySize('$p.enrolledPaths'), arraySize('$p.enrolledModules')] }, 0],
          }),
          started: countWhere({
            $or: [
              { $gt: [arraySize('$p.networking'), 0] },
              { $gt: [arraySize('$p.solvedFlags'), 0] },
              mapHasEntries('$p.programming'),
              mapHasEntries('$p.osModules'),
            ],
          }),
          finishedModule: countWhere({ $gt: [arraySize('$p.finishedModules'), 0] }),
          finishedPath: countWhere({ $gt: [arraySize('$p.completedPaths'), 0] }),
          certified: countWhere({ $in: ['$_id', certifiedIds] }),
        },
      },
      { $project: { _id: 0 } },
    ]),
    User.aggregate<{
      _id: unknown;
      displayName: string;
      username?: string;
      avatarUrl?: string;
      role: UserRole;
      seenAt: Date;
    }>([
      // A sign-in is a sighting too, which keeps this list useful from the
      // first day, before anyone has a `lastSeenAt`.
      { $match: CAN_SIGN_IN },
      { $addFields: { seenAt: { $max: ['$lastSeenAt', '$lastLoginAt'] } } },
      { $match: { seenAt: { $type: 'date' } } },
      { $sort: { seenAt: -1, _id: -1 } },
      { $limit: RECENT_LIMIT },
      { $project: { displayName: 1, username: 1, avatarUrl: 1, role: 1, seenAt: 1 } },
    ]),
  ]);

  const trackingSince = firstTracked?.day ?? null;
  const [returning, attention] = await Promise.all([returningCohorts(today, trackingSince, now), attentionNow(now)]);
  const joinedByDay = new Map(signups.map((r) => [r._id, r.n]));
  const days: OverviewDay[] = [];
  for (let i = range - 1; i >= 0; i--) {
    const day = shiftDay(today, -i);
    days.push({
      day,
      visited: trackingSince && day >= trackingSince ? visits.byDay.get(day) ?? 0 : null,
      learned: learning.byDay.get(day) ?? 0,
      joined: joinedByDay.get(day) ?? 0,
    });
  }

  return {
    generatedAt: now.toISOString(),
    timeZone: REPORT_TIME_ZONE,
    range,
    today,
    trackingSince,
    totals: {
      members,
      joined7,
      joinedPrev7,
      active: {
        today: visits.windows.today,
        d7: visits.windows.d7,
        d30: visits.windows.d30,
      },
      learned: {
        today: learning.windows.today,
        d7: learning.windows.d7,
        d30: learning.windows.d30,
      },
      onlineNow,
    },
    days,
    funnel: funnelRows[0] ?? {
      joined: 0,
      enrolled: 0,
      started: 0,
      finishedModule: 0,
      finishedPath: 0,
      certified: 0,
    },
    recent: recentRows.map((r) => ({
      id: String(r._id),
      displayName: r.displayName,
      ...(r.username ? { username: r.username } : {}),
      ...(r.avatarUrl ? { avatarUrl: r.avatarUrl } : {}),
      role: r.role,
      seenAt: new Date(r.seenAt).toISOString(),
    })),
    returning,
    attention,
  };
}

const cache = new Map<string, { at: number; value: Promise<unknown> }>();

/**
 * `compute()`, kept for a minute under `key`. Requests that arrive while it is
 * being worked out share the same answer, and a failure is not kept: the
 * next request tries again.
 */
export function cachedForAMinute<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as Promise<T>;
  const value = compute();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key);
  });
  return value;
}

/** The overview for `range`, at most a minute old. */
export function getAdminOverview(range: OverviewRange): Promise<AdminOverview> {
  return cachedForAMinute(`overview:${range}`, () => computeOverview(range, new Date()));
}
