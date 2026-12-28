import React, { useLayoutEffect } from 'react';
import { useLang } from '../../contexts/LangContext';
import { holdLoadingScreen } from '../../services/loadingScreen';

/**
 * The CyberKhana mark filling with green: the one loading animation.
 *
 * Its shape and motion are the `.ck-*` rules in index.html, not here, because
 * the full-screen one has to be drawn before any of the app's own files have
 * arrived.
 *
 *   rising   fills up to the bar of the mark, then keeps moving there
 *   waiting  starts at that level, for a wait inside a page that is already open
 *   filling  empty to full once, in `fillMs`, for the terminal's start-up
 */
type Motion = 'rising' | 'waiting' | 'filling';

/** The mark's own proportions, from the official file. */
const heightFor = (width: number) => Math.round((width * 250) / 264);

export const LiquidLogoLoader: React.FC<{
  /** Width in pixels. */
  size?: number;
  motion?: Motion;
  fillMs?: number;
}> = ({ size = 76, motion = 'rising', fillMs = 900 }) => (
  <span
    aria-hidden
    className={`ck-mark ck-${motion}`}
    style={{ width: size, height: heightFor(size), '--ck-fill': `${fillMs}ms` } as React.CSSProperties}
  >
    <span className="ck-level">
      <span className="ck-wave ck-wave-back" />
      <span className="ck-wave" />
    </span>
  </span>
);

/**
 * Keeps the full-screen loading screen up for as long as it is mounted.
 *
 * It draws nothing itself. The screen is one element in index.html that every
 * gate and every page still being fetched shares, so going from one wait to
 * the next does not start the animation again.
 */
export const FullscreenLiquidLoader: React.FC = () => {
  const { lang } = useLang();
  useLayoutEffect(() => holdLoadingScreen(lang === 'ar' ? 'جارٍ التحميل' : 'Loading'), [lang]);
  return null;
};

/** A wait inside a page. It keeps its space and says nothing for a moment, so
 *  something that arrives quickly never flashes a loader. */
export const PageLoader: React.FC<{ label?: string; className?: string }> = ({ label, className = 'py-20' }) => {
  const { lang } = useLang();
  return (
    <div role="status" className={`flex items-center justify-center ${className}`}>
      <span className="ck-late">
        <LiquidLogoLoader size={38} motion="waiting" />
      </span>
      <span className="sr-only">{label ?? (lang === 'ar' ? 'جارٍ التحميل' : 'Loading')}</span>
    </div>
  );
};

export default LiquidLogoLoader;
