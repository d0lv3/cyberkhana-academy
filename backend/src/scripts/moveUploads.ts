/**
 * Copies files from this server's uploads folder to the R2 buckets: images to
 * the public one, lab files to the private one.
 *
 * Run inside the backend container, where the uploads and the R2_* keys are:
 *
 *   npm run uploads:move                    Report only. Changes nothing.
 *   npm run uploads:move -- --copy          Copy what is missing, then check it.
 *   npm run uploads:move -- --delete-local  Delete local files that are safely stored.
 *
 * Safe to run again at any point. A local file is deleted only when the copy in
 * the bucket has the same size and the same MD5, checked again at that moment.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { headObject, isLabRef, objectStorageEnabled, putObject } from '../utils/objectStorage';
import { UPLOADS_DIR } from '../utils/uploadedFiles';

dotenv.config();

const copy = process.argv.includes('--copy');
const deleteLocal = process.argv.includes('--delete-local');

/** Exactly what routes/uploads.ts writes. Anything else is reported and left alone,
 *  so nothing unexpected can end up in the public bucket. */
const OURS = /^(?:(?:avatars\/)?[a-f0-9]{32}\.(?:png|jpg|webp|gif)|lab-resources\/[a-f0-9]{32}\.[a-z0-9]{1,8})$/;

async function md5Of(file: string): Promise<string> {
  const hash = crypto.createHash('md5');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function isStored(ref: string, size: number, md5: string): Promise<boolean> {
  const remote = await headObject(ref);
  return remote !== null && remote.size === size && remote.md5 === md5;
}

async function listFiles(folder = ''): Promise<string[]> {
  const entries = await fs.promises.readdir(path.join(UPLOADS_DIR, folder), { withFileTypes: true });
  const found = await Promise.all(
    entries.map((e) => (e.isDirectory() ? listFiles(`${folder}${e.name}/`) : [`${folder}${e.name}`]))
  );
  return found.flat();
}

async function main(): Promise<void> {
  if (!objectStorageEnabled()) {
    console.error('The R2_* variables are not all set here, so there is nowhere to copy to.');
    process.exit(2);
  }

  const all = await listFiles();
  const refs = all.filter((ref) => OURS.test(ref));
  const skipped = all.filter((ref) => !OURS.test(ref));
  const labs = refs.filter(isLabRef).length;

  let bytes = 0;
  let stored = 0;
  let copied = 0;
  let deleted = 0;
  const problems: string[] = [];

  for (const ref of refs) {
    const file = path.join(UPLOADS_DIR, ref);
    try {
      const { size } = await fs.promises.stat(file);
      const md5 = await md5Of(file);
      bytes += size;

      let safe = await isStored(ref, size, md5);
      if (!safe && copy) {
        await putObject(ref, file);
        safe = await isStored(ref, size, md5);
        if (!safe) throw new Error('the stored copy does not match');
        copied += 1;
      }
      if (safe) stored += 1;
      if (safe && deleteLocal) {
        await fs.promises.unlink(file);
        deleted += 1;
      }
    } catch (error) {
      problems.push(`${ref}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(`${refs.length} files on this server: ${refs.length - labs} images, ${labs} lab files (${(bytes / 1024 / 1024).toFixed(1)} MB)`);
  console.log(`${stored} safely in the buckets, ${refs.length - stored} not`);
  if (copy) console.log(`${copied} copied now`);
  if (deleteLocal) console.log(`${deleted} deleted from this server`);
  if (skipped.length) console.log(`Left alone, not an upload: ${skipped.join(', ')}`);
  if (problems.length) {
    console.error(`${problems.length} problems:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  if (!copy && !deleteLocal && stored < refs.length) console.log('Nothing was changed. Add --copy to copy them.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
