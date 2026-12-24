import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { useLang } from '../../../contexts/LangContext';

/* ─── The Studio's controls ───
 * Three buttons and a menu, the same size on every page, so a control never has
 * to be learned twice. All of them are 44px tall: the Studio is used on phones.
 */

const base =
  'inline-flex min-h-[44px] select-none items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#00a859] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1117] disabled:cursor-default disabled:opacity-50';

export const btnPrimary = `${base} bg-[#007a42] px-[18px] text-white enabled:hover:bg-[#006a39] [&:is(a)]:hover:bg-[#006a39]`;
export const btnSecond = `${base} border border-[#263248] bg-[#1a2332] px-4 text-[#d2d7e3] hover:border-[#354562] hover:bg-[#202b3e]`;
export const btnQuiet = `${base} px-3 text-[#b4bcd0] hover:bg-[#182235] hover:text-[#f3f6ff]`;

export const cardCls = 'rounded-2xl border border-[#263248] bg-[#121a2a]';
export const controlCls =
  'min-h-[44px] rounded-[10px] border border-[#263248] bg-[#0a0f18] text-sm text-[#d2d7e3] outline-none transition-colors placeholder:text-[#7c8aa6] focus:border-[#00a859]/60';

/** Close on a press outside, or on Escape, which hands focus back. */
export function useDismiss(open: boolean, box: React.RefObject<{ contains: (node: Node) => boolean } | null>, close: (byKeyboard: boolean) => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const onPress = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) closeRef.current(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closeRef.current(true);
    };
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, box]);
}

/** What a window over the page owes the keyboard: focus goes into it, stays in
 *  it, and goes back where it was. Escape closes it, unless a question asked
 *  from inside it is still open on top. */
export function useWindow(open: boolean, box: React.RefObject<HTMLElement | null>, close: () => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>('[data-first-focus]') ?? box.current;
    first?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('[role="alertdialog"]')) return;
      if (event.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !box.current) return;
      const stops = Array.from(
        box.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select, textarea, [contenteditable="true"], [tabindex="0"]')
      ).filter((el) => el.offsetParent !== null);
      if (!stops.length) return;
      const [head, tail] = [stops[0], stops[stops.length - 1]];
      const at = document.activeElement;
      if (event.shiftKey && (at === head || at === box.current)) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && at === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [open, box]);
}

export interface MenuAction {
  id: string;
  label: string;
  icon: React.ElementType;
  iconColor?: string;
  run: () => void | Promise<unknown>;
  /** Deletes, and anything else that takes something away. */
  danger?: boolean;
  disabled?: boolean;
}

interface MenuProps {
  actions: MenuAction[];
  /** The button that opens it. */
  trigger: (props: {
    ref: React.RefObject<HTMLButtonElement | null>;
    open: boolean;
    'aria-haspopup': 'menu';
    'aria-expanded': boolean;
    'aria-controls': string | undefined;
    onClick: () => void;
    onKeyDown: (event: React.KeyboardEvent) => void;
  }) => React.ReactNode;
  className?: string;
  width?: number;
  /** Which edge of the button the menu lines up with. */
  align?: 'start' | 'end';
  /** Laid over the page rather than inside its box, for a button in something
   *  that scrolls and would cut the menu off. */
  floating?: boolean;
}

/** A menu, worked with the arrow keys once it is open, as menus are. */
export const Menu: React.FC<MenuProps> = ({ actions, trigger, className = '', width = 212, align = 'end', floating = false }) => {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [place, setPlace] = useState<React.CSSProperties>({});
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = useCallback((giveFocusBack: boolean) => {
    setOpen(false);
    if (giveFocusBack) button.current?.focus();
  }, []);
  const area = useMemo(
    () => ({ current: { contains: (node: Node) => !!box.current?.contains(node) || !!panel.current?.contains(node) } }),
    []
  );
  useDismiss(open, area, close);
  useEffect(() => {
    if (!open || !floating) return;
    const onScroll = () => close(false);
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [open, floating, close]);

  /* Opens upward where there is no room below it. On a phone the bar along the
     bottom of the screen takes some of that room. */
  useLayoutEffect(() => {
    if (!open || !panel.current || !button.current) return;
    const spot = button.current.getBoundingClientRect();
    const bar = document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect().height ?? 0;
    const below = window.innerHeight - bar - spot.bottom;
    const upward = below < panel.current.offsetHeight + 12 && spot.top > panel.current.offsetHeight + 80;
    setUp(upward);
    if (floating) {
      const rtl = getComputedStyle(button.current).direction === 'rtl';
      const wanted = (align === 'end') === rtl ? spot.left : spot.right - panel.current.offsetWidth;
      setPlace({
        left: Math.max(12, Math.min(wanted, window.innerWidth - panel.current.offsetWidth - 12)),
        ...(upward ? { bottom: window.innerHeight - spot.top + 6 } : { top: spot.bottom + 6 }),
      });
    }
    panel.current.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true });
  }, [open, floating, align]);

  const onMenuKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Tab') {
      close(false);
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const items: HTMLElement[] = Array.from(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (at + step + items.length) % items.length;
    items[next].focus();
  };

  if (!actions.length) return null;
  const list = (
    <div
      ref={panel}
      id={id}
      role="menu"
      onKeyDown={onMenuKey}
      style={floating ? { width, ...place } : { width }}
      className={`max-w-[calc(100vw-2rem)] rounded-[14px] border border-[#2f3d57] bg-[#0e1522] p-1.5 text-start shadow-[0_18px_40px_rgba(0,0,0,0.5)] ${
        floating
          ? 'fixed z-[70]'
          : `absolute ${align === 'end' ? 'end-0' : 'start-0'} ${up ? 'bottom-[calc(100%+6px)]' : 'top-[calc(100%+6px)]'}`
      }`}
    >
      {actions.map((action) => (
        <button
          key={action.id}
          type="button"
          role="menuitem"
          disabled={action.disabled}
          onClick={() => {
            close(true);
            void action.run();
          }}
          className={`flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-start text-sm font-medium outline-none transition-colors disabled:opacity-50 ${
            action.danger
              ? 'text-[#ff9a9a] hover:bg-red-500/10 focus-visible:bg-red-500/10'
              : 'text-[#d2d7e3] hover:bg-[#182235] focus-visible:bg-[#182235]'
          }`}
        >
          <action.icon size={17} aria-hidden className="flex-shrink-0" style={action.iconColor ? { color: action.iconColor } : undefined} />
          <span>{action.label}</span>
        </button>
      ))}
    </div>
  );
  return (
    <div ref={box} className={`relative ${open ? 'z-30' : ''} ${className}`}>
      {trigger({
        ref: button,
        open,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? id : undefined,
        onClick: () => setOpen((v) => !v),
        onKeyDown: (event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        },
      })}
      {open && (floating ? createPortal(list, document.body) : list)}
    </div>
  );
};

/** The three dots at the end of a row. */
export const MoreMenu: React.FC<{ actions: MenuAction[]; of: string; className?: string; floating?: boolean }> = ({ actions, of, className, floating }) => {
  const { lang } = useLang();
  return (
    <Menu
      actions={actions}
      className={className}
      floating={floating}
      trigger={({ open, ...props }) => (
        <button
          type="button"
          {...props}
          aria-label={lang === 'ar' ? `خيارات ${of}` : `More for ${of}`}
          className={`flex h-11 w-11 items-center justify-center rounded-[10px] outline-none transition-colors hover:bg-[#1f2a3e] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859] ${
            open ? 'bg-[#1f2a3e] text-[#f3f6ff]' : 'text-[#9aa5bf]'
          }`}
        >
          <MoreHorizontal size={18} aria-hidden />
        </button>
      )}
    />
  );
};

/** A row of choices where one is always on, each with how many it holds. */
export function Segments<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="scroll-x flex max-w-full gap-1 overflow-x-auto rounded-xl border border-[#263248] bg-[#0b1019] p-1">
      {options.map((option) => {
        const on = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.id)}
            className={`inline-flex min-h-[40px] flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-[9px] px-3.5 text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#00a859] ${
              on ? 'bg-[#1f2a3e] text-[#f3f6ff]' : 'text-[#9aa5bf] hover:text-[#d2d7e3]'
            }`}
          >
            {option.label}
            {option.count !== undefined && <span className="font-medium text-[#9aa5bf]">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A question or a small form over the page. */
export const Dialog: React.FC<{
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
  role?: 'dialog' | 'alertdialog';
}> = ({ label, onClose, children, width = 440, role = 'dialog' }) => {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current;
    first?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (!panel.current) return;
      // A confirmation opened on top of this one answers its own keys.
      if (document.activeElement && document.activeElement !== document.body && !panel.current.contains(document.activeElement)) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const stops = Array.from(
        panel.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]):not([type="file"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
      if (!stops.length) return;
      const at = document.activeElement;
      if (event.shiftKey && (at === stops[0] || at === panel.current)) {
        event.preventDefault();
        stops[stops.length - 1].focus();
      } else if (!event.shiftKey && at === stops[stops.length - 1]) {
        event.preventDefault();
        stops[0].focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 sm:p-5">
      <div aria-hidden className="absolute inset-0 bg-[#05080d]/70" onClick={onClose} />
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        style={{ maxWidth: width }}
        className="custom-scrollbar relative max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-[18px] border border-[#2f3d57] bg-[#121a2a] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.55)] outline-none"
      >
        {children}
      </div>
    </div>
  );
};
