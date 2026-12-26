import React, { useMemo } from 'react';
import { Code2, GraduationCap, Network, ShieldCheck, Swords, Terminal, type LucideProps } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import { getSkillMatrix, type PillarId, type SkillRating } from '../../services/skillMatrixService';
import { Panel } from '../dashboard/Panel';
import { C30, LIME, box, faces, hexA, makeProj, pts, type Pt } from '../iso/kit';

/* ─── The skill matrix, as ground ───
 *
 * Six areas, six towers at the corners of one island. A tower's glass is
 * everything published in that area and the light in it is what this learner
 * has finished, and the shape joining them on the ground is the same reading
 * from above: what is missing shows as a corner it does not reach.
 */

const PILLAR_ICON: Record<PillarId, React.ComponentType<LucideProps>> = {
  offensive: Swords,
  defensive: ShieldCheck,
  networking: Network,
  programming: Code2,
  systems: Terminal,
  fundamentals: GraduationCap,
};

const W = 520;
const H = 366;
const CX = W / 2;
const CY = 216;
/** Corner `i` of a hexagon on the ground, seen from the island's angle. Two
 *  corners at the back, one at each side and two in front, so no tower stands
 *  in front of another. */
const ground = (radius: number, i: number): Pt => {
  const a = ((-120 + i * 60) * Math.PI) / 180;
  return [CX + radius * Math.SQRT2 * C30 * Math.cos(a), CY + radius * Math.SQRT2 * 0.5 * Math.sin(a)];
};
const PLATE = 172;
const TOWERS = 126;
const TOWER_W = 34;
const TOWER_H = 92;
const THICK = 24;

const SkillMatrix: React.FC<{
  /** Changes when progress or published content does. */
  stamp?: string | number;
  className?: string;
}> = ({ stamp, className }) => {
  const { lang } = useLang();
  const ar = lang === 'ar';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { ratings, index } = useMemo(() => getSkillMatrix(), [stamp]);
  /* Clockwise in English, the other way round in Arabic. */
  const corner = (i: number) => (ar ? (7 - i) % 6 : i);
  const reach = (r: SkillRating) => 14 + ((TOWERS - 14 - TOWER_W * 0.5) * Math.min(100, r.score)) / 100;
  const rim = [0, 1, 2, 3, 4, 5].map((i) => ground(PLATE, i));
  const down = ([x, y]: Pt): Pt => [x, y + THICK];

  return (
    <Panel title={ar ? 'مصفوفة المهارات' : 'Skill Matrix'} tourId="skill-matrix" className={className}>
      <div className="flex justify-center">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[450px] overflow-visible" style={{ direction: 'ltr' }} aria-hidden focusable="false">
          <ellipse cx={CX} cy={CY + 104} rx={150} ry={34} fill="#010309" opacity={0.6} filter="url(#fr-b10)" />
          {/* The ground: its three visible sides, then the top. */}
          <polygon points={pts([rim[5], rim[4], down(rim[4]), down(rim[5])])} fill="url(#fr-left)" stroke="#26334d" />
          <polygon points={pts([rim[4], rim[3], down(rim[3]), down(rim[4])])} fill="#0f1829" stroke="#26334d" />
          <polygon points={pts([rim[3], rim[2], down(rim[2]), down(rim[3])])} fill="url(#fr-right)" stroke="#26334d" />
          <polygon points={pts(rim)} fill="#172135" stroke="#2a3853" />
          <polyline points={pts([rim[5], rim[4], rim[3], rim[2]])} fill="none" stroke={LIME} strokeOpacity={0.55} strokeWidth={1.5} />
          {[0.33, 0.66, 1].map((k) => (
            <polygon key={k} points={pts([0, 1, 2, 3, 4, 5].map((i) => ground((TOWERS - TOWER_W * 0.5) * k, i)))} fill="none" stroke="#2b3a57" strokeWidth={1} />
          ))}
          {ratings.map((r, i) => {
            const [x, y] = ground(TOWERS, corner(i));
            return <line key={r.pillar.id} x1={CX} y1={CY} x2={x} y2={y} stroke={r.hasContent ? hexA(r.pillar.color, 0.3) : '#22304a'} />;
          })}
          {index > 0 && (
            <polygon
              points={pts([0, 1, 2, 3, 4, 5].map((c) => ground(reach(ratings[ratings.findIndex((_, i) => corner(i) === c)]), c)))}
              fill={hexA('#00a859', 0.34)}
              stroke="#00a859"
              strokeWidth={2}
              strokeLinejoin="round"
            />
          )}
          {/* Back to front, so a nearer tower stands before a further one. */}
          {ratings
            .map((r, i) => ({ r, at: ground(TOWERS, corner(i)) }))
            .sort((a, b) => a.at[1] - b.at[1])
            .map(({ r, at }) => {
              const P = makeProj(false, at[0], at[1]);
              const s = TOWER_W;
              const fill = (TOWER_H * Math.min(100, r.score)) / 100;
              const c = r.hasContent ? r.pillar.color : '#4d5a73';
              const Icon = PILLAR_ICON[r.pillar.id];
              const glass = faces(P, -s / 2, -s / 2, 0, s, s, TOWER_H);
              const roof = P(0, 0, TOWER_H);
              return (
                <g key={r.pillar.id}>
                  {r.score > 0 && (
                    <ellipse cx={at[0]} cy={at[1]} rx={44} ry={22} fill={c} opacity={0.3} filter="url(#fr-b10)" />
                  )}
                  {box(faces(P, -s / 2, -s / 2, 0, s, s, 4), { top: '#22304a', left: '#1a253a', right: '#131c2e' })}
                  {fill > 0 && box(faces(P, -s / 2, -s / 2, 0, s, s, Math.max(5, fill)), { top: c, left: hexA(c, 0.72), right: hexA(c, 0.42), rim: hexA('#ffffff', 0.5) })}
                  {box(glass, { top: hexA(c, 0.08), left: hexA(c, 0.05), right: hexA(c, 0.03), stroke: hexA(c, r.hasContent ? 0.34 : 0.24) })}
                  <Icon x={roof[0] - 12} y={roof[1] - 38} width={24} height={24} strokeWidth={2} color={c} />
                </g>
              );
            })}
        </svg>
      </div>

      {/* What each tower is, and how full. */}
      <ul className="mt-4 grid gap-x-10 gap-y-3 text-sm sm:grid-cols-2 lg:max-xl:grid-cols-1">
        {ratings.map((r) => {
          const Icon = PILLAR_ICON[r.pillar.id];
          return (
            <li key={r.pillar.id} className="flex items-center gap-2.5">
              <Icon size={16} aria-hidden className="flex-shrink-0" style={{ color: r.hasContent ? r.pillar.color : '#8592ad' }} />
              <span className={`min-w-0 flex-1 truncate ${r.hasContent ? 'text-[#d2d7e3]' : 'text-[#8592ad]'}`}>{r.pillar.label[lang]}</span>
              <span className="flex-shrink-0 tabular-nums text-[#8592ad]">
                {r.hasContent ? <span dir="ltr">{r.score}%</span> : ar ? 'قريباً' : 'Soon'}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};

export default SkillMatrix;
