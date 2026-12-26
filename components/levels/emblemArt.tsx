import React from 'react';

/* ─── The thirteen level emblems, drawn ───
 *
 * One idea per level, set in the same steel hexagon: a lit core for the
 * newcomer, a compass, a cog, chevrons, a crystal, a cut that reads as </>,
 * a reticle, wings, orbits, blades, a ghost coming apart, laurels, and the
 * tree that everything else is rooted in. The outline gets richer on the way
 * up, so how high somebody is can be told from the silhouette alone.
 *
 * Every emblem has two drawings. `full` is faceted and lit, for anything above
 * about 40 px. `small` is the same idea in a few flat shapes with nothing
 * thinner than a pixel at 16 px, because detail scaled down to a badge is only
 * noise. Neither uses a filter, so a leaderboard of them costs nothing.
 *
 * Everything sits in a 200 by 200 box with its centre at 100, 100.
 */

type Pt = [number, number];

const at = (r: number, deg: number, cx = 100, cy = 100): Pt => {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const poly = (points: Pt[]) => points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
/** A hexagon standing on a point. */
const hex = (r: number, cx = 100, cy = 100): Pt[] => [0, 1, 2, 3, 4, 5].map((i) => at(r, -90 + i * 60, cx, cy));
/** A square standing on a corner. */
const diamond = (r: number): Pt[] => [0, 1, 2, 3].map((i) => at(r, -90 + i * 90));

const channel = (hexColor: string, i: number) => parseInt(hexColor.slice(1 + i * 2, 3 + i * 2), 16);
/** `t` of the way from `a` to `b`. */
export const mix = (a: string, b: string, t: number): string =>
  `#${[0, 1, 2]
    .map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t).toString(16).padStart(2, '0'))
    .join('')}`;

const WELL = '#0a101b';
const STEEL_LO = '#0f1726';
const STEEL_HI = '#54637f';
const WHITE = '#ffffff';

/** Metal turned toward the light, which comes from the upper left. */
const steel = (color: string, deg: number, tint: number): string => {
  const facing = ((Math.cos(((deg + 118) * Math.PI) / 180) + 1) / 2) ** 1.35;
  // The tint goes with the light, so a shaded face stays dark metal.
  return mix(mix(STEEL_LO, STEEL_HI, facing), color, Math.min(1, tint * (0.35 + facing)));
};

const angleOf = ([x, y]: Pt): number => (Math.atan2(y - 100, x - 100) * 180) / Math.PI;
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** A bevelled frame between two matching outlines: a sloping outer face, a
 *  ridge, a face falling away inside it, and a lit edge around the well. */
const Frame: React.FC<{ outer: Pt[]; inner: Pt[]; color: string; tint?: number; rim?: number }> = ({
  outer,
  inner,
  color,
  tint = 0.2,
  rim = 1,
}) => {
  const ridge = outer.map((p, i): Pt => [p[0] + (inner[i][0] - p[0]) * 0.6, p[1] + (inner[i][1] - p[1]) * 0.6]);
  const band = (a: Pt[], b: Pt[], turn: number) =>
    a.map((p, i) => {
      const n = (i + 1) % a.length;
      const fill = steel(color, angleOf(mid(p, a[n])) + turn, tint);
      return <polygon key={`${turn}-${i}`} points={poly([p, a[n], b[n], b[i]])} fill={fill} stroke={fill} strokeWidth={0.6} />;
    });
  return (
    <>
      {band(outer, ridge, 0)}
      {band(ridge, inner, 180)}
      <polygon points={poly(ridge)} fill="none" stroke={mix(color, WHITE, 0.55)} strokeOpacity={0.4} strokeWidth={1.2} strokeLinejoin="round" />
      <polygon points={poly(inner)} fill={WELL} />
      <polygon points={poly(inner)} fill="none" stroke={color} strokeOpacity={rim * 0.2} strokeWidth={9} strokeLinejoin="round" />
      <polygon points={poly(inner)} fill="none" stroke={mix(color, WHITE, 0.12)} strokeOpacity={rim} strokeWidth={2.8} strokeLinejoin="round" />
    </>
  );
};

/** A spike with a lit side and a shaded one. */
const Blade: React.FC<{ deg: number; from: number; to: number; width: number; color: string; tint?: number }> = ({
  deg,
  from,
  to,
  width,
  color,
  tint = 0.42,
}) => {
  const tip = at(to, deg);
  const root = at(from, deg);
  const side = (s: 1 | -1): Pt => {
    const a = ((deg + 90) * Math.PI) / 180;
    return [root[0] + (s * width * Math.cos(a)) / 2, root[1] + (s * width * Math.sin(a)) / 2];
  };
  return (
    <>
      <polygon points={poly([tip, root, side(-1)])} fill={steel(color, deg - 80, tint)} />
      <polygon points={poly([tip, root, side(1)])} fill={steel(color, deg + 80, tint)} />
      <line x1={root[0]} y1={root[1]} x2={tip[0]} y2={tip[1]} stroke={mix(color, WHITE, 0.3)} strokeWidth={1.4} strokeOpacity={0.8} />
    </>
  );
};

interface ArtProps {
  color: string;
  /** Unique per instance: gradients need an id, and ids are global. */
  uid: string;
  /** May move. Only the last level does, and only where it is the subject. */
  live?: boolean;
}

/** The light an emblem stands in. */
const Halo: React.FC<ArtProps & { r?: number; strength?: number }> = ({ color, uid, r = 60, strength = 0.55 }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-halo`}>
        <stop offset="0" stopColor={color} stopOpacity={strength} />
        <stop offset="0.45" stopColor={color} stopOpacity={strength * 0.35} />
        <stop offset="1" stopColor={color} stopOpacity={0} />
      </radialGradient>
    </defs>
    <circle cx={100} cy={100} r={r} fill={`url(#${uid}-halo)`} />
  </>
);

/** An eight-sided gem, cut into planes. */
const Gem: React.FC<{ color: string; w: number; h: number; cy?: number }> = ({ color, w, h, cy = 100 }) => {
  const x = 100;
  const top: Pt = [x, cy - h];
  const bottom: Pt = [x, cy + h];
  const y = cy - h * 0.3;
  const l: Pt = [x - w, y];
  const r: Pt = [x + w, y];
  const il: Pt = [x - w * 0.34, y + h * 0.12];
  const ir: Pt = [x + w * 0.34, y + h * 0.12];
  return (
    <>
      <polygon points={poly([top, l, il])} fill={mix(color, WHITE, 0.55)} />
      <polygon points={poly([top, il, ir])} fill={mix(color, WHITE, 0.28)} />
      <polygon points={poly([top, ir, r])} fill={mix(color, '#04101a', 0.18)} />
      <polygon points={poly([l, il, bottom])} fill={color} />
      <polygon points={poly([il, ir, bottom])} fill={mix(color, '#04101a', 0.28)} />
      <polygon points={poly([ir, r, bottom])} fill={mix(color, '#04101a', 0.52)} />
    </>
  );
};

const star = (outer: number, inner: number, n: number, start = -90): Pt[] =>
  Array.from({ length: n * 2 }, (_, i) => at(i % 2 ? inner : outer, start + (i * 180) / n));

/** A star whose every arm has a lit half and a shaded half. */
const FacetStar: React.FC<{ color: string; outer: number; inner: number; n: number; start?: number }> = ({ color, outer, inner, n, start = -90 }) => {
  const p = star(outer, inner, n, start);
  return (
    <>
      {p.map((a, i) => (
        <polygon
          key={i}
          points={poly([a, p[(i + 1) % p.length], [100, 100]])}
          fill={i % 2 ? mix(color, WHITE, 0.42) : mix(color, '#04101a', 0.3)}
        />
      ))}
    </>
  );
};

const mirrorX = 'translate(200 0) scale(-1 1)';

/* ── Pieces shared by the full and the small drawing ── */

/** Four-pointed compass needle. */
const compass = (r: number, waist: number) => star(r, waist, 4);

/** Outline of a hexagon with a tooth on every side. */
const cog = (r: number, tooth: number, w: number): Pt[] =>
  hex(r).flatMap((p, i) => {
    const q = at(r, -90 + (i + 1) * 60);
    const m = mid(p, q);
    const deg = angleOf(m);
    const along: Pt = [(q[0] - p[0]) / r, (q[1] - p[1]) / r];
    const out: Pt = [Math.cos((deg * Math.PI) / 180) * tooth, Math.sin((deg * Math.PI) / 180) * tooth];
    const a: Pt = [m[0] - along[0] * w, m[1] - along[1] * w];
    const b: Pt = [m[0] + along[0] * w, m[1] + along[1] * w];
    return [p, a, [a[0] + out[0], a[1] + out[1]] as Pt, [b[0] + out[0], b[1] + out[1]] as Pt, b];
  });

const chevron = (y: number, w: number, h: number, t: number) =>
  `M${100 - w},${y + h} L100,${y} L${100 + w},${y + h} V${y + h + t} L100,${y + t} L${100 - w},${y + h + t} Z`;

/* The two halves of the Hacker's hexagon, on either side of a slash that leans
   the way the one in </> does. */
const CUT_TOP: Pt = [121, 18];
const CUT_BOTTOM: Pt = [79, 182];
const leftHalf = (r: number): Pt[] => {
  const h = hex(r);
  return [h[5], h[0], CUT_TOP, CUT_BOTTOM, h[3], h[4]];
};

const shield = (k: number) =>
  `M100,${100 - 40 * k} L${100 + 32 * k},${100 - 28 * k} V${100 + 2 * k} C${100 + 32 * k},${100 + 22 * k} ${100 + 18 * k},${100 + 34 * k} 100,${100 + 42 * k} C${100 - 18 * k},${100 + 34 * k} ${100 - 32 * k},${100 + 22 * k} ${100 - 32 * k},${100 + 2 * k} V${100 - 28 * k} Z`;

/** What is left of the ghost's hexagon, square by square. */
const PIXELS: [number, number, number, number][] = [
  [128, 34, 13, 0.95], [143, 47, 12, 0.85], [160, 40, 8, 0.55], [135, 62, 14, 0.95], [153, 66, 11, 0.75],
  [172, 60, 6, 0.4], [140, 84, 14, 0.9], [159, 88, 10, 0.65], [177, 84, 7, 0.4], [141, 105, 14, 0.9],
  [160, 110, 10, 0.6], [179, 112, 6, 0.35], [136, 126, 14, 0.9], [154, 131, 11, 0.7], [171, 134, 7, 0.4],
  [129, 147, 13, 0.85], [146, 152, 9, 0.55], [162, 156, 6, 0.35], [184, 98, 5, 0.25], [186, 70, 5, 0.25],
];

/* ── The last two levels ──
 * Drawn from more layers than the rest, and out to the edge of the box: these
 * are the ones somebody works a year for. */

/** One side of the laurel, in two rows: the outer leaves longer than the inner. */
const laurel = (radius: number, count: number, from: number, to: number, lean: number) =>
  Array.from({ length: count }, (_, i) => {
    const deg = from + ((to - from) * i) / (count - 1);
    const [x, y] = at(radius, deg);
    return { x, y, turn: deg + 90 - lean, k: 1 - 0.3 * (i / (count - 1)) };
  });
const OUTER_LEAVES = laurel(83, 9, 108, 244, 34);
const INNER_LEAVES = laurel(69, 8, 114, 236, -14);

const Leaf: React.FC<{ x: number; y: number; turn: number; k: number; color: string; long: number }> = ({ x, y, turn, k, color, long }) => (
  <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)}) scale(${k.toFixed(2)})`}>
    <path d={`M${-long},0 Q${-long * 0.1},${-long * 0.62} ${long},0 Z`} fill={mix(color, '#ffe08a', 0.6)} />
    <path d={`M${-long},0 Q${-long * 0.1},${long * 0.62} ${long},0 Z`} fill={mix(color, '#6b1f04', 0.62)} />
    <path d={`M${-long},0 L${long},0`} stroke="#fff0c2" strokeWidth={1} />
  </g>
);

/** Rays of light behind an emblem, long and short in turn. */
const Rays: React.FC<{ color: string; n: number; from: number; long: number; short: number; width: number; opacity: number }> = ({ color, n, from, long, short, width, opacity }) => (
  <g opacity={opacity}>
    {Array.from({ length: n }, (_, i) => {
      const deg = -90 + (i * 360) / n;
      const spread = (width / from) * (180 / Math.PI) * 0.5;
      return <polygon key={i} points={poly([at(from, deg - spread), at(i % 2 ? short : long, deg), at(from, deg + spread)])} fill={i % 2 ? color : mix(color, WHITE, 0.35)} />;
    })}
  </g>
);

/* ── The root tree ──
 * 0xD is the top of the file system and the thing everything else grows from,
 * so it is drawn as a tree: the prompt in the trunk, roots under it, and leaves
 * that fan out into a crown. All of it is cut in planes like the other emblems.
 * Angles here are degrees from straight up, clockwise. */

const TREE_Y = 104;
const INK = '#070b13';
const fromTop = (r: number, deg: number, cy = TREE_Y): Pt => at(r, deg - 90, 100, cy);
/** Whether a surface pointing this way catches the light. */
const sunny = (nx: number, ny: number) => -nx * 0.55 - ny * 0.85 > 0;

/** A length of wood along a bent line, `w` thick at each point of it. */
interface Wood { p: Pt[]; w: number[] }

const woodSides = ({ p, w }: Wood, grow = 0) => {
  const normal = p.map((_, i): Pt => {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
  });
  const side = (k: 1 | -1) => p.map(([x, y], i): Pt => [x + k * normal[i][0] * (w[i] / 2 + grow), y + k * normal[i][1] * (w[i] / 2 + grow)]);
  return { normal, one: side(1), other: side(-1) };
};

const TREE_WOOD: Wood[] = (() => {
  const out: Wood[] = [];
  for (const s of [-1, 1]) {
    // Branches, one to each large leaf, and a twig from each to a small one.
    const branches = [[27, 0.62], [54, 0.74], [81, 0.93], [107, 1]];
    const fork = branches.map(([deg, k]) => fromTop(56, (s * deg * (k + 1)) / 2));
    branches.forEach(([deg, k], i) => out.push({ p: [fromTop(34, s * deg * k), fork[i], fromTop(76 - i * 2, s * deg)], w: [11, 7, 3] }));
    [13.5, 40.5, 67.5, 94].forEach((deg, i) => out.push({ p: [i === 0 ? fromTop(58, 0) : fork[i - 1], fromTop(66 - i, s * deg)], w: [4.6, 2.4] }));
    // Roots, and what splits off them.
    const under = (r: number, deg: number) => fromTop(r, s * (180 - deg));
    out.push({ p: [under(36, 17), under(62, 23), under(94, 17)], w: [11, 7, 0.4] });
    out.push({ p: [under(36, 37), under(60, 45), under(87, 38)], w: [10, 6.4, 0.4] });
    out.push({ p: [under(36, 58), under(56, 66), under(76, 61)], w: [9, 5.8, 0.4] });
    out.push({ p: [under(60, 22.6), under(77, 32)], w: [4.8, 0.4] });
    out.push({ p: [under(58, 44.5), under(72, 55)], w: [4.8, 0.4] });
    out.push({ p: [under(72, 20.6), under(84, 26)], w: [3.6, 0.4] });
  }
  out.push({ p: [[100, 64], [100, 30]], w: [12, 5] });
  out.push({ p: [[100, 140], [100, 176], [100, 200]], w: [12, 6, 0.4] });
  return out;
})();

/** Outlines first and wood over them, so every joint closes up. */
const TreeWood: React.FC = () => (
  <>
    {TREE_WOOD.map((wood, i) => {
      const { one, other } = woodSides(wood, 1.5);
      return <polygon key={`o${i}`} points={poly([...one, ...other.reverse()])} fill={INK} stroke={INK} strokeWidth={0.6} />;
    })}
    {TREE_WOOD.map((wood, i) => {
      const { normal, one, other } = woodSides(wood);
      return wood.p.slice(0, -1).map((a, k) => {
        const b = wood.p[k + 1];
        const lit = sunny(normal[k][0] + normal[k + 1][0], normal[k][1] + normal[k + 1][1]);
        return (
          <React.Fragment key={`${i}-${k}`}>
            <polygon points={poly([a, b, one[k + 1], one[k]])} fill={lit ? '#eec04a' : '#8f5e0d'} />
            <polygon points={poly([a, b, other[k + 1], other[k]])} fill={lit ? '#8f5e0d' : '#eec04a'} />
          </React.Fragment>
        );
      });
    })}
  </>
);

/** Light and shade of a leaf: outer lit, outer shaded, inner lit, inner shaded. */
const CUT_LEAF = {
  top: ['#ffffff', '#ffe9a3', '#ffe08a', '#d99a1e'],
  front: ['#fff3c4', '#eeb93a', '#f6cf5c', '#a56d0f'],
  back: ['#f0c04a', '#b47a14', '#c98f22', '#6e4708'],
};

/** A leaf cut like a stone: four planes and a long point outward. */
const CutLeaf: React.FC<{ deg: number; from: number; to: number; w: number; tone: keyof typeof CUT_LEAF }> = ({ deg, from, to, w, tone }) => {
  const [hiOut, loOut, hiIn, loIn] = CUT_LEAF[tone];
  const a = (deg * Math.PI) / 180;
  const tip = fromTop(to, deg);
  const base = fromTop(from, deg);
  const waist = fromTop(from + (to - from) * 0.42, deg);
  const peak = fromTop(from + (to - from) * 0.46, deg);
  const l: Pt = [waist[0] - w * Math.cos(a), waist[1] - w * Math.sin(a)];
  const r: Pt = [waist[0] + w * Math.cos(a), waist[1] + w * Math.sin(a)];
  const left = sunny(-Math.cos(a), -Math.sin(a));
  return (
    <>
      <polygon points={poly([tip, r, base, l])} fill={INK} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <polygon points={poly([tip, l, peak])} fill={left ? hiOut : loOut} />
      <polygon points={poly([tip, r, peak])} fill={left ? loOut : hiOut} />
      <polygon points={poly([base, l, peak])} fill={left ? hiIn : loIn} />
      <polygon points={poly([base, r, peak])} fill={left ? loIn : hiIn} />
    </>
  );
};

/** One ring of a hexagonal frame, a shade to each side. */
const GoldRing: React.FC<{ r: number; t: number; shades: string[] }> = ({ r, t, shades }) => {
  const outer = hex(r, 100, TREE_Y);
  const inner = hex(r - t, 100, TREE_Y);
  return (
    <>
      {outer.map((p, i) => {
        const n = (i + 1) % 6;
        return <polygon key={i} points={poly([p, outer[n], inner[n], inner[i]])} fill={shades[i]} />;
      })}
    </>
  );
};

/** The prompt, slanted as it is typed, every bar with a lit plane and a shaded one. */
const Prompt: React.FC = () => {
  const lean = (x: number, y: number): Pt => [x - y * 0.18, y];
  const up = (x: number, a: number, b: number) => poly([lean(x + a, -25), lean(x + b, -25), lean(x + b, 25), lean(x + a, 25)]);
  const across = (y: number, a: number, b: number) => poly([lean(-25, y + a), lean(25, y + a), lean(25, y + b), lean(-25, y + b)]);
  const X = [-10.5, 10.5];
  const Y = [-10, 10];
  const W = 4.3;
  return (
    <g transform={`translate(100 ${TREE_Y})`}>
      <g transform="translate(2 3)" fill="#4a2f04">
        {X.map((x) => <polygon key={x} points={up(x, -W, W)} />)}
        {Y.map((y) => <polygon key={y} points={across(y, -W, W)} />)}
      </g>
      {X.map((x) => (
        <React.Fragment key={x}>
          <polygon points={up(x, -W, 0)} fill="#ffeeb5" />
          <polygon points={up(x, 0, W)} fill="#e3a92f" />
        </React.Fragment>
      ))}
      {Y.map((y) => (
        <React.Fragment key={y}>
          <polygon points={across(y, -W, 0)} fill="#fffaea" />
          <polygon points={across(y, 0, W)} fill="#f3c84b" />
        </React.Fragment>
      ))}
    </g>
  );
};

/* ── The full drawings ── */

const FULL: React.FC<ArtProps>[] = [
  /* 0x1 Newbie: a light just switched on. */
  ({ color, uid }) => (
    <>
      <Frame outer={hex(84)} inner={hex(64)} color={color} tint={0.12} rim={0.6} />
      <Halo color="#a9c4ff" uid={uid} r={52} strength={0.5} />
      <polygon points={poly(hex(30))} fill="none" stroke={color} strokeOpacity={0.4} strokeWidth={2} />
      <polygon points={poly(hex(15))} fill="#dbe7ff" />
    </>
  ),
  /* 0x2 Explorer: a compass. */
  ({ color, uid }) => (
    <>
      <Frame outer={hex(86)} inner={hex(66)} color={color} tint={0.2} rim={0.85} />
      <Halo color="#a9c4ff" uid={uid} r={60} strength={0.32} />
      <circle cx={100} cy={100} r={44} fill="none" stroke={color} strokeOpacity={0.55} strokeWidth={2} strokeDasharray="3 8" strokeLinecap="round" />
      <g opacity={0.55}>
        <FacetStar color={mix(color, STEEL_LO, 0.45)} outer={30} inner={9} n={4} start={-45} />
      </g>
      <FacetStar color="#c3d3f0" outer={52} inner={10} n={4} />
      <circle cx={100} cy={100} r={6} fill={WELL} />
    </>
  ),
  /* 0x3 Hobbyist: a cog, and the nut inside it. */
  ({ color, uid }) => (
    <>
      <polygon points={poly(cog(80, 14, 17))} fill={mix(STEEL_LO, color, 0.24)} stroke={mix(color, WHITE, 0.1)} strokeOpacity={0.45} strokeWidth={1.6} strokeLinejoin="round" />
      <Frame outer={hex(80)} inner={hex(58)} color={color} tint={0.26} />
      <Halo color={color} uid={uid} r={56} strength={0.35} />
      <polygon points={poly(hex(38))} fill={color} />
      <polygon points={poly([hex(38)[4], hex(38)[5], hex(38)[0], hex(38)[1], [100, 100]])} fill={mix(color, WHITE, 0.42)} />
      <polygon points={poly([hex(38)[1], hex(38)[2], hex(38)[3], [100, 100]])} fill={mix(color, '#04101a', 0.35)} />
      <circle cx={100} cy={100} r={17} fill={WELL} />
    </>
  ),
  /* 0x4 Apprentice: rising through the ranks. */
  ({ color, uid }) => (
    <>
      <Frame outer={hex(88)} inner={hex(67)} color={color} tint={0.24} />
      <Halo color={color} uid={uid} r={62} strength={0.4} />
      <path d={chevron(106, 36, 21, 15)} fill={mix(color, STEEL_LO, 0.5)} />
      <path d={chevron(82, 36, 21, 15)} fill={color} />
      <path d={chevron(58, 36, 21, 15)} fill={mix(color, WHITE, 0.5)} />
    </>
  ),
  /* 0x5 Practitioner: a crystal, held at both ends. */
  ({ color, uid }) => (
    <>
      <Blade deg={-90} from={74} to={98} width={34} color={color} />
      <Blade deg={90} from={74} to={98} width={34} color={color} />
      <Frame outer={hex(84)} inner={hex(64)} color={color} tint={0.24} />
      <Halo color={color} uid={uid} r={62} strength={0.45} />
      <g stroke={color} strokeOpacity={0.45} strokeWidth={2}>
        {[-150, -30, 30, 150].map((deg) => {
          const a = at(30, deg);
          const b = at(63, deg);
          return <line key={deg} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
        })}
      </g>
      <Gem color={color} w={24} h={48} />
    </>
  ),
  /* 0x6 Hacker: the hexagon cut open. The cut is the slash in </>. */
  ({ color, uid }) => {
    const half = (id: string) => (
      <>
        <defs>
          <clipPath id={id}>
            <polygon points="-40,-40 126,-40 74,240 -40,240" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id})`}>
          <Frame outer={hex(86)} inner={hex(64)} color={color} tint={0.26} />
        </g>
        <path d="M81,76 L58,100 L81,124" fill="none" stroke={mix(color, WHITE, 0.25)} strokeWidth={10} strokeLinejoin="miter" />
      </>
    );
    return (
      <>
        <Halo color={color} uid={uid} r={96} strength={0.4} />
        <g transform="translate(-7 9)">{half(`${uid}-l`)}</g>
        <g transform="translate(7 -9) rotate(180 100 100)">{half(`${uid}-r`)}</g>
        <polygon points="128,2 136,2 72,198 64,198" fill={mix(color, WHITE, 0.72)} />
        <g fill={color}>
          <rect x={150} y={8} width={16} height={5} />
          <rect x={172} y={18} width={9} height={5} opacity={0.6} />
          <rect x={30} y={187} width={16} height={5} />
          <rect x={16} y={177} width={9} height={5} opacity={0.6} />
        </g>
      </>
    );
  },
  /* 0x7 Specialist: one thing, in focus. */
  ({ color, uid }) => (
    <>
      <Frame outer={diamond(98)} inner={diamond(72)} color={color} tint={0.24} />
      <Halo color={color} uid={uid} r={56} strength={0.45} />
      <circle cx={100} cy={100} r={34} fill="none" stroke={color} strokeWidth={6} />
      <circle cx={100} cy={100} r={18} fill="none" stroke={color} strokeOpacity={0.5} strokeWidth={2.4} />
      <g stroke={mix(color, WHITE, 0.45)} strokeWidth={6}>
        {[0, 90, 180, 270].map((deg) => {
          const a = at(26, deg);
          const b = at(54, deg);
          return <line key={deg} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
        })}
      </g>
      <circle cx={100} cy={100} r={7} fill="#e4f0ff" />
    </>
  ),
  /* 0x8 Professional: a shield with wings. */
  ({ color, uid }) => {
    const wing = (
      <>
        {[
          [[60, 72], [2, 42], [12, 64], [52, 94]],
          [[56, 92], [6, 74], [18, 93], [52, 112]],
          [[56, 110], [18, 104], [30, 120], [60, 128]],
        ].map((f, i) => {
          const q = f as Pt[];
          return (
            <g key={i}>
              <polygon points={poly([q[0], q[1], mid(q[2], q[3])])} fill={mix(STEEL_LO, color, 0.78)} />
              <polygon points={poly([q[1], q[2], q[3], q[0]])} fill={mix(STEEL_LO, color, 0.42)} />
              <line x1={q[0][0]} y1={q[0][1]} x2={q[1][0]} y2={q[1][1]} stroke={mix(color, WHITE, 0.4)} strokeWidth={2} />
            </g>
          );
        })}
      </>
    );
    return (
      <>
        <Halo color={color} uid={uid} r={98} strength={0.32} />
        {wing}
        <g transform={mirrorX}>{wing}</g>
        <Frame outer={hex(68)} inner={hex(52)} color={color} tint={0.28} />
        <path d={shield(0.86)} fill={mix(color, '#04101a', 0.25)} />
        <path d={`M100,${100 - 34.4} L${100 - 27.5},${100 - 24} V101.7 C72.5,119 84.5,129.2 100,136.1 Z`} fill={mix(color, WHITE, 0.4)} />
        <path d="M100,86 a9,9 0 0 1 5,16.5 L108,117 H92 L95,102.5 A9,9 0 0 1 100,86 Z" fill={WELL} />
      </>
    );
  },
  /* 0x9 Expert: everything turning around one thing understood. */
  ({ color, uid }) => {
    const ring = (turn: number, front: boolean) => (
      <path
        d={front ? 'M4,100 A96,30 0 0 0 196,100' : 'M4,100 A96,30 0 0 1 196,100'}
        transform={`rotate(${turn} 100 100)`}
        fill="none"
        stroke={front ? mix(color, WHITE, 0.3) : color}
        strokeOpacity={front ? 1 : 0.45}
        strokeWidth={front ? 4.5 : 3}
      />
    );
    return (
      <>
        <Halo color={color} uid={uid} r={96} strength={0.34} />
        {ring(-24, false)}
        {ring(24, false)}
        <Blade deg={-90} from={58} to={98} width={30} color={color} />
        <Blade deg={90} from={58} to={98} width={30} color={color} />
        <Frame outer={hex(66)} inner={hex(48)} color={color} tint={0.3} />
        <Gem color={color} w={21} h={36} />
        {ring(-24, true)}
        {ring(24, true)}
        <circle cx={at(96, 156)[0]} cy={at(96, 156)[1]} r={7.5} fill={mix(color, WHITE, 0.6)} />
        <circle cx={at(96, 24)[0]} cy={at(96, 24)[1]} r={7.5} fill={mix(color, WHITE, 0.6)} />
      </>
    );
  },
  /* 0xA Elite: blades in every direction. */
  ({ color, uid }) => (
    <>
      <Halo color={color} uid={uid} r={98} strength={0.34} />
      {[-60, -120, 60, 120].map((d) => (
        <Blade key={d} deg={d} from={46} to={82} width={24} color={color} tint={0.34} />
      ))}
      {[-22, -158, 22, 158].map((d) => (
        <Blade key={d} deg={d} from={46} to={98} width={26} color={color} tint={0.5} />
      ))}
      <Blade deg={-90} from={46} to={100} width={34} color={color} tint={0.56} />
      <Blade deg={90} from={46} to={100} width={34} color={color} tint={0.56} />
      <Frame outer={hex(60)} inner={hex(43)} color={color} tint={0.34} />
      <FacetStar color={color} outer={34} inner={16} n={6} />
      <circle cx={100} cy={100} r={6} fill="#fff" />
    </>
  ),
  /* 0xB Ghost: half here. */
  ({ color, uid }) => (
    <>
      <defs>
        <clipPath id={`${uid}-solid`}>
          <polygon points="0,0 126,0 126,52 134,52 134,78 126,78 126,122 134,122 134,150 122,150 122,200 0,200" />
        </clipPath>
      </defs>
      <Halo color={color} uid={uid} r={96} strength={0.34} />
      <g clipPath={`url(#${uid}-solid)`}>
        <Blade deg={-90} from={74} to={98} width={34} color={color} />
        <Blade deg={90} from={74} to={98} width={34} color={color} />
        <Frame outer={hex(86)} inner={hex(64)} color={color} tint={0.32} />
      </g>
      {PIXELS.map(([x, y, s, o], i) => (
        <rect key={i} x={x} y={y} width={s} height={s} fill={i % 3 ? color : mix(color, WHITE, 0.4)} opacity={o} />
      ))}
      {/* Somebody under a hood, and only the eyes to go by. */}
      <path d="M96,42 C74,50 62,72 60,98 L52,136 L72,146 L96,152 L118,146 V128 H128 V104 H136 V88 C132,66 118,50 96,42 Z" fill={mix(color, WELL, 0.5)} />
      <path d="M96,42 C74,50 62,72 60,98 L52,136 L72,146 C72,112 76,70 96,42 Z" fill={mix(color, WHITE, 0.22)} />
      <path d="M98,64 C82,74 76,92 78,112 L98,130 L118,112 C120,92 114,74 98,64 Z" fill="#060a12" />
      <path d="M83,95 L95,101 L93,107 L84,103 Z" fill="#fff" />
      <path d="M113,95 L101,101 L103,107 L112,103 Z" fill="#fff" />
    </>
  ),
  /* 0xC Legend: a star won, a laurel for it, and the sun behind both. */
  ({ color, uid }) => {
    const side = (
      <>
        <path d="M100,182 C44,178 14,136 20,84 C22,64 32,46 46,32" fill="none" stroke={mix(color, '#2a0f02', 0.45)} strokeWidth={3} strokeLinecap="round" />
        {INNER_LEAVES.map((l, i) => (
          <Leaf key={`i${i}`} {...l} long={13} color={mix(color, '#b8480a', 0.6)} />
        ))}
        {OUTER_LEAVES.map((l, i) => (
          <Leaf key={`o${i}`} {...l} long={18} color={color} />
        ))}
      </>
    );
    return (
      <>
        <Halo color="#ff7a14" uid={uid} r={100} strength={0.75} />
        <Rays color="#ff9a2e" n={20} from={44} long={99} short={78} width={10} opacity={0.3} />
        {side}
        <g transform={mirrorX}>{side}</g>
        {/* The crest between the tips of the laurel. */}
        <Blade deg={-112} from={48} to={84} width={18} color={color} tint={0.8} />
        <Blade deg={-68} from={48} to={84} width={18} color={color} tint={0.8} />
        <Blade deg={-90} from={48} to={99} width={26} color={color} tint={0.95} />
        <Frame outer={hex(61)} inner={hex(47)} color={color} tint={0.62} />
        <defs>
          <radialGradient id={`${uid}-core`}>
            <stop offset="0" stopColor="#ffb14a" stopOpacity={0.75} />
            <stop offset="1" stopColor="#ff6a00" stopOpacity={0} />
          </radialGradient>
        </defs>
        <circle cx={100} cy={100} r={44} fill={`url(#${uid}-core)`} />
        <FacetStar color="#d9580c" outer={37} inner={19} n={5} start={90} />
        <FacetStar color="#ffbe32" outer={45} inner={18} n={5} />
        <polygon points={poly(hex(8))} fill="#fff8e6" />
        {/* The ribbon that ties it. */}
        <polygon points="62,166 44,160 50,174 42,188 66,182" fill={mix(color, '#2a0f02', 0.55)} />
        <polygon points="138,166 156,160 150,174 158,188 134,182" fill={mix(color, '#2a0f02', 0.55)} />
        <path d="M58,160 Q100,176 142,160 V178 Q100,196 58,178 Z" fill="#e8780f" />
        <path d="M58,160 Q100,176 142,160 V164 Q100,180 58,164 Z" fill="#ffd98a" />
        <polygon points="100,170 107,179 100,188 93,179" fill="#fff8e6" />
      </>
    );
  },
  /* 0xD Root: the tree the whole system hangs from, lit from behind. */
  ({ color, uid, live }) => (
    <>
      <defs>
        <radialGradient id={`${uid}-light`}>
          <stop offset="0" stopColor="#ffd873" stopOpacity={0.85} />
          <stop offset="0.45" stopColor="#f3a72b" stopOpacity={0.3} />
          <stop offset="0.75" stopColor="#f3a11b" stopOpacity={0.07} />
          <stop offset="1" stopColor="#f3a11b" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${uid}-core`}>
          <stop offset="0" stopColor="#ffb52b" stopOpacity={0.6} />
          <stop offset="1" stopColor="#ffb52b" stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx={100} cy={100} r={100} fill={`url(#${uid}-light)`} />
      {/* The light behind the leaves turns, very slowly, for the one level that has it. */}
      <g className={live ? 'motion-safe:animate-[spin_90s_linear_infinite]' : undefined} style={{ transformOrigin: '100px 100px' }}>
        <Rays color={color} n={18} from={46} long={98} short={84} width={7} opacity={0.12} />
      </g>
      <TreeWood />
      {[-1, 1].map((s) => [13.5, 40.5, 67.5, 94].map((deg, i) => <CutLeaf key={s * deg} deg={s * deg} from={60 - i} to={82 - i * 1.5} w={6} tone="back" />))}
      {[-1, 1].map((s) => [27, 54, 81, 107].map((deg, i) => <CutLeaf key={s * deg} deg={s * deg} from={68 - i * 2.5} to={101 - i * 3} w={9.2 - i * 0.5} tone="front" />))}
      <CutLeaf deg={0} from={62} to={103} w={11.5} tone="top" />
      <polygon points={poly(hex(51, 100, TREE_Y))} fill={INK} stroke={INK} strokeWidth={3} />
      <GoldRing r={50.5} t={5.5} shades={[color, '#a06c10', '#5c3a04', '#7d520a', '#d79f2a', '#fff6d6']} />
      <GoldRing r={45} t={3} shades={['#7d520a', '#d79f2a', '#ffe08a', color, '#5c3a04', '#4a2f04']} />
      <polygon points={poly(hex(42, 100, TREE_Y))} fill={INK} />
      <circle cx={100} cy={TREE_Y} r={36} fill={`url(#${uid}-core)`} />
      <Prompt />
    </>
  ),
];

/* ── The small drawings ── */

const Plate: React.FC<{ color: string; points: Pt[]; well: Pt[]; k?: number }> = ({ color, points, well, k = 0.42 }) => (
  <>
    <polygon points={poly(points)} fill={mix(color, '#0d1420', k)} />
    <polygon points={poly(well)} fill={WELL} />
  </>
);

const SMALL: React.FC<{ color: string }>[] = [
  ({ color }) => (
    <>
      <Plate color={color} points={hex(96)} well={hex(70)} k={0.5} />
      <polygon points={poly(hex(30))} fill="#dbe7ff" />
    </>
  ),
  ({ color }) => (
    <>
      <Plate color={color} points={hex(96)} well={hex(74)} k={0.4} />
      <polygon points={poly(compass(66, 17))} fill="#dbe7ff" />
    </>
  ),
  ({ color }) => (
    <>
      <polygon points={poly(cog(84, 16, 20))} fill={mix(color, '#0d1420', 0.4)} />
      <polygon points={poly(hex(62))} fill={WELL} />
      <polygon points={poly(hex(44))} fill={color} />
      <circle cx={100} cy={100} r={17} fill={WELL} />
    </>
  ),
  ({ color }) => (
    <>
      <Plate color={color} points={hex(96)} well={hex(76)} k={0.3} />
      <path d={chevron(94, 44, 28, 22)} fill={color} />
      <path d={chevron(52, 44, 28, 22)} fill={mix(color, WHITE, 0.5)} />
    </>
  ),
  ({ color }) => (
    <>
      <Plate color={color} points={hex(97)} well={hex(74)} />
      <polygon points="100,36 128,84 100,164 72,84" fill={color} />
      <polygon points="100,36 72,84 100,164" fill={mix(color, WHITE, 0.45)} />
    </>
  ),
  ({ color }) => (
    <>
      <g transform="translate(-5 7)">
        <polygon points={poly(leftHalf(94))} fill={mix(color, '#0d1420', 0.42)} />
        <path d="M72,66 L42,100 L72,134" fill="none" stroke={color} strokeWidth={19} />
      </g>
      <g transform="translate(5 -7) rotate(180 100 100)">
        <polygon points={poly(leftHalf(94))} fill={mix(color, '#0d1420', 0.42)} />
        <path d="M72,66 L42,100 L72,134" fill="none" stroke={color} strokeWidth={19} />
      </g>
      <polygon points="124,0 142,0 76,200 58,200" fill={mix(color, WHITE, 0.6)} />
    </>
  ),
  ({ color }) => (
    <>
      <Plate color={color} points={diamond(100)} well={diamond(74)} />
      <circle cx={100} cy={100} r={29} fill="none" stroke={color} strokeWidth={14} />
      <circle cx={100} cy={100} r={10} fill="#fff" />
    </>
  ),
  ({ color }) => {
    const wing = (
      <>
        <polygon points="70,62 0,34 14,72 62,96" fill={mix(color, WHITE, 0.25)} />
        <polygon points="62,98 10,84 28,118 66,130" fill={mix(color, '#0d1420', 0.25)} />
      </>
    );
    return (
      <>
        {wing}
        <g transform={mirrorX}>{wing}</g>
        <path d={shield(1.42)} fill={mix(color, '#0d1420', 0.35)} />
        <path d={shield(0.94)} fill={mix(color, WHITE, 0.55)} />
      </>
    );
  },
  ({ color }) => (
    <>
      <Plate color={color} points={hex(74)} well={hex(52)} />
      <polygon points={poly(hex(30))} fill={mix(color, WHITE, 0.45)} />
      <ellipse cx={100} cy={100} rx={94} ry={34} transform="rotate(-26 100 100)" fill="none" stroke={mix(color, WHITE, 0.25)} strokeWidth={13} />
    </>
  ),
  ({ color }) => (
    <>
      <polygon points={poly(star(100, 46, 6))} fill={mix(color, '#0d1420', 0.25)} />
      <polygon points={poly(hex(46))} fill={WELL} />
      <polygon points={poly(hex(28))} fill={mix(color, WHITE, 0.5)} />
    </>
  ),
  ({ color }) => (
    <>
      <path d="M96,6 C56,24 34,66 32,110 L20,184 L96,196 L132,190 V158 H152 V120 H162 C160,68 138,24 96,6 Z" fill={color} />
      <path d="M96,48 C72,64 62,92 66,122 L96,152 L126,122 C130,92 120,64 96,48 Z" fill={WELL} />
      <path d="M68,92 L92,104 L88,118 L70,110 Z" fill="#fff" />
      <path d="M124,92 L100,104 L104,118 L122,110 Z" fill="#fff" />
      <g fill={color}>
        <rect x={168} y={128} width={18} height={18} opacity={0.7} />
        <rect x={150} y={164} width={20} height={20} opacity={0.6} />
        <rect x={174} y={88} width={14} height={14} opacity={0.5} />
      </g>
    </>
  ),
  ({ color }) => {
    const side = laurel(80, 5, 112, 226, 34).map((l, i) => (
      <g key={i} transform={`translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) rotate(${l.turn.toFixed(1)})`}>
        <path d="M-26,0 Q-4,-24 28,0 Q-4,24 -26,0 Z" fill={i % 2 ? color : mix(color, '#b8480a', 0.45)} />
      </g>
    ));
    return (
      <>
        {side}
        <g transform={mirrorX}>{side}</g>
        <polygon points={poly(star(66, 29, 5).map(([x, y]) => [x, y - 6] as Pt))} fill="#ffe08a" />
      </>
    );
  },
  ({ color }) => {
    const y = 116;
    const leaf = (deg: number) => {
      const turn = Math.abs(deg);
      const w = turn ? 15 : 17;
      const a = (deg * Math.PI) / 180;
      const [tip, waist, base] = [turn ? 104 - turn * 0.1 : 115, 70, 46].map((r) => fromTop(r, deg, y));
      const edge = (k: 1 | -1): Pt => [waist[0] + k * w * Math.cos(a), waist[1] + k * w * Math.sin(a)];
      const left = sunny(-Math.cos(a), -Math.sin(a));
      return (
        <React.Fragment key={deg}>
          <polygon points={poly([tip, edge(-1), base])} fill={left ? '#fff3c4' : '#d9962a'} />
          <polygon points={poly([tip, edge(1), base])} fill={left ? '#d9962a' : '#fff3c4'} />
        </React.Fragment>
      );
    };
    return (
      <>
        <path d="M66,150 L84,160 L70,197 Z M134,150 L116,160 L130,197 Z M89,160 H111 L100,200 Z" fill="#c98a1c" />
        {[-81, 81, -54, 54, -27, 27, 0].map(leaf)}
        <polygon points={poly(hex(64, 100, y))} fill={INK} />
        <polygon points={poly(hex(58, 100, y))} fill={color} />
        <polygon points={poly([0, 5, 4, 3].map((i) => hex(58, 100, y)[i]))} fill="#ffe08a" />
        <path d={`M96,${y - 32} L87,${y + 32} M117,${y - 32} L108,${y + 32} M67,${y - 11} H134 M65,${y + 11} H132`} fill="none" stroke={INK} strokeWidth={11.5} />
      </>
    );
  },
];

/** The art for a level, by its number: 1 for 0x1, up to 13 for 0xD. */
export const EmblemArt: React.FC<{ number: number; color: string; uid: string; small?: boolean; live?: boolean }> = ({ number, color, uid, small = false, live = false }) => {
  const i = Math.min(FULL.length, Math.max(1, number)) - 1;
  const Small = SMALL[i];
  const Full = FULL[i];
  return small ? <Small color={color} /> : <Full color={color} uid={uid} live={live} />;
};
