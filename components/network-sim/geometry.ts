/* ─── Where things are drawn ───
 * The scene is a fixed 900×520 space. Devices sit at 0 to 100 on each axis. */

export const VB_W = 900;
export const VB_H = 520;

export type Pt = { x: number; y: number };
export type Centre = { cx: number; cy: number };

/* Trim distances so routes meet the device edge, not its centre */
const H_TRIM = 60;
const V_TRIM_TOP = 62;
export const V_TRIM_BOTTOM = 104; // clears the name/IP/sublabel stack

/**
 * Orthogonal route between two node centres, like a real topology diagram:
 * straight when roughly aligned, H-V-H / V-H-V elbows otherwise.
 */
export function routePoints(a: Centre, b: Centre, trimBottom = V_TRIM_BOTTOM): Pt[] {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;

  // Nearly horizontal: straight, side-anchored
  if (Math.abs(dy) < 16) {
    const s = Math.sign(dx) || 1;
    const trim = Math.max(0, Math.min(H_TRIM, Math.abs(dx) / 2 - 6));
    return [
      { x: a.cx + s * trim, y: a.cy },
      { x: b.cx - s * trim, y: b.cy },
    ];
  }

  // Nearly vertical: straight, top/bottom-anchored
  if (Math.abs(dx) < 16) {
    const s = Math.sign(dy) || 1;
    const half = Math.abs(dy) / 2 - 6;
    const tA = Math.max(0, Math.min(s > 0 ? trimBottom : V_TRIM_TOP, half));
    const tB = Math.max(0, Math.min(s > 0 ? V_TRIM_TOP : trimBottom, half));
    return [
      { x: a.cx, y: a.cy + s * tA },
      { x: b.cx, y: b.cy - s * tB },
    ];
  }

  // Horizontal-dominant: H-V-H elbow
  if (Math.abs(dx) >= Math.abs(dy)) {
    const s = Math.sign(dx);
    const trim = Math.max(0, Math.min(H_TRIM, Math.abs(dx) / 2 - 4));
    const sx = a.cx + s * trim;
    const tx = b.cx - s * trim;
    const midX = (sx + tx) / 2;
    return [
      { x: sx, y: a.cy },
      { x: midX, y: a.cy },
      { x: midX, y: b.cy },
      { x: tx, y: b.cy },
    ];
  }

  // Vertical-dominant: V-H-V elbow
  const s = Math.sign(dy);
  const half = Math.abs(dy) / 2 - 4;
  const tA = Math.max(0, Math.min(s > 0 ? trimBottom : V_TRIM_TOP, half));
  const tB = Math.max(0, Math.min(s > 0 ? V_TRIM_TOP : trimBottom, half));
  const sy = a.cy + s * tA;
  const ty = b.cy - s * tB;
  const midY = (sy + ty) / 2;
  return [
    { x: a.cx, y: sy },
    { x: a.cx, y: midY },
    { x: b.cx, y: midY },
    { x: b.cx, y: ty },
  ];
}

/** SVG path through the waypoints with rounded elbows. */
export function pathFrom(points: Pt[], radius = 10): string {
  if (points.length < 2) return '';
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const p = points[i];
    const next = points[i + 1];
    const d1 = Math.hypot(p.x - prev.x, p.y - prev.y) || 1;
    const d2 = Math.hypot(next.x - p.x, next.y - p.y) || 1;
    const r1 = Math.min(radius, d1 / 2);
    const r2 = Math.min(radius, d2 / 2);
    const inX = p.x - ((p.x - prev.x) / d1) * r1;
    const inY = p.y - ((p.y - prev.y) / d1) * r1;
    const outX = p.x + ((next.x - p.x) / d2) * r2;
    const outY = p.y + ((next.y - p.y) / d2) * r2;
    d += ` L ${inX} ${inY} Q ${p.x} ${p.y} ${outX} ${outY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

/** Midpoint of the route: label chips sit on the elbow riser. */
export function routeMid(points: Pt[]): Pt {
  if (points.length === 4) {
    return { x: (points[1].x + points[2].x) / 2, y: (points[1].y + points[2].y) / 2 };
  }
  const a = points[0];
  const b = points[points.length - 1];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function routeLength(points: Pt[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

/** The point a share (0 to 1) of the way along the route. */
export function pointAlong(points: Pt[], share: number): Pt {
  let left = routeLength(points) * Math.max(0, Math.min(1, share));
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len && len > 0) {
      return { x: a.x + ((b.x - a.x) * left) / len, y: a.y + ((b.y - a.y) * left) / len };
    }
    left -= len;
  }
  return points[points.length - 1];
}
