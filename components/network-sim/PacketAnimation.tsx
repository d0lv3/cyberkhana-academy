import React from 'react';
import { MONO, SANS, directionFor, fontFor, textWidth } from './textMetrics';

/** Darken a hex colour so light text/pills keep contrast. */
function darken(hex: string, amount = 0.78): string {
  const m = hex.replace('#', '');
  if (m.length !== 6) return '#06121a';
  const r = Math.round(parseInt(m.slice(0, 2), 16) * (1 - amount));
  const g = Math.round(parseInt(m.slice(2, 4), 16) * (1 - amount));
  const b = Math.round(parseInt(m.slice(4, 6), 16) * (1 - amount));
  return `rgb(${r}, ${g}, ${b})`;
}

const LABEL_SIZE = 13.5;

/** Width of the capsule for a label, at a text scale. */
export const capsuleWidth = (label: string, scale = 1) =>
  Math.max(textWidth(label, LABEL_SIZE * scale, 800, SANS) + 30 * scale, 72);

interface PacketAnimationProps {
  x: number;
  y: number;
  label: string;
  sublabel?: string;
  color: string;
  opacity: number;
  scale: number;
  rotate?: number;
  /** Text grows when the canvas is small; see `textScale` in the simulator. */
  textScale: number;
  selected: boolean;
  glowId: string;
  onOpen: () => void;
}

/**
 * A packet in flight: a bright capsule with its label inside in high-contrast
 * ink, and the src/dst line beneath it in mono. Where it is and how solid it
 * looks come from the clock; this only draws it.
 */
const PacketAnimation: React.FC<PacketAnimationProps> = ({
  x,
  y,
  label,
  sublabel,
  color,
  opacity,
  scale,
  rotate = 0,
  textScale,
  selected,
  glowId,
  onOpen,
}) => {
  const pillH = 27 * textScale;
  const pillW = capsuleWidth(label, textScale);
  const r = pillH / 2;
  const subSize = 10 * Math.min(1.4, textScale * 1.05);
  const subW = sublabel ? textWidth(sublabel, subSize, 600, MONO) + 16 : 0;

  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}
      opacity={opacity}
      style={{ cursor: 'pointer' }}
      onClick={onOpen}
      data-packet={label}
    >
      {/* Soft travelling glow */}
      <rect
        x={-pillW / 2 - 5}
        y={-r - 5}
        width={pillW + 10}
        height={pillH + 10}
        rx={r + 5}
        fill={color}
        opacity={0.3}
        filter={`url(#${glowId})`}
      />
      {selected && (
        <rect
          x={-pillW / 2 - 5}
          y={-r - 5}
          width={pillW + 10}
          height={pillH + 10}
          rx={r + 5}
          fill="none"
          stroke="#f3f6ff"
          strokeWidth={2}
        />
      )}
      {/* Solid capsule */}
      <rect x={-pillW / 2} y={-r} width={pillW} height={pillH} rx={r} fill={color} />
      {/* Glossy top highlight */}
      <rect
        x={-pillW / 2 + 3}
        y={-r + 2.5}
        width={pillW - 6}
        height={r - 1}
        rx={r - 3}
        fill="#ffffff"
        opacity={0.16}
      />
      <text
        y={1}
        textAnchor="middle"
        dominantBaseline="middle"
        fill={darken(color, 0.82)}
        fontSize={LABEL_SIZE * textScale}
        fontWeight={800}
        fontFamily={fontFor(label, SANS)}
        style={directionFor(label)}
      >
        {label}
      </text>

      {/* Sublabel (src/dst) below the capsule */}
      {sublabel && (
        <>
          <rect
            x={-subW / 2}
            y={r + 5}
            width={subW}
            height={subSize + 8}
            rx={4}
            fill="#0b1019"
            stroke={color}
            strokeOpacity={0.35}
            strokeWidth={0.8}
          />
          <text
            y={r + 5 + (subSize + 8) / 2 + subSize * 0.35}
            textAnchor="middle"
            fill="#aab4c8"
            fontSize={subSize}
            fontFamily={fontFor(sublabel, MONO)}
            fontWeight={600}
            style={directionFor(sublabel)}
          >
            {sublabel}
          </text>
        </>
      )}
    </g>
  );
};

export default PacketAnimation;
