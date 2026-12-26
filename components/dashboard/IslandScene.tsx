import React, { useState } from 'react';
import { C30, makeProj } from '../iso/kit';
import { ISLAND, islandArt } from '../iso/islands';
import type { ObjectArt } from '../iso/objects';

/* ─── The dashboard's islands ───
 *
 * The lesson left open stands in front, and the next stop behind it, smaller
 * and quieter. Nothing joins them: how far along the course is belongs to the
 * progress bar beside the scene. In Arabic the whole scene faces the other way.
 */

const { S, T } = ISLAND;

interface Stop {
  art: ObjectArt;
  color: string;
}

/** The soft shadow an island leaves on the ground under it. */
const Shadow: React.FC<{ cx: number; cy: number; scale: number; color: string }> = ({ cx, cy, scale, color }) => (
  <g transform={`translate(${cx} ${cy + (S / 2 + T) * scale}) scale(${scale})`}>
    <ellipse cy={10} rx={74} ry={20} fill="#010309" opacity={0.8} filter="url(#fr-b10)" />
    <ellipse cy={14} rx={110} ry={26} fill={color} opacity={0.1} filter="url(#fr-b22)" />
  </g>
);

const SCENE = { left: 156, right: 400, top: 282, bottom: 142 };
const NEXT_SCALE = 0.7;
const NEXT_AT = 330;

export const JourneyScene: React.FC<{
  mirror: boolean;
  current: Stop;
  next: Stop | null;
  onOpenCurrent: () => void;
  onOpenNext?: () => void;
  /** Said under the next island. */
  nextLabel?: React.ReactNode;
  nextName?: string;
}> = ({ mirror, current, next, onOpenCurrent, onOpenNext, nextLabel, nextName }) => {
  const [lift, setLift] = useState(false);
  const box0 = next ? SCENE : { left: 230, right: 230, top: 168, bottom: 146 };
  const w = box0.left + box0.right;
  const h = box0.top + box0.bottom;
  const ox = mirror ? box0.right : box0.left;
  const P = makeProj(mirror, ox, box0.top);
  const [nx, ny] = P(0, -NEXT_AT);

  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(2)}%`;

  return (
    <div className="relative mx-auto w-full" style={{ aspectRatio: `${w} / ${h}`, maxWidth: next ? 540 : 400 }}>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-full w-full overflow-visible" style={{ direction: 'ltr' }} aria-hidden focusable="false">
        {next && <Shadow cx={nx} cy={ny} scale={NEXT_SCALE} color={next.color} />}
        <Shadow cx={ox} cy={box0.top} scale={1} color={current.color} />
        {next && (
          <g transform={`translate(${nx} ${ny}) scale(${NEXT_SCALE})`}>
            <g className="transition-transform duration-300" style={{ transform: lift ? 'translateY(-7px)' : undefined }}>
              {islandArt({ wx: 0, wy: 0, S, T, color: next.color, lit: lift, pct: 0, track: false, art: next.art }, makeProj(mirror, 0, 0), { halo: false, rtl: mirror })}
            </g>
          </g>
        )}
        <g onClick={onOpenCurrent} className="cursor-pointer">
          {islandArt({ wx: 0, wy: 0, S, T, color: current.color, lit: true, pct: 0, track: false, art: current.art }, P, { halo: true, rtl: mirror })}
        </g>
      </svg>

      {/* The next stop: its island and the words under it are one button. */}
      {next && onOpenNext && (
        <button
          type="button"
          data-tour-id="dashboard-next"
          onClick={onOpenNext}
          onPointerEnter={() => setLift(true)}
          onPointerLeave={() => setLift(false)}
          onFocus={() => setLift(true)}
          onBlur={() => setLift(false)}
          aria-label={nextName}
          className="absolute flex flex-col justify-start rounded-2xl text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/60"
          style={{
            insetInlineStart: pct(box0.left + NEXT_AT * C30 - 112, w),
            insetInlineEnd: 0,
            top: 0,
            paddingTop: pct(box0.top - NEXT_AT / 2 + (S / 2 + T) * NEXT_SCALE + 10, w),
          }}
        >
          {nextLabel}
        </button>
      )}
    </div>
  );
};

/* ── Somebody who has not started: the three pillars, one after the other ── */

const PILLAR = { scale: 0.6, dx: 196, dy: 52, half: 92, above: 96, below: 72 };

export const PillarScene: React.FC<{
  mirror: boolean;
  stops: (Stop & { key: string; label: React.ReactNode; name: string; onOpen: () => void })[];
}> = ({ mirror, stops }) => {
  const [over, setOver] = useState<string | null>(null);
  const { scale, dx, dy, half, above, below } = PILLAR;
  const labelH = 46;
  const w = 2 * half + dx * (stops.length - 1);
  const h = above + dy * (stops.length - 1) + below + labelH;
  const at = (i: number) => ({ x: half + dx * i, y: above + dy * (stops.length - 1 - i) });
  return (
    <div className="relative mx-auto w-full" style={{ aspectRatio: `${w} / ${h}`, maxWidth: 580 }}>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-full w-full overflow-visible" style={{ direction: 'ltr' }} aria-hidden focusable="false">
        {stops.map((s, i) => {
          const { x, y } = at(i);
          const cx = mirror ? w - x : x;
          return (
            <g key={s.key}>
              <Shadow cx={cx} cy={y} scale={scale} color={s.color} />
              <g transform={`translate(${cx} ${y}) scale(${scale})`}>
                <g className="transition-transform duration-300" style={{ transform: over === s.key ? 'translateY(-8px)' : undefined }}>
                  {islandArt({ wx: 0, wy: 0, S, T, color: s.color, lit: true, pct: 0, track: false, art: s.art }, makeProj(mirror, 0, 0), { halo: false, rtl: mirror })}
                </g>
              </g>
            </g>
          );
        })}
      </svg>
      {stops.map((s, i) => {
        const { x, y } = at(i);
        return (
          <button
            key={s.key}
            type="button"
            onClick={s.onOpen}
            onPointerEnter={() => setOver(s.key)}
            onPointerLeave={() => setOver(null)}
            onFocus={() => setOver(s.key)}
            onBlur={() => setOver(null)}
            aria-label={s.name}
            className="absolute rounded-xl text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/60"
            style={{
              insetInlineStart: `${((x - half) / w) * 100}%`,
              width: `${((2 * half) / w) * 100}%`,
              top: `${((y - above) / h) * 100}%`,
              paddingTop: `${((above + below) / w) * 100}%`,
            }}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
};
