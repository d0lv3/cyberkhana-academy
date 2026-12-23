/* ─── A simulation as a file ───
 *
 * What the Studio imports and exports, and what an AI agent is asked to write.
 * The names are the ones the builder shows (devices, connections, zones), not
 * the ones the app stores, and it leans the forgiving way: a mistake with one
 * obvious meaning is read as that meaning. Anything else is reported in words
 * that say where it is, all of it at once, so the list can go straight back to
 * whoever wrote the file.
 *
 * Nothing here is trusted. Every value is checked and copied across by hand,
 * so a key this file does not know never reaches a lesson. */

import type {
  DeviceType,
  LocalizedText,
  NetworkEdge,
  NetworkNode,
  NetworkSimulation,
  Packet,
  PacketField,
  SimulationStep,
  SimulationZone,
} from './types';
import { toLocalizedText } from './types';
import { findPath } from './timeline';
import { MAX_PLACED, autoLayout } from './autoLayout';

export const FILE_FORMAT = 'cyberkhana-simulation';
export const FILE_VERSION = 1;
/** Far above any real simulation; it stops a wrong file from hanging the tab. */
export const MAX_FILE_CHARS = 500_000;
const MAX = { devices: 40, connections: 120, zones: 12, steps: 60, packets: 40, contents: 20, short: 200, long: 3000 };

const TYPES: DeviceType[] = ['pc', 'laptop', 'phone', 'server', 'dns-server', 'router', 'switch', 'firewall', 'cloud'];
const TYPE_ALIASES: Record<string, DeviceType> = {
  computer: 'pc', desktop: 'pc', workstation: 'pc', client: 'pc', host: 'pc', attacker: 'laptop',
  mobile: 'phone', smartphone: 'phone', webserver: 'server', 'web-server': 'server', database: 'server',
  dns: 'dns-server', dnsserver: 'dns-server', gateway: 'router', hub: 'switch', internet: 'cloud', isp: 'cloud',
};
const PACKET_COLORS: Record<string, string> = {
  request: '#9fef00', response: '#00a859', highlight: '#f3a43a', blocked: '#ef4444',
};
const ZONE_COLORS: Record<string, string> = { lan: '#00a859', neutral: '#62738f', dmz: '#f3a43a' };

export type ImportSummary = { devices: number; connections: number; zones: number; steps: number; packets: number };
export type ImportResult =
  | { ok: true; simulation: NetworkSimulation; summary: ImportSummary; notes: string[]; placed: boolean; hadPositions: boolean }
  | { ok: false; problems: string[] };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/* ── Getting to the JSON ──
 * Copied from a chat, a file arrives inside a code fence with a sentence either
 * side of it. */
function parseJson(source: string): { value: unknown } | { error: string } {
  const text = source.replace(/^\uFEFF/, '').trim();
  if (!text) return { error: 'The file is empty.' };
  const fence = text.match(/```[a-zA-Z]*\s*\n([\s\S]*?)```/);
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  const tries = [text, fence?.[1], first >= 0 && last > first ? text.slice(first, last + 1) : undefined];
  let failed: { message: string; body: string } | null = null;
  for (const body of tries) {
    if (!body) continue;
    try {
      return { value: JSON.parse(body) };
    } catch (e) {
      // The narrowest attempt describes the file best.
      failed = { message: e instanceof Error ? e.message : '', body };
    }
  }
  if (first < 0) return { error: 'There is no JSON in this. It should start with { and end with }.' };
  const position = failed?.message.match(/position (\d+)/)?.[1];
  const line = position
    ? failed!.body.slice(0, Number(position)).split('\n').length
    : Number(failed?.message.match(/line (\d+)/)?.[1] ?? 0);
  const opens = (text.match(/[{[]/g) ?? []).length;
  const closes = (text.match(/[}\]]/g) ?? []).length;
  if (opens > closes) return { error: 'The JSON stops before it is finished. The answer was probably cut off, so ask for the whole file again.' };
  return {
    error: `This is not valid JSON${line ? `: something is wrong near line ${line}` : ''}. Common causes are a comma after the last item in a list, or a quote mark inside a text without a backslash before it.`,
  };
}

/** Collects what is wrong and what is worth knowing, with its place in the file. */
class Reader {
  problems: string[] = [];
  notes: string[] = [];
  noArabic = 0;
  noEnglish = 0;

  bad(where: string, what: string) {
    this.problems.push(`${where}: ${what}`);
  }
  /** The first of several names a value may go by, and a note on any key nobody reads. */
  pick(o: Rec, names: string[]): unknown {
    for (const n of names) if (Object.prototype.hasOwnProperty.call(o, n) && o[n] !== null) return o[n];
    return undefined;
  }
  unknownKeys(where: string, o: Rec, known: string[]) {
    const extra = Object.keys(o).filter((k) => !known.includes(k));
    if (extra.length > 0) {
      this.notes.push(`${where}: ignored ${extra.slice(0, 5).map((k) => `"${k.slice(0, 40)}"`).join(', ')}, which is not part of the format.`);
    }
  }
  list(where: string, v: unknown, most: number): unknown[] {
    if (v === undefined) return [];
    if (!Array.isArray(v)) {
      this.bad(where, 'should be a list, written between [ and ].');
      return [];
    }
    if (v.length > most) {
      this.bad(where, `has ${v.length} entries, and the most allowed is ${most}.`);
      return v.slice(0, most);
    }
    return v;
  }
  text(where: string, v: unknown, required: boolean, most = MAX.short): LocalizedText | undefined {
    const one = (x: unknown): string | null =>
      x === undefined || x === null ? '' : typeof x === 'string' ? x.trim() : typeof x === 'number' || typeof x === 'boolean' ? String(x) : null;
    let en: string | null;
    let ar: string | null = '';
    if (isRec(v)) {
      en = one(v.en);
      ar = one(v.ar);
    } else en = one(v);
    if (en === null || ar === null) {
      this.bad(where, 'should be a text, or { "en": "...", "ar": "..." }.');
      return undefined;
    }
    if (!en && !ar) {
      if (required) this.bad(where, 'is missing.');
      return undefined;
    }
    if (en.length > most || ar.length > most) {
      this.bad(where, `is too long (${Math.max(en.length, ar.length)} characters, and the most allowed is ${most}).`);
      return undefined;
    }
    // A name like "443" or "SYN" is the same in both, so only words count.
    if (!ar && /[a-z]{3,}/.test(en)) this.noArabic++;
    if (!en) this.noEnglish++;
    return { en, ar };
  }
}

const shown = (v: unknown) => `"${String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 60)}"`;

export type ReadOptions = {
  /** Kept from the simulation being replaced. */
  id: string;
  /** Place the devices even when the file says where they go. */
  arrange?: boolean;
};

export function readSimulationFile(source: string, options: ReadOptions): ImportResult {
  if (source.length > MAX_FILE_CHARS) return { ok: false, problems: ['This file is far too big to be a simulation.'] };
  const json = parseJson(source);
  if ('error' in json) return { ok: false, problems: [json.error] };

  const r = new Reader();
  let root = json.value;
  if (isRec(root) && isRec(root.simulation)) root = root.simulation;
  if (!isRec(root)) return { ok: false, problems: ['The file should be one object, starting with { and ending with }.'] };
  if (typeof root.version === 'number' && root.version > FILE_VERSION) {
    return { ok: false, problems: [`This file is version ${root.version}, and the Studio reads version ${FILE_VERSION}.`] };
  }
  r.unknownKeys('File', root, ['format', 'version', '$schema', 'id', 'title', 'devices', 'nodes', 'connections', 'edges', 'cables', 'links', 'zones', 'steps']);

  /* ── Devices ── */
  const nodes: NetworkNode[] = [];
  /** Every name a device may be called by elsewhere in the file. */
  const byName = new Map<string, string>();
  const byLabel = new Map<string, string | null>();
  const taken = new Set<string>();
  let missingPlace = 0;
  let badPlace = 0;
  let anyPlace = false;
  r.list('devices', r.pick(root, ['devices', 'nodes']), MAX.devices).forEach((raw, i) => {
    const at = `Device ${i + 1}`;
    if (!isRec(raw)) return r.bad(at, 'should be an object with an id, a type and a label.');
    r.unknownKeys(at, raw, ['id', 'type', 'label', 'name', 'ip', 'address', 'subtitle', 'sublabel', 'x', 'y']);
    const given = typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id).trim() : '';
    const where = given ? `${at} (${given.slice(0, 40)})` : at;
    if (!given) r.bad(where, 'needs an "id", a short name the rest of the file can use for it.');
    else if (byName.has(given)) r.bad(where, `uses the id ${shown(given)}, which another device already has.`);
    const type = String(raw.type ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
    const known = TYPES.find((t) => t === type) ?? (Object.prototype.hasOwnProperty.call(TYPE_ALIASES, type) ? TYPE_ALIASES[type] : undefined);
    if (!known) r.bad(where, `has the type ${shown(raw.type ?? '')}. Use one of: ${TYPES.join(', ')}.`);
    const label = r.text(`${where} label`, r.pick(raw, ['label', 'name']), true);
    const ip = r.pick(raw, ['ip', 'address']);
    if (ip !== undefined && (typeof ip !== 'string' || ip.length > 60)) r.bad(`${where} ip`, 'should be a short text such as "192.168.1.10".');

    /* Ids become object keys further on, so an odd one is swapped for a plain
       one rather than passed through. */
    let id = /^[A-Za-z][\w-]{0,39}$/.test(given) && !(given in Object.prototype) ? given : `device-${i + 1}`;
    while (taken.has(id)) id = `${id}-${i + 1}`;
    taken.add(id);
    if (given && !byName.has(given)) byName.set(given, id);
    const plain = label ? toLocalizedText(label).en.toLowerCase() : '';
    if (plain) byLabel.set(plain, byLabel.has(plain) ? null : id);

    const place = [raw.x, raw.y].map((v) => (typeof v === 'string' && v.trim() ? Number(v) : v));
    if (place.every((v) => v === undefined || v === null)) missingPlace++;
    else {
      anyPlace = true;
      if (!place.every((v) => typeof v === 'number' && v >= 0 && v <= 100)) badPlace++;
    }
    const subtitle = r.text(`${where} subtitle`, r.pick(raw, ['subtitle', 'sublabel']), false);
    nodes.push({
      id,
      type: known ?? 'pc',
      label: label ?? '',
      x: Number(place[0]),
      y: Number(place[1]),
      ...(typeof ip === 'string' && ip.trim() ? { ip: ip.trim() } : {}),
      ...(subtitle ? { sublabel: subtitle } : {}),
    });
  });
  if (nodes.length === 0 && r.problems.length === 0) r.bad('devices', 'is empty. A simulation needs at least one device.');

  const nameOf = (id: string) => toLocalizedText(nodes.find((n) => n.id === id)?.label).en || id;
  const everyId = [...byName.keys()].join(', ');
  /** A reference to a device: its id, or failing that the same thing in another case, or its label. */
  const device = (where: string, v: unknown): string | undefined => {
    const name = typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
    if (!name) {
      r.bad(where, 'is missing. It should be the id of a device.');
      return undefined;
    }
    const low = name.toLowerCase();
    const found =
      byName.get(name) ??
      byName.get([...byName.keys()].find((k) => k.toLowerCase() === low) ?? '') ??
      byLabel.get(low) ??
      undefined;
    if (!found) r.bad(where, `is ${shown(name)}, but no device has that id. The ids are: ${everyId}.`);
    return found;
  };

  /* ── Connections ── */
  const edges: NetworkEdge[] = [];
  r.list('connections', r.pick(root, ['connections', 'edges', 'cables', 'links']), MAX.connections).forEach((raw, i) => {
    const at = `Connection ${i + 1}`;
    if (!isRec(raw)) return r.bad(at, 'should be an object with "from" and "to".');
    r.unknownKeys(at, raw, ['id', 'from', 'to', 'label', 'style']);
    const from = device(`${at} "from"`, raw.from);
    const to = device(`${at} "to"`, raw.to);
    const label = r.text(`${at} label`, raw.label, false);
    const style = raw.style === undefined || raw.style === null ? 'solid' : raw.style;
    if (style !== 'solid' && style !== 'dashed') r.bad(`${at} style`, 'should be "solid" or "dashed".');
    if (!from || !to) return;
    if (from === to) return r.bad(at, `joins ${shown(nameOf(from))} to itself.`);
    if (edges.some((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from))) {
      r.notes.push(`${at}: left out, because ${nameOf(from)} and ${nameOf(to)} are already connected.`);
      return;
    }
    edges.push({ id: `e${edges.length + 1}`, from, to, ...(label ? { label } : {}), ...(style === 'dashed' ? { style } : {}) });
  });

  /* ── Zones ── */
  type DraftZone = Omit<SimulationZone, 'x' | 'y' | 'w' | 'h'> & { members?: string[]; rect?: [number, number, number, number] };
  const drafts: DraftZone[] = [];
  r.list('zones', root.zones, MAX.zones).forEach((raw, i) => {
    const at = `Zone ${i + 1}`;
    if (!isRec(raw)) return r.bad(at, 'should be an object with a label and a list of devices.');
    r.unknownKeys(at, raw, ['id', 'label', 'name', 'subtitle', 'sublabel', 'cidr', 'color', 'devices', 'x', 'y', 'width', 'w', 'height', 'h']);
    const label = r.text(`${at} label`, r.pick(raw, ['label', 'name']), true);
    const sublabel = r.text(`${at} subtitle`, r.pick(raw, ['subtitle', 'sublabel', 'cidr']), false);
    const color = readColor(r, `${at} color`, raw.color, ZONE_COLORS, 'neutral');
    const box = [raw.x, raw.y, r.pick(raw, ['width', 'w']), r.pick(raw, ['height', 'h'])];
    const rect = box.every((v) => typeof v === 'number' && v >= 0 && v <= 100) ? (box as DraftZone['rect']) : undefined;
    let members: string[] | undefined;
    if (raw.devices !== undefined) {
      members = r
        .list(`${at} devices`, raw.devices, MAX.devices)
        .map((d, k) => device(`${at} device ${k + 1}`, d))
        .filter((d): d is string => !!d);
      members = [...new Set(members)];
    }
    if (!rect && !members?.length) r.bad(at, 'needs "devices", the list of device ids inside it.');
    drafts.push({ id: `z${i + 1}`, label: label ?? '', color, ...(sublabel ? { sublabel } : {}), members, rect });
  });

  /* ── Steps and packets ── */
  let packetCount = 0;
  const flying = new Set<string>();
  const steps: SimulationStep[] = r.list('steps', root.steps, MAX.steps).flatMap((raw, i): SimulationStep[] => {
    const at = `Step ${i + 1}`;
    if (!isRec(raw)) {
      r.bad(at, 'should be an object with a title, a description and packets.');
      return [];
    }
    r.unknownKeys(at, raw, ['title', 'description', 'highlight', 'highlights', 'notes', 'annotations', 'packets']);
    const title = r.text(`${at} title`, raw.title, true) ?? '';
    const description = r.text(`${at} description`, raw.description, false, MAX.long) ?? '';
    const highlights = r
      .list(`${at} highlight`, r.pick(raw, ['highlight', 'highlights']), MAX.devices)
      .map((d) => device(`${at} highlight`, d))
      .filter((d): d is string => !!d);

    const annotations: Record<string, LocalizedText> = {};
    const notes = r.pick(raw, ['notes', 'annotations']);
    if (notes !== undefined && !isRec(notes)) r.bad(`${at} notes`, 'should be an object, with a device id for each note.');
    else if (isRec(notes)) {
      for (const [k, v] of Object.entries(notes)) {
        const id = device(`${at} notes`, k);
        const note = r.text(`${at} note on ${k.slice(0, 40)}`, v, false);
        if (id && note) annotations[id] = note;
      }
    }

    const packets = r.list(`${at} packets`, raw.packets, MAX.packets).flatMap((p, k): Packet[] => {
      const here = `${at}, packet ${k + 1}`;
      if (!isRec(p)) {
        r.bad(here, 'should be an object with "from", "to" and "label".');
        return [];
      }
      r.unknownKeys(here, p, ['from', 'to', 'label', 'color', 'subtitle', 'sublabel', 'droppedAt', 'dropped_at', 'leaves', 'timing', 'contents', 'details']);
      const from = device(`${here} "from"`, p.from);
      const to = device(`${here} "to"`, p.to);
      const label = r.text(`${here} label`, p.label, true);
      const color = readColor(r, `${here} color`, p.color, PACKET_COLORS, 'request');
      const sublabel = r.text(`${here} subtitle`, r.pick(p, ['subtitle', 'sublabel']), false);
      const dropped = r.pick(p, ['droppedAt', 'dropped_at']);
      const droppedAt = dropped === undefined || dropped === '' || dropped === false ? undefined : device(`${here} "droppedAt"`, dropped);
      const leaves = r.pick(p, ['leaves', 'timing']) ?? 'auto';
      if (leaves !== 'auto' && leaves !== 'with' && leaves !== 'after') r.bad(`${here} "leaves"`, 'should be "auto", "with" or "after".');
      const details = readContents(r, `${here} contents`, r.pick(p, ['contents', 'details']));
      if (!from || !to) return [];
      if (from === to) {
        r.bad(here, `goes from ${shown(nameOf(from))} to itself.`);
        return [];
      }
      const path = findPath(nodes, edges, from, to);
      if (!path && edges.length > 0) flying.add(`${nameOf(from)} and ${nameOf(to)}`);
      const stops = (path ?? [from, to]).slice(1);
      if (droppedAt && !stops.includes(droppedAt)) {
        r.bad(`${here} "droppedAt"`, `is ${nameOf(droppedAt)}, but this packet never gets there. It goes through: ${stops.map(nameOf).join(', ')}.`);
      }
      packetCount++;
      return [
        {
          from,
          to,
          label: label ?? '',
          color,
          ...(sublabel ? { sublabel } : {}),
          ...(details.length > 0 ? { details } : {}),
          ...(droppedAt ? { droppedAt } : {}),
          ...(k > 0 && (leaves === 'with' || leaves === 'after') ? { timing: leaves } : {}),
        },
      ];
    });
    return [
      {
        title,
        description,
        packets,
        highlights: [...new Set(highlights)],
        ...(Object.keys(annotations).length > 0 ? { annotations } : {}),
      },
    ];
  });
  if (steps.length === 0 && !r.problems.some((p) => p.startsWith('Step') || p.startsWith('steps'))) {
    r.bad('steps', 'is empty. A simulation needs at least one step.');
  }

  /* ── Where everything goes ── */
  const placed = !!options.arrange || missingPlace > 0 || badPlace > 0;
  const inside = (z: DraftZone) =>
    z.members ??
    (missingPlace + badPlace === 0 && z.rect
      ? nodes.filter((n) => n.x >= z.rect![0] && n.x <= z.rect![0] + z.rect![2] && n.y >= z.rect![1] && n.y <= z.rect![1] + z.rect![3]).map((n) => n.id)
      : []);
  if (placed && nodes.length > MAX_PLACED) {
    r.bad('devices', `there are ${nodes.length}, and the Studio can place at most ${MAX_PLACED} by itself. Use fewer, or give every device an x and a y.`);
  }
  if (r.problems.length > 0) return { ok: false, problems: r.problems };

  let zones: SimulationZone[];
  if (placed) {
    // A zone nobody is in has no place to go once the devices have moved.
    const kept = drafts.filter((z) => inside(z).length > 0);
    for (const z of drafts) if (!kept.includes(z)) r.notes.push(`Zone "${toLocalizedText(z.label).en}": left out, because it has no devices in it.`);
    const layout = autoLayout({
      devices: nodes.map((n) => {
        const label = toLocalizedText(n.label);
        return { id: n.id, width: Math.max(label.en.length * 9.6, label.ar.length * 8.5, (n.ip?.length ?? 0) * 9.6, toLocalizedText(n.sublabel).en.length * 6) };
      }),
      connections: edges,
      zones: kept.map((z) => ({ devices: inside(z) })),
    });
    for (const n of nodes) Object.assign(n, layout.positions[n.id]);
    zones = kept.map(({ members: _m, rect: _r, ...z }, i) => ({ ...z, ...layout.zones[i] }));
    if (anyPlace && !options.arrange) {
      r.notes.push(badPlace > 0 ? 'Some positions were not between 0 and 100, so every device was placed automatically.' : 'Some devices had no position, so every device was placed automatically.');
    }
  } else {
    zones = drafts.map(({ members, rect, ...z }) => {
      if (rect) return { ...z, x: rect[0], y: rect[1], w: rect[2], h: rect[3] };
      const own = nodes.filter((n) => members!.includes(n.id));
      const x = Math.max(0.6, Math.min(...own.map((n) => n.x)) - 9);
      const y = Math.max(0.6, Math.min(...own.map((n) => n.y)) - 23);
      return {
        ...z,
        x,
        y,
        w: Math.min(99.4, Math.max(...own.map((n) => n.x)) + 9) - x,
        h: Math.min(99.4, Math.max(...own.map((n) => n.y)) + 22) - y,
      };
    });
    const close = nodes.filter((a, i) => nodes.some((b, j) => j > i && Math.abs(a.x - b.x) < 11 && Math.abs(a.y - b.y) < 30));
    if (close.length > 0) r.notes.push('Some devices sit on top of each other. "Place devices for me" will spread them out.');
  }

  /* ── Things worth knowing that stop nothing ── */
  if (nodes.length > 12) r.notes.push(`${nodes.length} devices is a lot for one diagram, so some names may overlap. Check the preview, or ask for fewer.`);
  for (const pair of flying) r.notes.push(`No connections lead between ${pair}, so that packet flies straight across.`);
  const alone = nodes.filter((n) => !edges.some((e) => e.from === n.id || e.to === n.id));
  if (nodes.length > 1 && alone.length > 0) r.notes.push(`Not connected to anything: ${alone.map((n) => nameOf(n.id)).join(', ')}.`);
  if (r.noArabic > 0) r.notes.push(`${r.noArabic} ${r.noArabic === 1 ? 'text has' : 'texts have'} no Arabic. Arabic readers will see the English.`);
  if (r.noEnglish > 0) r.notes.push(`${r.noEnglish} ${r.noEnglish === 1 ? 'text has' : 'texts have'} no English. English readers will see the Arabic.`);

  return {
    ok: true,
    simulation: { id: options.id, nodes, edges, steps, zones },
    summary: { devices: nodes.length, connections: edges.length, zones: zones.length, steps: steps.length, packets: packetCount },
    notes: r.notes,
    placed,
    hadPositions: missingPlace + badPlace === 0,
  };
}

function readColor(r: Reader, where: string, v: unknown, names: Record<string, string>, fallback: string): string {
  if (v === undefined || v === null || v === '') return names[fallback];
  const key = String(v).trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(names, key)) return names[key];
  if (/^#[0-9a-f]{6}$/.test(key)) return key;
  r.bad(where, `is ${shown(v)}. Use ${Object.keys(names).join(', ')}, or a code like #9fef00.`);
  return names[fallback];
}

/** Either a list of { name, value }, or simply { "Protocol": "TCP" }. */
function readContents(r: Reader, where: string, v: unknown): PacketField[] {
  if (v === undefined) return [];
  const rows = isRec(v) ? Object.entries(v).map(([name, value]) => ({ name, value })) : r.list(where, v, MAX.contents);
  if (rows.length > MAX.contents) r.bad(where, `has ${rows.length} entries, and the most allowed is ${MAX.contents}.`);
  return rows.slice(0, MAX.contents).flatMap((row, i) => {
    if (!isRec(row)) {
      r.bad(`${where} ${i + 1}`, 'should be an object with a "name" and a "value".');
      return [];
    }
    const name = r.text(`${where} ${i + 1} name`, row.name, true);
    const value = r.text(`${where} ${i + 1} value`, row.value, true);
    return name && value ? [{ name, value }] : [];
  });
}

/* ─── The other way: a simulation as a file ─── */

const textOut = (v: LocalizedText | undefined): LocalizedText | undefined => {
  const { en, ar } = toLocalizedText(v);
  if (!en && !ar) return undefined;
  return ar ? { en, ar } : en;
};
const colorOut = (color: string | undefined, names: Record<string, string>, fallback: string) => {
  const c = (color ?? names[fallback]).toLowerCase();
  return Object.keys(names).find((k) => names[k] === c) ?? c;
};
/** Leaves out whatever is empty, so the file shows only what was used. */
const tidy = <T extends object>(o: T): T =>
  Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0) && !(isRec(v) && Object.keys(v).length === 0))
  ) as T;

/** The builder lets a number be typed past the edge; the file does not. */
const onMap = (v: number) => Math.max(0, Math.min(100, Number.isFinite(v) ? v : 50));

export function writeSimulationFile(sim: NetworkSimulation): string {
  const file = {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    devices: sim.nodes.map((n) =>
      tidy({ id: n.id, type: n.type, label: textOut(n.label) ?? n.id, ip: n.ip, subtitle: textOut(n.sublabel), x: onMap(n.x), y: onMap(n.y) })
    ),
    connections: sim.edges.map((e) =>
      tidy({ from: e.from, to: e.to, label: textOut(e.label), style: e.style === 'dashed' ? 'dashed' : undefined })
    ),
    zones: (sim.zones ?? []).map((z) =>
      tidy({
        label: textOut(z.label) ?? 'Zone',
        subtitle: textOut(z.sublabel),
        color: colorOut(z.color, ZONE_COLORS, 'neutral'),
        devices: sim.nodes.filter((n) => n.x >= z.x && n.x <= z.x + z.w && n.y >= z.y && n.y <= z.y + z.h).map((n) => n.id),
        x: onMap(z.x),
        y: onMap(z.y),
        width: onMap(z.w),
        height: onMap(z.h),
      })
    ),
    steps: sim.steps.map((s, i) =>
      tidy({
        title: textOut(s.title) ?? `Step ${i + 1}`,
        description: textOut(s.description),
        highlight: s.highlights,
        notes: Object.fromEntries(Object.entries(s.annotations ?? {}).flatMap(([id, v]) => (textOut(v) ? [[id, textOut(v)]] : []))),
        packets: s.packets.map((p) =>
          tidy({
            from: p.from,
            to: p.to,
            label: textOut(p.label) ?? 'Packet',
            color: colorOut(p.color, PACKET_COLORS, 'request'),
            subtitle: textOut(p.sublabel),
            droppedAt: p.droppedAt,
            leaves: p.timing,
            contents: (p.details ?? []).flatMap((d) => {
              const name = textOut(d.name);
              const value = textOut(d.value);
              return name && value ? [{ name, value }] : [];
            }),
          })
        ),
      })
    ),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}
