import type { Level } from '../../services/xpService';

/* ─── A member's level, 0x1 Newbie to 0xD Root ───
 * One colour per level, climbing from slate through the brand greens and
 * blues to gold, so the top of the ladder looks as rare as it is. */
const LEVEL_COLORS = [
  '#8592ad', // 0x1
  '#a3b1c9', // 0x2
  '#6ee7b7', // 0x3
  '#00a859', // 0x4
  '#2dd4bf', // 0x5
  '#9fef00', // 0x6
  '#60a5fa', // 0x7
  '#818cf8', // 0x8
  '#a78bfa', // 0x9
  '#e879f9', // 0xA
  '#f472b6', // 0xB
  '#f3a43a', // 0xC
  '#f3c84b', // 0xD
];

export const levelColor = (level: Pick<Level, 'number'>): string =>
  LEVEL_COLORS[Math.min(LEVEL_COLORS.length, Math.max(1, level.number)) - 1];
