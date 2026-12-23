import { useContext, useEffect, useRef } from 'react';
import { UNSAFE_NavigationContext, type NavigateOptions, type To } from 'react-router-dom';
import { holdBackButton } from '../../../services/backButton';

/* ─── Asking before an editor is left ───
 *
 * The router here is a plain HashRouter, which has no way to hold a navigation
 * back (useBlocker needs a data router). There are two ways out of a page, and
 * each is caught where it starts:
 *
 *  - a link, or anything else in the app, goes through the navigator's push and
 *    replace, so those are stood in for while there is something to ask about;
 *  - the browser's own Back and Forward have already moved the address by the
 *    time anyone hears of it. The move is undone, the question asked, and the
 *    move made again if the answer is to go.
 *
 * Closing the tab is a third, and only the browser can ask about that.
 */

type Go = () => void;

interface Options {
  /** There is something to ask about. */
  armed: boolean;
  /** Someone is trying to leave. Call `go` to let them. */
  onAttempt: (go: Go) => void;
  /** Closing the tab now would lose work. */
  warnOnClose: boolean;
}

/** How far along the tab's history this page is. The browser's own count where
 *  it keeps one, since the router does not number an address typed by hand. */
const indexNow = (): number | null => {
  const entry = (window as { navigation?: { currentEntry?: { index?: number } | null } }).navigation?.currentEntry?.index;
  if (typeof entry === 'number' && entry >= 0) return entry;
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' ? idx : null;
};

/** Returns a way past the guard, for the editor's own navigation. */
export function useLeaveGuard({ armed, onAttempt, warnOnClose }: Options): { pass: (go: Go) => void } {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const attempt = useRef(onAttempt);
  attempt.current = onAttempt;
  const open = useRef(false);

  const pass = useRef((go: Go) => {
    open.current = true;
    try {
      go();
    } finally {
      // Left open: a Back that was let through arrives later, as an event. The
      // next thing to arm the guard shuts it again.
      setTimeout(() => {
        open.current = false;
      }, 400);
    }
  }).current;

  useEffect(() => {
    if (!armed) return;
    const { push, replace } = navigator;
    const here = indexNow();
    let undoing = false;

    navigator.push = (to: To, state?: unknown, opts?: NavigateOptions) => {
      if (open.current) push.call(navigator, to, state, opts);
      else attempt.current(() => pass(() => push.call(navigator, to, state, opts)));
    };
    navigator.replace = (to: To, state?: unknown, opts?: NavigateOptions) => {
      if (open.current) replace.call(navigator, to, state, opts);
      else attempt.current(() => pass(() => replace.call(navigator, to, state, opts)));
    };

    const onPop = (event: PopStateEvent) => {
      if (undoing) {
        undoing = false;
        event.stopImmediatePropagation();
        return;
      }
      if (open.current) return;
      const there = indexNow();
      event.stopImmediatePropagation();
      undoing = true;
      if (here !== null && there !== null && there !== here) {
        window.history.go(here - there);
        attempt.current(() => pass(() => window.history.go(there - here)));
      } else {
        // An address typed by hand: a new entry the router has not numbered.
        const target = window.location.hash;
        window.history.go(-1);
        attempt.current(() =>
          pass(() => {
            window.location.hash = target;
          })
        );
      }
    };
    const letBackGo = holdBackButton(onPop);

    return () => {
      navigator.push = push;
      navigator.replace = replace;
      letBackGo();
    };
  }, [armed, navigator, pass]);

  useEffect(() => {
    if (!warnOnClose) return;
    const onClose = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onClose);
    return () => window.removeEventListener('beforeunload', onClose);
  }, [warnOnClose]);

  return { pass };
}
