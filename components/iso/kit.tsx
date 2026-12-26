import React from 'react';

/* ─── Isometric drawing ───
 *
 * The projection, the shaded boxes and the light behind every island in the
 * Academy: the Fundamentals roadmap and the dashboard. Things are placed on a
 * ground of x and y with z up, and drawn in true isometric projection, so art
 * can be painted flat onto any face and still sit in the scene.
 */

export const C30 = Math.cos(Math.PI / 6);
export const LIME = '#9fef00';

export type Pt = [number, number];
export type Proj = (x: number, y: number, z?: number) => Pt;

/** World (x, y on the ground, z up) to screen. `mirror` swaps the ground axes. */
export const makeProj = (mirror: boolean, ox: number, oy: number): Proj => (x, y, z = 0) => {
  const [a, b] = mirror ? [y, x] : [x, y];
  return [(a - b) * C30 + ox, (a + b) * 0.5 - z + oy];
};

export interface Faces { top: Pt[]; fx: Pt[]; fy: Pt[]; L: Pt[]; R: Pt[]; h: number }

/** The three visible faces of an axis-aligned box, with which side faces sit
 *  on the screen's left and right (that flips when the scene is mirrored). */
export const faces = (P: Proj, x: number, y: number, z: number, w: number, d: number, h: number): Faces => {
  const top: Pt[] = [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)];
  const fx: Pt[] = [P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)];
  const fy: Pt[] = [P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)];
  const midX = (f: Pt[]) => (f[0][0] + f[1][0] + f[2][0] + f[3][0]) / 4;
  const fxLeft = midX(fx) < midX(fy);
  return { top, fx, fy, L: fxLeft ? fx : fy, R: fxLeft ? fy : fx, h };
};

export const pts = (a: Pt[]) => a.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

export interface Frame { m: string; w: number }

/** Paint frame for a side face: local u runs left to right on screen, v down. */
export const faceFrame = (f: Pt[]): Frame => {
  let [a, b] = [f[0], f[1]];
  if (b[0] < a[0]) [a, b] = [b, a];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { m: `matrix(${(b[0] - a[0]) / len},${(b[1] - a[1]) / len},0,1,${a[0]},${a[1]})`, w: len };
};

/** Paint frame for a top face: origin at the back corner, a square of side w. */
export const topFrame = (t: Pt[]): Frame => {
  let bi = 0;
  t.forEach((p, i) => { if (p[1] < t[bi][1]) bi = i; });
  const back = t[bi], n1 = t[(bi + 1) % 4], n2 = t[(bi + 3) % 4];
  const [R, L] = n1[0] > n2[0] ? [n1, n2] : [n2, n1];
  const wu = Math.hypot(R[0] - back[0], R[1] - back[1]);
  const wv = Math.hypot(L[0] - back[0], L[1] - back[1]);
  return {
    m: `matrix(${(R[0] - back[0]) / wu},${(R[1] - back[1]) / wu},${(L[0] - back[0]) / wv},${(L[1] - back[1]) / wv},${back[0]},${back[1]})`,
    w: wu,
  };
};

export const hexA = (hex: string, a: number) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

export interface BoxStyle { top: string; left: string; right: string; stroke?: string; rim?: string; glow?: boolean }

/** A shaded box. `rim` lights the two top edges facing the viewer. */
export const box = (b: Faces, o: BoxStyle) => {
  const stroke = o.stroke ?? 'none';
  let rim: React.ReactNode = null;
  if (o.rim) {
    let fi = 0;
    b.top.forEach((p, i) => { if (p[1] > b.top[fi][1]) fi = i; });
    const F = b.top[fi], A = b.top[(fi + 1) % 4], B = b.top[(fi + 3) % 4];
    rim = (
      <g stroke={o.rim} strokeWidth={1.5} strokeLinecap="round" filter={o.glow ? 'url(#fr-glow)' : undefined}>
        <line x1={A[0]} y1={A[1]} x2={F[0]} y2={F[1]} />
        <line x1={B[0]} y1={B[1]} x2={F[0]} y2={F[1]} />
      </g>
    );
  }
  return (
    <>
      <polygon points={pts(b.L)} fill={o.left} stroke={stroke} strokeLinejoin="round" />
      <polygon points={pts(b.R)} fill={o.right} stroke={stroke} strokeLinejoin="round" />
      <polygon points={pts(b.top)} fill={o.top} stroke={stroke} strokeLinejoin="round" />
      {rim}
    </>
  );
};

/** A soft pool of light painted on a top face. */
export const pool = (tf: Frame, color: string, opacity: number) => (
  <g transform={tf.m}>
    <ellipse cx={tf.w / 2} cy={tf.w / 2} rx={tf.w * 0.34} ry={tf.w * 0.34} fill={color} opacity={opacity} filter="url(#fr-b22)" />
  </g>
);

/* Filters and gradients, rendered once for the whole page in an svg that is
 * always in the document, so the scene and the list's miniatures share them. */
export const IsoDefs: React.FC = () => (
  <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
    <defs>
      <filter id="fr-b10" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="10" /></filter>
      <filter id="fr-b22" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="22" /></filter>
      <filter id="fr-b40" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="40" /></filter>
      <filter id="fr-glow" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="2.4" result="b" />
        <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <linearGradient id="fr-top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1a2539" /><stop offset="1" stopColor="#151e30" /></linearGradient>
      <linearGradient id="fr-left" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#131c2d" /><stop offset="1" stopColor="#0c121d" /></linearGradient>
      <linearGradient id="fr-right" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0f1727" /><stop offset="1" stopColor="#090e17" /></linearGradient>
      <linearGradient id="fr-beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={LIME} stopOpacity="0.3" /><stop offset="1" stopColor={LIME} stopOpacity="0" /></linearGradient>
      <linearGradient id="fr-shield" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={LIME} stopOpacity="0.26" /><stop offset="1" stopColor={LIME} stopOpacity="0.04" /></linearGradient>
    </defs>
  </svg>
);
