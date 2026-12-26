import React, { useId } from 'react';
import type { Level } from '../../services/xpService';
import { EmblemArt } from './emblemArt';
import { levelColor } from './levelColor';

/* ─── A level's emblem ───
 * Drawn rather than loaded: nothing to fetch, sharp at any size, and in the
 * level's own colour. 'lg' is the faceted drawing for the dashboard, the
 * level-up card and profiles; 'sm' is the simplified one for badges, the
 * ladder and the header. See emblemArt.tsx. */

export type EmblemSize = 'lg' | 'sm';

interface LevelEmblemProps {
  level: Level;
  lang: 'en' | 'ar';
  /** 'lg' for anything shown larger than about 40 px. */
  size?: EmblemSize;
  className?: string;
  style?: React.CSSProperties;
  /** Beside text that already names the level, the emblem says nothing new. */
  decorative?: boolean;
}

const LevelEmblem: React.FC<LevelEmblemProps> = ({ level, lang, size = 'sm', className = '', style, decorative = false }) => {
  // React's ids carry colons, which url(#...) does not take everywhere.
  const uid = `lv${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg
      viewBox="0 0 200 200"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${level.hex} ${level.name[lang]}` })}
      focusable="false"
      className={`select-none ${className}`}
      style={style}
    >
      <EmblemArt number={level.number} color={levelColor(level)} uid={uid} small={size === 'sm'} live={size === 'lg'} />
    </svg>
  );
};

export default LevelEmblem;
