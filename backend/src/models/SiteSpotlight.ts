import mongoose, { Schema, Document, Types } from 'mongoose';
import { SPOTLIGHT_KINDS, SPOTLIGHT_LABELS, type SpotlightKind, type SpotlightLabel } from '../shared/spotlight';

/**
 * The Academy's one Spotlight and its "start here" pick, in a single document
 * (_id 'academy'). Only admins write it (routes/admin.ts); every member reads
 * it through routes/spotlight.ts.
 */
export interface ISiteSpotlight extends Document<string> {
  spotlight: {
    key: string;
    kind: SpotlightKind;
    id: string;
    label: SpotlightLabel;
    message: { en: string; ar: string };
    endsAt: Date | null;
    setAt: Date;
    setBy: Types.ObjectId | null;
  } | null;
  /** Null means the default: Fundamentals. */
  startHere: { kind: SpotlightKind; id: string } | null;
  updatedAt: Date;
}

export const SPOTLIGHT_DOC_ID = 'academy';

const SiteSpotlightSchema = new Schema<ISiteSpotlight>(
  {
    _id: { type: String, default: SPOTLIGHT_DOC_ID },
    spotlight: {
      type: new Schema(
        {
          key: { type: String, required: true, maxlength: 64 },
          kind: { type: String, enum: [...SPOTLIGHT_KINDS], required: true },
          id: { type: String, required: true, maxlength: 160 },
          label: { type: String, enum: [...SPOTLIGHT_LABELS], required: true },
          message: {
            en: { type: String, default: '', maxlength: 400 },
            ar: { type: String, default: '', maxlength: 400 },
          },
          endsAt: { type: Date, default: null },
          setAt: { type: Date, required: true },
          setBy: { type: Schema.Types.ObjectId, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
    startHere: {
      type: new Schema(
        {
          kind: { type: String, enum: [...SPOTLIGHT_KINDS], required: true },
          id: { type: String, required: true, maxlength: 160 },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  { timestamps: true, versionKey: false }
);

export default mongoose.model<ISiteSpotlight>('SiteSpotlight', SiteSpotlightSchema);
