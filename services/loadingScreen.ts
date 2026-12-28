/**
 * The full-screen loading screen: the `#loader` element in index.html.
 *
 * It is on screen from the page's first paint, before the app has started, and
 * it leaves once nothing is waiting any more. Each wait holds it; the last one
 * to let go is what lets it leave. Timers, not animation frames or `finished`,
 * decide when it goes: a tab in the background runs no frames, and must not be
 * found still covered when it is brought back.
 */

/** Long enough for the next wait to take over from the last one. */
const HANDOVER_MS = 60;
/** The mark fills, then the screen fades off the page behind it. */
const FILL_MS = 260;
const FADE_AFTER_MS = 120;
const FADE_MS = 240;
/** The level that covers the whole mark. Matches `ck-filling` in index.html. */
const FULL = 'translateY(-10%)';

let waiting = 0;
let handover: ReturnType<typeof setTimeout> | undefined;
let gone: ReturnType<typeof setTimeout> | undefined;
let leaving: Animation[] = [];

const screen = () => document.getElementById('loader');

/** Keep the screen up. Returns the release, which may be called more than once. */
export function holdLoadingScreen(label: string): () => void {
  waiting += 1;
  clearTimeout(handover);
  const el = screen();
  if (el) {
    const words = el.querySelector('.ck-words');
    if (words && words.textContent !== label) words.textContent = label;
    comeBack(el);
  }
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    waiting -= 1;
    letGoIfIdle();
  };
}

/** The app is on the page. If nothing is waiting, the screen can go. */
export function letGoIfIdle(): void {
  clearTimeout(handover);
  if (waiting === 0) handover = setTimeout(leave, HANDOVER_MS);
}

function leave(): void {
  const el = screen();
  if (!el || el.hidden || waiting > 0 || gone !== undefined) return;
  const mark = el.querySelector<HTMLElement>('.ck-mark');
  const level = el.querySelector<HTMLElement>('.ck-level');
  // The page underneath is ready, so it takes the clicks from here on.
  el.style.pointerEvents = 'none';

  // A mark nobody has seen yet has nothing to finish.
  const seen = !!mark && Number(getComputedStyle(mark).opacity) > 0.1;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const delay = seen && !still ? FADE_AFTER_MS : 0;
  if (level && delay) {
    leaving.push(
      level.animate([{ transform: getComputedStyle(level).transform }, { transform: FULL }], {
        duration: FILL_MS,
        easing: 'cubic-bezier(0.3, 0, 0.2, 1)',
        fill: 'forwards',
      })
    );
  }
  leaving.push(
    el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], {
      duration: FADE_MS,
      delay,
      easing: 'ease-out',
      fill: 'both',
    })
  );
  gone = setTimeout(() => {
    gone = undefined;
    el.hidden = true;
    el.style.pointerEvents = '';
    leaving.forEach((a) => a.cancel());
    leaving = [];
  }, delay + FADE_MS);
}

/** Something needs the screen again, perhaps while it is on its way out. */
function comeBack(el: HTMLElement): void {
  if (el.hidden) {
    el.hidden = false;
    return;
  }
  if (gone === undefined) return;
  clearTimeout(gone);
  gone = undefined;
  el.style.pointerEvents = '';
  const level = el.querySelector<HTMLElement>('.ck-level');
  const opacity = getComputedStyle(el).opacity;
  const transform = level ? getComputedStyle(level).transform : '';
  leaving.forEach((a) => a.cancel());
  leaving = [];
  // From where it got to, back to where the running animation is by then: with
  // no end given, it lands on whatever that animation shows at the time.
  el.animate([{ opacity }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  level?.animate([{ transform, offset: 0 }], { duration: 500, easing: 'ease-in-out' });
}
