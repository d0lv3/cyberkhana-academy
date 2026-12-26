import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLang } from '../../contexts/LangContext';
import { api } from '../../services/api';
import { LEVELS, type LevelProgress } from '../../services/xpService';
import { C30, box, faces, hexA, makeProj } from '../iso/kit';
import { EmblemArt } from '../levels/emblemArt';
import LevelsDropdown from '../levels/LevelsDropdown';
import { levelColor } from '../levels/levelColor';

/* ─── Levels, as a climb ───
 *
 * Thirteen columns, each higher than the last, with the emblem it earns on top.
 * The ones behind the learner are lit, theirs stands out, and the next one
 * fills up with the XP it takes, so how far it is can be seen before it is
 * read. A narrow screen shows the few columns around the learner. Only their
 * own emblem is drawn in full: the rest are the small versions, so there is one
 * thing to look at.
 *
 * The rank is the leaderboard's own answer for this account, asked for once
 * per visit and allowed to fail: unranked and unreachable both come out as
 * "unranked", which is the truth either way and never a made-up number.
 */

interface LeaderboardStanding {
  me: { rank: number; points: number; xp: number } | null;
  /** Lifetime XP a member needs before the board will rank them. */
  minXp?: number;
}

const COLUMN_MIN = 70;

const Climb: React.FC<{ level: LevelProgress; mirror: boolean; className?: string }> = ({ level, mirror, className }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const here = level.level.number - 1;
  const count = Math.min(LEVELS.length, Math.max(4, Math.floor(w / COLUMN_MIN)));
  const first = count === LEVELS.length ? 0 : Math.min(LEVELS.length - count, Math.max(0, here - 1));
  const colW = w / count;
  const half = Math.min(33, colW * 0.4);
  const side = half / C30;
  const all = count === LEVELS.length;
  const rise = all ? 104 : 14 * (count - 1);
  const small = 34;
  const large = 66;
  const base = 34;
  const height = base + side / 2 + 12 + rise + large + 4;
  /* The outer columns stand on the page's own edges. */
  const step = (w - 2 * half) / (count - 1);
  const floor = height - base - side / 2;

  return (
    <div ref={ref} className={className} style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} className="block overflow-visible" style={{ direction: 'ltr' }} aria-hidden focusable="false">
          <defs>
            {/* Levels still ahead, in unlit steel whatever their own colours. */}
            <filter id="climb-unlit" colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values="0.11 0.36 0.05 0 0.02  0.13 0.42 0.06 0 0.03  0.17 0.55 0.08 0 0.05  0 0 0 1 0" />
            </filter>
          </defs>
          {LEVELS.slice(first, first + count).map((lvl, k) => {
            const i = first + k;
            const color = levelColor(lvl);
            const current = i === here;
            const reached = i <= here;
            const next = i === here + 1;
            const cx = mirror ? w - half - k * step : half + k * step;
            const h = 12 + (rise * k) / (count - 1);
            const P = makeProj(false, cx, floor);
            const col = faces(P, -side / 2, -side / 2, 0, side, side, h);
            const filled = next ? h * level.fraction : 0;
            const size = current ? large : small;
            const top = floor - h - size * (current ? 0.86 : 1);
            return (
              <g key={lvl.hex}>
                {current && <ellipse cx={cx} cy={floor + side / 4} rx={half * 1.5} ry={half * 0.8} fill={color} opacity={0.28} filter="url(#fr-b22)" />}
                {box(col, reached
                  ? { top: hexA(color, current ? 0.5 : 0.28), left: hexA(color, current ? 0.34 : 0.17), right: hexA(color, current ? 0.18 : 0.09), stroke: hexA(color, 0.35), rim: hexA(color, current ? 1 : 0.7) }
                  : { top: '#162033', left: '#101828', right: '#0c121e', stroke: '#26324a' })}
                {filled > 1 && box(faces(P, -side / 2, -side / 2, 0, side, side, filled), { top: hexA(color, 0.6), left: hexA(color, 0.42), right: hexA(color, 0.24), rim: color })}
                <g transform={`translate(${cx - size / 2} ${top}) scale(${size / 200})`} opacity={reached ? 1 : 0.75} filter={reached ? undefined : 'url(#climb-unlit)'}>
                  <EmblemArt number={lvl.number} color={color} uid={`climb${lvl.number}`} small={!current} live={current} />
                </g>
                <text
                  x={cx}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={current ? 700 : 500}
                  fontFamily="'JetBrains Mono', monospace"
                  fill={current ? color : reached ? '#9aa5bf' : '#5b6884'}
                >
                  {lvl.hex}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
};

const LevelClimb: React.FC<{ xp: number; level: LevelProgress; levelsRequest: string | null }> = ({ xp, level, levelsRequest }) => {
  const { lang } = useLang();
  const navigate = useNavigate();
  const ar = lang === 'ar';

  /** Undefined until the board has answered. */
  const [standing, setStanding] = useState<LeaderboardStanding | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    api
      .get<LeaderboardStanding>('/leaderboard?scope=overall&limit=1')
      .then((res) => {
        if (!cancelled) setStanding(res);
      })
      .catch(() => {
        /* Signed out, offline, or the board is down: say nothing about rank
           rather than guess at one. */
        if (!cancelled) setStanding(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const rank = standing?.me?.rank ?? null;
  const needed = standing?.minXp ?? null;

  const value = 'text-xl font-black leading-tight text-[#f3f6ff] sm:text-2xl';
  const note = 'mt-1 text-sm text-[#8592ad]';

  return (
    <section aria-label={ar ? 'مستواك وترتيبك' : 'Your level and rank'} className="relative">
      {/* Over the low end of the climb on a wide screen, above it on others. */}
      <div className="relative z-10 flex flex-wrap items-start gap-x-8 gap-y-4 sm:gap-x-12 xl:absolute xl:start-0 xl:top-0">
        <div data-tour-id="dashboard-level">
          <LevelsDropdown xp={xp} level={level} lang={lang} openRequest={levelsRequest} className="-m-2 gap-3 p-2">
            <div className="min-w-0">
              <p className={`flex items-baseline gap-2 ${value}`}>
                <span dir="ltr" className="font-mono" style={{ color: levelColor(level.level) }}>
                  {level.level.hex}
                </span>
                {level.level.name[lang]}
              </p>
              <p className={note}>
                <span dir="ltr">{xp.toLocaleString('en-US')} XP</span>
                {level.next && (
                  <>
                    {ar ? '، بقي ' : ', '}
                    <span dir="ltr">{level.toNext.toLocaleString('en-US')}</span>
                    {ar ? ' حتى ' : ' to '}
                    {level.next.name[lang]}
                  </>
                )}
              </p>
            </div>
          </LevelsDropdown>
        </div>

        {/* Rank, and the way to the board it comes from. */}
        {standing !== undefined && (
          <button
            data-tour-id="dashboard-standing"
            onClick={() => navigate('/leaderboard')}
            className="-m-2 rounded-2xl p-2 text-start transition-colors hover:bg-white/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50"
          >
            <span className={`block ${value}`}>
              {rank !== null ? <span dir="ltr">#{rank.toLocaleString('en-US')}</span> : ar ? 'بلا ترتيب' : 'Unranked'}
            </span>
            <span className={`block ${note}`}>
              {rank === null && needed !== null && xp < needed ? (
                <>
                  {ar ? 'يبدأ الترتيب عند ' : 'Ranked from '}
                  <span dir="ltr">{needed.toLocaleString('en-US')} XP</span>
                </>
              ) : ar ? (
                'الترتيب العام'
              ) : (
                'All-time rank'
              )}
            </span>
          </button>
        )}
      </div>

      <Climb level={level} mirror={ar} className="mt-6 xl:mt-0" />
    </section>
  );
};

export default LevelClimb;
