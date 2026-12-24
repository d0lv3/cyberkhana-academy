import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import User, { IUser } from '../models/User';
import AvatarReview from '../models/AvatarReview';
import { AVATARS_DIR, removeUpload, storeUpload } from './uploadedFiles';
import { logger } from './logger';

/* ── Profile pictures members upload ──
 *
 * What a member sends is never what gets stored. It is opened as a picture, cut
 * to a small square and written out again as WebP, so only the pixels survive:
 * no location, no camera details, nothing hidden after the end of the image.
 * The file is named here, at random, and says nothing about whose it is.
 *
 * `User.avatarFile` is the ref of the picture an account uploaded, and is the
 * only thing that says who owns a file. It is set and cleared together with
 * `avatarUrl`, in one update, and only by this module: a picture is deleted
 * because the account that owned it let go of it, never because of a URL. */

/** The most the server will receive. The profile page shrinks a photo before
 *  sending it, so this is met with plenty to spare. */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/** Stored width and height. The largest place one is shown is 112px wide. */
const AVATAR_PX = 384;

/** The most pixels to open. A small file can claim to be an enormous picture,
 *  and opening one takes four bytes of memory for every pixel. */
const MAX_PIXELS = 12_000_000;

/** Shown through a picture's transparent parts: the plate the built-in avatars
 *  are drawn on. Mirrored in services/avatarImage.ts. */
const PLATE = '#0b1220';

/** How long a new picture has to be claimed by an account. */
const REVIEW_AFTER_MS = 60 * 60 * 1000;
const SWEEP_EVERY_MS = 15 * 60 * 1000;

const PROBLEMS = {
  AVATAR_TYPE: { status: 415, error: 'Only JPEG, PNG and WebP pictures are allowed' },
  AVATAR_UNREADABLE: { status: 422, error: 'This picture is damaged and could not be opened' },
  AVATAR_DIMENSIONS: { status: 422, error: 'This picture has too many pixels' },
  AVATAR_UNAVAILABLE: { status: 503, error: 'Pictures cannot be uploaded right now' },
} as const;

export class AvatarProblem extends Error {
  readonly status: number;
  constructor(readonly code: keyof typeof PROBLEMS) {
    super(PROBLEMS[code].error);
    this.status = PROBLEMS[code].status;
  }
}

/** Whether the bytes begin like one of the three formats we open. Checked first,
 *  so nothing else is ever handed to the decoder, whatever the file is called. */
function looksLikePicture(bytes: Buffer): boolean {
  const starts = (hex: string) => bytes.subarray(0, hex.length / 2).toString('hex') === hex;
  return (
    starts('ffd8ff') ||
    starts('89504e470d0a1a0a') ||
    (starts('52494646') && bytes.subarray(8, 12).toString('latin1') === 'WEBP')
  );
}

/* Loaded when first needed and not when the server starts. It is a native
   module, and one that will not load must cost members their uploads, not the
   whole Academy. */
type Decoder = (typeof import('sharp'))['default'];
let decoder: Promise<Decoder> | undefined;
function loadDecoder(): Promise<Decoder> {
  decoder ??= import('sharp').then(
    ({ default: sharp }) => {
      // One small picture at a time needs neither more threads nor a cache.
      sharp.concurrency(1);
      sharp.cache(false);
      return sharp;
    },
    (err) => {
      logger.error('avatar.decoder_unavailable', { error: String(err) });
      throw new AvatarProblem('AVATAR_UNAVAILABLE');
    }
  );
  return decoder;
}

/** Pictures are opened one after another, which caps the memory they can use
 *  however many arrive together. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
}

/** The small square picture to store, made from what a member sent. */
export async function makeAvatar(sent: Buffer): Promise<Buffer> {
  if (!looksLikePicture(sent)) throw new AvatarProblem('AVATAR_TYPE');
  const sharp = await loadDecoder();
  return inTurn(async () => {
    try {
      const { width, height } = await sharp(sent, { limitInputPixels: false }).metadata();
      if (width * height > MAX_PIXELS) throw new AvatarProblem('AVATAR_DIMENSIONS');
      return await sharp(sent, { limitInputPixels: MAX_PIXELS })
        .autoOrient()
        .resize(AVATAR_PX, AVATAR_PX, { fit: 'cover' })
        .flatten({ background: PLATE })
        .webp({ quality: 82 })
        .timeout({ seconds: 10 })
        .toBuffer();
    } catch (err) {
      throw err instanceof AvatarProblem ? err : new AvatarProblem('AVATAR_UNREADABLE');
    }
  });
}

/* ── Which picture an account shows ── */

/** Look at this picture again later (models/AvatarReview.ts). */
const reviewLater = (file: string) =>
  AvatarReview.updateOne(
    { file },
    { $set: { dueAt: new Date(Date.now() + REVIEW_AFTER_MS) } },
    { upsert: true }
  );

/** Delete a picture its account has let go of. If storage will not take the
 *  deletion now, the sweep tries again until it does. */
async function discard(file: string): Promise<void> {
  try {
    await AvatarReview.updateOne({ file }, { $set: { dueAt: new Date() } }, { upsert: true });
    await removeUpload(file);
    await AvatarReview.deleteOne({ file });
  } catch (err) {
    logger.warn('avatar.remove_failed', { file, error: String(err) });
  }
}

/** Delete a picture unless an account uses it. */
async function discardIfUnused(file: string): Promise<void> {
  if (await User.exists({ avatarFile: file })) await AvatarReview.deleteOne({ file });
  else await discard(file);
}

/**
 * Point an account at another picture, and delete the upload it had.
 *
 * One update that hands back what was there before, so when two changes land
 * together each deletes exactly the file it replaced. Returns false when the
 * account is not there to change. `user` is brought up to date for the reply.
 */
async function show(user: IUser, picture: { url?: string; file?: string }, only: object = {}): Promise<boolean> {
  if (user.avatarFile) await reviewLater(user.avatarFile);
  const set = { ...(picture.url ? { avatarUrl: picture.url } : {}), ...(picture.file ? { avatarFile: picture.file } : {}) };
  const unset = { ...(picture.url ? {} : { avatarUrl: 1 }), ...(picture.file ? {} : { avatarFile: 1 }) };
  const before = await User.findOneAndUpdate(
    { _id: user._id, ...only },
    { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { new: false }
  )
    .select('avatarFile')
    .lean();
  if (!before) return false;

  user.set('avatarUrl', picture.url);
  user.set('avatarFile', picture.file);
  if (before.avatarFile && before.avatarFile !== picture.file) await discard(before.avatarFile);
  return true;
}

/** Store a picture from makeAvatar and show it on this account. Throws, leaving
 *  the old picture in place and nothing new behind, if any step fails. */
export async function uploadAvatar(user: IUser, picture: Buffer, base: string): Promise<string> {
  const name = `${crypto.randomBytes(16).toString('hex')}.webp`;
  const file = `avatars/${name}`;
  await reviewLater(file);
  try {
    await fs.promises.writeFile(path.join(AVATARS_DIR, name), picture, { flag: 'wx' });
    const url = await storeUpload(file, base);
    // Banned, or asked to be deleted, while the picture was on its way.
    const shown = await show(user, { url, file }, { isBanned: false, deletionScheduledFor: { $exists: false } });
    if (!shown) throw new Error('The account is no longer available');
    return url;
  } catch (err) {
    await discardIfUnused(file).catch(() => undefined);
    throw err;
  }
}

/** Whether a member may pick this in the profile form: nothing, a built-in
 *  avatar, or their own Google photo. An upload comes through uploadAvatar, so
 *  nobody can point their account at someone else's file or at another site. */
export const mayChooseAvatar = (user: IUser, value: string): boolean =>
  value === '' || /^avatar:[a-z0-9-]{1,40}$/.test(value) || (!!user.googlePhotoUrl && value === user.googlePhotoUrl);

/** Show something other than an upload: '' for the initial. */
export async function chooseAvatar(user: IUser, value: string): Promise<void> {
  if (!(await show(user, { url: value || undefined }))) throw new Error('The account is no longer available');
}

/** The upload of an account that has just been deleted goes with it. Its review
 *  is booked first, so the file still goes if the server stops in between. */
export async function deleteWithAvatar(user: IUser, deleteAccount: () => Promise<unknown>): Promise<void> {
  const file = user.avatarFile;
  if (file) await reviewLater(file);
  await deleteAccount();
  if (file) await discard(file);
}

/* ── The sweep ── */

let sweeping = false;

export async function sweepAvatars(now = new Date()): Promise<void> {
  if (sweeping) return;
  sweeping = true;
  try {
    const due = await AvatarReview.find({ dueAt: { $lte: now } }).sort({ dueAt: 1 }).limit(200).lean();
    for (const { file } of due) await discardIfUnused(file);
  } finally {
    sweeping = false;
  }
}

/** Says at once if pictures cannot be opened here, then sweeps now and again
 *  every SWEEP_EVERY_MS. */
export function startAvatarSweep(): void {
  loadDecoder().catch(() => undefined);
  const run = () => {
    sweepAvatars().catch((err) => logger.error('avatar.sweep_failed', { error: String(err) }));
  };
  run();
  setInterval(run, SWEEP_EVERY_MS).unref();
}
