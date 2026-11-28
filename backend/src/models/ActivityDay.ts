import mongoose, { Schema, Document, Types } from 'mongoose';

/**
 * One row per member per day they used the Academy: the record the admin
 * dashboard counts active members from (utils/activity.ts writes it).
 *
 * It holds nothing but who and which day. No pages, no times beyond the
 * day, no device or address: the Privacy Policy promises no analytics, and a
 * count of active days is all the dashboard needs to answer "how many people
 * came back".
 */
export interface IActivityDay extends Document {
  userId: Types.ObjectId;
  /** The day as 'YYYY-MM-DD', on the Academy's reporting clock
   *  (REPORT_TIME_ZONE in utils/activity.ts). */
  day: string;
  /** When the row was written. Only here so the TTL index below can expire
   *  it; nothing reads it. */
  at: Date;
}

/** How long a day is kept: a year and a bit, the same horizon as the streak
 *  record (utils/studyDays.ts), so a twelve-month chart always has its data. */
export const ACTIVITY_DAY_TTL_SECONDS = 400 * 24 * 60 * 60;

const ActivityDaySchema = new Schema<IActivityDay>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    at: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

/* One row per member per day, which is also what makes recording a day safe
   to repeat: a second write for the same pair is a no-op upsert. Day first, so
   "everyone active between these days" is a range scan on the index alone. */
ActivityDaySchema.index({ day: 1, userId: 1 }, { unique: true });
// Account deletion removes a member's rows by user.
ActivityDaySchema.index({ userId: 1 });
ActivityDaySchema.index({ at: 1 }, { expireAfterSeconds: ACTIVITY_DAY_TTL_SECONDS });

export default mongoose.model<IActivityDay>('ActivityDay', ActivityDaySchema);
