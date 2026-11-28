import React from 'react';
import type { OverviewFunnel } from '../../../backend/src/shared/adminOverview';
import { CHART, fmtNum } from './chartKit';

const STAGES: { key: keyof OverviewFunnel; en: string; ar: string }[] = [
  { key: 'joined', en: 'Joined', ar: 'انضموا' },
  { key: 'enrolled', en: 'Enrolled in a path or module', ar: 'سجّلوا في مسار أو وحدة' },
  { key: 'started', en: 'Completed a first lesson', ar: 'أكملوا أول درس' },
  { key: 'finishedModule', en: 'Finished a module', ar: 'أنهوا وحدة' },
  { key: 'finishedPath', en: 'Finished a path', ar: 'أنهوا مسارًا' },
  { key: 'certified', en: 'Earned a certificate', ar: 'حصلوا على شهادة' },
];

function share(part: number, whole: number): string {
  if (!whole || !part) return '0%';
  const pct = (part / whole) * 100;
  return pct < 1 ? '<1%' : `${Math.round(pct)}%`;
}

/**
 * How far the members who joined in the period have got, each stage as a
 * share of everyone who joined. Drawn in HTML rather than SVG: the bars grow
 * from the reading edge, which is the right one in Arabic.
 */
const ReachChart: React.FC<{ funnel: OverviewFunnel; ar: boolean }> = ({ funnel, ar }) => (
  <ol className="space-y-3.5">
    {STAGES.map((s) => {
      const count = funnel[s.key];
      const width = funnel.joined ? Math.max(0, Math.min(100, (count / funnel.joined) * 100)) : 0;
      return (
        <li key={s.key}>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="min-w-0 text-[#d2d7e3]">{ar ? s.ar : s.en}</span>
            <span dir="ltr" className="flex-shrink-0 tabular-nums">
              <span className="font-semibold text-[#f3f6ff]">{fmtNum(count)}</span>
              <span className="ms-2 text-[#9aa5bf]">{share(count, funnel.joined)}</span>
            </span>
          </div>
          <div
            className="mt-1.5 h-3 overflow-hidden rounded-[4px] bg-[#1a2332]"
            role="presentation"
          >
            {width > 0 && (
              <div className="h-full rounded-e-[4px]" style={{ width: `${width}%`, backgroundColor: CHART.learned }} />
            )}
          </div>
        </li>
      );
    })}
  </ol>
);

export default ReachChart;
