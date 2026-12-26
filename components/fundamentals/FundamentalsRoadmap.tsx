import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, ChevronRight } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import { getTrackProgress, type TrackKey } from '../../services/progressService';
import { HYDRATED_EVENT } from '../../services/syncService';
import { displayStyle, labelFamily } from '../ui/displayFont';
import { C30, IsoDefs, LIME, hexA, makeProj } from '../iso/kit';
import { bridgeArt, islandArt, shadowArt, type IslandView } from '../iso/islands';
import { goalArt, networkingArt, osArt, programmingArt, type ObjectArt } from '../iso/objects';

/* ─── Fundamentals Roadmap ───
 * The Fundamentals hub as a journey across four floating isometric islands:
 * Programming, Operating Systems, Networking, then Cyber Security 101. Each
 * island is a slab with a raised plate and one object on top, drawn in true
 * isometric projection, so art can be painted flat onto any face (the code on
 * the monitor, the progress line on a slab's side) and still sit in the scene.
 *
 * The islands sit on a world grid, one step along an axis between stops, so the
 * road alternates sides on its own and every bridge runs along an iso axis. In
 * Arabic the scene is mirrored by swapping the two ground axes, which keeps the
 * projection correct; text painted on faces is laid out per face, so it never
 * reads backwards.
 *
 * Labels are HTML beside the islands rather than SVG text: they keep their own
 * size while the islands scale, and they carry real buttons. The scene measures
 * its container and only appears when the islands and both label columns fit;
 * otherwise it falls back to the stacked list, which draws the same islands in
 * miniature.
 */

/* ── Stages ── */

interface StageDef {
  key: 'programming' | 'operating-systems' | 'networking' | 'cybersecurity';
  n: string;
  /** Whose lessons this stage counts. A stage without any shows only its name. */
  trackKey: TrackKey | null;
  color: string;
  route: string;
  /** Centre on the world grid. One step along an axis between stops. */
  wx: number;
  wy: number;
  /** Slab size and thickness. */
  S: number;
  T: number;
  title: { en: string; ar: string };
  isGoal?: boolean;
}

const STEP = 350;

const STAGES: StageDef[] = [
  { key: 'programming', n: '01', trackKey: 'programming', color: '#9fef00', route: '/fundamentals/programming',
    wx: 0, wy: 0, S: 170, T: 32, title: { en: 'Programming', ar: 'البرمجة' } },
  { key: 'operating-systems', n: '02', trackKey: 'os', color: '#f3a43a', route: '/fundamentals/operating-systems',
    wx: 0, wy: STEP, S: 170, T: 32, title: { en: 'Operating Systems', ar: 'أنظمة التشغيل' } },
  { key: 'networking', n: '03', trackKey: 'networking', color: '#60a5fa', route: '/fundamentals/networking',
    wx: STEP, wy: STEP, S: 170, T: 32, title: { en: 'Networking', ar: 'الشبكات' } },
  { key: 'cybersecurity', n: '04', trackKey: null, color: LIME, route: '/fundamentals/cybersecurity-101',
    wx: STEP, wy: 2 * STEP, S: 190, T: 36, title: { en: 'Cyber Security 101', ar: 'الأمن السيبراني 101' }, isGoal: true },
];

/** What stands on each stage's island. */
const OBJECTS: Record<StageDef['key'], ObjectArt> = {
  programming: programmingArt,
  'operating-systems': osArt,
  networking: networkingArt,
  cybersecurity: goalArt,
};

/** `empty` is a stage with no published lessons yet, `untracked` one that has
 *  no lessons to count. */
type Status = 'done' | 'progress' | 'idle' | 'empty' | 'untracked';

interface StageView extends StageDef, IslandView {
  status: Status;
  /** The first stage with lessons left to do: it gets the button. */
  isCurrent: boolean;
}

/* ── Scene layout ── */

/** The islands' own box in screen units, with the offsets that put it at 0,0. */
const sceneBox = (mirror: boolean) => {
  const P0 = makeProj(mirror, 0, 0);
  const margin = 14;
  let minX = Infinity;
  let maxX = -Infinity;
  let bottom = -Infinity;
  for (const st of STAGES) {
    const [x, y] = P0(st.wx, st.wy);
    minX = Math.min(minX, x - st.S * C30);
    maxX = Math.max(maxX, x + st.S * C30);
    bottom = Math.max(bottom, y + st.S / 2 + st.T);
  }
  /* The monitor on the first island is the tallest thing in the scene. */
  const top = P0(STAGES[0].wx, STAGES[0].wy)[1] - 150;
  return { ox: margin - minX, oy: -top, w: maxX - minX + 2 * margin, h: bottom - top + 24 };
};

const LABEL_W = 240;
const LABEL_GAP = 22;
/** Below this the islands get too small to read: the list takes over. */
const MIN_SCALE = 0.52;
/** Room left for the app header, page title and strapline when fitting the height. */
const CHROME_H = 230;

const StageLabel: React.FC<{
  v: StageView;
  lang: 'en' | 'ar';
  side: 'left' | 'right';
  style: React.CSSProperties;
  onGo: () => void;
}> = ({ v, lang, side, style, onGo }) => {
  const ar = lang === 'ar';
  const t = {
    done: ar ? 'مكتملة' : 'Complete',
    progress: ar ? 'قيد التعلم' : 'In progress',
    idle: ar ? 'لم تبدأ بعد' : 'Not started',
    empty: ar ? 'قريباً' : 'Coming soon',
    cont: ar ? 'تابع التعلم' : 'Continue',
    start: ar ? 'ابدأ التعلم' : 'Start',
  };
  const align = side === 'right' ? 'left' : 'right';
  const chip = (color: string, text: string, icon?: React.ReactNode) => (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold"
      style={{ color, borderColor: hexA(color, 0.4), background: hexA(color, 0.1) }}
    >
      {icon}
      {text}
    </span>
  );
  return (
    <div className="absolute" style={{ ...style, width: LABEL_W, textAlign: align, transform: 'translateY(-50%)' }}>
      {/* The mono face goes on the span: index.css aligns any block whose
          inline style names a monospace font to the left in Arabic. */}
      <p className="text-[19px] font-extrabold leading-none" style={{ color: v.color, textShadow: `0 0 14px ${hexA(v.color, 0.45)}` }}>
        <span dir="ltr" style={{ fontFamily: labelFamily(false), letterSpacing: '0.08em' }}>{v.n}</span>
      </p>
      <div className="mt-2">
        <button
          type="button"
          onClick={onGo}
          className={`font-bold leading-tight text-[#f3f6ff] transition-colors hover:text-white ${ar ? 'text-[27px]' : 'text-[23px]'}`}
          style={{ ...displayStyle(ar), textAlign: align }}
        >
          {v.title[lang]}
        </button>
      </div>
      {v.status !== 'untracked' && (
        <div className="mt-3">
          <span className="inline-flex items-center gap-2.5">
            {v.status === 'done' && chip(v.color, t.done, <Check size={12} strokeWidth={3} />)}
            {v.status === 'progress' && (
              <>
                {chip(v.color, t.progress)}
                <span className="relative block h-1 w-[72px] overflow-hidden rounded-full bg-[#1c2740]">
                  <span className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${v.pct}%`, background: v.color }} />
                </span>
                <span className="text-xs text-[#7d8aa5]" style={{ fontFamily: labelFamily(false) }} dir="ltr">
                  {v.pct}%
                </span>
              </>
            )}
            {(v.status === 'idle' || v.status === 'empty') && (
              <span className="inline-flex items-center whitespace-nowrap rounded-full border border-[#2a3650] bg-[#1c2740]/50 px-2.5 py-0.5 text-xs font-semibold text-[#8b97b1]">
                {t[v.status]}
              </span>
            )}
          </span>
        </div>
      )}
      {v.isCurrent && (
        <div className="mt-3.5">
          <button
            type="button"
            onClick={onGo}
            className="rounded-lg px-3.5 py-1.5 text-[13px] font-bold text-[#0d1117] transition hover:brightness-110"
            style={{ background: v.color }}
          >
            {v.status === 'idle' ? t.start : t.cont}
          </button>
        </div>
      )}
    </div>
  );
};

/** The same island, alone and small, for the stacked list. */
const MiniIsland: React.FC<{ v: StageView; rtl: boolean }> = ({ v, rtl }) => {
  const P = makeProj(false, 0, 0);
  const local: StageView = { ...v, wx: 0, wy: 0 };
  const hw = v.S * C30 + 8;
  const top = -158;
  const h = v.S / 2 + v.T + 8 - top;
  const width = 76;
  return (
    <svg width={width} height={(width * h) / (hw * 2)} viewBox={`${-hw} ${top} ${hw * 2} ${h}`} className="flex-shrink-0" style={{ direction: 'ltr' }} aria-hidden>
      {islandArt(local, P, { halo: false, rtl })}
    </svg>
  );
};

const FundamentalsRoadmap: React.FC = () => {
  const navigate = useNavigate();
  const { lang } = useLang();
  const ar = lang === 'ar';

  const tracks = getTrackProgress();
  /* The page can open before the lessons arrive: count again once they do. */
  const [, recount] = useState(0);
  useEffect(() => {
    const again = () => recount((n) => n + 1);
    window.addEventListener(HYDRATED_EVENT, again);
    return () => window.removeEventListener(HYDRATED_EVENT, again);
  }, []);
  /* The status comes from the lesson counts, never from the rounded percentage:
     200 lessons of 201 rounds to 100, and one of 300 rounds to 0. */
  const measured = STAGES.map((s) => {
    const t = tracks.find((x) => x.key === s.trackKey);
    const total = t?.total ?? 0;
    const done = t?.done ?? 0;
    const status: Status = !s.trackKey ? 'untracked' : total === 0 ? 'empty' : done >= total ? 'done' : done > 0 ? 'progress' : 'idle';
    const pct = status === 'done' ? 100 : status === 'progress' ? Math.min(99, Math.max(1, Math.round((done / total) * 100))) : 0;
    return { ...s, status, pct };
  });
  const currentKey = measured.find((s) => s.status === 'idle' || s.status === 'progress')?.key ?? null;
  const views: StageView[] = measured.map((s) => {
    const isCurrent = s.key === currentKey;
    const lit = s.status === 'done' || s.status === 'progress' || isCurrent || !!s.isGoal;
    return { ...s, isCurrent, lit, track: s.status !== 'untracked', art: OBJECTS[s.key] };
  });

  /* The scene is laid out in pixels from the container's own width, so the
     sidebar being open or collapsed is accounted for without breakpoints. */
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, vh: typeof window === 'undefined' ? 900 : window.innerHeight });
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, vh: window.innerHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    window.addEventListener('resize', read);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', read);
    };
  }, []);

  const mirror = !ar;
  const sb = sceneBox(mirror);
  const fitW = (size.w - 2 * (LABEL_W + LABEL_GAP)) / sb.w;
  const fitH = (size.vh - CHROME_H) / sb.h;
  const showScene = size.w > 0 && fitW >= MIN_SCALE;
  const s = Math.max(MIN_SCALE, Math.min(1, fitW, fitH));
  const P = makeProj(mirror, sb.ox, sb.oy);
  const IW = sb.w * s;
  const IH = sb.h * s;
  const svgLeft = (size.w - IW) / 2;
  const centres = views.map((v) => P(v.wx, v.wy)[0]);
  const colMid = (Math.min(...centres) + Math.max(...centres)) / 2;

  const strapline = ar
    ? 'ثلاث مراحل، ثم الهدف: الأمن السيبراني 101.'
    : 'Three stages, then the goal: Cyber Security 101.';

  return (
    <div ref={wrapRef}>
      <IsoDefs />
      <p className="max-w-md text-sm leading-snug text-[#9aa5bf]">{strapline}</p>

      {showScene ? (
        <div className="relative mt-6" style={{ height: IH }}>
          <div className="absolute top-0" style={{ left: svgLeft, width: IW, height: IH }}>
            <svg viewBox={`0 0 ${sb.w} ${sb.h}`} width={IW} height={IH} className="block overflow-visible" style={{ direction: 'ltr' }} aria-hidden>
              {views.map((v) => <g key={`s-${v.key}`}>{shadowArt(v, P)}</g>)}
              {views.map((v, i) => (
                <React.Fragment key={v.key}>
                  <motion.g
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.06, duration: 0.4, ease: 'easeOut' }}
                    whileHover={{ y: -4 }}
                    onClick={() => navigate(v.route)}
                    style={{ cursor: 'pointer' }}
                  >
                    {islandArt(v, P, { halo: true, rtl: ar })}
                  </motion.g>
                  {/* The first tile overlaps the island it leaves, so a click goes through it. */}
                  {i < views.length - 1 && <g pointerEvents="none">{bridgeArt(v, views[i + 1], P, v.pct / 100)}</g>}
                </React.Fragment>
              ))}
            </svg>
          </div>

          {views.map((v) => {
            const [cx, cy] = P(v.wx, v.wy, 0);
            const hw = v.S * C30;
            const side = cx > colMid ? 'right' : 'left';
            const style: React.CSSProperties =
              side === 'right'
                ? { left: svgLeft + (cx + hw) * s + LABEL_GAP, top: cy * s }
                : { right: size.w - (svgLeft + (cx - hw) * s) + LABEL_GAP, top: cy * s };
            return <StageLabel key={v.key} v={v} lang={lang} side={side} style={style} onGo={() => navigate(v.route)} />;
          })}
        </div>
      ) : (
        /* ── Narrow screens: the same journey, stacked ── */
        <div className="mt-4">
          {views.map((v, i) => (
            <div key={v.key}>
              {i > 0 && <div className="ms-[36px] h-6 border-s-2 border-dashed border-[#33415e]" />}
              <button
                type="button"
                onClick={() => navigate(v.route)}
                className={`flex w-full items-center gap-4 rounded-2xl border p-3 text-start transition-colors ${
                  v.isGoal ? 'border-[#9fef00]/35 bg-[#9fef00]/[0.05]' : 'border-[#263248] bg-[#121a2a] hover:border-[#354562]'
                }`}
              >
                <MiniIsland v={v} rtl={ar} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-extrabold leading-none" style={{ color: v.color, textShadow: `0 0 12px ${hexA(v.color, 0.4)}` }}>
                    <span dir="ltr" style={{ fontFamily: labelFamily(false), letterSpacing: '0.08em' }}>{v.n}</span>
                  </p>
                  <p className="mt-1.5 text-base font-bold text-[#f3f6ff]" style={displayStyle(ar)}>
                    {v.title[lang]}
                  </p>
                  {v.status === 'empty' ? (
                    <p className="mt-1.5 text-xs font-semibold text-[#8b97b1]">{ar ? 'قريباً' : 'Coming soon'}</p>
                  ) : v.status !== 'untracked' && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="relative h-1.5 max-w-[140px] flex-1 overflow-hidden rounded-full bg-[#1c2740]">
                        <div className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${v.pct}%`, backgroundColor: v.color }} />
                      </div>
                      <span className="text-[10px] font-semibold text-[#8592ad]" dir="ltr">
                        {v.pct}%
                      </span>
                    </div>
                  )}
                </div>
                <ChevronRight size={17} className="flex-shrink-0 text-[#7c8aa6] rtl:rotate-180" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default FundamentalsRoadmap;
