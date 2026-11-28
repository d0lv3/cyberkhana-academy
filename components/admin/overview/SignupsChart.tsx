import React from 'react';
import type { OverviewDay } from '../../../backend/src/shared/adminOverview';
import {
  CHART,
  ChartTable,
  ChartTooltip,
  fmtDay,
  fmtNum,
  fmtTick,
  niceScale,
  tickIndices,
  useChartCursor,
  useElementWidth,
} from './chartKit';

const H = 200;
const M = { top: 18, right: 8, bottom: 26, left: 36 };
/** Above this many days, a column per day is thinner than a hairline, so the
 *  chart counts by week instead. */
const DAILY_LIMIT = 90;

interface Bucket {
  from: string;
  to: string;
  count: number;
}

/** Days into weeks ending today, so the last column is always a full week. */
function bucketize(days: OverviewDay[]): Bucket[] {
  if (days.length <= DAILY_LIMIT) return days.map((d) => ({ from: d.day, to: d.day, count: d.joined }));
  const out: Bucket[] = [];
  for (let end = days.length - 1; end >= 0; end -= 7) {
    const start = Math.max(0, end - 6);
    const slice = days.slice(start, end + 1);
    out.unshift({ from: slice[0].day, to: slice[slice.length - 1].day, count: slice.reduce((s, d) => s + d.joined, 0) });
  }
  return out;
}

/** A column with a rounded top and a square foot on the baseline. */
function columnPath(x0: number, yTop: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return [
    `M${x0},${yTop + h}`,
    `V${yTop + r}`,
    `A${r},${r} 0 0 1 ${x0 + r},${yTop}`,
    `H${x0 + w - r}`,
    `A${r},${r} 0 0 1 ${x0 + w},${yTop + r}`,
    `V${yTop + h}`,
    'Z',
  ].join('');
}

const SignupsChart: React.FC<{ days: OverviewDay[]; ar: boolean }> = ({ days, ar }) => {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const buckets = bucketize(days);
  const weekly = days.length > DAILY_LIMIT;
  const n = buckets.length;
  const { active, setActive, handlers } = useChartCursor(n);

  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = H - M.top - M.bottom;
  const max = Math.max(0, ...buckets.map((b) => b.count));
  const { top, ticks } = niceScale(max);
  const slot = n ? plotW / n : 0;
  // A 2px surface gap between neighbours, and never wider than 24px.
  const barW = Math.max(1, Math.min(24, slot - 2));
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const cx = (i: number) => M.left + slot * (i + 0.5);
  const peak = max > 0 ? buckets.findIndex((b) => b.count === max) : -1;
  const xTicks = tickIndices(n, width < 420 ? 3 : 4);

  const label = (b: Bucket, long = false) =>
    weekly
      ? ar
        ? `${fmtDay(b.from, ar, { day: 'numeric', month: 'short' })} إلى ${fmtDay(b.to, ar, { day: 'numeric', month: 'short' })}`
        : `${fmtDay(b.from, ar, { day: 'numeric', month: 'short' })} to ${fmtDay(b.to, ar, { day: 'numeric', month: 'short' })}`
      : fmtDay(b.from, ar, long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });

  const hovered = active !== null ? buckets[active] : null;
  const unit = (c: number) => (ar ? 'أعضاء جدد' : c === 1 ? 'new member' : 'new members');

  return (
    <div>
      <div ref={wrapRef} className="relative" style={{ height: H }}>
        {width > 0 && n > 0 && (
          <svg
            width={width}
            height={H}
            role="img"
            tabIndex={0}
            aria-label={
              ar
                ? `الأعضاء الجدد ${weekly ? 'في كل أسبوع' : 'في كل يوم'}. استخدم مفاتيح الأسهم للقراءة.`
                : `New members per ${weekly ? 'week' : 'day'}. Use the arrow keys to read each one.`
            }
            className="block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[#d95926]/60"
            style={{ direction: 'ltr' }}
            onPointerLeave={() => setActive(null)}
            {...handlers}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={CHART.grid} strokeWidth={1} />
                <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10} fill={CHART.axis} className="tabular-nums">
                  {fmtTick(t)}
                </text>
              </g>
            ))}

            {xTicks.map((i, k) => (
              <text
                key={i}
                x={cx(i)}
                y={H - 8}
                textAnchor={k === 0 ? 'start' : k === xTicks.length - 1 ? 'end' : 'middle'}
                fontSize={10}
                fill={CHART.axis}
              >
                {fmtDay(buckets[i].from, ar, { day: 'numeric', month: 'short' })}
              </text>
            ))}

            {buckets.map((b, i) =>
              b.count > 0 ? (
                <path
                  key={b.from}
                  d={columnPath(cx(i) - barW / 2, y(b.count), barW, M.top + plotH - y(b.count))}
                  fill={active === i ? CHART.joinedHover : CHART.joined}
                />
              ) : null
            )}

            {/* The one direct label: the busiest column. */}
            {peak >= 0 && active === null && (
              <text
                x={cx(peak)}
                y={y(max) - 6}
                textAnchor={cx(peak) < M.left + 24 ? 'start' : cx(peak) > width - M.right - 24 ? 'end' : 'middle'}
                fontSize={10}
                fontWeight={600}
                fill="#d2d7e3"
                className="tabular-nums"
              >
                {fmtNum(max)}
              </text>
            )}

            {/* Hit targets: the whole slot, top to bottom, not the painted column. */}
            {buckets.map((b, i) => (
              <rect
                key={`hit-${b.from}`}
                x={M.left + slot * i}
                y={M.top}
                width={slot}
                height={plotH}
                fill="transparent"
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
              />
            ))}
          </svg>
        )}

        {hovered && active !== null && (
          <ChartTooltip
            x={cx(active)}
            width={width}
            title={label(hovered, true)}
            rows={[{ color: CHART.joined, value: fmtNum(hovered.count), label: unit(hovered.count) }]}
          />
        )}
      </div>

      <ChartTable
        ar={ar}
        caption={ar ? 'الأعضاء الجدد' : 'New members'}
        columns={[weekly ? (ar ? 'الأسبوع' : 'Week') : ar ? 'اليوم' : 'Day', ar ? 'أعضاء جدد' : 'New members']}
        rows={[...buckets].reverse().map((b) => [label(b, true), fmtNum(b.count)])}
      />
    </div>
  );
};

export default SignupsChart;
