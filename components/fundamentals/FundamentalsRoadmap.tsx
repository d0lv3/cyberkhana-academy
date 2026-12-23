import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, ChevronRight } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import { getTrackProgress, type TrackKey } from '../../services/progressService';
import { HYDRATED_EVENT } from '../../services/syncService';
import { displayStyle, labelFamily } from '../ui/displayFont';

/* ─── Fundamentals Roadmap ───
 * The Fundamentals hub as a journey across four floating isometric islands:
 * Programming, Operating Systems, Networking, then Cyber Security 101. Each
 * island is a slab with a raised plate and one object on top, drawn in true
 * isometric projection, so art can be painted flat onto any face (the code on
 * the monitor, the progress line on a slab's side) and still sit in the scene.
 *
 * The islands sit on a world grid, one step along an axis between stops, so the
 * road alternates sides on its own and every bridge runs along an iso axis. In
 * Arabic the scene is mirrored by swapping the two ground axes, which keeps the
 * projection correct; text painted on faces is laid out per face, so it never
 * reads backwards.
 *
 * Labels are HTML beside the islands rather than SVG text: they keep their own
 * size while the islands scale, and they carry real buttons. The scene measures
 * its container and only appears when the islands and both label columns fit;
 * otherwise it falls back to the stacked list, which draws the same islands in
 * miniature.
 */

const C30 = Math.cos(Math.PI / 6);
const LIME = '#9fef00';

type Pt = [number, number];
type Proj = (x: number, y: number, z?: number) => Pt;

/** World (x, y on the ground, z up) to screen. `mirror` swaps the ground axes. */
const makeProj = (mirror: boolean, ox: number, oy: number): Proj => (x, y, z = 0) => {
  const [a, b] = mirror ? [y, x] : [x, y];
  return [(a - b) * C30 + ox, (a + b) * 0.5 - z + oy];
};

interface Faces { top: Pt[]; fx: Pt[]; fy: Pt[]; L: Pt[]; R: Pt[]; h: number }

/** The three visible faces of an axis-aligned box, with which side faces sit
 *  on the screen's left and right (that flips when the scene is mirrored). */
const faces = (P: Proj, x: number, y: number, z: number, w: number, d: number, h: number): Faces => {
  const top: Pt[] = [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)];
  const fx: Pt[] = [P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)];
  const fy: Pt[] = [P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)];
  const midX = (f: Pt[]) => (f[0][0] + f[1][0] + f[2][0] + f[3][0]) / 4;
  const fxLeft = midX(fx) < midX(fy);
  return { top, fx, fy, L: fxLeft ? fx : fy, R: fxLeft ? fy : fx, h };
};

const pts = (a: Pt[]) => a.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

interface Frame { m: string; w: number }

/** Paint frame for a side face: local u runs left to right on screen, v down. */
const faceFrame = (f: Pt[]): Frame => {
  let [a, b] = [f[0], f[1]];
  if (b[0] < a[0]) [a, b] = [b, a];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { m: `matrix(${(b[0] - a[0]) / len},${(b[1] - a[1]) / len},0,1,${a[0]},${a[1]})`, w: len };
};

/** Paint frame for a top face: origin at the back corner, a square of side w. */
const topFrame = (t: Pt[]): Frame => {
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

const hexA = (hex: string, a: number) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

interface BoxStyle { top: string; left: string; right: string; stroke?: string; rim?: string; glow?: boolean }

/** A shaded box. `rim` lights the two top edges facing the viewer. */
const box = (b: Faces, o: BoxStyle) => {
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
const pool = (tf: Frame, color: string, opacity: number) => (
  <g transform={tf.m}>
    <ellipse cx={tf.w / 2} cy={tf.w / 2} rx={tf.w * 0.34} ry={tf.w * 0.34} fill={color} opacity={opacity} filter="url(#fr-b22)" />
  </g>
);

/* ── Stages ── */

interface StageDef {
  key: 'programming' | 'operating-systems' | 'networking' | 'cybersecurity';
  n: string;
  /** Whose lessons this stage counts. A stage without any shows only its name. */
  trackKey: TrackKey | null;
  color: string;
  route: string;
  /** Centre on the world grid. One step along an axis between stops. */
  wx: number;
  wy: number;
  /** Slab size and thickness. */
  S: number;
  T: number;
  title: { en: string; ar: string };
  isGoal?: boolean;
}

const STEP = 350;

const STAGES: StageDef[] = [
  { key: 'programming', n: '01', trackKey: 'programming', color: '#9fef00', route: '/fundamentals/programming',
    wx: 0, wy: 0, S: 170, T: 32, title: { en: 'Programming', ar: 'البرمجة' } },
  { key: 'operating-systems', n: '02', trackKey: 'os', color: '#f3a43a', route: '/fundamentals/operating-systems',
    wx: 0, wy: STEP, S: 170, T: 32, title: { en: 'Operating Systems', ar: 'أنظمة التشغيل' } },
  { key: 'networking', n: '03', trackKey: 'networking', color: '#60a5fa', route: '/fundamentals/networking',
    wx: STEP, wy: STEP, S: 170, T: 32, title: { en: 'Networking', ar: 'الشبكات' } },
  { key: 'cybersecurity', n: '04', trackKey: null, color: LIME, route: '/fundamentals/cybersecurity-101',
    wx: STEP, wy: 2 * STEP, S: 190, T: 36, title: { en: 'Cyber Security 101', ar: 'الأمن السيبراني 101' }, isGoal: true },
];

/** `empty` is a stage with no published lessons yet, `untracked` one that has
 *  no lessons to count. */
type Status = 'done' | 'progress' | 'idle' | 'empty' | 'untracked';

interface StageView extends StageDef {
  pct: number;
  status: Status;
  /** The first stage with lessons left to do: it gets the button. */
  isCurrent: boolean;
  /** Lit islands glow; untouched ones sit back a little. */
  lit: boolean;
}

/* ── Objects on top of each island ── */

type ObjectArt = (st: StageView, P: Proj, plate: Frame) => React.ReactNode;

const programmingArt: ObjectArt = (st, P, plate) => {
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
const osArt: ObjectArt = (st, P, plate) => {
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

const networkingArt: ObjectArt = (st, P, plate) => {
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
const goalArt: ObjectArt = (st, P, plate) => {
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

const OBJECTS: Record<StageDef['key'], ObjectArt> = {
  programming: programmingArt,
  'operating-systems': osArt,
  networking: networkingArt,
  cybersecurity: goalArt,
};

/** One island: slab, progress line on its right-hand face, plate, object. */
const islandArt = (st: StageView, P: Proj, opts: { halo: boolean; rtl: boolean }) => {
  const { wx, wy, S, T, color, lit, pct, status } = st;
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
      {status !== 'untracked' && (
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
      <g opacity={lit ? 1 : 0.88}>{OBJECTS[st.key](st, P, tf)}</g>
    </>
  );
};

const FLOOR = 120;

/** Soft shadow and coloured light on the ground far below an island. */
const shadowArt = (st: StageView, P: Proj) => {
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
const bridgeArt = (a: StageView, b: StageView, P: Proj, frac: number) => {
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

/* Filters and gradients, rendered once for the whole page in an svg that is
 * always in the document, so the scene and the list's miniatures share them. */
const SceneDefs: React.FC = () => (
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

/* ── Scene layout ── */

/** The islands' own box in screen units, with the offsets that put it at 0,0. */
const sceneBox = (mirror: boolean) => {
  const P0 = makeProj(mirror, 0, 0);
  const margin = 14;
  let minX = Infinity;
  let maxX = -Infinity;
  let bottom = -Infinity;
  for (const st of STAGES) {
    const [x, y] = P0(st.wx, st.wy);
    minX = Math.min(minX, x - st.S * C30);
    maxX = Math.max(maxX, x + st.S * C30);
    bottom = Math.max(bottom, y + st.S / 2 + st.T);
  }
  /* The monitor on the first island is the tallest thing in the scene. */
  const top = P0(STAGES[0].wx, STAGES[0].wy)[1] - 150;
  return { ox: margin - minX, oy: -top, w: maxX - minX + 2 * margin, h: bottom - top + 24 };
};

const LABEL_W = 240;
const LABEL_GAP = 22;
/** Below this the islands get too small to read: the list takes over. */
const MIN_SCALE = 0.52;
/** Room left for the app header, page title and strapline when fitting the height. */
const CHROME_H = 230;

const StageLabel: React.FC<{
  v: StageView;
  lang: 'en' | 'ar';
  side: 'left' | 'right';
  style: React.CSSProperties;
  onGo: () => void;
}> = ({ v, lang, side, style, onGo }) => {
  const ar = lang === 'ar';
  const t = {
    done: ar ? 'مكتملة' : 'Complete',
    progress: ar ? 'قيد التعلم' : 'In progress',
    idle: ar ? 'لم تبدأ بعد' : 'Not started',
    empty: ar ? 'قريباً' : 'Coming soon',
    cont: ar ? 'تابع التعلم' : 'Continue',
    start: ar ? 'ابدأ التعلم' : 'Start',
  };
  const align = side === 'right' ? 'left' : 'right';
  const chip = (color: string, text: string, icon?: React.ReactNode) => (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold"
      style={{ color, borderColor: hexA(color, 0.4), background: hexA(color, 0.1) }}
    >
      {icon}
      {text}
    </span>
  );
  return (
    <div className="absolute" style={{ ...style, width: LABEL_W, textAlign: align, transform: 'translateY(-50%)' }}>
      {/* The mono face goes on the span: index.css aligns any block whose
          inline style names a monospace font to the left in Arabic. */}
      <p className="text-[19px] font-extrabold leading-none" style={{ color: v.color, textShadow: `0 0 14px ${hexA(v.color, 0.45)}` }}>
        <span dir="ltr" style={{ fontFamily: labelFamily(false), letterSpacing: '0.08em' }}>{v.n}</span>
      </p>
      <div className="mt-2">
        <button
          type="button"
          onClick={onGo}
          className={`font-bold leading-tight text-[#f3f6ff] transition-colors hover:text-white ${ar ? 'text-[27px]' : 'text-[23px]'}`}
          style={{ ...displayStyle(ar), textAlign: align }}
        >
          {v.title[lang]}
        </button>
      </div>
      {v.status !== 'untracked' && (
        <div className="mt-3">
          <span className="inline-flex items-center gap-2.5">
            {v.status === 'done' && chip(v.color, t.done, <Check size={12} strokeWidth={3} />)}
            {v.status === 'progress' && (
              <>
                {chip(v.color, t.progress)}
                <span className="relative block h-1 w-[72px] overflow-hidden rounded-full bg-[#1c2740]">
                  <span className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${v.pct}%`, background: v.color }} />
                </span>
                <span className="text-xs text-[#7d8aa5]" style={{ fontFamily: labelFamily(false) }} dir="ltr">
                  {v.pct}%
                </span>
              </>
            )}
            {(v.status === 'idle' || v.status === 'empty') && (
              <span className="inline-flex items-center whitespace-nowrap rounded-full border border-[#2a3650] bg-[#1c2740]/50 px-2.5 py-0.5 text-xs font-semibold text-[#8b97b1]">
                {t[v.status]}
              </span>
            )}
          </span>
        </div>
      )}
      {v.isCurrent && (
        <div className="mt-3.5">
          <button
            type="button"
            onClick={onGo}
            className="rounded-lg px-3.5 py-1.5 text-[13px] font-bold text-[#0d1117] transition hover:brightness-110"
            style={{ background: v.color }}
          >
            {v.status === 'idle' ? t.start : t.cont}
          </button>
        </div>
      )}
    </div>
  );
};

/** The same island, alone and small, for the stacked list. */
const MiniIsland: React.FC<{ v: StageView; rtl: boolean }> = ({ v, rtl }) => {
  const P = makeProj(false, 0, 0);
  const local: StageView = { ...v, wx: 0, wy: 0 };
  const hw = v.S * C30 + 8;
  const top = -158;
  const h = v.S / 2 + v.T + 8 - top;
  const width = 76;
  return (
    <svg width={width} height={(width * h) / (hw * 2)} viewBox={`${-hw} ${top} ${hw * 2} ${h}`} className="flex-shrink-0" style={{ direction: 'ltr' }} aria-hidden>
      {islandArt(local, P, { halo: false, rtl })}
    </svg>
  );
};

const FundamentalsRoadmap: React.FC = () => {
  const navigate = useNavigate();
  const { lang } = useLang();
  const ar = lang === 'ar';

  const tracks = getTrackProgress();
  /* The page can open before the lessons arrive: count again once they do. */
  const [, recount] = useState(0);
  useEffect(() => {
    const again = () => recount((n) => n + 1);
    window.addEventListener(HYDRATED_EVENT, again);
    return () => window.removeEventListener(HYDRATED_EVENT, again);
  }, []);
  /* The status comes from the lesson counts, never from the rounded percentage:
     200 lessons of 201 rounds to 100, and one of 300 rounds to 0. */
  const measured = STAGES.map((s) => {
    const t = tracks.find((x) => x.key === s.trackKey);
    const total = t?.total ?? 0;
    const done = t?.done ?? 0;
    const status: Status = !s.trackKey ? 'untracked' : total === 0 ? 'empty' : done >= total ? 'done' : done > 0 ? 'progress' : 'idle';
    const pct = status === 'done' ? 100 : status === 'progress' ? Math.min(99, Math.max(1, Math.round((done / total) * 100))) : 0;
    return { ...s, status, pct };
  });
  const currentKey = measured.find((s) => s.status === 'idle' || s.status === 'progress')?.key ?? null;
  const views: StageView[] = measured.map((s) => {
    const isCurrent = s.key === currentKey;
    const lit = s.status === 'done' || s.status === 'progress' || isCurrent || !!s.isGoal;
    return { ...s, isCurrent, lit };
  });

  /* The scene is laid out in pixels from the container's own width, so the
     sidebar being open or collapsed is accounted for without breakpoints. */
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, vh: typeof window === 'undefined' ? 900 : window.innerHeight });
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, vh: window.innerHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    window.addEventListener('resize', read);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', read);
    };
  }, []);

  const mirror = !ar;
  const sb = sceneBox(mirror);
  const fitW = (size.w - 2 * (LABEL_W + LABEL_GAP)) / sb.w;
  const fitH = (size.vh - CHROME_H) / sb.h;
  const showScene = size.w > 0 && fitW >= MIN_SCALE;
  const s = Math.max(MIN_SCALE, Math.min(1, fitW, fitH));
  const P = makeProj(mirror, sb.ox, sb.oy);
  const IW = sb.w * s;
  const IH = sb.h * s;
  const svgLeft = (size.w - IW) / 2;
  const centres = views.map((v) => P(v.wx, v.wy)[0]);
  const colMid = (Math.min(...centres) + Math.max(...centres)) / 2;

  const strapline = ar
    ? 'ثلاث مراحل، ثم الهدف: الأمن السيبراني 101.'
    : 'Three stages, then the goal: Cyber Security 101.';

  return (
    <div ref={wrapRef}>
      <SceneDefs />
      <p className="max-w-md text-sm leading-snug text-[#9aa5bf]">{strapline}</p>

      {showScene ? (
        <div className="relative mt-6" style={{ height: IH }}>
          <div className="absolute top-0" style={{ left: svgLeft, width: IW, height: IH }}>
            <svg viewBox={`0 0 ${sb.w} ${sb.h}`} width={IW} height={IH} className="block overflow-visible" style={{ direction: 'ltr' }} aria-hidden>
              {views.map((v) => <g key={`s-${v.key}`}>{shadowArt(v, P)}</g>)}
              {views.map((v, i) => (
                <React.Fragment key={v.key}>
                  <motion.g
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.06, duration: 0.4, ease: 'easeOut' }}
                    whileHover={{ y: -4 }}
                    onClick={() => navigate(v.route)}
                    style={{ cursor: 'pointer' }}
                  >
                    {islandArt(v, P, { halo: true, rtl: ar })}
                  </motion.g>
                  {/* The first tile overlaps the island it leaves, so a click goes through it. */}
                  {i < views.length - 1 && <g pointerEvents="none">{bridgeArt(v, views[i + 1], P, v.pct / 100)}</g>}
                </React.Fragment>
              ))}
            </svg>
          </div>

          {views.map((v) => {
            const [cx, cy] = P(v.wx, v.wy, 0);
            const hw = v.S * C30;
            const side = cx > colMid ? 'right' : 'left';
            const style: React.CSSProperties =
              side === 'right'
                ? { left: svgLeft + (cx + hw) * s + LABEL_GAP, top: cy * s }
                : { right: size.w - (svgLeft + (cx - hw) * s) + LABEL_GAP, top: cy * s };
            return <StageLabel key={v.key} v={v} lang={lang} side={side} style={style} onGo={() => navigate(v.route)} />;
          })}
        </div>
      ) : (
        /* ── Narrow screens: the same journey, stacked ── */
        <div className="mt-4">
          {views.map((v, i) => (
            <div key={v.key}>
              {i > 0 && <div className="ms-[36px] h-6 border-s-2 border-dashed border-[#33415e]" />}
              <button
                type="button"
                onClick={() => navigate(v.route)}
                className={`flex w-full items-center gap-4 rounded-2xl border p-3 text-start transition-colors ${
                  v.isGoal ? 'border-[#9fef00]/35 bg-[#9fef00]/[0.05]' : 'border-[#263248] bg-[#121a2a] hover:border-[#354562]'
                }`}
              >
                <MiniIsland v={v} rtl={ar} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-extrabold leading-none" style={{ color: v.color, textShadow: `0 0 12px ${hexA(v.color, 0.4)}` }}>
                    <span dir="ltr" style={{ fontFamily: labelFamily(false), letterSpacing: '0.08em' }}>{v.n}</span>
                  </p>
                  <p className="mt-1.5 text-base font-bold text-[#f3f6ff]" style={displayStyle(ar)}>
                    {v.title[lang]}
                  </p>
                  {v.status === 'empty' ? (
                    <p className="mt-1.5 text-xs font-semibold text-[#8b97b1]">{ar ? 'قريباً' : 'Coming soon'}</p>
                  ) : v.status !== 'untracked' && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="relative h-1.5 max-w-[140px] flex-1 overflow-hidden rounded-full bg-[#1c2740]">
                        <div className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${v.pct}%`, backgroundColor: v.color }} />
                      </div>
                      <span className="text-[10px] font-semibold text-[#8592ad]" dir="ltr">
                        {v.pct}%
                      </span>
                    </div>
                  )}
                </div>
                <ChevronRight size={17} className="flex-shrink-0 text-[#7c8aa6] rtl:rotate-180" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default FundamentalsRoadmap;
