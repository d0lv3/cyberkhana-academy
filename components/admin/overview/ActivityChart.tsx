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

const H = 240;
const M = { top: 22, right: 12, bottom: 26, left: 40 };

interface Props {
  days: OverviewDay[];
  trackingSince: string | null;
  ar: boolean;
}

/**
 * Members per day, two lines: who opened the Academy, and who completed
 * something. The first only exists from the day tracking began, and the line
 * starts there rather than pretending the days before were empty.
 */
const ActivityChart: React.FC<Props> = ({ days, trackingSince, ar }) => {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const n = days.length;
  const { active, setActive, handlers } = useChartCursor(n);

  const labels = {
    visited: ar ? 'فتحوا الأكاديمية' : 'Opened the Academy',
    learned: ar ? 'أكملوا نشاطًا' : 'Completed something',
  };

  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = H - M.top - M.bottom;
  const max = Math.max(0, ...days.map((d) => Math.max(d.visited ?? 0, d.learned)));
  const { top, ticks } = niceScale(max);
  const x = (i: number) => M.left + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v: number) => M.top + plotH - (v / top) * plotH;

  const learnedPath = days.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.learned)}`).join('');
  let visitedPath = '';
  let drawing = false;
  days.forEach((d, i) => {
    if (d.visited === null) {
      drawing = false;
      return;
    }
    visitedPath += `${drawing ? 'L' : 'M'}${x(i)},${y(d.visited)}`;
    drawing = true;
  });

  // Where tracking began, if that is inside the range and not its first day.
  const startIndex = trackingSince ? days.findIndex((d) => d.day === trackingSince) : -1;
  const xTicks = tickIndices(n, width < 480 ? 3 : 5);

  const pointAt = (clientX: number, target: SVGSVGElement) => {
    const rect = target.getBoundingClientRect();
    const i = Math.round(((clientX - rect.left - M.left) / Math.max(1, plotW)) * (n - 1));
    setActive(Math.max(0, Math.min(n - 1, i)));
  };

  const hovered = active !== null ? days[active] : null;
  const last = days[n - 1];
  const rangeLabel = ar ? `آخر ${n} يومًا` : `the last ${n} days`;

  return (
    <div>
      {/* Legend: always present for two series, and the identity channel that
          does not depend on telling the colours apart. */}
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#d2d7e3]">
        {(['visited', 'learned'] as const).map((k) => (
          <li key={k} className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ backgroundColor: CHART[k] }} />
            {labels[k]}
          </li>
        ))}
      </ul>

      <div ref={wrapRef} className="relative" style={{ height: H }}>
        {width > 0 && n > 0 && (
          <svg
            width={width}
            height={H}
            role="img"
            tabIndex={0}
            aria-label={
              ar
                ? `النشاط اليومي خلال ${rangeLabel}. استخدم مفاتيح الأسهم لقراءة كل يوم.`
                : `Daily activity over ${rangeLabel}. Use the arrow keys to read each day.`
            }
            className="block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[#3987e5]/60"
            /* Time runs left to right in both languages, and text-anchor is
               logical, so the SVG keeps LTR for its labels to sit right. */
            style={{ direction: 'ltr' }}
            onPointerMove={(e) => pointAt(e.clientX, e.currentTarget)}
            onPointerDown={(e) => pointAt(e.clientX, e.currentTarget)}
            onPointerLeave={() => setActive(null)}
            {...handlers}
          >
            {/* grid and y axis */}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={CHART.grid} strokeWidth={1} />
                <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10} fill={CHART.axis} className="tabular-nums">
                  {fmtTick(t)}
                </text>
              </g>
            ))}

            {/* x axis dates */}
            {xTicks.map((i, k) => (
              <text
                key={i}
                x={x(i)}
                y={H - 8}
                textAnchor={k === 0 ? 'start' : k === xTicks.length - 1 ? 'end' : 'middle'}
                fontSize={10}
                fill={CHART.axis}
              >
                {fmtDay(days[i].day, ar, { day: 'numeric', month: 'short' })}
              </text>
            ))}

            {/* where visit tracking began */}
            {startIndex > 0 && (
              <g>
                <line x1={x(startIndex)} x2={x(startIndex)} y1={M.top - 4} y2={M.top + plotH} stroke={CHART.crosshair} strokeWidth={1} />
                <text
                  x={x(startIndex) + (x(startIndex) > M.left + plotW / 2 ? -6 : 6)}
                  y={M.top - 8}
                  textAnchor={x(startIndex) > M.left + plotW / 2 ? 'end' : 'start'}
                  fontSize={10}
                  fill={CHART.axis}
                >
                  {ar ? 'بدء عدّ الزيارات' : 'Visits counted from here'}
                </text>
              </g>
            )}

            <path d={learnedPath} fill="none" stroke={CHART.learned} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {visitedPath && (
              <path d={visitedPath} fill="none" stroke={CHART.visited} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            )}

            {/* end markers, ringed in the surface so they read over the lines */}
            {active === null && (
              <>
                <circle cx={x(n - 1)} cy={y(last.learned)} r={4} fill={CHART.learned} stroke={CHART.surface} strokeWidth={2} />
                {last.visited !== null && (
                  <circle cx={x(n - 1)} cy={y(last.visited)} r={4} fill={CHART.visited} stroke={CHART.surface} strokeWidth={2} />
                )}
              </>
            )}

            {/* crosshair */}
            {hovered && active !== null && (
              <g>
                <line x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + plotH} stroke={CHART.crosshair} strokeWidth={1} />
                <circle cx={x(active)} cy={y(hovered.learned)} r={4} fill={CHART.learned} stroke={CHART.surface} strokeWidth={2} />
                {hovered.visited !== null && (
                  <circle cx={x(active)} cy={y(hovered.visited)} r={4} fill={CHART.visited} stroke={CHART.surface} strokeWidth={2} />
                )}
              </g>
            )}
          </svg>
        )}

        {hovered && active !== null && (
          <ChartTooltip
            x={x(active)}
            width={width}
            title={fmtDay(hovered.day, ar, { weekday: 'short', day: 'numeric', month: 'short' })}
            rows={[
              {
                color: CHART.visited,
                value: hovered.visited === null ? (ar ? 'لم يُعدّ' : 'n/a') : fmtNum(hovered.visited),
                label: hovered.visited === null ? (ar ? 'قبل بدء العدّ' : 'before counting began') : labels.visited,
              },
              { color: CHART.learned, value: fmtNum(hovered.learned), label: labels.learned },
            ]}
          />
        )}
      </div>

      <ChartTable
        ar={ar}
        caption={ar ? 'النشاط اليومي' : 'Daily activity'}
        columns={[ar ? 'اليوم' : 'Day', labels.visited, labels.learned]}
        rows={[...days].reverse().map((d) => [
          fmtDay(d.day, ar, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
          d.visited === null ? (ar ? 'لم يُعدّ' : 'n/a') : fmtNum(d.visited),
          fmtNum(d.learned),
        ])}
      />
    </div>
  );
};

export default ActivityChart;
