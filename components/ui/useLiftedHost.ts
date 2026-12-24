import { useLayoutEffect, useRef, useState } from 'react';

/**
 * An element that sits where its owner was put, or at the end of the page while
 * it is lifted, for something that can be opened over the whole screen.
 *
 * The panels around it can be sticky or layered, and nothing inside such a panel
 * can rise above what covers the panel itself, whatever its z-index: in the
 * Studio the sidebar and the editor's header stayed on top. A list that spaces
 * its children also pushes a fixed one down from the top of the screen.
 *
 * The element is moved rather than drawn again, so whatever is running inside
 * carries on. It takes the reading direction with it, because the app sets that
 * on a wrapper and the end of the page is outside it.
 *
 * Render into `host` with createPortal, inside an element that has `slotRef`.
 */
export function useLiftedHost(lifted: boolean, dir: 'ltr' | 'rtl') {
  const slotRef = useRef<HTMLDivElement>(null);
  const [host] = useState(() => {
    const el = document.createElement('div');
    el.style.display = 'contents';
    return el;
  });
  useLayoutEffect(() => {
    host.dir = dir;
  }, [host, dir]);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    (lifted ? document.body : slotRef.current)?.appendChild(host);
    // Moving an element drops the focus inside it.
    if (focused instanceof HTMLElement && host.contains(focused)) focused.focus({ preventScroll: true });
  }, [host, lifted]);
  useLayoutEffect(() => () => host.remove(), [host]);
  return { slotRef, host };
}
