import type { TestCase } from '../../../data/programming/types';

/* ─── How a challenge's own solution did on its own tests ───
 *
 * Running it takes a compiler, so it happens in the editor, when asked for. The
 * outcome is remembered on this device, next to a fingerprint of the code and
 * the tests it was about. That lets Home say which challenge is failing itself,
 * and lets an editor opened again know that nothing has changed since it passed.
 */

export interface SolutionRun {
  /** What was run. A result about other code says nothing about this code. */
  of: string;
  failed: number;
  total: number;
}

const KEY = 'creator-solution-runs';
const MAX_KEPT = 200;

const read = (): [string, SolutionRun][] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? (parsed as [string, SolutionRun][]) : [];
  } catch {
    return [];
  }
};

/** Short, and different whenever the code or a test is. */
export function fingerprint(language: string, solution: string, tests: Pick<TestCase, 'input' | 'expectedOutput'>[]): string {
  const text = JSON.stringify([language, solution, tests.map((t) => [t.input ?? '', t.expectedOutput])]);
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  }
  return `${text.length}-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

export function rememberRun(conceptId: string, run: SolutionRun): void {
  try {
    const kept = read().filter(([id]) => id !== conceptId);
    kept.push([conceptId, run]);
    localStorage.setItem(KEY, JSON.stringify(kept.slice(-MAX_KEPT)));
  } catch {
    /* storage unavailable: it is run again next time */
  }
}

/** The outcome for exactly this code and these tests, if it was ever run here. */
export function lastRun(conceptId: string | null, of: string): SolutionRun | null {
  if (!conceptId) return null;
  const found = read().find(([id]) => id === conceptId)?.[1];
  return found && found.of === of ? found : null;
}
