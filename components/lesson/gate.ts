/** Marks the part of a lesson that has to be passed: spread it on the element. */
export const gateTarget = { 'data-lesson-gate': '' } as const;

/** Bring that part into view, once the page has drawn whatever was just asked
 *  of it. */
export function scrollToGate(): void {
  requestAnimationFrame(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .querySelector('[data-lesson-gate]')
      ?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
  });
}
