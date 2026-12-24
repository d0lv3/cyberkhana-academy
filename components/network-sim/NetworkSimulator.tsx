import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from 'framer-motion';
import { RotateCcw, Move, Maximize2, Minimize2, Map as MapIcon, LocateFixed } from 'lucide-react';
import { tFor, type NetworkSimulation, type Packet } from './types';
import { useLang } from '../../contexts/LangContext';
import { useLiftedHost } from '../ui/useLiftedHost';
import DeviceNode, { type TextSizes } from './DeviceNode';
import PacketAnimation, { capsuleWidth } from './PacketAnimation';
import PacketDetails from './PacketDetails';
import SimulationControls from './SimulationControls';
import {
  VB_H,
  VB_W,
  V_TRIM_BOTTOM,
  pathFrom,
  pointAlong,
  routeLength,
  routeMid,
  routePoints,
  type Centre,
  type Pt,
} from './geometry';
import { PULSE, flightAt, planStep, type Flight, type Hop, type StepPlan } from './timeline';
import { MONO, SANS, directionFor, fontFor, isArabic, textWidth, useFontsVersion } from './textMetrics';
import { usePlayhead } from './usePlayhead';

interface NetworkSimulatorProps {
  simulation: NetworkSimulation;
  /**
   * If provided, dragging a device reports its new default position (0–100).
   * The creator builder uses this to persist the default layout. When omitted,
   * devices are still draggable, but only rearrange the view locally (student mode).
   */
  onNodeMove?: (id: string, x: number, y: number) => void;
  /**
   * Which language to resolve the labels in. Defaults to the interface
   * language, which is what a student gets. The builder passes the tab the
   * author is editing, so the preview shows the copy being typed rather than
   * whatever the studio happens to be set to.
   */
  lang?: 'en' | 'ar';
}

const STEEL = '#45556f';
const STUB = '#3c4d6b';
const REQUEST = '#9fef00';

/** Below this many pixels per unit the whole map is too small to read. */
const FOLLOW_BELOW = 0.5;
/** A pane this narrow is laid out like a phone. */
const NARROW = 560;
/** How much of the scene's width the close view shows. */
const FOLLOW_WIDTH = 440;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

/** The size of an element, and whether any useful part of it is on screen. */
function useCanvasBox(ref: React.RefObject<HTMLDivElement | null>) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    };
    measure();
    const size = new ResizeObserver(measure);
    size.observe(el);
    /* On a phone the simulation waits behind a tab, and in a lab it sits below
       the fold. It should start when it is seen, not when it is mounted. */
    const seen = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.3,
    });
    seen.observe(el);
    return () => {
      size.disconnect();
      seen.disconnect();
    };
  }, [ref]);
  return { ...box, visible };
}

/** A number that glides to where it is told to be. */
function useEased(target: number, instant: boolean): number {
  const [value, setValue] = useState(target);
  const from = useRef(value);
  from.current = value;
  useEffect(() => {
    if (instant || Math.abs(from.current - target) < 0.5) {
      setValue(target);
      return;
    }
    const start = from.current;
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = clamp((now - began) / 260, 0, 1);
      setValue(start + (target - start) * easeInOut(p));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, instant]);
  return value;
}

/**
 * Renders a network topology with animated packet flow.
 *
 * Layout:
 *  ┌────────────────────────────┐
 *  │        SVG canvas          │
 *  │   (nodes, edges, packets)  │
 *  ├────────────────────────────┤
 *  │     Step info + controls   │
 *  └────────────────────────────┘
 *
 * Everything that moves is a function of one clock (usePlayhead) and one
 * schedule (planStep), so any moment can be paused, replayed or jumped to.
 */
const NetworkSimulator: React.FC<NetworkSimulatorProps> = ({ simulation, onNodeMove, lang }) => {
  const { nodes, edges, steps } = simulation;
  const { lang: uiLang } = useLang();
  const L = lang ?? uiLang;
  const ar = L === 'ar';
  /** Every student-visible string on the canvas goes through here. */
  const text = (v: Parameters<typeof tFor>[0]) => tFor(v, L);

  const reduced = !!useReducedMotion();
  const fonts = useFontsVersion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const dotsId = `sim-dots-${uid}`;
  const glowId = `sim-glow-${uid}`;

  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const canvas = useCanvasBox(canvasRef);

  const [overrides, setOverrides] = useState<Record<string, { x: number; y: number }>>({});
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const { slotRef, host } = useLiftedHost(isMaximized, L === 'ar' ? 'rtl' : 'ltr');
  const [openPacket, setOpenPacket] = useState<number | null>(null);
  const [wholeMap, setWholeMap] = useState(false);

  const editable = !!onNodeMove;

  /* ── How big one unit of the scene is, in pixels ── */
  const fit = canvas.w > 0 && canvas.h > 0 ? Math.min(canvas.w / VB_W, canvas.h / VB_H) : 1;
  /* Moving in only helps a narrow canvas. One that is wide but short, like the
     panel in a lab, would lose most of the map for nothing. */
  const small = canvas.w > 0 && canvas.w < NARROW && fit < FOLLOW_BELOW && !editable;
  const follow = small && !wholeMap;
  const zoom = follow ? Math.max(fit, Math.min(0.85, canvas.w / FOLLOW_WIDTH)) : fit;

  /* ── Positions (0–100 → scene) ── */
  const nodeXY = (id: string): { x: number; y: number } => {
    const node = nodes.find((n) => n.id === id);
    if (!node) return { x: 0, y: 0 };
    if (!editable && overrides[id]) return overrides[id];
    return { x: node.x, y: node.y };
  };
  const nodePos = (id: string): Centre => {
    const { x, y } = nodeXY(id);
    return { cx: (x / 100) * VB_W, cy: (y / 100) * VB_H };
  };

  /* ── Text sizes ──
     Sizes are in scene units, so they shrink with the canvas. When it is small
     they grow to compensate, but never so far that two neighbours' names would
     run into each other. */
  const roomForText = useMemo(() => {
    let room = 1.5;
    const width = nodes.map((n) =>
      Math.max(textWidth(tFor(n.label, L), 17, 700, SANS), n.ip ? textWidth(n.ip, 16, 600, MONO) : 0)
    );
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = (Math.abs(nodes[i].x - nodes[j].x) / 100) * VB_W;
        const dy = (Math.abs(nodes[i].y - nodes[j].y) / 100) * VB_H;
        if (dy > 60 || dx < 20) continue;
        room = Math.min(room, (dx - 14) / Math.max(1, (width[i] + width[j]) / 2));
      }
    }
    return Math.max(1, room);
  }, [nodes, L, fonts]); // eslint-disable-line react-hooks/exhaustive-deps
  const grow = (base: number, px: number, most = roomForText) =>
    clamp(px / zoom, base, base * Math.max(1, most));
  const labelSize = grow(17, 12);
  const ipSize = grow(16, 11);
  const subSize = grow(11, 10);
  const noteSize = grow(11, 11, 1.5);
  const sizes = useMemo<TextSizes>(
    () => ({ label: labelSize, ip: ipSize, sub: subSize, note: noteSize }),
    [labelSize, ipSize, subSize, noteSize]
  );
  const packetScale = grow(13.5, 12, 1.4) / 13.5;
  const trimBottom = V_TRIM_BOTTOM + (labelSize - 17) + (ipSize - 16) * 1.44;

  /* ── The schedule of each step ──
     Worked out from where the author put the devices, so a student moving one
     about does not change the timing under a packet that is already flying. */
  const plans = useMemo(() => {
    const centre = (id: string): Centre => {
      const n = nodes.find((x) => x.id === id);
      return { cx: ((n?.x ?? 0) / 100) * VB_W, cy: ((n?.y ?? 0) / 100) * VB_H };
    };
    const made = new Map<number, StepPlan>();
    return (index: number): StepPlan => {
      let plan = made.get(index);
      if (!plan) {
        const s = steps[index];
        plan = planStep({
          step: s,
          nodes,
          edges,
          text: `${tFor(s?.title, L)} ${tFor(s?.description, L)}`,
          hopLength: (a, b) => routeLength(routePoints(centre(a), centre(b))),
          packetWidth: (p: Packet) => capsuleWidth(tFor(p.label, L), packetScale),
        });
        made.set(index, plan);
      }
      return plan;
    };
  }, [nodes, edges, steps, L, packetScale, fonts]); // eslint-disable-line react-hooks/exhaustive-deps

  const head = usePlayhead(plans, steps.length, !canvas.visible || openPacket !== null);
  const { step: currentStep, plan } = head;
  /** Less motion means the outcome is shown at once, not a faster animation. */
  const now = reduced ? Math.max(head.t, plan.motion) : head.t;
  const step = steps[currentStep];

  /* ── A different lesson starts from its own beginning ──
     Lessons can share a simulation id, so the devices are compared as well. */
  const identity = editable ? simulation.id : `${simulation.id}|${nodes.map((n) => n.id).join()}`;
  const { restart } = head;
  useEffect(() => {
    setOverrides({});
    setOpenPacket(null);
    restart();
  }, [identity, restart]);

  /* ── What each packet, cable and device is doing right now ── */
  const flights = plan.flights.map((f) => ({ flight: f, state: flightAt(f, now) }));
  const hopRoute = (hop: Pick<Hop, 'from' | 'to'>) =>
    routePoints(nodePos(hop.from), nodePos(hop.to), trimBottom);

  type Traffic = { color: string; flowing: boolean; forward: boolean };
  const traffic = new Map<string, Traffic>();
  const airLinks: { key: string; d: string; color: string; flowing: boolean }[] = [];
  const pulses: { key: string; id: string; p: number; color: string }[] = [];
  const reached = new Set<string>();
  const droppedAt = new Set<string>();
  for (const { flight } of flights) {
    const color = flight.packet.color || REQUEST;
    if (now >= flight.start) reached.add(flight.path[0]);
    if (flight.droppedAt && now >= flight.arrive) droppedAt.add(flight.droppedAt);
    for (const hop of flight.hops) {
      if (now < hop.start) break;
      const flowing = now < hop.end;
      if (hop.edgeId) {
        const edge = edges.find((e) => e.id === hop.edgeId);
        if (flowing || !traffic.get(hop.edgeId)?.flowing) {
          traffic.set(hop.edgeId, { color, flowing, forward: edge?.from === hop.from });
        }
      } else {
        airLinks.push({ key: `${flight.index}-${hop.to}`, d: pathFrom(hopRoute(hop)), color, flowing });
      }
      if (!flowing) {
        reached.add(hop.to);
        const p = (now - hop.end) / PULSE;
        const drop = flight.droppedAt === hop.to && hop.end === flight.arrive;
        if (p < 1 && !reduced) {
          pulses.push({ key: `${flight.index}-${hop.to}`, id: hop.to, p, color: drop ? '#ef4444' : color });
        }
      }
    }
  }
  /* The author's highlights win. A step without any lights up whatever the
     packets have touched, rather than leaving every device grey. */
  const authored = step?.highlights ?? [];
  const lit = authored.length > 0 ? new Set(authored) : reached;

  type Drawn = Pt & { flight: Flight; opacity: number; scale: number; rotate: number; color: string };
  const drawn: Drawn[] = [];
  const parked = new Map<string, number>();
  for (const { flight, state } of flights) {
    const color = flight.packet.color || REQUEST;
    if (reduced) {
      // Nothing flies, so the packet rests on the cable it travelled.
      const lastHop = flight.hops[flight.hops.length - 1];
      const spot = [lastHop.from, lastHop.to].sort().join();
      const row = parked.get(spot) ?? 0;
      parked.set(spot, row + 1);
      const mid = pointAlong(hopRoute(lastHop), 0.5);
      drawn.push({ flight, x: mid.x, y: mid.y - row * 34 * packetScale, opacity: 1, scale: 1, rotate: 0, color });
      continue;
    }
    if (state.phase === 'moving') {
      const p = state.progress;
      const at = pointAlong(hopRoute(state.hop), easeInOut(p));
      const first = state.hop === flight.hops[0];
      const lastHop = state.hop === flight.hops[flight.hops.length - 1];
      const rise = clamp(p / 0.12, 0, 1);
      // A packet about to be dropped stays solid: it is stopped, not received.
      const fall = lastHop && flight.droppedAt ? 1 : clamp((1 - p) / 0.12, 0, 1);
      const shown = Math.min(rise, fall);
      drawn.push({
        flight,
        ...at,
        opacity: shown,
        scale: first && rise < 1 ? 0.55 + 0.45 * rise : 0.8 + 0.2 * shown,
        rotate: 0,
        color,
      });
    } else if (state.phase === 'dropping') {
      const p = state.progress;
      const at = pointAlong(hopRoute(flight.hops[flight.hops.length - 1]), 1);
      const shake = p < 0.35 ? Math.sin(p * 55) * 5 : 0;
      const gone = clamp((p - 0.35) / 0.65, 0, 1);
      drawn.push({
        flight,
        x: at.x + shake,
        y: at.y + gone * gone * 70,
        opacity: 1 - gone,
        scale: 1 - gone * 0.25,
        rotate: gone * 24,
        color: '#ef4444',
      });
    }
  }

  /* ── The close view ──
     On a phone the whole map would put names at about six pixels, so the view
     moves in and keeps up with the packet. */
  const viewW = canvas.w / zoom || VB_W;
  const viewH = canvas.h / zoom || VB_H;
  const [camera, setCamera] = useState<Pt>({ x: VB_W / 2, y: VB_H / 2 });
  const heldByHand = useRef(false);

  const focus = ((): Pt => {
    const flying = drawn.filter((d) => d.opacity > 0.05);
    const mean = (pts: Pt[]) => ({
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    });
    const node = (id: string) => ({ x: nodePos(id).cx, y: nodePos(id).cy });
    if (flying.length > 0) return mean(flying);
    const passing = flights.find((f) => f.state.phase === 'inside');
    if (passing && passing.state.phase === 'inside') return node(passing.state.at);
    const next = flights.find((f) => f.state.phase === 'waiting');
    if (next) return node(next.flight.path[0]);
    const latest = flights[flights.length - 1];
    if (latest) return node(latest.flight.path[latest.flight.path.length - 1]);
    const named = authored.filter((id) => nodes.some((n) => n.id === id));
    if (named.length > 0) return mean(named.map(node));
    return nodes[0] ? node(nodes[0].id) : { x: VB_W / 2, y: VB_H / 2 };
  })();
  /** Keep the view on the scene, or centred where the scene is the smaller. */
  const boundX = (x: number) => (viewW >= VB_W ? VB_W / 2 : clamp(x, viewW / 2, VB_W - viewW / 2));
  const boundY = (y: number) => (viewH >= VB_H ? VB_H / 2 : clamp(y, viewH / 2, VB_H - viewH / 2));
  const target = useRef<Pt>(focus);
  target.current = { x: boundX(focus.x), y: boundY(focus.y) };

  useEffect(() => {
    heldByHand.current = false;
  }, [currentStep, head.playing]);

  useEffect(() => {
    if (!follow || !canvas.visible) return;
    setCamera(target.current);
    let frame = 0;
    let before = performance.now();
    const tick = (time: number) => {
      const dt = Math.min(0.1, (time - before) / 1000);
      before = time;
      if (!heldByHand.current) {
        const share = reduced ? 1 : 1 - Math.exp(-dt * 5);
        setCamera((c) => {
          const dx = target.current.x - c.x;
          const dy = target.current.y - c.y;
          return Math.abs(dx) + Math.abs(dy) < 0.4 ? c : { x: c.x + dx * share, y: c.y + dy * share };
        });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [follow, canvas.visible, reduced]);

  /* In a narrow pane the details card takes the bottom, so the scene moves up
     from under it: all of it when it fits, the packet's end when it does not. */
  const sheet = canvas.w > 0 && canvas.w < NARROW;
  const spare = Math.max(0, (viewH - VB_H) / 2);
  const lift = useEased(
    !sheet || openPacket === null
      ? 0
      : follow
        ? clamp(focus.y - (boundY(camera.y) - viewH / 2) - viewH * 0.3, 0, viewH * 0.3)
        : spare,
    reduced
  );
  const view = follow
    ? { x: boundX(camera.x) - viewW / 2, y: boundY(camera.y) - viewH / 2 + lift, w: viewW, h: viewH }
    : { x: (VB_W - viewW) / 2, y: (VB_H - viewH) / 2 + lift, w: viewW, h: viewH };

  /* ── Dragging: a device, or the close view itself ── */
  const clientToScene = (clientX: number, clientY: number): Pt | null => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: (pt.x / VB_W) * 100, y: (pt.y / VB_H) * 100 };
  };
  const place = (id: string, x: number, y: number) => {
    const at = { x: clamp(x, 5, 95), y: clamp(y, 5, 95) };
    if (onNodeMove) onNodeMove(id, Math.round(at.x), Math.round(at.y));
    else setOverrides((o) => ({ ...o, [id]: at }));
  };
  /* The devices are memoised, so they get handlers that never change and read
     whatever is current. */
  const live = useRef({ clientToScene, nodeXY, place });
  live.current = { clientToScene, nodeXY, place };

  const grab = useCallback((id: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    canvasRef.current?.focus({ preventScroll: true });
    const p = live.current.clientToScene(e.clientX, e.clientY);
    const at = live.current.nodeXY(id);
    // Held where it was taken, so it does not jump to the pointer.
    setDrag({ id, dx: p ? at.x - p.x : 0, dy: p ? at.y - p.y : 0 });
  }, []);
  const nudge = useCallback((id: string, dx: number, dy: number) => {
    const at = live.current.nodeXY(id);
    live.current.place(id, at.x + dx, at.y + dy);
  }, []);

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const p = live.current.clientToScene(e.clientX, e.clientY);
      if (p) live.current.place(drag.id, p.x + drag.dx, p.y + drag.dy);
    };
    const stop = () => setDrag(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [drag]);

  const panFrom = useRef<{ x: number; y: number; camera: Pt } | null>(null);
  const onPanStart = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!follow) return;
    panFrom.current = {
      x: e.clientX,
      y: e.clientY,
      camera: { x: boundX(camera.x), y: boundY(camera.y) },
    };
  };
  const onPan = (e: React.PointerEvent<SVGSVGElement>) => {
    const from = panFrom.current;
    if (!from) return;
    if (e.buttons === 0) {
      panFrom.current = null;
      return;
    }
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (!heldByHand.current && Math.hypot(dx, dy) < 5) return;
    heldByHand.current = true;
    setCamera({ x: boundX(from.camera.x - dx / zoom), y: boundY(from.camera.y - dy / zoom) });
  };
  const onPanEnd = () => {
    panFrom.current = null;
  };

  /* ── Opening a packet ── */
  const opener = useRef<Element | null>(null);
  const showPacket = (index: number) => {
    opener.current = document.activeElement;
    setOpenPacket((o) => (o === index ? null : index));
  };
  const closePacket = useCallback(() => {
    setOpenPacket(null);
    (opener.current as HTMLElement | null)?.focus?.({ preventScroll: true });
  }, []);
  /** Any move through the steps puts the open packet away first. */
  const then = (move: () => void) => () => {
    setOpenPacket(null);
    heldByHand.current = false;
    move();
  };
  const goNext = then(() => {
    if (currentStep < steps.length - 1) head.goTo(currentStep + 1);
  });
  const goPrev = then(() => {
    if (currentStep > 0) head.goTo(currentStep - 1);
  });

  /* ── Maximise: exit on Escape, lock background scroll while open ── */
  useEffect(() => {
    if (!isMaximized) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setIsMaximized(false);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [isMaximized]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && openPacket !== null) {
      e.preventDefault();
      closePacket();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === ' ' && !(e.target as Element).closest('button')) {
      e.preventDefault();
      then(head.togglePlay)();
    } else if (e.key.toLowerCase() === 'r') {
      then(head.replay)();
    }
  };

  /* ── Where the details card covers least ── */
  const opened = flights.find((f) => f.flight.index === openPacket);
  const cardPlace = (() => {
    if (!opened || sheet) return 'inset-x-2 bottom-2 max-h-[46%]';
    const w = 320 / zoom;
    const h = Math.min(260, canvas.h * 0.6) / zoom;
    const pad = 12 / zoom;
    const spots = [
      { cls: 'bottom-3 right-3', x: view.x + view.w - w - pad, y: view.y + view.h - h - pad },
      { cls: 'bottom-3 left-3', x: view.x + pad, y: view.y + view.h - h - pad },
      { cls: 'top-3 left-3', x: view.x + pad, y: view.y + pad },
      { cls: 'top-12 right-3', x: view.x + view.w - w - pad, y: view.y + 48 / zoom },
    ];
    const boxes = nodes.map((n) => {
      const { cx, cy } = nodePos(n.id);
      const weight = opened.flight.path.includes(n.id) ? 3 : 1;
      return { x: cx - 65, y: cy - 60, w: 130, h: 165, weight };
    });
    drawn
      .filter((d) => d.flight === opened.flight)
      .forEach((d) => boxes.push({ x: d.x - 70, y: d.y - 25, w: 140, h: 60, weight: 6 }));
    const covered = (s: { x: number; y: number }) =>
      boxes.reduce((sum, b) => {
        const ox = Math.max(0, Math.min(s.x + w, b.x + b.w) - Math.max(s.x, b.x));
        const oy = Math.max(0, Math.min(s.y + h, b.y + b.h) - Math.max(s.y, b.y));
        return sum + ox * oy * b.weight;
      }, 0);
    const best = spots.reduce((a, b) => (covered(b) < covered(a) - 1 ? b : a));
    return `${best.cls} w-80 max-h-[60%]`;
  })();

  const hasCustomLayout = Object.keys(overrides).length > 0;
  const dropText = ar ? 'أُسقطت' : 'Dropped';
  const nodeHint = ar ? 'مفاتيح الأسهم تحرّكه' : 'arrow keys move it';
  const overlayButton =
    'flex items-center gap-1.5 px-2.5 h-7 rounded-lg text-[11px] font-semibold text-[#aab4c8] bg-[#0d1420]/90 border border-[#263248] hover:text-[#f3f6ff] hover:border-[#4d5a73] transition-all backdrop-blur-sm touch:min-h-tap';
  const maxLabel = isMaximized
    ? ar
      ? 'الخروج من ملء الشاشة'
      : 'Exit full screen'
    : ar
      ? 'تكبير المحاكاة'
      : 'Maximise simulation';

  /* Above a lab opened to full screen (60), below the questions the app may
     ask, such as whether to leave without saving (65 and up). */
  const simulator = (
    <div
      className={
        isMaximized
          ? 'fixed inset-0 z-[62] flex flex-col bg-[#0d1117] p-4 sm:p-6'
          : 'flex flex-col h-full'
      }
      dir="ltr"
      onKeyDown={onKeyDown}
    >
      {/* SVG canvas */}
      <div
        ref={canvasRef}
        tabIndex={0}
        role="group"
        aria-label={
          ar
            ? 'مخطط الشبكة. السهمان الأيمن والأيسر للتنقل بين الخطوات، والمسافة للتشغيل، وR للإعادة.'
            : 'Network diagram. Left and right arrows change step, space plays, R replays the step.'
        }
        className="relative min-h-[180px] flex-1 overflow-hidden rounded-xl border border-[#263248] bg-[#0a0f18] outline-none focus-visible:border-[#60a5fa]"
      >
        <svg
          ref={svgRef}
          className={`absolute inset-0 h-full w-full ${follow ? 'cursor-move' : ''}`}
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          preserveAspectRatio="xMidYMid meet"
          /* Up and down still scroll the page a lab sits in. */
          style={{ touchAction: follow ? 'pan-y' : undefined }}
          onPointerDown={onPanStart}
          onPointerMove={onPan}
          onPointerUp={onPanEnd}
          onPointerCancel={onPanEnd}
        >
          <defs>
            {/* Dot grid: quieter than a line grid, lets the zones carry the depth */}
            <pattern id={dotsId} width="26" height="26" patternUnits="userSpaceOnUse">
              <circle cx="1.2" cy="1.2" r="1.1" fill="#2c3a54" opacity="0.4" />
            </pattern>
            <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect
            x={Math.min(0, view.x) - 26}
            y={Math.min(0, view.y) - 26}
            width={Math.max(VB_W, view.w) + 52}
            height={Math.max(VB_H, view.h) + 52 + lift}
            fill={`url(#${dotsId})`}
          />

          {/* ── Network zones (LAN / Internet boundaries) ── */}
          {(simulation.zones ?? []).map((zone) => {
            const zx = (zone.x / 100) * VB_W;
            const zy = (zone.y / 100) * VB_H;
            const zw = (zone.w / 100) * VB_W;
            const zh = (zone.h / 100) * VB_H;
            const zc = zone.color || '#62738f';
            return (
              <g key={zone.id}>
                <rect x={zx} y={zy} width={zw} height={zh} rx={16} fill={zc} opacity={0.05} />
                <rect
                  x={zx}
                  y={zy}
                  width={zw}
                  height={zh}
                  rx={16}
                  fill="none"
                  stroke={zc}
                  strokeOpacity={0.32}
                  strokeWidth={1.2}
                  strokeDasharray="7 6"
                />
              </g>
            );
          })}

          {/* ── The whole way an open packet goes ── */}
          {opened?.flight.hops.map((hop, i) => (
            <path
              key={i}
              d={pathFrom(hopRoute(hop))}
              fill="none"
              stroke="#f3f6ff"
              strokeWidth={9}
              strokeLinecap="round"
              opacity={0.3}
            />
          ))}

          {/* ── Edges (orthogonal routing, port-anchored) ── */}
          {edges.map((edge) => {
            const use = traffic.get(edge.id);
            const pts = routePoints(nodePos(edge.from), nodePos(edge.to), trimBottom);
            const d = pathFrom(pts);
            const mid = routeMid(pts);
            const start = pts[0];
            const end = pts[pts.length - 1];
            const edgeLabel = text(edge.label);
            const chipSize = grow(10.5, 10, 1.4);
            const chipW = edgeLabel ? textWidth(edgeLabel, chipSize, 600, MONO) + 16 : 0;
            const chipH = chipSize + 8;

            return (
              <g key={edge.id} data-edge={edge.id} data-traffic={use ? (use.flowing ? 'flowing' : 'used') : 'idle'}>
                {/* Glow halo while something is on it */}
                {use?.flowing && (
                  <path d={d} fill="none" stroke={use.color} strokeWidth={7} strokeLinecap="round" opacity={0.18} filter={`url(#${glowId})`} />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={use ? use.color : STEEL}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeDasharray={edge.style === 'dashed' ? '7 6' : undefined}
                  opacity={use ? (use.flowing ? 0.75 : 0.55) : 0.8}
                  className="transition-all duration-500"
                />
                {/* Pulse, in the direction the packet is going */}
                {use?.flowing && !reduced && (
                  <path
                    d={d}
                    fill="none"
                    stroke="#f3f6ff"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeDasharray="2 12"
                    strokeDashoffset={(use.forward ? -1 : 1) * ((now * 40) % 14)}
                    opacity={0.8}
                  />
                )}
                {/* Port stubs */}
                {[start, end].map((p, i) => (
                  <rect
                    key={i}
                    x={p.x - 3}
                    y={p.y - 3}
                    width={6}
                    height={6}
                    rx={1.2}
                    fill={use ? use.color : STUB}
                    className="transition-colors duration-500"
                  />
                ))}
                {edgeLabel && (
                  <g>
                    <rect
                      x={mid.x - chipW / 2}
                      y={mid.y - chipH / 2}
                      width={chipW}
                      height={chipH}
                      rx={4}
                      fill="#0d1117"
                      opacity={0.92}
                      stroke={use ? use.color : STEEL}
                      strokeOpacity={use ? 0.5 : 0.35}
                      strokeWidth={1}
                      className="transition-colors duration-500"
                    />
                    <text
                      x={mid.x}
                      y={mid.y + chipSize * 0.35}
                      textAnchor="middle"
                      fill={use ? '#d2d7e3' : '#9aa5bf'}
                      fontSize={chipSize}
                      fontWeight={600}
                      fontFamily={fontFor(edgeLabel, MONO)}
                      style={directionFor(edgeLabel)}
                      className="transition-colors duration-500"
                    >
                      {edgeLabel}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* ── Zone names, over the cables that cross into the zone ── */}
          {(simulation.zones ?? []).map((zone) => {
            const name = text(zone.label).toUpperCase();
            const sub = text(zone.sublabel);
            if (!name && !sub) return null;
            const x = (zone.x / 100) * VB_W + 16;
            const color = zone.color || '#62738f';
            const room = (zone.w / 100) * VB_W - 32;
            // Letter spacing pulls joined Arabic letters apart.
            const tracking = isArabic(name) ? 0 : 2;
            const nameW = textWidth(name, 12, 700, MONO) + name.length * tracking;
            const subW = textWidth(sub, 10.5, 400, MONO);
            const nameSize = grow(12, 11, room / Math.max(1, nameW));
            const subSizeZ = grow(10.5, 10, room / Math.max(1, subW));
            const nameY = (zone.y / 100) * VB_H + 12 + nameSize;
            const subY = nameY + 4 + subSizeZ * 1.15;
            const width = Math.max((nameW * nameSize) / 12, (subW * subSizeZ) / 10.5);
            return (
              <g key={zone.id} style={{ pointerEvents: 'none' }}>
                <rect
                  x={x - 5}
                  y={nameY - nameSize - 1}
                  width={width + 10}
                  height={(sub ? subY : nameY) - nameY + nameSize + 7}
                  rx={5}
                  fill="#0b121b"
                  opacity={0.9}
                />
                <text
                  x={x}
                  y={nameY}
                  fill={color}
                  fontSize={nameSize}
                  fontWeight={700}
                  fontFamily={fontFor(name, MONO)}
                  letterSpacing={tracking}
                >
                  {name}
                </text>
                {sub && (
                  <text x={x} y={subY} fill={color} opacity={0.85} fontSize={subSizeZ} fontFamily={fontFor(sub, MONO)}>
                    {sub}
                  </text>
                )}
              </g>
            );
          })}

          {/* ── A packet between devices no cable joins ── */}
          {airLinks.map((link) => (
            <path
              key={link.key}
              d={link.d}
              fill="none"
              stroke={link.color}
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeDasharray="1 8"
              opacity={link.flowing ? 0.8 : 0.35}
            />
          ))}

          {/* ── Something just arrived ── */}
          {pulses.map(({ key, id, p, color }) => {
            const { cx, cy } = nodePos(id);
            return (
              <circle
                key={key}
                cx={cx}
                cy={cy - 4}
                r={36 + 34 * p}
                fill="none"
                stroke={color}
                strokeWidth={3 * (1 - p) + 0.5}
                opacity={0.7 * (1 - p)}
              />
            );
          })}

          {/* ── Devices ── */}
          {nodes.map((node) => {
            const { cx, cy } = nodePos(node.id);
            const note = text(step?.annotations?.[node.id]);
            // A long note over a device at the edge slides in rather than being cut.
            const noteHalf = textWidth(note, noteSize, 700, MONO) / 2 + 14;
            const noteX =
              !note || follow || view.w < noteHalf * 2
                ? cx
                : clamp(cx, view.x + noteHalf, view.x + view.w - noteHalf);
            return (
              <DeviceNode
                key={node.id}
                id={node.id}
                type={node.type}
                cx={cx}
                cy={cy}
                label={text(node.label)}
                ip={node.ip}
                sublabel={text(node.sublabel)}
                annotation={note}
                noteX={noteX}
                lit={lit.has(node.id)}
                dragging={drag?.id === node.id}
                dropped={droppedAt.has(node.id)}
                dropText={dropText}
                sizes={sizes}
                hint={nodeHint}
                onGrab={grab}
                onNudge={nudge}
              />
            );
          })}

          {/* ── Packets ── */}
          {drawn.map((d) => {
            const label = text(d.flight.packet.label);
            // Kept whole at the edge of the view: a clipped label says nothing.
            const half = capsuleWidth(label, packetScale) / 2 + 8;
            const x = view.w > half * 2 ? clamp(d.x, view.x + half, view.x + view.w - half) : d.x;
            return (
              <PacketAnimation
                key={d.flight.index}
                x={follow ? d.x : x}
                y={d.y}
                label={label}
                sublabel={text(d.flight.packet.sublabel)}
                color={d.color}
                opacity={d.opacity}
                scale={d.scale}
                rotate={d.rotate}
                textScale={packetScale}
                selected={openPacket === d.flight.index}
                glowId={glowId}
                onOpen={() => showPacket(d.flight.index)}
              />
            );
          })}
        </svg>

        {/* What can be done here */}
        {nodes.length > 0 && !opened && (
          <div
            className="pointer-events-none absolute bottom-2.5 left-3 flex select-none items-center gap-1.5 text-[11px] font-medium text-[#8592ad]"
          >
            <Move size={11} aria-hidden />
            <span dir={ar ? 'rtl' : 'ltr'}>
              {follow
                ? ar
                  ? 'اسحب الخلفية لتتجوّل في الشبكة'
                  : 'Drag the background to look around'
                : ar
                  ? 'اسحب الأجهزة لترتيبها، واضغط على حزمة لترى ما بداخلها'
                  : 'Drag devices to rearrange, click a packet to look inside'}
            </span>
          </div>
        )}

        {/* Top-right controls */}
        <div className="absolute right-2.5 top-2.5 flex items-center gap-2">
          {/* Reset layout (student view only: creator drags persist as defaults) */}
          {!editable && hasCustomLayout && (
            <button type="button" onClick={() => setOverrides({})} className={overlayButton}>
              <RotateCcw size={11} aria-hidden /> {ar ? 'إعادة التخطيط' : 'Reset layout'}
            </button>
          )}
          {small && (
            <button type="button" onClick={() => setWholeMap((w) => !w)} aria-pressed={wholeMap} className={overlayButton}>
              {wholeMap ? <LocateFixed size={12} aria-hidden /> : <MapIcon size={12} aria-hidden />}
              {wholeMap ? (ar ? 'تتبّع الحزم' : 'Follow packets') : ar ? 'الشبكة كاملة' : 'Whole map'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsMaximized((m) => !m)}
            aria-label={maxLabel}
            title={maxLabel}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#263248] bg-[#0d1420]/90 text-[#9aa5bf] backdrop-blur-sm transition-all hover:border-[#00a859]/40 hover:text-[#00a859] touch:min-h-tap touch:min-w-tap"
          >
            {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>

        {opened && (
          <PacketDetails
            flight={opened.flight}
            state={opened.state}
            nodes={nodes}
            lang={L}
            onClose={closePacket}
            className={`absolute z-10 ${cardPlace}`}
          />
        )}
      </div>

      {/* Controls */}
      <div className="flex max-h-[46%] flex-shrink-0 flex-col pt-3">
        <SimulationControls
          compact={canvas.w > 0 && canvas.w < 460}
          currentStep={currentStep}
          totalSteps={steps.length}
          isPlaying={head.playing}
          progress={plan.hold > 0 ? head.t / plan.hold : 0}
          stepTitle={text(step?.title)}
          stepDescription={text(step?.description)}
          stepTitles={steps.map((s) => text(s.title))}
          packets={flights.map(({ flight, state }) => ({
            index: flight.index,
            label: text(flight.packet.label) || (ar ? 'حزمة' : 'Packet'),
            color: flight.packet.color || REQUEST,
            dropped: !!flight.droppedAt && now >= flight.arrive,
            active: state.phase === 'moving' || state.phase === 'inside',
          }))}
          openPacket={openPacket}
          lang={L}
          onPrevious={goPrev}
          onNext={goNext}
          onTogglePlay={then(head.togglePlay)}
          onReset={then(head.restart)}
          onReplay={then(head.replay)}
          onGoTo={(i) => then(() => head.goTo(i))()}
          onOpenPacket={showPacket}
        />
      </div>
    </div>
  );

  return (
    <div ref={slotRef} className="contents">
      {createPortal(simulator, host)}
    </div>
  );
};

export default NetworkSimulator;
