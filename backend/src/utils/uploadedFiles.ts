import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';
import {
  attachmentHeader,
  deleteObject,
  isLabRef,
  objectStorageEnabled,
  publicImageUrl,
  putObject,
  signedDownloadUrl,
} from './objectStorage';
import { logger } from './logger';

/* ── Uploaded files, wherever they are ──
 *
 * New uploads go to the buckets (utils/objectStorage.ts). Files from before
 * that may still be on this server's disk, so every lookup tries the disk first
 * and the buckets second, and links already saved in lessons keep working. */

export const UPLOADS_DIR = process.env.UPLOADS_DIR || path.resolve(__dirname, '../../uploads');
export const LAB_RESOURCES_DIR = path.join(UPLOADS_DIR, 'lab-resources');
export const AVATARS_DIR = path.join(UPLOADS_DIR, 'avatars');
for (const dir of [LAB_RESOURCES_DIR, AVATARS_DIR]) fs.mkdirSync(dir, { recursive: true });

/** How long a lab download link works. Long enough for a slow connection to start again. */
const LINK_LIFETIME_SECONDS = 60 * 60;

const IMAGE_NAME = /^[a-f0-9]{32}\.(?:png|jpg|webp|gif)$/;
const LAB_FILE_NAME = /^[a-f0-9]{32}\.[a-z0-9]{1,8}$/;

const onDisk = (ref: string): Promise<boolean> =>
  fs.promises.stat(path.join(UPLOADS_DIR, ref)).then((s) => s.isFile(), () => false);

/**
 * Moves a file multer has just received to its bucket, so the server keeps no
 * copy, and returns the URL to save with the content. Throws if the bucket will
 * not take it, leaving nothing behind. Without buckets the file stays on disk.
 *
 * `base` is this server's public address: lab files are always reached through
 * it, because that is where the sign-in check happens.
 */
export async function storeUpload(ref: string, base: string, originalName?: string): Promise<string> {
  const viaServer = `${base}/uploads/${ref}`;
  if (!objectStorageEnabled()) return viaServer;
  const file = path.join(UPLOADS_DIR, ref);
  try {
    await putObject(ref, file, originalName);
  } finally {
    await fs.promises.unlink(file).catch(() => undefined);
  }
  return isLabRef(ref) ? viaServer : publicImageUrl(ref);
}

/** Deletes a file from the disk and its bucket. Returns whether there was anything to ask for. */
export async function removeUpload(ref: string): Promise<boolean> {
  const local = await fs.promises.unlink(path.join(UPLOADS_DIR, ref)).then(
    () => true,
    (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return false;
      throw err;
    }
  );
  if (!objectStorageEnabled()) return local;
  await deleteObject(ref);
  return true;
}

/** GET /uploads/:filename, and /uploads/avatars/:filename for profile pictures.
 *  Links from before images had their own address. */
export async function sendImage(req: Request, res: Response, folder: '' | 'avatars/' = ''): Promise<void> {
  const name = folder + req.params.filename;
  if (!IMAGE_NAME.test(req.params.filename)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  // Relaxed so the frontend's origin can embed the image. Browsers check it on the redirect too.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (await onDisk(name)) {
    // A profile picture can be taken down, so copies of one are kept for a day at most.
    res.sendFile(name, { root: UPLOADS_DIR, ...(folder ? { maxAge: '1d' } : { maxAge: '365d', immutable: true }) });
    return;
  }
  if (!objectStorageEnabled()) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.redirect(publicImageUrl(name));
}

/**
 * Sends one lab file as a download. Decides nothing about who may have it: the
 * route checks that first.
 *
 * Everything is an opaque attachment. These files come from creators rather
 * than from us, and a document shown inline from our own origin can script
 * against it, so the browser saves the bytes and never interprets them.
 */
export async function sendLabFile(res: Response, filename: string, downloadName?: string): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!LAB_FILE_NAME.test(filename)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const ref = `lab-resources/${filename}`;
  try {
    if (await onDisk(ref)) {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', attachmentHeader(downloadName));
      res.sendFile(ref, { root: UPLOADS_DIR, cacheControl: false });
      return;
    }
    if (!objectStorageEnabled()) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.redirect(await signedDownloadUrl(ref, LINK_LIFETIME_SECONDS, downloadName));
  } catch (err) {
    logger.error('upload.download_failed', { file: ref, error: String(err) });
    res.status(502).json({ error: 'The file could not be opened. Please try again.' });
  }
}
