import React from 'react';
import { useLang } from '../../../contexts/LangContext';

/* ─── "Content Studio", signed ───
 *
 * What stands beside the Academy's logo to say which part of it this is. The
 * name is underlined by hand, and the pen that drew the line rests at the end
 * of it. The line is drawn once, when the Studio opens; with reduced motion it
 * is simply there.
 *
 * In Arabic the hand goes the other way, so the drawing is mirrored whole.
 */

/** The pen, with its tip on the origin so it can be stood anywhere. */
const Pen: React.FC = () => (
  <g transform="translate(-4 -20)" stroke="#9fef00" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" fill="none">
    <path d="M4 20l1.3-4.3 3 3z" fill="#9fef00" stroke="none" />
    <path d="M4 20l1.3-4.3L16.2 4.8a2.12 2.12 0 0 1 3 3L8.3 18.7z" fill="#0a0e15" fillOpacity={0.6} />
    <path d="M14 7l3 3" />
  </g>
);

export const StudioMark: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang } = useLang();
  const ar = lang === 'ar';
  return (
    <span
      role="img"
      aria-label={ar ? 'استوديو المحتوى' : 'Content Studio'}
      className={`relative inline-flex flex-shrink-0 flex-col justify-center whitespace-nowrap ${
        compact ? 'pb-[7px] pe-[18px]' : 'pb-[9px] pe-[22px]'
      }`}
    >
      <span
        aria-hidden
        className={`font-medium leading-none text-[#9aa5bf] ${
          compact ? (ar ? 'text-[10px]' : 'text-[9.5px]') : ar ? 'text-[11.5px]' : 'text-[10.5px]'
        }`}
      >
        {ar ? 'استوديو' : 'Content'}
      </span>
      <span
        aria-hidden
        className={`font-bold text-[#f3f6ff] ${ar ? 'leading-[1.25]' : 'mt-[3px] leading-none'} ${
          compact ? 'text-[14px]' : 'text-[17px]'
        }`}
      >
        {ar ? 'المحتوى' : 'Studio'}
      </span>
      <svg
        aria-hidden
        viewBox="0 0 82 30"
        className={`rtl-flip pointer-events-none absolute bottom-0 start-0 overflow-visible ${
          compact ? 'h-[24px] w-[66px]' : 'h-[30px] w-[82px]'
        }`}
      >
        <path
          d="M1.5 27.4C12 24.4 22 28.6 34 26.6S54 25 60.5 27"
          pathLength={1}
          fill="none"
          stroke="#9fef00"
          strokeWidth={2.2}
          strokeLinecap="round"
          className="studio-line"
        />
        <g transform="translate(62 26.4)">
          <g className="studio-pen">
            <Pen />
          </g>
        </g>
      </svg>
    </span>
  );
};

/** What is left of the name when the sidebar is folded away: the pen, clipped
 *  to the corner of the Academy's mark. */
export const StudioBadge: React.FC = () => (
  <span
    aria-hidden
    className="absolute -bottom-1.5 -end-2 flex h-[19px] w-[19px] items-center justify-center rounded-[7px] border border-[#2b3a54] bg-[#0f1622]"
  >
    <svg viewBox="0 0 24 24" className="rtl-flip h-3 w-3">
      <g transform="translate(4 20)">
        <Pen />
      </g>
    </svg>
  </span>
);

export default StudioMark;
