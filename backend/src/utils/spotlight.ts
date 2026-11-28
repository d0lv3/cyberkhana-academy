/* ─── Reading, checking and changing the Spotlight ─── */

import { randomUUID } from 'crypto';
import type { Types } from 'mongoose';
import SiteSpotlight, { SPOTLIGHT_DOC_ID, type ISiteSpotlight } from '../models/SiteSpotlight';
import ContentBucket from '../models/ContentBucket';
import {
  SPOTLIGHT_MAX_DAYS,
  SPOTLIGHT_MESSAGE_MAX,
  type Spotlight,
  type SpotlightLabel,
  type SpotlightRef,
  type StartHere,
} from '../shared/spotlight';
import { isPlainObject, isPublishedItem } from './contentStatus';
import { getXpCatalog } from './xpCatalog';

/* Every member's dashboard asks for this, so it is kept in memory and only
   read again after a write, or after half a minute in case another process
   wrote it. */
const CACHE_MS = 30 * 1000;
let cached: { at: number; doc: Pick<ISiteSpotlight, 'spotlight' | 'startHere'> } | null = null;

export async function readSpotlightDoc(): Promise<Pick<ISiteSpotlight, 'spotlight' | 'startHere'>> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.doc;
  const found = await SiteSpotlight.findById(SPOTLIGHT_DOC_ID).lean();
  const doc = { spotlight: found?.spotlight ?? null, startHere: found?.startHere ?? null };
  cached = { at: Date.now(), doc };
  return doc;
}

function forget(): void {
  cached = null;
}

/** The spotlight as members see it: null once it has ended. No admin id. */
export function liveSpotlight(doc: Pick<ISiteSpotlight, 'spotlight'>, now = new Date()): Spotlight | null {
  const s = doc.spotlight;
  if (!s) return null;
  if (s.endsAt && new Date(s.endsAt) <= now) return null;
  return {
    key: s.key,
    kind: s.kind,
    id: s.id,
    label: s.label,
    message: { en: s.message?.en ?? '', ar: s.message?.ar ?? '' },
    endsAt: s.endsAt ? new Date(s.endsAt).toISOString() : null,
  };
}

export function startHereOf(doc: Pick<ISiteSpotlight, 'startHere'>): StartHere {
  return doc.startHere ? { kind: doc.startHere.kind, id: doc.startHere.id } : { kind: 'fundamentals' };
}

/* ── Text an admin typed ──
 * Shown to every member, so it is kept to one plain line: no control
 * characters, and none of the invisible direction marks that can make text
 * read differently from how it is stored. Real line breaks become spaces. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g;

export function cleanMessage(raw: string): string {
  return raw.replace(/\s+/g, ' ').replace(CONTROL, '').trim().slice(0, SPOTLIGHT_MESSAGE_MAX);
}

/* ── Is it there to be shown? ── */

type Title = { en: string; ar: string };

function titleOf(v: unknown): Title | null {
  if (typeof v === 'string') return v.trim() ? { en: v.trim(), ar: '' } : null;
  if (isPlainObject(v)) {
    const en = typeof v.en === 'string' ? v.en.trim() : '';
    const ar = typeof v.ar === 'string' ? v.ar.trim() : '';
    return en || ar ? { en, ar } : null;
  }
  return null;
}

const list = (v: unknown) => (Array.isArray(v) ? v.filter(isPlainObject) : []);

/**
 * Whether `ref` points at published content, and its title when the server
 * has one. Paths live in the Studio's buckets. Modules are whatever the XP
 * catalog scores, which is every published module plus the built-in ones;
 * a built-in module has no title on the server, so its title is null.
 */
export async function findPublished(ref: SpotlightRef): Promise<{ title: string | null } | null> {
  if (ref.kind === 'path') {
    const docs = await ContentBucket.find({ bucket: 'paths' }).sort({ _id: 1 }).select('items').lean();
    for (const doc of docs) {
      for (const item of list(doc.items)) {
        if (item.id === ref.id && isPublishedItem(item)) {
          const t = titleOf(item.title);
          return { title: t ? t.en || t.ar : null };
        }
      }
    }
    return null;
  }
  const catalog = await getXpCatalog();
  const known = catalog.groups.some((g) => g.source.kind === 'module' && g.contentId === ref.id);
  if (!known) return null;
  const docs = await ContentBucket.find({
    bucket: { $in: ['os-modules', 'cybersecurity-modules', 'standalone-modules'] },
  })
    .select('items')
    .lean();
  for (const doc of docs) {
    for (const item of list(doc.items)) {
      if (item.id === ref.id && isPublishedItem(item)) {
        const t = titleOf(item.title);
        return { title: t ? t.en || t.ar : null };
      }
    }
  }
  return { title: null };
}

/* ── Changing it ── */

export class SpotlightProblem extends Error {}

export interface SpotlightInput extends SpotlightRef {
  label: SpotlightLabel;
  message: { en: string; ar: string };
  endsAt: string | null;
}

/**
 * Put `input` in the spotlight, or take it down with null. Throws a
 * SpotlightProblem, with a message fit to show the admin, when the content is
 * not published or the end date is not a sensible one.
 */
export async function setSpotlight(
  input: SpotlightInput | null,
  by: Types.ObjectId,
  now = new Date()
): Promise<{ title: string | null } | null> {
  if (!input) {
    await SiteSpotlight.updateOne({ _id: SPOTLIGHT_DOC_ID }, { $set: { spotlight: null } }, { upsert: true });
    forget();
    return null;
  }

  let endsAt: Date | null = null;
  if (input.endsAt) {
    endsAt = new Date(input.endsAt);
    if (Number.isNaN(endsAt.getTime())) throw new SpotlightProblem('That end date is not a date.');
    if (endsAt <= now) throw new SpotlightProblem('The end date has to be in the future.');
    if (endsAt.getTime() - now.getTime() > SPOTLIGHT_MAX_DAYS * 24 * 60 * 60 * 1000) {
      throw new SpotlightProblem(`The end date can be at most ${SPOTLIGHT_MAX_DAYS} days away.`);
    }
  }

  const found = await findPublished(input);
  if (!found) throw new SpotlightProblem('That course is not published, so members could not open it.');

  const before = (await SiteSpotlight.findById(SPOTLIGHT_DOC_ID).lean())?.spotlight ?? null;
  // Same course as before: keep the key, so a typo fixed in the message does
  // not bring the card back for everyone who closed it.
  const key = before && before.kind === input.kind && before.id === input.id ? before.key : randomUUID();

  await SiteSpotlight.updateOne(
    { _id: SPOTLIGHT_DOC_ID },
    {
      $set: {
        spotlight: {
          key,
          kind: input.kind,
          id: input.id,
          label: input.label,
          message: { en: cleanMessage(input.message.en), ar: cleanMessage(input.message.ar) },
          endsAt,
          setAt: now,
          setBy: by,
        },
      },
    },
    { upsert: true }
  );
  forget();
  return found;
}

/** Choose where members with nothing started begin. Fundamentals is the
 *  default, stored as null. */
export async function setStartHere(input: StartHere): Promise<{ title: string | null }> {
  if (input.kind === 'fundamentals') {
    await SiteSpotlight.updateOne({ _id: SPOTLIGHT_DOC_ID }, { $set: { startHere: null } }, { upsert: true });
    forget();
    return { title: null };
  }
  const found = await findPublished(input);
  if (!found) throw new SpotlightProblem('That course is not published, so members could not open it.');
  await SiteSpotlight.updateOne(
    { _id: SPOTLIGHT_DOC_ID },
    { $set: { startHere: { kind: input.kind, id: input.id } } },
    { upsert: true }
  );
  forget();
  return found;
}
