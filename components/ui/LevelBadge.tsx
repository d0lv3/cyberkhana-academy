import React from 'react';
import { levelFor } from '../../services/xpService';
import LevelEmblem from '../levels/LevelEmblem';
import { levelColor } from '../levels/levelColor';

export { levelColor };

interface LevelBadgeProps {
  xp: number;
  lang: 'en' | 'ar';
  /** Only the hex number, for tight rows; the name stays in the tooltip. */
  compact?: boolean;
  /** Off where the emblem is already shown large beside the badge. */
  emblem?: boolean;
  /** 'md' beside a heading, where the emblem carries the level on its own. */
  size?: 'sm' | 'md';
  /** Let the level stand on its own without a chip around it. */
  unframed?: boolean;
  className?: string;
}

const SIZES = {
  sm: {
    framed: 'gap-1 px-1.5 py-0.5 text-[10px]',
    unframed: 'gap-1.5 text-xs',
    framedEmblem: '-my-1 h-4 w-4',
    unframedEmblem: 'h-5 w-5',
  },
  md: {
    framed: 'gap-1.5 px-2 py-1 text-xs',
    unframed: 'gap-2 text-sm',
    framedEmblem: '-my-1.5 h-6 w-6',
    unframedEmblem: 'h-8 w-8',
  },
} as const;

/** The level for an amount of XP. The hex reads left to right inside Arabic
 *  text too, so it sits in its own inline span (see rtl-layout notes). */
const LevelBadge: React.FC<LevelBadgeProps> = ({
  xp,
  lang,
  compact = false,
  emblem = true,
  size = 'sm',
  unframed = false,
  className = '',
}) => {
  const { level } = levelFor(xp);
  const color = levelColor(level);
  return (
    <span
      className={`inline-flex items-center font-bold leading-none whitespace-nowrap ${
        unframed ? SIZES[size].unframed : `${SIZES[size].framed} rounded-md border`
      } ${className}`}
      style={
        unframed
          ? { color }
          : { color, borderColor: `${color}40`, backgroundColor: `${color}14` }
      }
      title={`${level.hex} ${level.name[lang]}`}
    >
      {emblem && (
        <LevelEmblem
          level={level}
          lang={lang}
          decorative
          className={`${unframed ? SIZES[size].unframedEmblem : SIZES[size].framedEmblem} flex-shrink-0`}
        />
      )}
      <span dir="ltr" className="font-mono">
        {level.hex}
      </span>
      {!compact && <span>{level.name[lang]}</span>}
    </span>
  );
};

export default LevelBadge;
