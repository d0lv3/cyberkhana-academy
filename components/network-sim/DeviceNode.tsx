import React from 'react';
import type { DeviceType } from './types';
import DeviceIcon from './DeviceIcon';
import { MONO, SANS, directionFor, fontFor, textWidth } from './textMetrics';

export const ICON_SIZE = 110;
export const iconTopOf = (cy: number) => cy - ICON_SIZE / 2 - 4;

export type TextSizes = { label: number; ip: number; sub: number; note: number };

interface DeviceNodeProps {
  id: string;
  type: DeviceType;
  cx: number;
  cy: number;
  label: string;
  ip?: string;
  sublabel: string;
  annotation: string;
  /** Where the note is centred: over the device, unless that would cut it off. */
  noteX: number;
  lit: boolean;
  dragging: boolean;
  /** A packet was thrown away here during this step. */
  dropped: boolean;
  dropText: string;
  sizes: TextSizes;
  hint: string;
  onGrab: (id: string, e: React.PointerEvent) => void;
  onNudge: (id: string, dx: number, dy: number) => void;
}

/** One device: icon, name, address, and whatever the step says about it. */
const DeviceNode: React.FC<DeviceNodeProps> = ({
  id,
  type,
  cx,
  cy,
  label,
  ip,
  sublabel,
  annotation,
  noteX,
  lit,
  dragging,
  dropped,
  dropText,
  sizes,
  hint,
  onGrab,
  onNudge,
}) => {
  const top = iconTopOf(cy);
  const labelY = top + ICON_SIZE + sizes.label * 0.94;
  const ipY = labelY + sizes.ip * 1.44;
  const subY = (ip ? ipY : labelY) + sizes.sub * 1.78;
  const noteW = annotation ? textWidth(annotation, sizes.note, 700, MONO) + 16 : 0;
  const noteH = sizes.note + 9;
  const dropW = textWidth(dropText, sizes.note, 700, SANS) + 32;

  return (
    <g
      opacity={lit || dragging ? 1 : 0.86}
      className="group outline-none transition-opacity duration-500"
      tabIndex={0}
      role="button"
      aria-label={[label, ip, sublabel, annotation, dropped ? dropText : '', hint].filter(Boolean).join(', ')}
      onKeyDown={(e) => {
        const by = e.shiftKey ? 5 : 1;
        const move = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key];
        if (!move) return;
        e.preventDefault();
        e.stopPropagation();
        onNudge(id, move[0], move[1]);
      }}
    >
      <rect
        x={cx - ICON_SIZE / 2 - 3}
        y={top - 3}
        width={ICON_SIZE + 6}
        height={ICON_SIZE + 6}
        rx={12}
        fill="none"
        stroke="#60a5fa"
        strokeWidth={2}
        className="opacity-0 group-focus-visible:opacity-100"
      />
      {/* The icon stands on its own: no card or container behind it. */}
      <foreignObject x={cx - ICON_SIZE / 2} y={top} width={ICON_SIZE} height={ICON_SIZE} style={{ pointerEvents: 'none' }}>
        <DeviceIcon type={type} size={ICON_SIZE} highlighted={lit} />
      </foreignObject>

      <text
        x={cx}
        y={labelY}
        textAnchor="middle"
        fill={lit ? '#f3f6ff' : '#c3cbdb'}
        fontSize={sizes.label}
        fontWeight={700}
        fontFamily={fontFor(label, SANS)}
        style={directionFor(label)}
        className="transition-colors duration-300"
      >
        {label}
      </text>
      {ip && (
        <text
          x={cx}
          y={ipY}
          textAnchor="middle"
          fill={lit ? '#aab4c8' : '#8592ad'}
          fontSize={sizes.ip}
          fontFamily={MONO}
          fontWeight={600}
          className="transition-colors duration-300"
        >
          {ip}
        </text>
      )}
      {sublabel && (
        <text x={cx} y={subY} textAnchor="middle" fill="#8592ad" fontSize={sizes.sub} fontFamily={fontFor(sublabel, SANS)} style={directionFor(sublabel)}>
          {sublabel}
        </text>
      )}

      {/* What the step says about this device */}
      {annotation && (
        <g>
          <rect x={noteX - noteW / 2} y={top - noteH - 4} width={noteW} height={noteH} rx={5} fill="#0f1f15" stroke="#00a859" strokeWidth={1} />
          <text
            x={noteX}
            y={top - 4 - noteH / 2 + sizes.note * 0.35}
            textAnchor="middle"
            fill="#34d399"
            fontSize={sizes.note}
            fontWeight={700}
            fontFamily={fontFor(annotation, MONO)}
            style={directionFor(annotation)}
          >
            {annotation}
          </text>
        </g>
      )}

      {/* The mark a dropped packet leaves behind */}
      {dropped && (
        <g data-dropped={id}>
          <rect x={cx - dropW / 2} y={cy - 15} width={dropW} height={noteH + 6} rx={(noteH + 6) / 2} fill="#2a0f14" stroke="#ef4444" strokeWidth={1.5} />
          <g transform={`translate(${cx - dropW / 2 + 14} ${cy - 15 + (noteH + 6) / 2})`} stroke="#f87171" strokeWidth={2.2} strokeLinecap="round">
            <line x1={-3.5} y1={-3.5} x2={3.5} y2={3.5} />
            <line x1={3.5} y1={-3.5} x2={-3.5} y2={3.5} />
          </g>
          <text
            x={cx + 9}
            y={cy - 15 + (noteH + 6) / 2 + sizes.note * 0.35}
            textAnchor="middle"
            fill="#fca5a5"
            fontSize={sizes.note}
            fontWeight={700}
            fontFamily={fontFor(dropText, SANS)}
            style={directionFor(dropText)}
          >
            {dropText}
          </text>
        </g>
      )}

      {/* Invisible drag handle over the device */}
      <rect
        x={cx - ICON_SIZE / 2}
        y={top}
        width={ICON_SIZE}
        height={ICON_SIZE}
        fill="transparent"
        style={{ cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none' }}
        onPointerDown={(e) => onGrab(id, e)}
      />
    </g>
  );
};

export default React.memo(DeviceNode);
