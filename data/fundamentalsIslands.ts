import type { TrackKey } from '../services/progressService';

/* ─── The islands, in the order the Fundamentals page lays them out ───
 *
 * One name and one address for each, read by the trail at the top of every
 * page, the way on at the end of a course, and the Continue strip. The page
 * that draws the islands keeps its own list, because it also needs to know
 * where each one stands.
 */

export type IslandKey = 'programming' | 'operating-systems' | 'networking';

export interface Island {
  key: IslandKey;
  trackKey: TrackKey;
  route: string;
  title: { en: string; ar: string };
}

export const ISLANDS: Island[] = [
  { key: 'programming', trackKey: 'programming', route: '/fundamentals/programming', title: { en: 'Programming', ar: 'البرمجة' } },
  { key: 'operating-systems', trackKey: 'os', route: '/fundamentals/operating-systems', title: { en: 'Operating Systems', ar: 'أنظمة التشغيل' } },
  { key: 'networking', trackKey: 'networking', route: '/fundamentals/networking', title: { en: 'Networking', ar: 'الشبكات' } },
];

export const islandOf = (key: string): Island | undefined => ISLANDS.find((i) => i.key === key);
