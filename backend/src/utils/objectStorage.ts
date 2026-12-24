import fs from 'fs';
import { AwsClient } from 'aws4fetch';
import { logger } from './logger';

/* ── File storage (Cloudflare R2) ──
 *
 * Uploads live in two buckets rather than on the server's disk:
 *
 *   images      The public bucket, read straight from R2_PUBLIC_URL. Pages
 *               embed them, so they never go through this server. Members'
 *               profile pictures are here too, in a folder of their own.
 *   lab files   The private bucket. Reached only through a link this server
 *               signs, after it has checked who is asking.
 *
 * A file is named by its `ref`: its path under the old uploads folder, which is
 * `<32 hex>.<ext>` for an image, `lab-resources/<32 hex>.<ext>` for a lab file
 * and `avatars/<32 hex>.webp` for a profile picture. Every URL still contains
 * `/uploads/<ref>`, which is how account deletion finds the files a member's
 * content uses.
 *
 * With no R2_* variables set, everything stays on the local disk. That is what
 * local development uses, and it means a deploy without keys changes nothing.
 */

const REQUIRED = [
  'R2_ENDPOINT',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_PRIVATE_BUCKET',
  'R2_PUBLIC_BUCKET',
  'R2_PUBLIC_URL',
] as const;

const LAB_PREFIX = 'lab-resources/';
export const isLabRef = (ref: string): boolean => ref.startsWith(LAB_PREFIX);
const isAvatarRef = (ref: string): boolean => ref.startsWith('avatars/');

/** What a browser may render from the public bucket. Everything else is a download. */
const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

const trimSlashes = (url: string): string => url.replace(/\/+$/, '');

let client: AwsClient | null | undefined;

function getClient(): AwsClient | null {
  if (client !== undefined) return client;

  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length) {
    // All unset is a choice; some unset is a mistake worth shouting about.
    if (missing.length < REQUIRED.length) logger.error('storage.incomplete_config', { missing });
    return (client = null);
  }
  return (client = new AwsClient({
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    service: 's3',
    region: 'auto',
    retries: 3,
  }));
}

export const objectStorageEnabled = (): boolean => getClient() !== null;

function requireClient(): AwsClient {
  const current = getClient();
  if (!current) throw new Error('Object storage is not configured');
  return current;
}

/** The private bucket is shared with the platform, so the Academy keeps to its own folder there. */
function objectUrl(ref: string): string {
  const [bucket, key] = isLabRef(ref)
    ? [process.env.R2_PRIVATE_BUCKET, `academy/${ref}`]
    : [process.env.R2_PUBLIC_BUCKET, `uploads/${ref}`];
  return `${trimSlashes(process.env.R2_ENDPOINT!)}/${bucket}/${key}`;
}

/** Where anyone can read a stored image. */
export const publicImageUrl = (ref: string): string => `${trimSlashes(process.env.R2_PUBLIC_URL!)}/uploads/${ref}`;

/** Always a download, never something a browser renders. */
export function attachmentHeader(name?: string): string {
  if (!name) return 'attachment';
  const ascii = name.replace(/[^A-Za-z0-9._-]+/g, '_') || 'file';
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** The headers stored with a file, so they hold however it is reached. */
function storedHeaders(ref: string, downloadName?: string): Record<string, string> {
  const type = isLabRef(ref) ? undefined : IMAGE_TYPES[ref.split('.').pop() ?? ''];
  if (type) {
    // A profile picture can be taken down, so copies of one are kept for a day at most.
    const cache = isAvatarRef(ref) ? 'public, max-age=86400' : 'public, max-age=2592000, immutable';
    return { 'Content-Type': type, 'Cache-Control': cache };
  }
  return { 'Content-Type': 'application/octet-stream', 'Content-Disposition': attachmentHeader(downloadName) };
}

/** Uploads a file from disk without loading it into memory. */
export async function putObject(ref: string, localPath: string, downloadName?: string): Promise<void> {
  const res = await requireClient().fetch(objectUrl(ref), {
    method: 'PUT',
    headers: storedHeaders(ref, downloadName),
    body: await fs.openAsBlob(localPath),
  });
  const detail = await res.text();
  if (!res.ok) throw new Error(`Storage refused the upload (${res.status}): ${detail.slice(0, 200)}`);
}

/** Size and MD5 of a stored file, or null when there is none by that name.
 *  For a file sent in one request, which all of ours are, the ETag is its MD5. */
export async function headObject(ref: string): Promise<{ size: number; md5: string } | null> {
  const res = await requireClient().fetch(objectUrl(ref), { method: 'HEAD' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Storage lookup failed (${res.status})`);
  const md5 = (res.headers.get('etag') || '').replace(/^W\/|"/g, '').toLowerCase();
  return { size: Number(res.headers.get('content-length')), md5 };
}

export async function deleteObject(ref: string): Promise<void> {
  const res = await requireClient().fetch(objectUrl(ref), { method: 'DELETE' });
  await res.text();
  if (!res.ok && res.status !== 404) throw new Error(`Storage delete failed (${res.status})`);
}

/** A link that downloads one file and stops working after `expiresInSeconds`.
 *  `downloadName` replaces the name stored with the file. */
export async function signedDownloadUrl(ref: string, expiresInSeconds: number, downloadName?: string): Promise<string> {
  const url = new URL(objectUrl(ref));
  url.searchParams.set('X-Amz-Expires', String(expiresInSeconds));
  if (downloadName) url.searchParams.set('response-content-disposition', attachmentHeader(downloadName));
  const signed = await requireClient().sign(url.toString(), { method: 'GET', aws: { signQuery: true } });
  // URL writes a space in a query as `+`, which not every S3 server reads back as a space.
  return signed.url.replace(/\+/g, '%20');
}
