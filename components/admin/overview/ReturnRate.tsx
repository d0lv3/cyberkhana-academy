import React, { useState } from 'react';
import { RETURN_WEEKS, type ReturnCohort } from '../../../backend/src/shared/adminOverview';
import { CHART, fmtDay, fmtNum } from './chartKit';

type Basis = 'learned' | 'visited';

/** A cell's wash: the basis colour, stronger as more of the cohort came back.
 *  The number is printed in every cell, so the shade only helps the eye. */
function wash(color: string, share: number): string {
  const alpha = Math.round((0.1 + 0.7 * Math.max(0, Math.min(1, share))) * 255);
  return `${color}${alpha.toString(16).padStart(2, '0')}`;
}

/**
 * Of the members who joined in each 7-day block, how many came back in their
 * first, second, fourth and eighth week. Two ways to count "came back":
 * completed something (history from the start) or opened the Academy (only
 * since visits were first counted).
 */
const ReturnRate: React.FC<{ cohorts: ReturnCohort[]; ar: boolean }> = ({ cohorts, ar }) => {
  const [basis, setBasis] = useState<Basis>('learned');
  const color = basis === 'learned' ? CHART.learned : CHART.visited;
  const range = (c: ReturnCohort) =>
    ar
      ? `${fmtDay(c.from, ar, { day: 'numeric', month: 'short' })} إلى ${fmtDay(c.to, ar, { day: 'numeric', month: 'short' })}`
      : `${fmtDay(c.from, ar, { day: 'numeric', month: 'short' })} to ${fmtDay(c.to, ar, { day: 'numeric', month: 'short' })}`;

  return (
    <div>
      <div role="group" aria-label={ar ? 'طريقة العدّ' : 'What counts as coming back'} className="mb-4 inline-flex rounded-lg border border-[#263248] bg-[#0d1421] p-1">
        {(['learned', 'visited'] as const).map((b) => (
          <button
            key={b}
            type="button"
            aria-pressed={basis === b}
            onClick={() => setBasis(b)}
            className={`min-h-9 rounded-md px-3 text-xs font-semibold transition-colors touch:min-h-tap ${
              basis === b ? 'bg-[#1a2332] text-[#f3f6ff]' : 'text-[#8592ad] hover:text-[#d2d7e3]'
            }`}
          >
            {b === 'learned' ? (ar ? 'أكملوا نشاطًا' : 'Completed something') : ar ? 'فتحوا الأكاديمية' : 'Opened the Academy'}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-separate border-spacing-1 text-xs">
          <caption className="sr-only">
            {ar ? 'نسبة العائدين من كل دفعة من الأعضاء الجدد' : 'Share of each week of new members who came back'}
          </caption>
          <thead>
            <tr className="text-[#9aa5bf]">
              <th scope="col" className="px-2 py-1.5 text-start font-semibold">{ar ? 'انضموا' : 'Joined'}</th>
              <th scope="col" className="px-2 py-1.5 text-end font-semibold">{ar ? 'العدد' : 'Members'}</th>
              {RETURN_WEEKS.map((w) => (
                <th key={w} scope="col" className="px-2 py-1.5 text-center font-semibold">
                  {ar ? `الأسبوع ${w}` : `Week ${w}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cohorts.map((c) => (
              <tr key={c.from}>
                <th scope="row" className="whitespace-nowrap px-2 py-1.5 text-start font-normal text-[#d2d7e3]">
                  {range(c)}
                </th>
                <td className="px-2 py-1.5 text-end tabular-nums text-[#d2d7e3]">{fmtNum(c.size)}</td>
                {c[basis].map((n, i) => {
                  if (n === null || c.size === 0) {
                    return <td key={i} className="rounded-md bg-[#0d1421]/60 px-2 py-1.5" aria-label={ar ? 'لا رقم بعد' : 'No figure yet'} />;
                  }
                  const share = n / c.size;
                  return (
                    <td
                      key={i}
                      title={ar ? `${n} من ${c.size}` : `${n} of ${c.size}`}
                      className="rounded-md px-2 py-1.5 text-center font-semibold tabular-nums"
                      style={{ backgroundColor: wash(color, share), color: share > 0.45 ? '#ffffff' : '#d2d7e3' }}
                    >
                      {Math.round(share * 100)}%
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-[#7c8aa6]">
        {ar
          ? 'الأسبوع 1 هو الأيام من 7 إلى 13 بعد يوم الانضمام. الخانة الفارغة أسبوع لم ينتهِ بعد لكل أعضاء الدفعة، أو أسبوع بدأ قبل بدء عدّ الزيارات.'
          : 'Week 1 is days 7 to 13 after the day a member joined. A blank cell is a week that has not ended for everyone in that group yet, or, for visits, one that began before visits were counted.'}
      </p>
    </div>
  );
};

export default ReturnRate;
