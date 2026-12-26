import React from 'react';
import { labelFamily } from '../ui/displayFont';
import { C30, LIME, box, faceFrame, faces, hexA, pool, topFrame, type Frame, type Proj, type Pt } from './kit';

/* ─── What stands on the islands ───
 * One simple object per subject, on a plate that is `plate.w` square. */

export type ObjectArt = (at: { wx: number; wy: number; color: string }, P: Proj, plate: Frame) => React.ReactNode;

export const programmingArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const panel = faces(P, cx - 60, cy - 13, 20, 120, 8, 82);
  const fr = faceFrame(panel.fy);
  const m = fr.w / 2;
  return (
    <>
      {pool(plate, c, 0.26)}
      {box(faces(P, cx - 24, cy - 16, 2, 48, 20, 4), { top: '#1c2841', left: '#111a2b', right: '#0d1423', stroke: '#2a3854' })}
      {box(faces(P, cx - 5, cy - 10, 6, 10, 6, 14), { top: '#1c2841', left: '#131c2d', right: '#0e1525' })}
      {box(panel, { top: hexA(c, 0.3), left: '#0e1727', right: '#0a111e', stroke: hexA(c, 0.4) })}
      <g transform={fr.m}>
        <rect x={4} y={4} width={fr.w - 8} height={74} rx={5} fill="#0f192b" stroke={hexA(c, 0.25)} />
        <circle cx={13} cy={12} r={2.2} fill={c} opacity={0.8} />
        <circle cx={21} cy={12} r={2.2} fill="#34425e" />
        <circle cx={29} cy={12} r={2.2} fill="#34425e" />
        <g filter="url(#fr-glow)" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth={5}>
          <path d={`M${m - 9},31 L${m - 22},44 L${m - 9},57`} stroke={c} />
          <path d={`M${m + 9},31 L${m + 22},44 L${m + 9},57`} stroke={c} />
          <path d={`M${m + 4},27 L${m - 4},61`} stroke="#e9ffc2" />
        </g>
      </g>
    </>
  );
};

/** The system stack: three layers, the prompt standing on the top one. */
export const osArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const Z = [10, 46, 82];
  const SZ = 84;
  const TH = 8;
  return (
    <>
      {pool(plate, c, 0.22)}
      {Z.map((z, k) => {
        const f = faces(P, cx - SZ / 2, cy - SZ / 2, z, SZ, SZ, TH);
        if (k < 2) {
          return <g key={k}>{box(f, { top: '#19233a', left: '#121a2b', right: '#0d1422', stroke: hexA(c, 0.4), rim: hexA(c, 0.9), glow: true })}</g>;
        }
        const tf = topFrame(f.top);
        const p = P(cx, cy, z + TH + 4);
        /* Turned into the plane of the islands' right-hand faces, so it stands
           on the layer as an object rather than lying flat and sheared. */
        const glyph = (fill: string, dx: number, dy: number, glow: boolean) => (
          <text
            x={dx}
            y={dy}
            textAnchor="middle"
            fontFamily={labelFamily(false)}
            fontWeight={800}
            fontSize={34}
            fill={fill}
            filter={glow ? 'url(#fr-glow)' : undefined}
          >
            $_
          </text>
        );
        return (
          <g key={k}>
            {box(f, { top: '#19233a', left: '#121a2b', right: '#0d1422', stroke: hexA(c, 0.4), rim: hexA(c, 0.9), glow: true })}
            <g transform={tf.m}>
              <ellipse cx={tf.w / 2} cy={tf.w / 2} rx={26} ry={26} fill={c} opacity={0.35} filter="url(#fr-b10)" />
            </g>
            <g transform={`translate(${p[0]},${p[1]}) matrix(${C30},-0.5,0,1,0,0)`}>
              {glyph('#5a3510', -2.5, 1.5, false)}
              {glyph(c, 0, 0, true)}
            </g>
          </g>
        );
      })}
    </>
  );
};

export const networkingArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const h2 = plate.w / 2;
  const R = 50;
  const spokes: Pt[] = [[R, 0], [-R, 0], [0, R], [0, -R]];
  const node = ([dx, dy]: Pt, key: number) => (
    <g key={key}>
      {box(faces(P, cx + dx - 10, cy + dy - 10, 2, 20, 20, 16), { top: '#1c2c48', left: '#111a2c', right: '#0c1322', stroke: hexA(c, 0.35), rim: hexA(c, 0.8) })}
    </g>
  );
  const hub = faces(P, cx - 20, cy - 20, 2, 40, 40, 26);
  const hubTop = topFrame(hub.top);
  /* Painter's order: the two nodes behind the hub, the hub, then the two in front. */
  const nodes: Pt[] = [[-R, 0], [0, -R], [R, 0], [0, R]];
  return (
    <>
      {pool(plate, c, 0.14)}
      <g transform={plate.m} stroke={c} strokeOpacity={0.55} strokeWidth={2}>
        {spokes.map(([u, v], i) => <line key={i} x1={h2} y1={h2} x2={h2 + u} y2={h2 + v} />)}
      </g>
      {nodes.filter(([x, y]) => x + y < 0).map(node)}
      {box(hub, { top: '#1d2f4e', left: '#122038', right: '#0d1729', stroke: hexA(c, 0.5), rim: hexA(c, 0.95), glow: true })}
      <g transform={hubTop.m}>
        <circle cx={20} cy={20} r={6} fill={c} filter="url(#fr-glow)" />
      </g>
      {nodes.filter(([x, y]) => x + y >= 0).map((n, i) => node(n, i + 2))}
    </>
  );
};

/** The way out: a lit footprint, a small wireframe box, a shield projected into it. */
export const goalArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy } = st;
  const G = LIME;
  const h2 = plate.w / 2;
  const F = 80;
  const a = F / 2;
  const zb = 2;
  const zt = 112;
  const V = (sx: number, sy: number, z: number) => P(cx + sx * a, cy + sy * a, z);
  type Edge = [[number, number, number], [number, number, number]];
  const back: Edge = [[-1, -1, zb], [-1, -1, zt]];
  const front: Edge[] = [
    [[1, -1, zb], [1, -1, zt]], [[-1, 1, zb], [-1, 1, zt]], [[1, 1, zb], [1, 1, zt]],
    [[-1, -1, zt], [1, -1, zt]], [[-1, -1, zt], [-1, 1, zt]], [[1, -1, zt], [1, 1, zt]], [[-1, 1, zt], [1, 1, zt]],
  ];
  const edge = (e: Edge, opacity: number, key: number) => {
    const p = V(...e[0]);
    const q = V(...e[1]);
    return <line key={key} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={G} strokeOpacity={opacity} strokeWidth={1.2} strokeDasharray="4 5" />;
  };
  const e0 = P(cx, cy, 4);
  const sc = P(cx, cy, 66);
  const shield = 'M0,-36 L29,-25 L29,3 C29,21 16,31 0,38 C-16,31 -29,21 -29,3 L-29,-25 Z';
  return (
    <>
      {pool(plate, G, 0.16)}
      <g transform={plate.m}>
        <rect x={h2 - a} y={h2 - a} width={F} height={F} fill={G} fillOpacity={0.06} stroke={G} strokeWidth={2} filter="url(#fr-glow)" />
        {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v], i) => (
          <rect key={i} x={h2 + u * a - 4} y={h2 + v * a - 4} width={8} height={8} fill={G} />
        ))}
      </g>
      {edge(back, 0.2, 0)}
      <polygon
        points={`${e0[0] - 16},${e0[1]} ${e0[0] + 16},${e0[1]} ${sc[0] + 32},${sc[1] + 14} ${sc[0] - 32},${sc[1] + 14}`}
        fill="url(#fr-beam)"
      />
      <g transform={`translate(${sc[0]},${sc[1] - 4})`}>
        <ellipse cx={0} cy={0} rx={46} ry={50} fill={G} opacity={0.1} filter="url(#fr-b22)" />
        <path d={shield} fill="url(#fr-shield)" stroke={G} strokeWidth={2} strokeLinejoin="round" filter="url(#fr-glow)" />
        <g filter="url(#fr-glow)">
          <path d="M-6.5,-5 V-11 A6.5,6.5 0 0 1 6.5,-11 V-5" fill="none" stroke="#eaffc4" strokeWidth={3} strokeLinecap="round" />
          <rect x={-11} y={-5} width={22} height={17} rx={3.5} fill={G} />
        </g>
      </g>
      {front.map((e, i) => edge(e, 0.45, i + 1))}
    </>
  );
};

/* ── Things that stand upright ──
 * A flat shape given thickness: the same outline stacked from back to front in
 * the plane of the islands' faces, then the painted front. `u` runs left to
 * right on screen in both directions of reading, so nothing on it is reversed. */

const upright = (P: Proj, x: number, y: number, z: number) => {
  const o = P(x, y, z);
  const along = P(x + 1, y, z);
  const back = P(x, y - 1, z);
  const flip = along[0] < o[0] ? -1 : 1;
  const [ux, uy] = [(along[0] - o[0]) * flip, (along[1] - o[1]) * flip];
  return (k: number) => `matrix(${ux},${uy},0,1,${o[0] + (back[0] - o[0]) * k},${o[1] + (back[1] - o[1]) * k})`;
};

const thick = (at: (k: number) => string, d: string, depth: number, side: string, edge: string) =>
  Array.from({ length: depth }, (_, i) => {
    const k = depth - i;
    return <path key={k} transform={at(k)} d={d} fill={side} stroke={k === depth ? edge : side} strokeWidth={1} strokeLinejoin="round" />;
  });

/** Offensive security: two crossed swords standing in a block. They face the
 *  viewer across the island's corner and are exact mirror images, so neither
 *  can look longer or higher than the other. */
const SWORD = 'M0,-140 L8,-122 V-40 L22,-46 L24,-36 L5,-28 V-10 L0,-3 L-5,-10 V-28 L-24,-36 L-22,-46 L-8,-40 V-122 Z';

export const offensiveArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const [x, y] = P(cx, cy, 12);
  const sword = (side: 1 | -1) => {
    const at = (k: number) => `translate(${x},${y - k}) translate(${side * 36},2) rotate(${side * -31})`;
    return (
      <g key={side}>
        {thick(at, SWORD, 6, '#5e1720', hexA(c, 0.6))}
        <g transform={at(0)}>
          <path d="M0,-140 L-8,-122 V-40 H0 Z" fill={side === 1 ? '#ffd9d7' : '#ffc0bd'} />
          <path d="M0,-140 L8,-122 V-40 H0 Z" fill={c} />
          <path d="M0,-30 L-24,-36 L-22,-46 L0,-37 L22,-46 L24,-36 Z" fill="#a52832" stroke={hexA('#ffc9c9', 0.6)} />
          <path d="M-5,-30 H5 V-10 L0,-3 L-5,-10 Z" fill="#33202d" stroke={hexA(c, 0.6)} />
        </g>
      </g>
    );
  };
  return (
    <>
      {pool(plate, c, 0.26)}
      <ellipse cx={x} cy={y - 60} rx={46} ry={46} fill={c} opacity={0.18} filter="url(#fr-b22)" />
      {box(faces(P, cx - 32, cy - 32, 2, 64, 64, 12), { top: '#1c2841', left: '#131c2e', right: '#0d1423', stroke: '#2a3854', rim: hexA(c, 0.85), glow: true })}
      {sword(-1)}
      {sword(1)}
    </>
  );
};

/** Defensive security: a solid shield on a plinth, its check lit. */
export const defensiveArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const outline = 'M0,-112 C15,-102 32,-98 47,-98 V-54 C47,-27 26,-9 0,0 C-26,-9 -47,-27 -47,-54 V-98 C-32,-98 -15,-102 0,-112 Z';
  const right = 'M0,-112 C15,-102 32,-98 47,-98 V-54 C47,-27 26,-9 0,0 Z';
  const at = upright(P, cx, cy + 5, 11);
  const mid = P(cx, cy, 66);
  return (
    <>
      {pool(plate, c, 0.26)}
      <ellipse cx={mid[0]} cy={mid[1]} rx={50} ry={50} fill={c} opacity={0.16} filter="url(#fr-b22)" />
      {box(faces(P, cx - 30, cy - 18, 2, 60, 36, 10), { top: '#1c2841', left: '#131c2e', right: '#0d1423', stroke: '#2a3854', rim: hexA(c, 0.85), glow: true })}
      {thick(at, outline, 11, '#12514f', hexA(c, 0.6))}
      <g transform={at(0)}>
        <path d={outline} fill="#12313a" />
        <path d={right} fill="#0c222b" />
        <path d={outline} fill="none" stroke={c} strokeWidth={3} strokeLinejoin="round" filter="url(#fr-glow)" />
        <path d={outline} transform="translate(0 -11) scale(0.8)" fill="none" stroke={hexA(c, 0.35)} strokeWidth={1.5} />
        <path d="M-19,-57 L-5,-42 L20,-72" fill="none" stroke="#d9fff8" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" filter="url(#fr-glow)" />
      </g>
    </>
  );
};

/** Fundamentals: three columns holding one floor up. */
export const fundamentalsArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const columns = [
    { at: -40, color: '#9fef00' },
    { at: 0, color: '#f3a43a' },
    { at: 40, color: '#60a5fa' },
  ];
  return (
    <>
      {pool(plate, c, 0.26)}
      {box(faces(P, cx - 60, cy - 26, 2, 120, 52, 9), { top: '#1c2841', left: '#121b2d', right: '#0d1423', stroke: '#2a3854' })}
      {columns.map((k) => (
        <g key={k.at}>
          {box(faces(P, cx + k.at - 11, cy - 11, 11, 22, 22, 56), {
            top: '#1c2841',
            left: hexA(k.color, 0.55),
            right: hexA(k.color, 0.26),
            stroke: hexA(k.color, 0.65),
          })}
        </g>
      ))}
      {box(faces(P, cx - 60, cy - 26, 70, 120, 52, 14), { top: '#20304d', left: '#17233a', right: '#101a2c', stroke: hexA(c, 0.45), rim: hexA(c, 0.95), glow: true })}
    </>
  );
};
