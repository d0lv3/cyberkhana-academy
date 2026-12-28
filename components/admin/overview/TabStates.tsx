import React from 'react';
import EnhancedCard from '../../ui/EnhancedCard';
import { PageLoader } from '../../ui/LiquidLogoLoader';

/** What a tab shows before its data has arrived, or when it could not. */
export const TabLoading: React.FC<{ ar: boolean }> = ({ ar }) => (
  <EnhancedCard padding="xl">
    <PageLoader label={ar ? 'جارٍ التحميل' : 'Loading'} className="py-6" />
  </EnhancedCard>
);

export const TabError: React.FC<{ ar: boolean; error: string; onRetry: () => void }> = ({ ar, error, onRetry }) => (
  <EnhancedCard padding="xl" className="space-y-3 text-center">
    <p className="text-sm text-red-300">
      {ar ? 'تعذّر التحميل.' : "Couldn't load this."} <span dir="auto">{error}</span>
    </p>
    <button
      type="button"
      onClick={onRetry}
      className="min-h-tap rounded-lg border border-[#263248] px-4 text-sm font-semibold text-[#d2d7e3] hover:border-[#00a859]/40"
    >
      {ar ? 'حاول مرة أخرى' : 'Try again'}
    </button>
  </EnhancedCard>
);

/** A card's title and its one-line explanation. */
export const CardHead: React.FC<{ title: string; sub?: React.ReactNode; action?: React.ReactNode }> = ({
  title,
  sub,
  action,
}) => (
  <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
    <div className="min-w-0">
      <h2 className="text-sm font-semibold text-[#f3f6ff]">{title}</h2>
      {sub && <p className="mt-0.5 text-xs text-[#9aa5bf]">{sub}</p>}
    </div>
    {action}
  </div>
);

/** A thin bar for a share, from the reading edge. */
export const Meter: React.FC<{ share: number; color: string; label?: string }> = ({ share, color, label }) => (
  <div className="h-2 overflow-hidden rounded-[4px] bg-[#1a2332]" role={label ? 'img' : 'presentation'} aria-label={label}>
    {share > 0 && (
      <div className="h-full rounded-e-[4px]" style={{ width: `${Math.max(0, Math.min(100, share * 100))}%`, backgroundColor: color }} />
    )}
  </div>
);

export function sharePct(part: number, whole: number): string {
  if (!whole || !part) return '0%';
  const pct = (part / whole) * 100;
  return pct < 1 ? '<1%' : `${Math.round(pct)}%`;
}
