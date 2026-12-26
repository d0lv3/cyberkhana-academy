import React from 'react';

/* ─── The dashboard's plain parts ───
 *
 * The islands, the climb and the skill matrix are the page's drawings. The rest
 * is set in type: one heading, one bar and two buttons, used the same way
 * wherever they appear.
 *
 * Colour says one thing each. Lime is the button to press, green is work done,
 * and a level keeps the colour of its emblem.
 */

export const primaryButton =
  'inline-flex w-full items-center justify-center rounded-xl bg-[#9fef00] px-6 py-3 text-sm font-bold text-[#0d1117] transition-colors hover:bg-[#8dd900] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9fef00]/60 sm:w-auto touch:min-h-tap';

export const secondaryButton =
  'inline-flex w-full min-w-0 items-center justify-center gap-2 rounded-xl border border-[#263248] px-5 py-3 text-sm font-semibold text-[#d2d7e3] transition-colors hover:border-[#8592ad] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 sm:w-auto touch:min-h-tap';

/** A quiet word that does something, beside a heading or a line of text. */
export const TextButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className = '', ...rest }) => (
  <button
    type="button"
    {...rest}
    className={`-mx-2 -my-1 flex-shrink-0 rounded-md px-2 py-1 text-sm font-medium text-[#8592ad] transition-colors hover:text-[#f3f6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 touch:min-h-tap ${className}`}
  />
);

export const Bar: React.FC<{ pct: number; className?: string }> = ({ pct, className = '' }) => (
  <span className={`block h-1.5 overflow-hidden rounded-full bg-[#1b2539] ${className}`} aria-hidden>
    <span className="block h-full rounded-full bg-[#00a859] transition-[width] duration-500" style={{ width: `${Math.min(100, pct)}%` }} />
  </span>
);

/** A titled column under a hairline. */
export const Panel: React.FC<{ title: string; action?: React.ReactNode; className?: string; tourId?: string; children: React.ReactNode }> = ({
  title,
  action,
  className = '',
  tourId,
  children,
}) => (
  <section data-tour-id={tourId} className={`min-w-0 border-t border-[#263248] pt-5 ${className}`}>
    <div className="flex items-baseline justify-between gap-4">
      <h2 className="text-base font-bold text-[#f3f6ff]">{title}</h2>
      {action}
    </div>
    <div className="mt-4">{children}</div>
  </section>
);
