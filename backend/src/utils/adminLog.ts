/* ─── The admin log: writing it, reading it, forgetting a name ─── */

import { Types } from 'mongoose';
import AdminAction from '../models/AdminAction';
import type { IUser } from '../models/User';
import type { AdminActionKind, AdminLogEntry } from '../shared/adminOverview';
import { logger } from './logger';

const ADMIN_LOG_PAGE = 50;

/**
 * Record that `actor` did `action`, to `target` if it was aimed at someone.
 *
 * Called after the change has been saved, and never throws: the change has
 * happened whether or not the log could be written, and the server log
 * (logger.info in each route) still has it if this fails.
 */
export async function recordAdminAction(
  actor: IUser,
  action: AdminActionKind,
  /** Who it was done to; null for an action aimed at everybody, and
   *  'deleted' when it was done to an account that no longer exists. */
  target: { _id: unknown; displayName?: string } | 'deleted' | null,
  details: Record<string, unknown> = {}
): Promise<void> {
  try {
    await AdminAction.create({
      actorId: actor._id,
      actorName: actor.displayName,
      action,
      ...(target === 'deleted'
        ? { targetId: null, targetName: null }
        : target
          ? { targetId: target._id, targetName: target.displayName ?? null }
          : {}),
      details,
      at: new Date(),
    });
  } catch (err) {
    logger.error('admin_log.write_failed', { action, by: String(actor._id), error: String(err) });
  }
}

/** Where the next page starts: the last entry's time and id, so entries that
 *  share a millisecond are neither repeated nor skipped. */
function cursorOf(at: Date, id: unknown): string {
  return `${at.toISOString()}_${String(id)}`;
}

function parseCursor(raw: string): { at: Date; id: Types.ObjectId } | null {
  const [iso, id] = raw.split('_');
  const at = new Date(iso);
  if (Number.isNaN(at.getTime()) || !id || !Types.ObjectId.isValid(id)) return null;
  return { at, id: new Types.ObjectId(id) };
}

/** A page of the log, newest first, starting after `cursor` when given.
 *  Returns null for a cursor that is not one this function made. */
export async function readAdminLog(
  cursor?: string
): Promise<{ entries: AdminLogEntry[]; next: string | null } | null> {
  const after = cursor ? parseCursor(cursor) : undefined;
  if (after === null) return null;
  const rows = await AdminAction.find(
    after ? { $or: [{ at: { $lt: after.at } }, { at: after.at, _id: { $lt: after.id } }] } : {}
  )
    .sort({ at: -1, _id: -1 })
    .limit(ADMIN_LOG_PAGE + 1)
    .lean();
  const page = rows.slice(0, ADMIN_LOG_PAGE);
  const last = page[page.length - 1];
  return {
    entries: page.map((r) => ({
      id: String(r._id),
      at: r.at.toISOString(),
      action: r.action,
      actor: r.actorId ? { id: String(r.actorId), name: r.actorName ?? '' } : null,
      // Absent: aimed at nobody. Null: aimed at an account since deleted.
      ...(r.targetId !== undefined
        ? { target: r.targetId ? { id: String(r.targetId), name: r.targetName ?? '' } : null }
        : {}),
      details: r.details ?? {},
    })),
    next: rows.length > ADMIN_LOG_PAGE && last ? cursorOf(last.at, last._id) : null,
  };
}

/** Take a deleted account's name and id off every entry that has them. The
 *  entries stay, so the log still says what each admin did. */
export async function forgetInAdminLog(userId: Types.ObjectId): Promise<void> {
  await AdminAction.updateMany({ targetId: userId }, { $set: { targetId: null, targetName: null } });
  await AdminAction.updateMany({ actorId: userId }, { $set: { actorId: null, actorName: null } });
}
