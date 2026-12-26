import React from 'react';
import { C30, LIME, box, faceFrame, faces, hexA, makeProj, pts, topFrame, type Proj } from './kit';
import type { ObjectArt } from './objects';

/* ─── Islands, and the tiles between them ─── */

export interface IslandView {
  /** Centre on the world grid. */
  wx: number;
  wy: number;
  /** Slab size and thickness. */
  S: number;
  T: number;
  color: string;
  /** Lit islands glow; untouched ones sit back a little. */
  lit: boolean;
  /** 0 to 100, drawn as a line on the slab's side when `track` is set. */
  pct: number;
  track: boolean;
  /** The object standing on it. */
  art: ObjectArt;
}

/** One island: slab, progress line on its right-hand face, plate, object. */
export const islandArt = (st: IslandView, P: Proj, opts: { halo: boolean; rtl: boolean }) => {
  const { wx, wy, S, T, color, lit, pct, track } = st;
  const x0 = wx - S / 2;
  const y0 = wy - S / 2;
  const base = faces(P, x0, y0, -T, S, S, T);
  const side = faceFrame(base.R);
  const barW = side.w - 36;
  const fill = (barW * Math.min(pct, 100)) / 100;
  const inset = 14;
  const plate = faces(P, x0 + inset, y0 + inset, 0, S - 2 * inset, S - 2 * inset, 2);
  const tf = topFrame(plate.top);
  const hc = P(wx, wy, -T / 2);
  return (
    <>
      {opts.halo && (
        <ellipse cx={hc[0]} cy={hc[1]} rx={S * 0.9} ry={S * 0.5} fill={color} opacity={lit ? 0.06 : 0.025} filter="url(#fr-b40)" pointerEvents="none" />
      )}
      {box(base, { top: 'url(#fr-top)', left: 'url(#fr-left)', right: 'url(#fr-right)', stroke: '#26334d', rim: hexA(color, lit ? 0.85 : 0.35), glow: lit })}
      {track && (
        <g transform={side.m}>
          <rect x={18} y={T - 13} width={barW} height={3} rx={1.5} fill="#1b2539" />
          {pct > 0 && (
            /* Fills from the reading side: from the right in Arabic. */
            <rect x={opts.rtl ? 18 + barW - fill : 18} y={T - 13} width={fill} height={3} rx={1.5} fill={color} filter="url(#fr-glow)" />
          )}
        </g>
      )}
      {box(plate, { top: '#182338', left: '#101828', right: '#0c1321' })}
      <g transform={tf.m}>
        <rect x={0} y={0} width={tf.w} height={tf.w} fill="none" stroke={color} strokeOpacity={lit ? 0.28 : 0.14} />
      </g>
      <g opacity={lit ? 1 : 0.88}>{st.art(st, P, tf)}</g>
    </>
  );
};

export const FLOOR = 120;

/** Soft shadow and coloured light on the ground far below an island. */
export const shadowArt = (st: IslandView, P: Proj) => {
  const k = st.S * 0.4;
  const q = pts([P(st.wx - k, st.wy - k, -FLOOR), P(st.wx + k, st.wy - k, -FLOOR), P(st.wx + k, st.wy + k, -FLOOR), P(st.wx - k, st.wy + k, -FLOOR)]);
  return (
    <>
      <polygon points={q} fill="#010309" opacity={0.7} filter="url(#fr-b10)" />
      <polygon points={q} fill={st.color} opacity={st.lit ? 0.1 : 0.05} filter="url(#fr-b22)" />
    </>
  );
};

/** Floating tiles from one island to the next, lit as far as `frac` of the way. */
export const bridgeArt = (a: IslandView, b: IslandView, P: Proj, frac: number) => {
  const alongY = a.wx === b.wx;
  const start = (alongY ? a.wy : a.wx) + a.S / 2 + 14;
  /* The last tiles run under the next island's back edge, which hides them. */
  const end = (alongY ? b.wy : b.wx) - b.S / 2 + 4;
  const step = 24;
  const ts = 11;
  const z = -10;
  const n = Math.floor((end - start) / step) + 1;
  const litN = Math.round(frac * n);
  return Array.from({ length: n }, (_, k) => {
    const pos = start + k * step;
    const f = alongY ? faces(P, a.wx - ts / 2, pos, z, ts, ts, 3) : faces(P, pos, a.wy - ts / 2, z, ts, ts, 3);
    const on = k < litN;
    const head = on && k === litN - 1 && frac < 1;
    const c = alongY ? P(a.wx, pos + ts / 2, z + 3) : P(pos + ts / 2, a.wy, z + 3);
    return (
      <g key={k}>
        {box(f, on ? { top: LIME, left: '#4f7d07', right: '#3a5c05' } : { top: '#151e31', left: '#0e1525', right: '#0a101b', stroke: '#2a3753' })}
        {/* Where the learner stopped. */}
        {head && <ellipse cx={c[0]} cy={c[1]} rx={16} ry={9} fill={LIME} opacity={0.45} filter="url(#fr-b10)" className="motion-safe:animate-pulse" />}
      </g>
    );
  });
};

/** The size every object is drawn for. */
export const ISLAND = { S: 170, T: 32 };
