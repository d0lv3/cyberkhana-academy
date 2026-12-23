/* ─── Placing devices when nobody has ───
 *
 * An author drags devices about until the diagram reads well. A file written by
 * an AI agent has nobody looking at it, and coordinates are the part such files
 * get wrong. So a file only says what is connected and which zone holds what,
 * and this finds the arrangement: devices on a grid, swapped about until no
 * swap makes the drawing better.
 *
 * No randomness that is not seeded: the same file always gives the same map. */

import { VB_H, VB_W, routePoints, type Centre, type Pt } from './geometry';

export type LayoutDevice = { id: string; /** Widest line of text under it, in scene units. */ width: number };
export type LayoutInput = {
  devices: LayoutDevice[];
  connections: { from: string; to: string }[];
  zones: { devices: string[] }[];
};
export type LayoutRect = { x: number; y: number; w: number; h: number };
export type LayoutResult = {
  positions: Record<string, { x: number; y: number }>;
  zones: LayoutRect[];
};

/** Beyond this the scene has no room left for names. */
export const MAX_PLACED = 21;

/* Rows of each grid, and how far a zone reaches above and below a row: enough
   for its own name and a note over the device, and for the lines beneath it. */
const GRIDS = [
  { rows: [49], up: 24.5, down: 23.5, price: 0 },
  { rows: [26.5, 75.5], up: 23.5, down: 22.5, price: 0.4 },
  { rows: [16, 48.5, 81], up: 15, down: 17.2, price: 6 },
];

type Cell = { x: number; y: number; col: number; row: number };
type Seg = [Pt, Pt];
type Route = { segs: Seg[]; length: number };
type Grid = {
  cols: number;
  rows: number[];
  up: number;
  down: number;
  price: number;
  cells: Cell[];
  /** The cable between any two cells, worked out once: a search asks thousands of times. */
  route: (a: number, b: number) => Route;
};

const centre = (c: Cell): Centre => ({ cx: (c.x / 100) * VB_W, cy: (c.y / 100) * VB_H });

function makeGrid(shape: (typeof GRIDS)[number], cols: number): Grid {
  const cells = shape.rows.flatMap((y, row) =>
    Array.from({ length: cols }, (_, col) => ({ x: 2 + ((col + 0.5) * 96) / cols, y, col, row }))
  );
  const known: Route[] = [];
  return {
    ...shape,
    cols,
    price: shape.price + (cols === 6 ? 1 : cols === 7 ? 3 : 0),
    cells,
    route: (a, b) => {
      const key = a * cells.length + b;
      if (!known[key]) {
        const pts = routePoints(centre(cells[a]), centre(cells[b]));
        const segs = pts.slice(1).map((p, i): Seg => [pts[i], p]);
        known[key] = { segs, length: segs.reduce((n, [p, q]) => n + Math.abs(p.x - q.x) + Math.abs(p.y - q.y), 0) };
      }
      return known[key];
    },
  };
}

const span = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);

/** Does an axis-aligned segment touch a box? */
function hits([a, b]: Seg, box: { l: number; r: number; t: number; b: number }): boolean {
  const [x0, x1] = span(a.x, b.x);
  const [y0, y1] = span(a.y, b.y);
  return x1 > box.l && x0 < box.r && y1 > box.t && y0 < box.b;
}

function zoneRect(grid: Grid, members: Cell[]): LayoutRect {
  const half = 48 / grid.cols - 0.5;
  const l = Math.max(0.6, Math.min(...members.map((m) => m.x)) - half);
  const r = Math.min(99.4, Math.max(...members.map((m) => m.x)) + half);
  const t = Math.max(0.6, Math.min(...members.map((m) => m.y)) - grid.up);
  const b = Math.min(99.4, Math.max(...members.map((m) => m.y)) + grid.down);
  return { x: l, y: t, w: r - l, h: b - t };
}

/** How badly an arrangement reads. Lower is better, and nothing is absolute. */
function price(input: LayoutInput, grid: Grid, place: number[]): number {
  const { devices, connections, zones } = input;
  const { cells } = grid;
  const cellOf = new Map(devices.map((d, i) => [d.id, place[i]]));
  const at = new Map(devices.map((d, i) => [d.id, cells[place[i]]]));
  let cost = grid.price;

  /* ── Cables: short, straight, and not through anything ── */
  const cables = connections.map((c) => {
    const a = cellOf.get(c.from)!;
    const b = cellOf.get(c.to)!;
    const { segs, length } = grid.route(a, b);
    cost += (Math.abs(cells[a].x - cells[b].x) * 9 + Math.abs(cells[a].y - cells[b].y) * 5.2) / 260 + length / 900;
    if (segs.length > 1) cost += 0.35;
    // Too short to watch a packet cross it.
    if (length < 80) cost += (80 - length) / 70;
    return { c, segs };
  });
  devices.forEach((d, i) => {
    const { cx, cy } = centre(cells[place[i]]);
    const box = { l: cx - 52, r: cx + 52, t: cy - 55, b: cy + 95 };
    for (const { c, segs } of cables) {
      if (c.from === d.id || c.to === d.id) continue;
      if (segs.some((s) => hits(s, box))) cost += 7;
    }
  });
  for (let i = 0; i < cables.length; i++) {
    for (let j = i + 1; j < cables.length; j++) {
      const a = cables[i];
      const b = cables[j];
      const shared = [a.c.from, a.c.to].some((id) => id === b.c.from || id === b.c.to);
      for (const s of a.segs) {
        const [x0, x1] = span(s[0].x, s[1].x);
        const [y0, y1] = span(s[0].y, s[1].y);
        for (const o of b.segs) {
          if (!hits(o, { l: x0 - 2, r: x1 + 2, t: y0 - 2, b: y1 + 2 })) continue;
          if (!shared) {
            cost += 2.5;
            continue;
          }
          /* Two cables may leave a switch as one and split. Running along each
             other sideways past the split is what reads as a wrong turn. */
          const together = Math.min(x1, Math.max(o[0].x, o[1].x)) - Math.max(x0, Math.min(o[0].x, o[1].x));
          if (together > 30) cost += 0.4 + together / 260;
        }
      }
    }
  }

  /* ── Names that would run into each other ── */
  for (let i = 0; i < devices.length; i++) {
    for (let j = i + 1; j < devices.length; j++) {
      const a = cells[place[i]];
      const b = cells[place[j]];
      if (a.row !== b.row) continue;
      const over = (devices[i].width + devices[j].width) / 2 + 14 - (Math.abs(a.x - b.x) / 100) * VB_W;
      if (over > 0) cost += 1 + over / 20;
    }
  }

  /* ── Zones: hold their own devices, nobody else's, and stay apart ── */
  const rects = zones.map((z) => zoneRect(grid, z.devices.map((id) => at.get(id)!)));
  zones.forEach((z, i) => {
    const r = rects[i];
    cost += (r.w * r.h) / 6000;
    devices.forEach((d, k) => {
      if (z.devices.includes(d.id)) return;
      const c = cells[place[k]];
      if (c.x > r.x && c.x < r.x + r.w && c.y > r.y && c.y < r.y + r.h) cost += 14;
    });
    // A cable under the zone's name reads as a cable that stops.
    const plate = {
      l: (r.x / 100) * VB_W + 10,
      r: (r.x / 100) * VB_W + 130,
      t: (r.y / 100) * VB_H + 8,
      b: (r.y / 100) * VB_H + 42,
    };
    for (const { segs } of cables) if (segs.some((s) => hits(s, plate))) cost += 0.8;
    // The full screen button sits in that corner.
    if (plate.r > VB_W - 60 && plate.t < 40) cost += 1.5;
    for (let j = i + 1; j < zones.length; j++) {
      const o = rects[j];
      const inside = (a: string[], b: string[]) => a.every((id) => b.includes(id));
      if (inside(z.devices, zones[j].devices) || inside(zones[j].devices, z.devices)) continue;
      const w = Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x);
      const h = Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y);
      if (w > 0 && h > 0) cost += 8 + (w * h) / 100;
    }
  });

  /* ── Centred: a spare column belongs in the middle, or nowhere ── */
  const used = place.map((c) => cells[c].col);
  cost += (Math.min(...used) + grid.cols - 1 - Math.max(...used)) * 1.4;

  /* ── The story starts on the left, usually with the first device listed ── */
  if (devices.length > 0) cost += (cells[place[0]].x / 100) * 0.9 + (cells[place[0]].y / 100) * 0.3;
  return cost;
}

/** Swap contents of cells until no swap helps. */
function settle(input: LayoutInput, grid: Grid, start: number[]): { place: number[]; cost: number } {
  const place = [...start];
  let cost = price(input, grid, place);
  for (let sweep = 0; sweep < 12; sweep++) {
    let better = false;
    for (let i = 0; i < place.length; i++) {
      for (let cell = 0; cell < grid.cells.length; cell++) {
        const was = place[i];
        if (cell === was) continue;
        const other = place.indexOf(cell);
        place[i] = cell;
        if (other >= 0) place[other] = was;
        const next = price(input, grid, place);
        if (next < cost - 1e-9) {
          cost = next;
          better = true;
        } else {
          place[i] = was;
          if (other >= 0) place[other] = cell;
        }
      }
    }
    if (!better) break;
  }
  return { place, cost };
}

/** Devices in the order a walk along the cables meets them. */
function walk({ devices, connections }: LayoutInput, from: number): number[] {
  const order: number[] = [];
  const index = new Map(devices.map((d, i) => [d.id, i]));
  const queue = [from, ...devices.keys()];
  while (queue.length > 0) {
    const at = queue.shift()!;
    if (order.includes(at)) continue;
    order.push(at);
    const near = connections
      .flatMap((c) => (c.from === devices[at].id ? [c.to] : c.to === devices[at].id ? [c.from] : []))
      .map((id) => index.get(id)!)
      .filter((i) => !order.includes(i));
    queue.unshift(...near);
  }
  return order;
}

/** The same shuffles every time, so the same file always gives the same map. */
function shuffler(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  return (list: number[]): number[] => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
}

const round = (v: number) => Math.round(v * 10) / 10;

export function autoLayout(input: LayoutInput): LayoutResult {
  const n = input.devices.length;
  if (n === 0) return { positions: {}, zones: [] };

  let best: { cost: number; place: number[]; grid: Grid } | null = null;
  const shuffle = shuffler(n * 7919 + input.connections.length);
  for (const shape of GRIDS) {
    const fewest = Math.max(1, Math.ceil(n / shape.rows.length));
    for (let cols = fewest; cols <= Math.min(7, fewest + 2); cols++) {
      if (cols * shape.rows.length < n) continue;
      const grid = makeGrid(shape, cols);
      const { cells } = grid;
      // Along the rows, back and forth along them, and down the columns.
      const paths = [
        cells.map((_, i) => i),
        cells.map((c) => c.row * cols + (c.row % 2 ? cols - 1 - c.col : c.col)),
        cells.map((_, i) => i).sort((a, b) => cells[a].col - cells[b].col || cells[a].row - cells[b].row),
      ];
      const starts = (n > 12 ? [0] : [0, n - 1]).flatMap((from) => {
        const order = walk(input, from);
        return paths.map((path) => {
          const start: number[] = [];
          order.forEach((device, k) => {
            start[device] = path[k];
          });
          return start;
        });
      });
      // A few from nowhere in particular, for when every orderly start gets stuck.
      for (let i = 0; i < (n > 12 ? 3 : 8); i++) starts.push(shuffle(paths[0]).slice(0, n));
      for (const start of starts) {
        const found = settle(input, grid, start);
        if (!best || found.cost < best.cost - 1e-9) best = { ...found, grid };
      }
    }
  }
  /* The same drawing the other way round is just as tidy, and a swap at a time
     never gets there. Worth a look, since the story should start on the left. */
  const { cols } = best!.grid;
  const mirrored = best!.place.map((c) => c - (c % cols) + (cols - 1 - (c % cols)));
  const flipped = settle(input, best!.grid, mirrored);
  if (flipped.cost < best!.cost - 1e-9) best = { ...flipped, grid: best!.grid };
  const { place, grid } = best!;
  const { cells } = grid;
  const at = new Map(input.devices.map((d, i) => [d.id, cells[place[i]]]));
  return {
    positions: Object.fromEntries(input.devices.map((d, i) => [d.id, { x: round(cells[place[i]].x), y: round(cells[place[i]].y) }])),
    zones: input.zones.map((z, i) => {
      const r = zoneRect(grid, z.devices.map((id) => at.get(id)!));
      // A zone within another steps in from its edge, so both outlines show.
      const depth = input.zones.filter(
        (o, j) =>
          j !== i &&
          z.devices.every((id) => o.devices.includes(id)) &&
          (o.devices.length > z.devices.length || j < i)
      ).length;
      const by = Math.min(depth, 3) * 1.4;
      return { x: round(r.x + by), y: round(r.y + by), w: round(r.w - by * 2), h: round(r.h - by * 2) };
    }),
  };
}
