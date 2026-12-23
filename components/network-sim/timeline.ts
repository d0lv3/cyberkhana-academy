/* ─── When every packet moves, and along which cables ───
 *
 * Pure: a step and its topology in, a schedule in seconds out. The simulator
 * draws whatever this says is happening at time t, which is what lets it pause,
 * replay and jump between steps without anything being left half finished. */

import type { NetworkEdge, NetworkNode, Packet, SimulationStep } from './types';

export type Hop = {
  from: string;
  to: string;
  /** The cable it runs along, or null when the devices are not connected. */
  edgeId: string | null;
  start: number;
  end: number;
};

export type Flight = {
  index: number;
  packet: Packet;
  /** Every device it touches, the sender first. */
  path: string[];
  hops: Hop[];
  start: number;
  /** When it reaches the last device in `path`. */
  arrive: number;
  /** When there is nothing left to draw: later than `arrive` for a drop. */
  end: number;
  /** Set only when the packet is thrown away, to the device that does it. */
  droppedAt: string | null;
};

export type StepPlan = {
  flights: Flight[];
  /** Seconds until the last packet has landed. */
  motion: number;
  /** Seconds until nothing on the canvas is changing any more. */
  still: number;
  /** Seconds autoplay stays on the step: time to watch it and to read it. */
  hold: number;
};

/** A breath between a packet landing and the reply leaving. */
const GAP = 0.25;
/** How long a device handles a packet it is passing on. */
const DWELL = 0.14;
/** The fall of a dropped packet. */
export const DROP_TIME = 0.7;
/** How long a device shows that something just arrived. */
export const PULSE = 0.6;
/** Autoplay lingers this long after the last packet lands. */
const SETTLE = 1;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Devices that end a conversation rather than carry one. */
const HOSTS = new Set<NetworkNode['type']>(['pc', 'laptop', 'phone', 'server', 'dns-server']);

/**
 * The devices between two points, following the cables.
 *
 * Shortest path, except that passing through somebody's computer costs more
 * than passing through a switch, router, firewall or cloud, since that is not
 * how traffic travels. Null when no cable leads there.
 */
export function findPath(
  nodes: NetworkNode[],
  edges: NetworkEdge[],
  from: string,
  to: string
): string[] | null {
  if (from === to) return [from];
  const type = new Map(nodes.map((n) => [n.id, n.type]));
  if (!type.has(from) || !type.has(to)) return null;

  const cost = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const open = new Set([from]);
  while (open.size > 0) {
    let at = '';
    for (const id of open) if (!at || cost.get(id)! < cost.get(at)!) at = id;
    open.delete(at);
    if (at === to) break;
    for (const e of edges) {
      const next = e.from === at ? e.to : e.to === at ? e.from : null;
      if (!next || next === at || !type.has(next)) continue;
      const c = cost.get(at)! + (next !== to && HOSTS.has(type.get(next)!) ? 4 : 1);
      if (c < (cost.get(next) ?? Infinity)) {
        cost.set(next, c);
        prev.set(next, at);
        open.add(next);
      }
    }
  }
  if (!prev.has(to)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0])!);
  return path;
}

/** Seconds to read a step at an unhurried pace, in either language. */
export function readingSeconds(text: string): number {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return clamp(1.2 + words * 0.32, 2.6, 30);
}

export type PlanInput = {
  step: SimulationStep | undefined;
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  /** The step's words, in the language being read. */
  text: string;
  /** Length of the drawn cable between two devices. */
  hopLength: (from: string, to: string) => number;
  /** Width of the packet as drawn, so two on one cable do not overlap. */
  packetWidth: (packet: Packet) => number;
};

/**
 * Lay a step's packets out in time.
 *
 * Packets are listed in order, but a list cannot say whether two of them are a
 * question and its answer or a broadcast. So, unless the author said:
 *   - a packet leaving a device that an earlier packet was sent to waits for
 *     that one to arrive (a reply, or the next hop of a relay);
 *   - anything else leaves together with the packet before it.
 */
export function planStep({ step, nodes, edges, text, hopLength, packetWidth }: PlanInput): StepPlan {
  const flights: Flight[] = [];
  const known = new Set(nodes.map((n) => n.id));

  (step?.packets ?? []).forEach((packet, index) => {
    // A packet to or from a device that was deleted has nowhere to be drawn.
    if (!known.has(packet.from) || !known.has(packet.to) || packet.from === packet.to) return;

    const wired = findPath(nodes, edges, packet.from, packet.to);
    let path = wired ?? [packet.from, packet.to];
    let droppedAt: string | null = null;
    if (packet.droppedAt) {
      const at = path.indexOf(packet.droppedAt);
      // Dropped somewhere it no longer passes: the far end is the safe reading.
      path = at > 0 ? path.slice(0, at + 1) : path;
      droppedAt = path[path.length - 1];
    }

    const lengths = path.slice(1).map((id, i) => hopLength(path[i], id));
    // The same label is carried all the way, so a long route needs less time
    // per cable to be read, and a handshake across five devices stays watchable.
    const pace = [1, 0.8, 0.66][lengths.length - 1] ?? 0.56;
    const times = lengths.map((len) => clamp(len / 170, 1.05, 1.7) * pace);

    /* ── When it leaves ── */
    const before = flights[flights.length - 1];
    let start = 0;
    if (before) {
      if (packet.timing === 'after') start = before.end + GAP;
      else if (packet.timing === 'with') start = before.start;
      else {
        const cause = [...flights].reverse().find((f) => f.path[f.path.length - 1] === packet.from);
        start = cause ? cause.end + GAP : before.start;
      }
    }
    /* Two on the same cable at once would be one unreadable blob: the second
       follows as soon as the first has cleared its own length. */
    const speed = Math.max(1, lengths[0]) / times[0];
    for (const f of flights) {
      if (f.path[0] !== path[0] || f.path[1] !== path[1]) continue;
      const clear = ((packetWidth(f.packet) + packetWidth(packet)) / 2 + 12) / speed;
      if (Math.abs(start - f.start) < clear) start = f.start + clear;
    }

    let at = start;
    const hops: Hop[] = times.map((time, i) => {
      const from = path[i];
      const to = path[i + 1];
      const edge = edges.find(
        (e) => (e.from === from && e.to === to) || (e.from === to && e.to === from)
      );
      const hop = { from, to, edgeId: edge?.id ?? null, start: at, end: at + time };
      at += time + DWELL;
      return hop;
    });
    const arrive = hops[hops.length - 1].end;
    flights.push({
      index,
      packet,
      path,
      hops,
      start,
      arrive,
      end: arrive + (droppedAt ? DROP_TIME : 0),
      droppedAt,
    });
  });

  const motion = flights.reduce((m, f) => Math.max(m, f.end), 0);
  return { flights, motion, still: motion > 0 ? motion + PULSE : 0, hold: Math.max(motion + SETTLE, readingSeconds(text)) };
}

export type FlightState =
  | { phase: 'waiting' }
  | { phase: 'moving'; hop: Hop; progress: number }
  | { phase: 'inside'; at: string }
  | { phase: 'dropping'; progress: number }
  | { phase: 'done' };

/** What one packet is doing at time t. */
export function flightAt(flight: Flight, t: number): FlightState {
  if (t < flight.start) return { phase: 'waiting' };
  if (t >= flight.end) return { phase: 'done' };
  for (const hop of flight.hops) {
    if (t < hop.start) return { phase: 'inside', at: hop.from };
    if (t < hop.end) {
      return { phase: 'moving', hop, progress: (t - hop.start) / (hop.end - hop.start) };
    }
  }
  return { phase: 'dropping', progress: (t - flight.arrive) / DROP_TIME };
}
