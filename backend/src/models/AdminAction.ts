import mongoose, { Schema, Document, Types } from 'mongoose';
import { ADMIN_ACTIONS, type AdminActionKind } from '../shared/adminOverview';

/**
 * One thing an administrator did with the admin tools: changed a role, banned
 * someone, awarded XP, withdrew a certificate. The admin dashboard's log reads
 * these (utils/adminLog.ts writes them), so that when there is more than one
 * admin, each can see what the others changed.
 *
 * Names are kept as they were at the time, so the log still reads after a
 * rename. When an account is deleted its name comes off every entry
 * (utils/accountDeletion.ts), as it does from feedback.
 */
export interface IAdminAction extends Document {
  actorId: Types.ObjectId | null;
  actorName: string | null;
  action: AdminActionKind;
  /** The member it was done to. Absent for actions aimed at everybody, like a
   *  leaderboard reset. Null once that member's account is deleted. */
  targetId?: Types.ObjectId | null;
  targetName?: string | null;
  /** A few small facts about the change: the old and new role, the XP and
   *  its reason. Never anything a member wrote about themselves. */
  details: Record<string, unknown>;
  at: Date;
}

/** Kept for a year and a bit, like the other records the dashboard reads. */
export const ADMIN_ACTION_TTL_SECONDS = 400 * 24 * 60 * 60;

const AdminActionSchema = new Schema<IAdminAction>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, maxlength: 160, default: null },
    action: { type: String, enum: [...ADMIN_ACTIONS], required: true },
    targetId: { type: Schema.Types.ObjectId, ref: 'User' },
    targetName: { type: String, maxlength: 160 },
    details: { type: Schema.Types.Mixed, default: {} },
    at: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false, minimize: false }
);

// The log is read newest first, a page at a time.
AdminActionSchema.index({ at: -1, _id: -1 });
// Account deletion finds the entries that name someone.
AdminActionSchema.index({ targetId: 1 }, { sparse: true });
AdminActionSchema.index({ actorId: 1 });
AdminActionSchema.index({ at: 1 }, { expireAfterSeconds: ADMIN_ACTION_TTL_SECONDS });

export default mongoose.model<IAdminAction>('AdminAction', AdminActionSchema);
