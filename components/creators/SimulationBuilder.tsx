import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Share2,
  ListOrdered,
  Send,
  Wand2,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  Frame,
  Languages,
  SlidersHorizontal,
  X,
  FileUp,
  FileDown,
  Undo2,
} from 'lucide-react';
import { toLocalizedText, tFor, type LocalizedText } from '../network-sim/types';
import { findPath } from '../network-sim/timeline';
import { writeSimulationFile } from '../network-sim/simulationFile';
import { confirmDialog } from '../ui/ConfirmHost';
import SimulationImport, { downloadText } from './SimulationImport';
import type {
  NetworkSimulation,
  NetworkNode,
  NetworkEdge,
  SimulationStep,
  SimulationZone,
  Packet,
  PacketField,
  DeviceType,
} from '../network-sim/types';

interface SimulationBuilderProps {
  value: NetworkSimulation;
  onChange: (sim: NetworkSimulation) => void;
  /** Which language the text fields are editing (controlled, so the live
   *  preview beside the builder can show the copy being typed). */
  lang: 'en' | 'ar';
  /** Left out where the page around it has the language switch. */
  onLangChange?: (lang: 'en' | 'ar') => void;
}

const DEVICE_TYPES: DeviceType[] = [
  'pc',
  'laptop',
  'server',
  'router',
  'switch',
  'firewall',
  'cloud',
  'dns-server',
  'phone',
];

const DEVICE_LABELS: Record<DeviceType, string> = {
  pc: 'PC',
  laptop: 'Laptop',
  server: 'Server',
  router: 'Router',
  switch: 'Switch',
  firewall: 'Firewall',
  cloud: 'Cloud / Internet',
  'dns-server': 'DNS Server',
  phone: 'Phone',
};

/* Semantic packet palette — color means something, not decoration */
const PACKET_COLORS = [
  { label: 'Request (Neon)', value: '#9fef00' },
  { label: 'Response (Green)', value: '#00a859' },
  { label: 'Highlight (Gold)', value: '#f3a43a' },
  { label: 'Blocked (Red)', value: '#ef4444' },
];

/* Zone tints — LAN green, neutral steel, gold for DMZ/special segments */
const ZONE_COLORS = [
  { label: 'LAN (Green)', value: '#00a859' },
  { label: 'Neutral (Steel)', value: '#62738f' },
  { label: 'DMZ (Gold)', value: '#f3a43a' },
];

let idCounter = 0;
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

const EXAMPLE: NetworkSimulation = {
  id: uid('sim'),
  nodes: [
    { id: 'pc', type: 'pc', label: 'Your PC', x: 18, y: 35, ip: '192.168.1.10' },
    { id: 'router', type: 'router', label: 'Router', x: 50, y: 35, ip: '192.168.1.1' },
    { id: 'server', type: 'server', label: 'Web Server', x: 82, y: 35, ip: '93.184.216.34' },
  ],
  edges: [
    { id: 'e1', from: 'pc', to: 'router' },
    { id: 'e2', from: 'router', to: 'server' },
  ],
  steps: [
    {
      title: 'Request leaves the PC',
      description: 'Your PC sends a request toward the web server through the router.',
      packets: [{ from: 'pc', to: 'router', label: 'GET /', color: '#9fef00' }],
      highlights: ['pc', 'router'],
    },
    {
      title: 'Router forwards to the server',
      description: 'The router forwards the request out to the internet-facing server.',
      packets: [{ from: 'router', to: 'server', label: 'GET /', color: '#9fef00' }],
      highlights: ['router', 'server'],
    },
  ],
  zones: [
    { id: 'z-lan', label: 'Local Network', sublabel: '192.168.1.0/24', x: 4, y: 8, w: 60, h: 84, color: '#00a859' },
    { id: 'z-wan', label: 'Internet', x: 68, y: 8, w: 28, h: 84, color: '#62738f' },
  ],
};

/** A copy of a record with one key left out, or nothing once it is empty. */
function without<T>(record: Record<string, T>, key: string): Record<string, T> | undefined {
  const rest = Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/* ── Small field helpers ── */
const inputCls =
  'w-full bg-[#0d1117] border border-[#1e2a3d] rounded px-2.5 py-1.5 text-xs text-[#d2d7e3] focus:outline-none focus:border-[#00a859]/50 transition-colors placeholder:text-[#7c8aa6]';
const labelCls = 'block text-[12px] font-semibold text-[#8592ad] mb-1 uppercase tracking-wide';

const Section: React.FC<{
  icon: React.ElementType;
  title: string;
  count: number;
  color: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}> = ({ icon: Icon, title, count, color, children, defaultOpen = true }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-[#263248] bg-[#0b1019] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-[#101826] transition-colors"
      >
        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: `${color}15`, border: `1px solid ${color}30` }}
        >
          <Icon size={15} style={{ color }} />
        </span>
        <span className="flex-1 text-left">
          <span className="block text-sm font-bold text-[#f3f6ff]">{title}</span>
        </span>
        <span className="text-[12px] font-semibold text-[#8592ad]">{count}</span>
        {open ? (
          <ChevronDown size={15} className="text-[#8592ad]" />
        ) : (
          <ChevronRight size={15} className="text-[#8592ad]" />
        )}
      </button>
      {open && <div className="px-4 pb-4 space-y-3">{children}</div>}
    </div>
  );
};

const SimulationBuilder: React.FC<SimulationBuilderProps> = ({
  value,
  onChange,
  lang,
  onLangChange,
}) => {
  const { nodes, edges, steps } = value;
  /** Which packets have their extra fields showing, as "step-packet". */
  const [openPackets, setOpenPackets] = useState<Record<string, boolean>>({});

  /* ── Import: replaces everything, so what was there is kept until undone ── */
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<{ before: NetworkSimulation; after: NetworkSimulation } | null>(null);
  const takeImport = (next: NetworkSimulation) => {
    setImported({ before: value, after: next });
    setOpenPackets({});
    setImporting(false);
    onChange(next);
  };
  const undoImport = async () => {
    if (!imported) return;
    if (
      value !== imported.after &&
      !(await confirmDialog({
        title: 'Undo the import?',
        message: 'You have changed the simulation since importing it. Undoing puts back what was here before, without those changes.',
        confirmLabel: 'Undo import',
        tone: 'danger',
      }))
    )
      return;
    setOpenPackets({});
    onChange(imported.before);
    setImported(null);
  };

  /* -- Bilingual fields --
   * One switch retargets every text box in the builder rather than each field
   * carrying its own pair of inputs: the topology is laid out once, and the
   * second language is a pass over the same form. */
  const ar = lang === 'ar';
  /** The active language's half of a localized field. */
  const half = (v: LocalizedText | undefined) => toLocalizedText(v)[lang];
  /** Write the active language back, leaving the other one alone. */
  const merge = (v: LocalizedText | undefined, next: string): LocalizedText => ({
    ...toLocalizedText(v),
    [lang]: next,
  });
  /** Same, for a field that is dropped entirely when both languages are empty. */
  const mergeOpt = (v: LocalizedText | undefined, next: string): LocalizedText | undefined => {
    const both = { ...toLocalizedText(v), [lang]: next };
    return both.en || both.ar ? both : undefined;
  };
  /** While writing Arabic, the English shows through as the placeholder, so an
   *  untranslated field is visible without switching back to check. */
  const hint = (v: LocalizedText | undefined, fallback: string) =>
    (ar && toLocalizedText(v).en) || fallback;
  /** Node names in the device pickers follow the tab being edited. */
  const nodeName = (v: LocalizedText | undefined) => tFor(v, lang);
  /** Text boxes type in the direction of the language they hold. */
  const fieldDir = ar ? 'rtl' : 'ltr';

  const update = (patch: Partial<NetworkSimulation>) => onChange({ ...value, ...patch });

  /* ── Nodes ── */
  const addNode = () => {
    const n = nodes.length;
    const node: NetworkNode = {
      id: uid('n'),
      type: 'pc',
      label: `Device ${n + 1}`,
      x: 20 + (n % 4) * 20,
      y: 30 + Math.floor(n / 4) * 30,
    };
    update({ nodes: [...nodes, node] });
  };
  const updateNode = (id: string, patch: Partial<NetworkNode>) =>
    update({ nodes: nodes.map((nd) => (nd.id === id ? { ...nd, ...patch } : nd)) });
  const removeNode = (id: string) =>
    update({
      nodes: nodes.filter((nd) => nd.id !== id),
      edges: edges.filter((e) => e.from !== id && e.to !== id),
      steps: steps.map((s) => ({
        ...s,
        packets: s.packets
          .filter((p) => p.from !== id && p.to !== id)
          .map((p) => (p.droppedAt === id ? { ...p, droppedAt: undefined } : p)),
        highlights: (s.highlights ?? []).filter((h) => h !== id),
        ...(s.annotations && id in s.annotations
          ? { annotations: without(s.annotations, id) }
          : {}),
      })),
    });

  /* ── Edges ── */
  const addEdge = () => {
    const edge: NetworkEdge = {
      id: uid('e'),
      from: nodes[0]?.id ?? '',
      to: nodes[1]?.id ?? '',
    };
    update({ edges: [...edges, edge] });
  };
  const updateEdge = (id: string, patch: Partial<NetworkEdge>) =>
    update({ edges: edges.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const removeEdge = (id: string) => update({ edges: edges.filter((e) => e.id !== id) });

  /* ── Zones ── */
  const zones = value.zones ?? [];
  const addZone = () =>
    update({
      zones: [
        ...zones,
        {
          id: uid('z'),
          label: `Zone ${zones.length + 1}`,
          sublabel: '',
          x: 5,
          y: 10,
          w: 40,
          h: 80,
          color: '#00a859',
        },
      ],
    });
  const updateZone = (id: string, patch: Partial<SimulationZone>) =>
    update({ zones: zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) });
  const removeZone = (id: string) => update({ zones: zones.filter((z) => z.id !== id) });

  /* ── Steps ── */
  const addStep = () => {
    const step: SimulationStep = {
      title: `Step ${steps.length + 1}`,
      description: '',
      packets: [],
      highlights: [],
    };
    update({ steps: [...steps, step] });
  };
  const updateStep = (idx: number, patch: Partial<SimulationStep>) =>
    update({ steps: steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)) });
  const removeStep = (idx: number) => {
    setOpenPackets({});
    update({ steps: steps.filter((_, i) => i !== idx) });
  };
  const moveStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    const next = [...steps];
    [next[idx], next[target]] = [next[target], next[idx]];
    setOpenPackets({});
    update({ steps: next });
  };

  const toggleHighlight = (idx: number, nodeId: string) => {
    const cur = steps[idx].highlights ?? [];
    const next = cur.includes(nodeId) ? cur.filter((h) => h !== nodeId) : [...cur, nodeId];
    updateStep(idx, { highlights: next });
  };

  /* ── What a step says about a device ── */
  const setNote = (idx: number, nodeId: string, note: LocalizedText) =>
    updateStep(idx, { annotations: { ...(steps[idx].annotations ?? {}), [nodeId]: note } });
  const removeNote = (idx: number, nodeId: string) =>
    updateStep(idx, { annotations: without(steps[idx].annotations ?? {}, nodeId) });

  const addPacket = (idx: number) => {
    const pkt: Packet = {
      from: nodes[0]?.id ?? '',
      to: nodes[1]?.id ?? '',
      label: 'Packet',
      color: '#9fef00',
    };
    updateStep(idx, { packets: [...steps[idx].packets, pkt] });
  };
  const updatePacket = (idx: number, pIdx: number, patch: Partial<Packet>) =>
    updateStep(idx, {
      packets: steps[idx].packets.map((p, i) => (i === pIdx ? { ...p, ...patch } : p)),
    });
  const removePacket = (idx: number, pIdx: number) => {
    // The open panels are kept by position, which has just shifted.
    setOpenPackets({});
    updateStep(idx, { packets: steps[idx].packets.filter((_, i) => i !== pIdx) });
  };
  const setDetails = (idx: number, pIdx: number, details: PacketField[]) =>
    updatePacket(idx, pIdx, { details: details.length > 0 ? details : undefined });

  /* ── The rest of a packet, folded away until it is wanted ── */
  const packetExtras = (idx: number, pIdx: number, pkt: Packet) => {
    const key = `${idx}-${pIdx}`;
    const open = !!openPackets[key];
    const details = pkt.details ?? [];
    const filled = [pkt.sublabel, pkt.droppedAt, pkt.timing, details.length > 0].filter(Boolean).length;
    // It can only be dropped somewhere it actually goes.
    const stops = (findPath(nodes, edges, pkt.from, pkt.to) ?? [pkt.from, pkt.to]).slice(1);
    const setField = (i: number, patch: Partial<PacketField>) =>
      setDetails(idx, pIdx, details.map((d, j) => (j === i ? { ...d, ...patch } : d)));
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpenPackets((o) => ({ ...o, [key]: !open }))}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded px-1.5 py-1 text-[12px] font-semibold text-[#8592ad] hover:text-[#d2d7e3] transition-colors"
        >
          <SlidersHorizontal size={11} /> Outcome, timing and contents
          {filled > 0 && (
            <span className="rounded-full bg-[#00a859]/15 px-1.5 text-[12px] text-[#00a859]">{filled}</span>
          )}
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </button>
        {open && (
          <div className="mt-1.5 space-y-2 border-t border-[#1e2a3d] pt-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Outcome</label>
                <select
                  // Rewired since: the simulator reads that as the far end, so this does too.
                  value={
                    !pkt.droppedAt ? '' : stops.includes(pkt.droppedAt) ? pkt.droppedAt : stops[stops.length - 1]
                  }
                  onChange={(e) => updatePacket(idx, pIdx, { droppedAt: e.target.value || undefined })}
                  aria-label="Outcome"
                  className={inputCls}
                >
                  <option value="">Delivered</option>
                  {stops.map((id) => (
                    <option key={id} value={id}>
                      Dropped at {nodeName(nodes.find((n) => n.id === id)?.label)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Leaves</label>
                <select
                  value={pkt.timing ?? ''}
                  onChange={(e) =>
                    updatePacket(idx, pIdx, { timing: (e.target.value || undefined) as Packet['timing'] })
                  }
                  aria-label="Leaves"
                  disabled={pIdx === 0}
                  className={`${inputCls} disabled:opacity-40`}
                >
                  <option value="">Automatic (replies wait their turn)</option>
                  <option value="with">With the packet above</option>
                  <option value="after">After the packet above</option>
                </select>
              </div>
            </div>
            <div>
              <label className={labelCls}>Line under the packet</label>
              <input
                value={half(pkt.sublabel)}
                onChange={(e) => updatePacket(idx, pIdx, { sublabel: mergeOpt(pkt.sublabel, e.target.value) })}
                placeholder={hint(pkt.sublabel, 'dst: 93.184.216.34')}
                aria-label="Line under the packet"
                dir={fieldDir}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Inside the packet (students click it to see this)</label>
              <div className="space-y-1.5">
                {details.map((field, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <input
                      value={half(field.name)}
                      onChange={(e) => setField(i, { name: merge(field.name, e.target.value) })}
                      placeholder={hint(field.name, 'Destination port')}
                      aria-label={`Field ${i + 1} name`}
                      dir={fieldDir}
                      className={inputCls}
                    />
                    <input
                      value={half(field.value)}
                      onChange={(e) => setField(i, { value: merge(field.value, e.target.value) })}
                      placeholder={hint(field.value, '443')}
                      aria-label={`Field ${i + 1} value`}
                      dir={fieldDir}
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => setDetails(idx, pIdx, details.filter((_, j) => j !== i))}
                      aria-label={`Remove field ${i + 1}`}
                      className="w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-red-400 hover:bg-red-500/10 transition-all flex-shrink-0"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setDetails(idx, pIdx, [...details, { name: { en: '', ar: '' }, value: { en: '', ar: '' } }])
                  }
                  className="inline-flex items-center gap-1.5 rounded px-1.5 py-1 text-[12px] font-medium text-[#8592ad] hover:text-[#00a859] transition-colors"
                >
                  <Plus size={11} /> Add a field
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4" dir="ltr">
      {/* -- Which language the text fields below are editing -- */}
      {onLangChange && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#263248] bg-[#0b1019] px-3 py-2.5">
          <Languages size={14} className="flex-shrink-0 text-[#60a5fa]" />
          <span className="text-[12px] font-semibold text-[#9aa5bf]">Labels in</span>
          <div className="flex items-center gap-1 rounded-lg bg-[#0d1117] p-1">
            {(['en', 'ar'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => onLangChange(l)}
                className={`px-3 py-1 rounded-md text-xs font-bold transition-colors ${
                  lang === l
                    ? 'bg-[#1a2332] text-[#f3f6ff] border border-[#263248]'
                    : 'text-[#8592ad] hover:text-[#d2d7e3]'
                }`}
              >
                {l === 'en' ? 'English' : 'العربية'}
              </button>
            ))}
          </div>
          <span className="text-[12px] text-[#8592ad]">
            {ar
              ? 'Optional. An empty field falls back to English, shown greyed in the box.'
              : 'Required. Switch to العربية to translate the same topology.'}
          </span>
        </div>
      )}

      {/* ── In and out as a file, mostly for working with an AI agent ── */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#263248] bg-[#0b1019] px-3 py-2.5">
        <button
          type="button"
          onClick={() => setImporting(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#00a859]/40 bg-[#00a859]/10 px-3 py-1.5 text-xs font-bold text-[#34d399] transition-colors hover:border-[#00a859] hover:text-[#6ee7b7]"
        >
          <FileUp size={13} aria-hidden /> Import
        </button>
        <button
          type="button"
          disabled={nodes.length === 0}
          onClick={() => downloadText('network-simulation.json', writeSimulationFile(value))}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#263248] px-3 py-1.5 text-xs font-semibold text-[#9aa5bf] transition-colors hover:border-[#4d5a73] hover:text-[#f3f6ff] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <FileDown size={13} aria-hidden /> Export
        </button>
        <span className="min-w-0 flex-1 text-[12px] text-[#8592ad]">
          Have an AI agent write the simulation, then bring its file in here.
        </span>
      </div>

      {imported && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-[#00a859]/35 bg-[#0f1f15] px-3 py-2.5 text-xs text-[#aab4c8]">
          <span className="min-w-0 flex-1">
            Imported. Play it in the preview, then save to keep it.
          </span>
          <button
            type="button"
            onClick={() => void undoImport()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#263248] px-2.5 py-1.5 font-semibold transition-colors hover:border-[#4d5a73] hover:text-[#f3f6ff]"
          >
            <Undo2 size={12} aria-hidden /> Undo import
          </button>
          <button
            type="button"
            onClick={() => setImported(null)}
            aria-label="Dismiss"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#8592ad] transition-colors hover:text-[#f3f6ff]"
          >
            <X size={13} />
          </button>
        </div>
      )}
      {importing && (
        <SimulationImport current={value} onClose={() => setImporting(false)} onImport={takeImport} />
      )}

      {/* Empty-state helper */}
      {nodes.length === 0 && (
        <button
          type="button"
          onClick={() => onChange({ ...EXAMPLE, id: value.id || EXAMPLE.id })}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-[#9fef00] bg-[#9fef00]/8 border border-dashed border-[#9fef00]/30 hover:bg-[#9fef00]/12 transition-all"
        >
          <Wand2 size={15} /> Load a starter topology
        </button>
      )}

      {/* ── Devices ── */}
      <Section icon={Cpu} title="Devices" count={nodes.length} color="#60a5fa">
        {nodes.map((node) => (
          <div key={node.id} className="rounded-lg border border-[#263248] bg-[#0a0f18] p-3">
            <div className="flex items-center gap-2 mb-2.5">
              <input
                value={half(node.label)}
                onChange={(e) => updateNode(node.id, { label: merge(node.label, e.target.value) })}
                placeholder={hint(node.label, 'Label')}
                dir={fieldDir}
                className={`${inputCls} font-semibold`}
              />
              <button
                type="button"
                onClick={() => removeNode(node.id)}
                className="w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-red-400 hover:bg-red-500/10 transition-all flex-shrink-0"
              >
                <Trash2 size={13} />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className={labelCls}>Type</label>
                <select
                  value={node.type}
                  onChange={(e) => updateNode(node.id, { type: e.target.value as DeviceType })}
                  className={inputCls}
                >
                  {DEVICE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {DEVICE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>IP (optional)</label>
                <input
                  value={node.ip ?? ''}
                  onChange={(e) => updateNode(node.id, { ip: e.target.value || undefined })}
                  placeholder="10.0.0.1"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>X (0 to 100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={node.x}
                  onChange={(e) => updateNode(node.id, { x: Number(e.target.value) })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Y (0 to 100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={node.y}
                  onChange={(e) => updateNode(node.id, { y: Number(e.target.value) })}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="mt-2">
              <label className={labelCls}>Line under the name (optional)</label>
              <input
                value={half(node.sublabel)}
                onChange={(e) => updateNode(node.id, { sublabel: mergeOpt(node.sublabel, e.target.value) })}
                placeholder={hint(node.sublabel, 'Runs nginx')}
                dir={fieldDir}
                className={inputCls}
              />
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={addNode}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#8592ad] bg-[#0d1420] border border-dashed border-[#263248] hover:border-[#60a5fa]/40 hover:text-[#60a5fa] transition-all"
        >
          <Plus size={13} /> Add Device
        </button>
      </Section>

      {/* ── Zones ── */}
      <Section icon={Frame} title="Network Zones" count={zones.length} color="#f3a43a" defaultOpen={zones.length > 0}>
        <p className="text-[12px] text-[#8592ad] -mt-1">
          Labeled boundary regions (LAN, DMZ, Internet) drawn behind the devices, they make the topology
          read like a real network diagram.
        </p>
        {zones.map((zone) => (
          <div key={zone.id} className="rounded-lg border border-[#263248] bg-[#0a0f18] p-3 space-y-2">
            <div className="flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label className={labelCls}>Label</label>
                <input
                  value={half(zone.label)}
                  onChange={(e) => updateZone(zone.id, { label: merge(zone.label, e.target.value) })}
                  placeholder={hint(zone.label, 'Home Network')}
                  dir={fieldDir}
                  className={inputCls}
                />
              </div>
              <div className="flex-1 min-w-0">
                <label className={labelCls}>Sublabel (CIDR)</label>
                <input
                  value={half(zone.sublabel)}
                  onChange={(e) =>
                    updateZone(zone.id, { sublabel: mergeOpt(zone.sublabel, e.target.value) })
                  }
                  placeholder={hint(zone.sublabel, '192.168.1.0/24')}
                  dir={fieldDir}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="w-32 flex-shrink-0">
                <label className={labelCls}>Tint</label>
                <select
                  value={zone.color ?? '#62738f'}
                  onChange={(e) => updateZone(zone.id, { color: e.target.value })}
                  className={inputCls}
                >
                  {zone.color && !ZONE_COLORS.some((c) => c.value === zone.color) && (
                    <option value={zone.color}>Custom</option>
                  )}
                  {ZONE_COLORS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => removeZone(zone.id)}
                className="mb-0.5 w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-red-400 hover:bg-red-500/10 transition-all flex-shrink-0"
              >
                <Trash2 size={13} />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  ['X', 'x'],
                  ['Y', 'y'],
                  ['Width', 'w'],
                  ['Height', 'h'],
                ] as const
              ).map(([label, key]) => (
                <div key={key}>
                  <label className={labelCls}>{label} (0 to 100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={zone[key]}
                    onChange={(e) => updateZone(zone.id, { [key]: Number(e.target.value) } as Partial<SimulationZone>)}
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={addZone}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#8592ad] bg-[#0d1420] border border-dashed border-[#263248] hover:border-[#f3a43a]/40 hover:text-[#f3a43a] transition-all"
        >
          <Plus size={13} /> Add Zone
        </button>
      </Section>

      {/* ── Connections ── */}
      <Section icon={Share2} title="Connections" count={edges.length} color="#9fef00">
        {nodes.length < 2 ? (
          <p className="text-xs text-[#8592ad] italic">Add at least two devices to connect them.</p>
        ) : (
          <>
            {edges.map((edge) => (
              <div key={edge.id} className="rounded-lg border border-[#263248] bg-[#0a0f18] p-3">
                <div className="flex items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <label className={labelCls}>From</label>
                    <select
                      value={edge.from}
                      onChange={(e) => updateEdge(edge.id, { from: e.target.value })}
                      className={inputCls}
                    >
                      {nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {nodeName(n.label)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <ArrowRight size={16} aria-hidden className="rtl-flip mb-3 flex-shrink-0 text-[#8592ad]" />

                  <div className="flex-1 min-w-0">
                    <label className={labelCls}>To</label>
                    <select
                      value={edge.to}
                      onChange={(e) => updateEdge(edge.id, { to: e.target.value })}
                      className={inputCls}
                    >
                      {nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {nodeName(n.label)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="w-24 flex-shrink-0">
                    <label className={labelCls}>Style</label>
                    <select
                      value={edge.style ?? 'solid'}
                      onChange={(e) => updateEdge(edge.id, { style: e.target.value as 'solid' | 'dashed' })}
                      className={inputCls}
                    >
                      <option value="solid">Solid</option>
                      <option value="dashed">Dashed</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeEdge(edge.id)}
                    className="mb-0.5 w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-red-400 hover:bg-red-500/10 transition-all flex-shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="mt-2">
                  <label className={labelCls}>Label on the cable (optional)</label>
                  <input
                    value={half(edge.label)}
                    onChange={(e) => updateEdge(edge.id, { label: mergeOpt(edge.label, e.target.value) })}
                    placeholder={hint(edge.label, 'Wi-Fi')}
                    dir={fieldDir}
                    className={inputCls}
                  />
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={addEdge}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#8592ad] bg-[#0d1420] border border-dashed border-[#263248] hover:border-[#9fef00]/40 hover:text-[#9fef00] transition-all"
            >
              <Plus size={13} /> Add Connection
            </button>
          </>
        )}
      </Section>

      {/* ── Steps ── */}
      <Section icon={ListOrdered} title="Animation Steps" count={steps.length} color="#00a859">
        {steps.map((step, idx) => (
          <div key={idx} className="rounded-lg border border-[#263248] bg-[#0a0f18] p-3">
            <div className="flex items-center gap-2 mb-2.5">
              <span className="w-6 h-6 rounded-md bg-[#00a859]/10 border border-[#00a859]/20 text-[#00a859] text-[12px] font-bold flex items-center justify-center flex-shrink-0">
                {idx + 1}
              </span>
              <input
                value={half(step.title)}
                onChange={(e) => updateStep(idx, { title: merge(step.title, e.target.value) })}
                placeholder={hint(step.title, 'Step title')}
                dir={fieldDir}
                className={`${inputCls} font-semibold`}
              />
              <div className="flex items-center flex-shrink-0">
                <button
                  type="button"
                  onClick={() => moveStep(idx, -1)}
                  disabled={idx === 0}
                  className="w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-[#d2d7e3] disabled:opacity-20 transition-colors"
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => moveStep(idx, 1)}
                  disabled={idx === steps.length - 1}
                  className="w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-[#d2d7e3] disabled:opacity-20 transition-colors"
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => removeStep(idx)}
                  className="w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-red-400 hover:bg-red-500/10 transition-all"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            <textarea
              value={half(step.description)}
              onChange={(e) =>
                updateStep(idx, { description: merge(step.description, e.target.value) })
              }
              placeholder={hint(step.description, 'What happens in this step?')}
              dir={fieldDir}
              className={`${inputCls} min-h-[48px] resize-y mb-2.5`}
            />

            {/* Highlights */}
            {nodes.length > 0 && (
              <div className="mb-2.5">
                <label className={labelCls}>Highlight devices</label>
                <div className="flex flex-wrap gap-1.5">
                  {nodes.map((n) => {
                    const on = (step.highlights ?? []).includes(n.id);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => toggleHighlight(idx, n.id)}
                        className={`px-2 py-1 rounded text-[12px] font-semibold transition-all ${
                          on
                            ? 'bg-[#00a859]/15 border border-[#00a859]/40 text-[#00a859]'
                            : 'bg-[#0d1117] border border-[#263248] text-[#8592ad] hover:text-[#d2d7e3]'
                        }`}
                      >
                        {nodeName(n.label)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Device notes */}
            {nodes.length > 0 && (
              <div className="mb-2.5">
                <label className={labelCls}>Notes above devices</label>
                <div className="space-y-1.5">
                  {nodes
                    .filter((n) => step.annotations && n.id in step.annotations)
                    .map((n) => (
                      <div key={n.id} className="flex items-center gap-2">
                        <span className="w-28 flex-shrink-0 truncate text-[12px] font-semibold text-[#9aa5bf]">
                          {nodeName(n.label)}
                        </span>
                        <input
                          value={half(step.annotations![n.id])}
                          onChange={(e) => setNote(idx, n.id, merge(step.annotations![n.id], e.target.value))}
                          placeholder={hint(step.annotations![n.id], 'port 443 open')}
                          aria-label={`Note above ${nodeName(n.label)}`}
                          dir={fieldDir}
                          className={inputCls}
                        />
                        <button
                          type="button"
                          onClick={() => removeNote(idx, n.id)}
                          aria-label={`Remove the note above ${nodeName(n.label)}`}
                          className="w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-red-400 hover:bg-red-500/10 transition-all flex-shrink-0"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  {nodes.some((n) => !(step.annotations && n.id in step.annotations)) && (
                    <select
                      value=""
                      onChange={(e) => e.target.value && setNote(idx, e.target.value, { en: '', ar: '' })}
                      aria-label="Add a note above a device"
                      className={`${inputCls} text-[#8592ad]`}
                    >
                      <option value="">Add a note above a device…</option>
                      {nodes
                        .filter((n) => !(step.annotations && n.id in step.annotations))
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {nodeName(n.label)}
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              </div>
            )}

            {/* Packets */}
            <div>
              <label className={labelCls}>Packets</label>
              <div className="space-y-2">
                {step.packets.map((pkt, pIdx) => (
                  <div
                    key={pIdx}
                    className="rounded-lg border border-[#1e2a3d] bg-[#0d1117] p-2 space-y-2"
                  >
                    {/* From → To */}
                    <div className="flex items-center gap-2">
                      <Send size={12} className="text-[#7c8aa6] flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <select
                          value={pkt.from}
                          onChange={(e) => updatePacket(idx, pIdx, { from: e.target.value })}
                          className={inputCls}
                        >
                          {nodes.map((n) => (
                            <option key={n.id} value={n.id}>
                              {nodeName(n.label)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <ArrowRight size={15} aria-hidden className="rtl-flip flex-shrink-0 text-[#8592ad]" />
                      <div className="flex-1 min-w-0">
                        <select
                          value={pkt.to}
                          onChange={(e) => updatePacket(idx, pIdx, { to: e.target.value })}
                          className={inputCls}
                        >
                          {nodes.map((n) => (
                            <option key={n.id} value={n.id}>
                              {nodeName(n.label)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => removePacket(idx, pIdx)}
                        className="w-7 h-7 flex items-center justify-center rounded text-[#7c8aa6] hover:text-red-400 hover:bg-red-500/10 transition-all flex-shrink-0"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    {/* Label + colour */}
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <input
                          value={half(pkt.label)}
                          onChange={(e) =>
                            updatePacket(idx, pIdx, { label: merge(pkt.label, e.target.value) })
                          }
                          placeholder={hint(pkt.label, 'Label (e.g. GET /)')}
                          dir={fieldDir}
                          className={inputCls}
                        />
                      </div>
                      <span
                        className="w-5 h-5 rounded-md flex-shrink-0 border border-[#263248]"
                        style={{ backgroundColor: pkt.color ?? '#00a859' }}
                      />
                      <div className="w-28 flex-shrink-0">
                        <select
                          value={pkt.color ?? '#00a859'}
                          onChange={(e) => updatePacket(idx, pIdx, { color: e.target.value })}
                          className={inputCls}
                        >
                          {pkt.color && !PACKET_COLORS.some((c) => c.value === pkt.color) && (
                            <option value={pkt.color}>Custom</option>
                          )}
                          {PACKET_COLORS.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {packetExtras(idx, pIdx, pkt)}
                  </div>
                ))}
                {nodes.length >= 1 && (
                  <button
                    type="button"
                    onClick={() => addPacket(idx)}
                    className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-[12px] font-medium text-[#8592ad] bg-[#0d1420] border border-dashed border-[#263248] hover:border-[#00a859]/40 hover:text-[#00a859] transition-all"
                  >
                    <Plus size={12} /> Add Packet
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={addStep}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#8592ad] bg-[#0d1420] border border-dashed border-[#263248] hover:border-[#00a859]/40 hover:text-[#00a859] transition-all"
        >
          <Plus size={13} /> Add Step
        </button>
      </Section>
    </div>
  );
};

export default SimulationBuilder;
