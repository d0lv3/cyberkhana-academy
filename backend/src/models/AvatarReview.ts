import mongoose, { Schema } from 'mongoose';

/* ── Pictures to look at again ──
 *
 * One row for each stored profile picture that may be nobody's by `dueAt`: one
 * that has just been written, and one that has just been replaced or removed.
 * When it comes due, the picture is deleted if no account uses it, and the row
 * goes either way (utils/avatars.ts). So a server stopped half way through an
 * upload, or a storage that would not answer, never leaves a picture behind. */
export interface IAvatarReview {
  /** The picture's ref: `avatars/<32 hex>.webp`. */
  file: string;
  dueAt: Date;
}

const AvatarReviewSchema = new Schema<IAvatarReview>(
  {
    file: { type: String, required: true, unique: true },
    dueAt: { type: Date, required: true, index: true },
  },
  { versionKey: false }
);

export default mongoose.model<IAvatarReview>('AvatarReview', AvatarReviewSchema);
