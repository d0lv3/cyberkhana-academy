import React from 'react';
import { box, faceFrame, faces, hexA, pool, topFrame, type Proj, type Pt } from '../iso/kit';
import type { ObjectArt } from '../iso/objects';

/* ─── What stands at the end of each path ───
 * One object per job, on a plate that is `plate.w` square. A penetration
 * tester's are the crossed swords in iso/objects, shared with the dashboard. */

const STEEL = { top: '#1c2841', left: '#131c2e', right: '#0d1423', stroke: '#2a3854' };

/** SOC Analyst: a round scope, its sweep, and one alert standing up from it. */
export const socArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const R = 52;
  const top = 38;
  const tf = topFrame(faces(P, cx - R, cy - R, top, 2 * R, 2 * R, 0).top);
  const [x, yTop] = P(cx, cy, top);
  const [, yBottom] = P(cx, cy, top - 15);
  const [rx, ry] = [R * Math.SQRT2 * Math.cos(Math.PI / 6), R * Math.SQRT1_2];
  const at = (deg: number, r: number): Pt => [R + r * Math.cos((deg * Math.PI) / 180), R + r * Math.sin((deg * Math.PI) / 180)];
  const [s0, s1] = [at(-100, 45), at(-38, 45)];
  /* On the sweep in both reading directions: the scope's face is not mirrored. */
  const pin: Pt = [x + 27, yTop - 11];
  return (
    <>
      {pool(plate, c, 0.22)}
      {box(faces(P, cx - 22, cy - 22, 2, 44, 44, 22), STEEL)}
      <path d={`M${x - rx},${yTop} V${yBottom} A${rx},${ry} 0 0 0 ${x + rx},${yBottom} V${yTop} Z`} fill="#0f1829" stroke={hexA(c, 0.4)} />
      <g transform={tf.m}>
        <circle cx={R} cy={R} r={R} fill="#14213a" stroke={c} strokeWidth={2} />
        <path d={`M${R},${R} L${s0[0]},${s0[1]} A45,45 0 0 1 ${s1[0]},${s1[1]} Z`} fill={c} opacity={0.3} />
        <line x1={R} y1={R} x2={s1[0]} y2={s1[1]} stroke={c} strokeWidth={2.5} strokeLinecap="round" />
        <g fill="none" stroke={c} strokeOpacity={0.4} strokeWidth={1.4}>
          <circle cx={R} cy={R} r={45} />
          <circle cx={R} cy={R} r={30} />
          <circle cx={R} cy={R} r={15} />
        </g>
        <circle cx={at(150, 32)[0]} cy={at(150, 32)[1]} r={4} fill={c} />
        <circle cx={at(75, 22)[0]} cy={at(75, 22)[1]} r={3} fill={c} opacity={0.6} />
      </g>
      <ellipse cx={pin[0]} cy={pin[1]} rx={7} ry={4} fill="#ffd9a3" />
      <line x1={pin[0]} y1={pin[1]} x2={pin[0]} y2={pin[1] - 50} stroke="#ffd9a3" strokeWidth={2.5} />
      <g transform={`translate(${pin[0]},${pin[1] - 68})`}>
        <path d="M0,-22 L24,20 H-24 Z" fill="#f3a43a" stroke="#ffd9a3" strokeWidth={2} strokeLinejoin="round" />
        <path d="M0,-7 V7" stroke="#2b1a05" strokeWidth={5} strokeLinecap="round" />
        <circle cx={0} cy={14} r={2.8} fill="#2b1a05" />
      </g>
    </>
  );
};

/** The visible half of a line round a globe, seen from the scene's own angle. */
const globeLine = (P: Proj, cx: number, cy: number, cz: number, r: number, at: (t: number) => [number, number, number]) => {
  let d = '';
  let pen = false;
  for (let i = 0; i <= 72; i++) {
    const [a, b, z] = at((i / 72) * 2 * Math.PI);
    const seen = a + b + z > -0.001;
    if (seen) {
      const [x, y] = P(cx + a * r, cy + b * r, cz + z * r);
      d += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    }
    pen = seen;
  }
  return d;
};

/** Web Application Security: the web, under lock. */
export const webArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const r = 42;
  const cz = 78;
  const R = r * Math.SQRT2 * Math.cos(Math.PI / 6);
  const [x, y] = P(cx, cy, cz);
  const lines = [
    ...[-0.5, 0, 0.5].map((z) => globeLine(P, cx, cy, cz, r, (t) => {
      const k = Math.sqrt(1 - z * z);
      return [k * Math.cos(t), k * Math.sin(t), z];
    })),
    ...[0, 45, 90, 135].map((deg) => globeLine(P, cx, cy, cz, r, (t) => {
      const a = (deg * Math.PI) / 180;
      return [Math.cos(t) * Math.cos(a), Math.cos(t) * Math.sin(a), Math.sin(t)];
    })),
  ];
  return (
    <>
      {pool(plate, c, 0.24)}
      {box(faces(P, cx - 30, cy - 30, 2, 60, 60, 10), { ...STEEL, rim: hexA(c, 0.85) })}
      {box(faces(P, cx - 9, cy - 9, 12, 18, 18, 20), STEEL)}
      <circle cx={x} cy={y} r={R} fill="#14233f" stroke={c} strokeWidth={2.5} />
      <path d={`M${x},${y - R} A${R},${R} 0 0 1 ${x},${y + R} A${R * 1.5},${R * 1.5} 0 0 0 ${x},${y - R} Z`} fill="#0c1629" opacity={0.75} />
      {lines.map((d, i) => <path key={i} d={d} fill="none" stroke={c} strokeOpacity={0.6} strokeWidth={1.6} />)}
      <g transform={`translate(${x},${y + 26})`} stroke="#0b1424" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">
        <path d="M-10,-9 V-19 A10,10 0 0 1 10,-19 V-9" fill="none" stroke="#0b1424" strokeWidth={11} />
        <path d="M-10,-9 V-19 A10,10 0 0 1 10,-19 V-9" fill="none" stroke="#dcebff" strokeWidth={5.5} />
        <rect x={-19} y={-10} width={38} height={29} rx={5} fill={c} />
        <path d="M0,1 V9" stroke="#0b1424" strokeWidth={5} strokeLinecap="round" />
      </g>
    </>
  );
};

/** Network Defender: a walled network, its core lit inside. */
export const fortArt: ObjectArt = (st, P, plate) => {
  const { wx: cx, wy: cy, color: c } = st;
  const E = 46;
  const wall = { top: '#26304f', left: '#1a2340', right: '#121930', stroke: hexA(c, 0.3) };
  const tower = (sx: number, sy: number) => (
    <g key={`${sx}${sy}`}>
      {box(faces(P, cx + sx * E - 12, cy + sy * E - 12, 2, 24, 24, 52), wall)}
      {box(faces(P, cx + sx * E - 15, cy + sy * E - 15, 54, 30, 30, 9), { ...wall, top: hexA(c, 0.55), rim: c })}
    </g>
  );
  const along = (axis: 'x' | 'y', side: 1 | -1) =>
    axis === 'x'
      ? faces(P, cx - E + 12, cy + side * E - 5, 2, 2 * E - 24, 10, 34)
      : faces(P, cx + side * E - 5, cy - E + 12, 2, 10, 2 * E - 24, 34);
  const front = along('x', 1);
  const gate = faceFrame(front.fy);
  const g = gate.w / 2;
  return (
    <>
      {pool(plate, c, 0.22)}
      {tower(-1, -1)}
      {box(along('x', -1), wall)}
      {box(along('y', -1), wall)}
      {tower(1, -1)}
      {tower(-1, 1)}
      {box(faces(P, cx - 17, cy - 17, 2, 34, 34, 74), { top: '#efe6ff', left: c, right: '#7256c4', stroke: hexA('#efe6ff', 0.5) })}
      {box(front, wall)}
      <g transform={gate.m}>
        <path d={`M${g - 11},34 V19 A11,11 0 0 1 ${g + 11},19 V34 Z`} fill="#0a0f1e" stroke={c} strokeWidth={2} />
      </g>
      {box(along('y', 1), wall)}
      {tower(1, 1)}
    </>
  );
};
