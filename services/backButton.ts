/* ─── Hearing Back before the router does ───
 *
 * A page with unsaved work has to stop the browser's Back button long enough to
 * ask (components/creators/studio/useLeaveGuard.ts). Listeners on the window are
 * called in the order they were added, capturing or not, and the router's draws
 * the other page at once. So this one is added when the app loads, ahead of the
 * router's, and does nothing until a page asks it to.
 */

type Holder = (event: PopStateEvent) => void;

let holder: Holder | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (event) => holder?.(event), true);
}

/** Hear every Back and Forward first. Returns what to call when done. */
export function holdBackButton(next: Holder): () => void {
  holder = next;
  return () => {
    if (holder === next) holder = null;
  };
}
