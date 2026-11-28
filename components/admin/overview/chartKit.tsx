import React, { useLayoutEffect, useRef, useState } from 'react';

/* ─── What the admin dashboard's charts share ───
 *
 * Colours, scales, date and number formats, the hover readout and the table
 * view. The charts are drawn by hand in SVG: three small charts do not justify
 * a charting library in the bundle every learner downloads.
 */

/** Chart colours, on the card surface (#121a2a). The three series hues were
 *  checked for lightness, chroma, colour-blind separation and contrast against
 *  that surface; blue and green share a chart, orange stands alone. */
export const CHART = {
  surface: '#121a2a',
  grid: '#223049',
  crosshair: '#3a4a66',
  axis: '#8390ac',
  visited: '#3987e5',
  learned: '#00a859',
  joined: '#d95926',
  joinedHover: '#ef7a4b',
} as const;

/** Dates on this page: Arabic month names with Latin digits, so the dates and
 *  the counts beside them read in one set of numerals. */
export const dateLocale = (ar: boolean) => (ar ? 'ar-u-nu-latn' : 'en-GB');

export const fmtNum = (n: number) => n.toLocaleString('en-US');

/** A 'YYYY-MM-DD' key as a date. The key already is the day, so it is read
 *  and printed in UTC, never shifted by the viewer's own zone. */
export function fmtDay(key: string, ar: boolean, opts: Intl.DateTimeFormatOptions): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString(dateLocale(ar), { timeZone: 'UTC', ...opts });
}

/** `delta` days from a day key (the same arithmetic as shared/streak.ts). */
export function shiftDayKey(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

/** A y axis for counts: about `target` steps of 1, 2 or 5 times a power of
 *  ten, never a fraction of a member. */
export function niceScale(max: number, target = 4): { top: number; ticks: number[] } {
  const rough = Math.max(max, 1) / target;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow);
  const top = Math.max(step, Math.ceil(Math.max(max, 1) / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return { top, ticks };
}

/** Compact tick text: 950, 1,200, 12K. */
export function fmtTick(n: number): string {
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  return fmtNum(n);
}

/** Indices for `count` evenly spaced x labels across `n` points. */
export function tickIndices(n: number, count: number): number[] {
  if (n <= 1) return [0];
  const c = Math.min(count, n);
  return Array.from(new Set(Array.from({ length: c }, (_, k) => Math.round((k * (n - 1)) / (c - 1)))));
}

/** The width of an element, kept current as it resizes. */
export function useElementWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/**
 * Arrow-key reading for a chart: Left and Right step through the points,
 * Home and End jump to either end. The chart's SVG keeps `direction: ltr`
 * (time runs left to right in both languages), so Left is always earlier.
 */
export function useChartCursor(n: number) {
  const [active, setActive] = useState<number | null>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!n) return;
    const at = active ?? n - 1;
    const next =
      e.key === 'ArrowLeft' ? at - 1
      : e.key === 'ArrowRight' ? at + 1
      : e.key === 'Home' ? 0
      : e.key === 'End' ? n - 1
      : null;
    if (next === null) return;
    e.preventDefault();
    setActive(Math.max(0, Math.min(n - 1, next)));
  };
  return {
    active,
    setActive,
    handlers: {
      onKeyDown,
      onFocus: () => setActive((a) => a ?? n - 1),
      onBlur: () => setActive(null),
    },
  };
}

/** The hover readout. Placed by its x in the chart, kept inside the card. */
export const ChartTooltip: React.FC<{
  x: number;
  width: number;
  title: string;
  rows: { color: string; value: string; label: string }[];
}> = ({ x, width, title, rows }) => {
  const TIP_W = 236;
  const left = Math.max(0, Math.min(width - TIP_W, x - TIP_W / 2));
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-0 z-10 rounded-lg border border-[#263248] bg-[#0d1421]/95 px-3 py-2 shadow-xl"
      style={{ left, width: TIP_W }}
    >
      <p className="text-[11px] text-[#9aa5bf]">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="mt-1 flex items-center gap-2 text-xs">
          <span aria-hidden className="h-0.5 w-3 flex-shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
          <span className="font-semibold text-[#f3f6ff] tabular-nums">{r.value}</span>
          <span className="min-w-0 truncate text-[#9aa5bf]">{r.label}</span>
        </p>
      ))}
    </div>
  );
};

/** Every value a chart shows, as a table, for reading without hovering. */
export const ChartTable: React.FC<{
  ar: boolean;
  caption: string;
  columns: string[];
  rows: (string | number)[][];
}> = ({ ar, caption, columns, rows }) => (
  <details className="group mt-3">
    <summary className="inline-flex cursor-pointer select-none items-center gap-1 rounded text-[11px] font-semibold text-[#8592ad] hover:text-[#d2d7e3] touch:min-h-tap">
      {ar ? 'عرض كجدول' : 'Show as table'}
    </summary>
    <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-[#263248]">
      <table className="w-full text-start text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-[#1a2332] text-[#9aa5bf]">
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col" className="px-3 py-2 text-start font-semibold">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#263248]/60 text-[#d2d7e3]">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j} className={`px-3 py-1.5 ${j ? 'tabular-nums' : ''}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </details>
);
