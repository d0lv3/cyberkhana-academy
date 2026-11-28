/* ─── Who has been here, and on which days ───
 *
 * `lastLoginAt` only moves at a Google sign-in, and a session lasts a week, so
 * a member who opens the Academy every day can still show a login from days
 * ago. This keeps the two things the admin dashboard actually needs:
 *
 *   - `User.lastSeenAt`: the last signed-in request, to within a few minutes;
 *   - an `ActivityDay` row for each day a member turned up.
 *
 * Both are written from `authenticate`, which every signed-in request passes,
 * at most once every few minutes per member, and never in the request's way.
 */

import mongoose from 'mongoose';
import User, { type IUser } from '../models/User';
import ActivityDay from '../models/ActivityDay';
import { logger } from './logger';

/**
 * The clock the dashboard's days run on. Most of the Academy is in Iraq, where
 * "today" starts three hours before it does in UTC: on a UTC clock an evening
 * session after 21:00 would be counted on the next day. Iraq keeps no daylight
 * saving, so every day here is exactly 24 hours long.
 *
 * A Node built without full timezone data would reject the zone and stop
 * the server at startup, so a zone it does not know falls back to UTC, with
 * a warning: the days are then three hours off, not the whole server down.
 */
function usableZone(zone: string): string {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zone });
    return zone;
  } catch {
    logger.warn('activity.time_zone_unavailable', { zone, using: 'UTC' });
    return 'UTC';
  }
}
export const REPORT_TIME_ZONE = usableZone('Asia/Baghdad');

/** How stale `lastSeenAt` may get before a request refreshes it. */
export const SEEN_REFRESH_MS = 5 * 60 * 1000;

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: REPORT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const clockFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: REPORT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function partsOf(format: Intl.DateTimeFormat, date: Date): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of format.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

/** The reporting day `date` falls on, as 'YYYY-MM-DD'. */
export function reportDayKey(date: Date): string {
  const p = partsOf(dayFormat, date);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** The moment the reporting day containing `date` began. */
export function startOfReportDay(date: Date): Date {
  const p = partsOf(clockFormat, date);
  // What the reporting clock reads, taken as if it were UTC, minus the real
  // instant, is the zone's offset at that moment.
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const offset = asUtc - Math.floor(date.getTime() / 1000) * 1000;
  return new Date(Date.UTC(p.year, p.month - 1, p.day) - offset);
}

/**
 * Note that `user` made a signed-in request just now.
 *
 * Skipped in memory when `lastSeenAt` is recent and from today, which is
 * almost every request. Otherwise one conditional update decides it: a page
 * load fires several requests at once, all carrying the same stale value, and
 * only the one whose update lands goes on to record the day. That keeps the
 * day's row to a single write, and the unique index catches anything else.
 *
 * Never throws. A missed stamp costs the dashboard a few minutes of accuracy,
 * and a failure here must not cost a member their request.
 */
export async function recordSeen(user: IUser, now = new Date()): Promise<void> {
  try {
    const cutoff = new Date(Math.max(now.getTime() - SEEN_REFRESH_MS, startOfReportDay(now).getTime()));
    const last = user.lastSeenAt;
    if (last && last >= cutoff) return;
    /* With the database away, Mongoose would hold the write in its buffer
       and fail it ten seconds later, once per request. A missed stamp is
       cheaper than a pile of those. */
    if (mongoose.connection.readyState !== 1) return;

    const stamped = await User.updateOne(
      {
        _id: user._id,
        $or: [{ lastSeenAt: { $exists: false } }, { lastSeenAt: { $lt: cutoff } }],
      },
      { $set: { lastSeenAt: now } }
    );
    if (stamped.modifiedCount !== 1) return;

    await ActivityDay.updateOne(
      { userId: user._id, day: reportDayKey(now) },
      { $setOnInsert: { at: now } },
      { upsert: true }
    );
  } catch (err) {
    // A duplicate key means another request recorded the day first.
    if ((err as { code?: number }).code === 11000) return;
    logger.warn('activity.record_failed', { userId: String(user._id), error: String(err) });
  }
}
