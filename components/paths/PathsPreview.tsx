import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { useLang } from '../../contexts/LangContext';
import { useProgressTick } from '../../hooks/useCourseProgress';
import { getTrackProgress } from '../../services/progressService';
import { IsoDefs, faces, hexA, makeProj, pts, topFrame, type Proj } from '../iso/kit';
import { ISLAND, islandArt } from '../iso/islands';
import { fundamentalsArt, offensiveArt, type ObjectArt } from '../iso/objects';
import { displayStyle, labelFamily } from '../ui/displayFont';
import { primaryButton } from '../dashboard/Panel';
import { fortArt, socArt, webArt } from './roleArt';

/* ─── The Paths page before there are any paths ───
 *
 * A path is drawn as one: it leaves from Fundamentals, crosses three stones and
 * arrives at the job. Fundamentals is solid because it is open today. The
 * stones are outlines because nobody has built them yet. Choosing another job
 * lays another route in the same place.
 */

type Text = { en: string; ar: string };

interface Role {
  id: string;
  color: string;
  art: ObjectArt;
  title: Text;
  about: Text;
  steps: [Text, Text, Text];
}

const ROLES: Role[] = [
  {
    id: 'soc',
    color: '#2dd4bf',
    art: socArt,
    title: { en: 'SOC Analyst', ar: 'محلل مركز العمليات الأمنية' },
    about: {
      en: 'Watch a network, read its logs, and act when something is wrong. Where the blue team starts.',
      ar: 'راقب الشبكة، واقرأ ما تقوله سجلاتها، وتصرّف حين يقع خلل. نقطة انطلاق الفريق الأزرق.',
    },
    steps: [
      { en: 'Monitoring', ar: 'المراقبة' },
      { en: 'Log analysis', ar: 'تحليل السجلات' },
      { en: 'Incident response', ar: 'الاستجابة للحوادث' },
    ],
  },
  {
    id: 'pentest',
    color: '#ef4444',
    art: offensiveArt,
    title: { en: 'Penetration Tester', ar: 'مختبر اختراق' },
    about: {
      en: 'Attack systems with permission, then explain what you found so it gets fixed.',
      ar: 'هاجم الأنظمة بإذن أصحابها، ثم اشرح ما وجدته ليُصلَح.',
    },
    steps: [
      { en: 'Reconnaissance', ar: 'الاستطلاع' },
      { en: 'Exploitation', ar: 'الاستغلال' },
      { en: 'Reporting', ar: 'كتابة التقارير' },
    ],
  },
  {
    id: 'web',
    color: '#60a5fa',
    art: webArt,
    title: { en: 'Web Application Security', ar: 'أمن تطبيقات الويب' },
    about: {
      en: 'Find the flaws that real web applications ship with, and learn how each one is closed.',
      ar: 'اكتشف الثغرات التي تظهر في تطبيقات الويب الحقيقية، وتعلّم كيف تُغلق كل واحدة.',
    },
    steps: [
      { en: 'OWASP Top 10', ar: 'أهم 10 ثغرات OWASP' },
      { en: 'Finding flaws', ar: 'اكتشاف الثغرات' },
      { en: 'Fixing them', ar: 'معالجتها' },
    ],
  },
  {
    id: 'defender',
    color: '#a78bfa',
    art: fortArt,
    title: { en: 'Network Defender', ar: 'مدافع الشبكات' },
    about: {
      en: 'Close the ways in, keep one breach from spreading, and notice an intruder early.',
      ar: 'أغلق منافذ الدخول، وامنع انتشار الاختراق، واكتشف المتسلل مبكرًا.',
    },
    steps: [
      { en: 'Hardening', ar: 'التحصين' },
      { en: 'Segmentation', ar: 'تقسيم الشبكة' },
      { en: 'Intrusion detection', ar: 'اكتشاف الاختراقات' },
    ],
  },
];

/* ── The scene ── */

const { S, T } = ISLAND;
const START = { scale: 0.68, color: '#00a859' };
const STONE = { S: 92, T: 12 };
/** Centres on the world grid: down to the viewer, then away, and so along. */
const STONES = [
  { wx: 144, wy: 0, z: 8 },
  { wx: 144, wy: -122, z: 16 },
  { wx: 266, wy: -122, z: 24 },
] as const;
const GOAL = { wx: 266, wy: -305, z: 42 };
const VIEW = { left: 112, right: 654, top: 226, bottom: 168 };
const W = VIEW.left + VIEW.right;
const H = VIEW.top + VIEW.bottom;

/** Screen position from the starting edge, whichever way the page is read. */
const spot = ({ wx, wy, z }: { wx: number; wy: number; z: number }) => {
  const [x, y] = makeProj(false, VIEW.left, VIEW.top)(wx, wy, z);
  return { x, y };
};

const Shadow: React.FC<{ x: number; y: number; k: number; color: string }> = ({ x, y, k, color }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`}>
    <ellipse cy={10} rx={74} ry={20} fill="#010309" opacity={0.8} filter="url(#fr-b10)" />
    <ellipse cy={14} rx={110} ry={26} fill={color} opacity={0.1} filter="url(#fr-b22)" />
  </g>
);

/** A step that is planned and not built: an outline with its number on it. */
const stoneArt = (at: (typeof STONES)[number], n: number, color: string, P: Proj) => {
  const f = faces(P, at.wx - STONE.S / 2, at.wy - STONE.S / 2, at.z - STONE.T, STONE.S, STONE.S, STONE.T);
  const tf = topFrame(f.top);
  return (
    <>
      <g stroke={hexA(color, 0.75)} strokeWidth={1.4} strokeDasharray="5 5" strokeLinejoin="round">
        <polygon points={pts(f.L)} fill={hexA(color, 0.07)} />
        <polygon points={pts(f.R)} fill={hexA(color, 0.03)} />
        <polygon points={pts(f.top)} fill="#101a2c" />
      </g>
      <g transform={tf.m}>
        <text x={tf.w / 2} y={tf.w / 2 + 14} textAnchor="middle" fontFamily={labelFamily(false)} fontWeight={800} fontSize={40} fill={color}>
          {n}
        </text>
      </g>
    </>
  );
};

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(2)}%`;

const Route: React.FC<{ role: Role; startNote: string; onStart: () => void }> = ({ role, startNote, onStart }) => {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const still = useReducedMotion();
  const [lift, setLift] = useState(false);
  const P = makeProj(ar, ar ? VIEW.right : VIEW.left, VIEW.top);
  const [sx, sy] = P(0, 0);
  const [gx, gy] = P(GOAL.wx, GOAL.wy, GOAL.z);
  const goal = spot(GOAL);
  /* Laid one after the other, from the start to the job. */
  const lay = (i: number) => ({
    initial: still ? false : { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.32, delay: i * 0.09, ease: 'easeOut' as const },
  });
  const label = 'absolute hidden -translate-x-1/2 text-center xl:block rtl:translate-x-1/2';

  return (
    <div className="relative mx-auto w-full max-w-[900px]" style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full overflow-visible" style={{ direction: 'ltr' }} aria-hidden focusable="false">
        <Shadow x={sx} y={sy + (S / 2 + T) * START.scale} k={START.scale} color={START.color} />
        <Shadow x={gx} y={gy + S / 2 + T} k={1} color={role.color} />
        {/* Furthest from the viewer first. */}
        <motion.g key={`${role.id}-goal`} {...lay(3)}>
          {islandArt({ wx: 0, wy: 0, S, T, color: role.color, lit: true, pct: 0, track: false, art: role.art }, makeProj(ar, gx, gy), { halo: false, rtl: ar })}
        </motion.g>
        {[1, 0, 2].map((i) => (
          <motion.g key={`${role.id}-${i}`} {...lay(i)}>{stoneArt(STONES[i], i + 1, role.color, P)}</motion.g>
        ))}
        <g transform={`translate(${sx} ${sy}) scale(${START.scale})`}>
          <g className="transition-transform duration-300" style={{ transform: lift ? 'translateY(-8px)' : undefined }}>
            {islandArt({ wx: 0, wy: 0, S, T, color: START.color, lit: true, pct: 0, track: false, art: fundamentalsArt }, makeProj(ar, 0, 0), { halo: false, rtl: ar })}
          </g>
        </g>
      </svg>

      {/* The one place on the route that can be visited today. */}
      <button
        type="button"
        onClick={onStart}
        onPointerEnter={() => setLift(true)}
        onPointerLeave={() => setLift(false)}
        onFocus={() => setLift(true)}
        onBlur={() => setLift(false)}
        aria-label={`${ar ? 'الأساسيات' : 'Fundamentals'}, ${startNote}`}
        className="absolute rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/60"
        style={{ insetInlineStart: 0, width: pct(VIEW.left * 2 - 12, W), top: pct(VIEW.top - 84, H), height: pct(212, H) }}
      />
      <p className={`pointer-events-none ${label}`} style={{ insetInlineStart: pct(VIEW.left, W), top: pct(VIEW.top + (S / 2 + T) * START.scale + 12, H) }}>
        <span className="block whitespace-nowrap text-[15px] font-bold text-[#f3f6ff]">{ar ? 'الأساسيات' : 'Fundamentals'}</span>
        <span className="block whitespace-nowrap text-sm font-medium text-[#00a859]">{startNote}</span>
      </p>
      {STONES.map((stone, i) => {
        const { x, y } = spot(stone);
        const above = i === 1;
        return (
          <p
            key={i}
            className={`${label} whitespace-nowrap text-sm font-semibold text-[#d2d7e3] ${above ? '-translate-y-full' : ''}`}
            style={{ insetInlineStart: pct(x, W), top: pct(above ? y - STONE.S / 2 - 8 : y + STONE.S / 2 + STONE.T + 6, H) }}
          >
            {role.steps[i][lang]}
          </p>
        );
      })}
      <p className={label} style={{ insetInlineStart: pct(goal.x, W), top: pct(goal.y + S / 2 + T + 12, H) }}>
        <span className="block whitespace-nowrap text-[15px] font-bold text-[#f3f6ff]">{role.title[lang]}</span>
        <span className="block whitespace-nowrap text-sm font-medium text-[#8592ad]">{ar ? 'قريبًا' : 'Coming soon'}</span>
      </p>
    </div>
  );
};

/* ── The page ── */

const PathsPreview: React.FC = () => {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const navigate = useNavigate();
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const role = ROLES[at];

  useProgressTick();
  const { done, total } = getTrackProgress().reduce(
    (sum, t) => ({ done: sum.done + t.done, total: sum.total + t.total }),
    { done: 0, total: 0 }
  );
  const finished = total > 0 && done >= total;
  const startNote = finished
    ? ar ? 'مكتملة' : 'Complete'
    : done > 0
      ? ar ? `أكملت ${done} من ${total}` : `${done} of ${total} done`
      : ar ? 'متاحة الآن' : 'Open now';

  /* Arrow keys walk the roles, the way the page is read. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const to = (at + (ar ? -step : step) + ROLES.length) % ROLES.length;
    setAt(to);
    tabs.current[to]?.focus();
  };

  return (
    <section data-tour-id="paths-grid">
      <IsoDefs />
      <h2 id="paths-coming" className="text-balance text-xl font-bold text-[#f3f6ff] sm:text-2xl" style={displayStyle(ar)}>
        {ar ? 'أربعة مسارات قادمة قريبًا. اختر واحدًا لترى طريقه.' : 'Four paths are coming soon. Pick one to see its route.'}
      </h2>

      <div role="tablist" aria-labelledby="paths-coming" onKeyDown={onKeyDown} className="mt-5 grid grid-cols-2 gap-x-3 gap-y-2 sm:gap-x-4 lg:grid-cols-4">
        {ROLES.map((r, i) => (
          <button
            key={r.id}
            ref={(el) => { tabs.current[i] = el; }}
            type="button"
            role="tab"
            id={`path-tab-${r.id}`}
            aria-selected={i === at}
            aria-controls="path-route"
            tabIndex={i === at ? 0 : -1}
            onClick={() => setAt(i)}
            className={`flex items-start border-t-2 py-3 text-start text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/60 touch:min-h-tap sm:text-[15px] ${
              i === at ? 'text-[#f3f6ff]' : 'border-[#263248] text-[#8592ad] hover:border-[#4d5a73] hover:text-[#d2d7e3]'
            }`}
            style={i === at ? { borderColor: r.color } : undefined}
          >
            {r.title[lang]}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="path-route" aria-labelledby={`path-tab-${role.id}`} className="relative mt-2 xl:mt-6">
        {/* Beside the route where the page is wide enough: the start of it
            leaves that corner empty. */}
        <div className="xl:absolute xl:start-0 xl:top-0 xl:z-10 xl:w-[26rem]">
          <p className="max-w-2xl text-[15px] leading-relaxed text-[#9aa5bf]">{role.about[lang]}</p>
          <button type="button" className={`mt-5 ${primaryButton}`} onClick={() => navigate(finished ? '/modules' : '/fundamentals')}>
            {finished
              ? ar ? 'تصفّح الوحدات' : 'Browse modules'
              : done > 0
                ? ar ? 'تابع الأساسيات' : 'Continue Fundamentals'
                : ar ? 'ابدأ بالأساسيات' : 'Start Fundamentals'}
          </button>
        </div>
        <div className="mt-3 xl:mt-0">
          <Route role={role} startNote={startNote} onStart={() => navigate('/fundamentals')} />
        </div>
        {/* Below a desktop's width the names do not fit round the stones, so
            their numbers are read here. On one, this is for screen readers. */}
        <ol className="divide-y divide-[#263248] border-y border-[#263248] md:grid md:grid-cols-3 md:gap-4 md:divide-y-0 xl:sr-only">
          {role.steps.map((s, i) => (
            <li key={s.en} className="flex items-center gap-4 py-3 text-sm font-semibold text-[#d2d7e3]">
              <span aria-hidden className="w-4 text-center font-extrabold" style={{ color: role.color }}>{i + 1}</span>
              {s[lang]}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};

export default PathsPreview;
