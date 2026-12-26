import React from 'react';
import { useNavigate } from 'react-router-dom';
import { startTour } from '../../services/tourService';
import { useLang } from '../../contexts/LangContext';
import type { Journey, JourneyTarget } from '../../services/journeyService';
import type { TrackProgress } from '../../services/progressService';
import { networkingArt, osArt, programmingArt } from '../iso/objects';
import { displayStyle } from '../ui/displayFont';
import { lessonCount, lessonsDone } from './counts';
import { JourneyScene, PillarScene } from './IslandScene';
import { Bar, primaryButton, secondaryButton } from './Panel';
import { subjectMeta } from './targetMeta';

/* ─── The top of the dashboard ───
 *
 * The words on one side, the place they describe on the other. What it says
 * depends on a single question: has this learner finished anything yet.
 *
 * Somebody who has never started wants to be told where to start, and
 * somebody who has wants the lesson they left open. Both are one button. The
 * next stop stands behind the current one, so what comes after is seen
 * without being a second thing to read.
 */

/** Words and scene, shared by both states so the page does not change identity
 *  when the learner starts. */
const Hero: React.FC<{ children: React.ReactNode; scene: React.ReactNode }> = ({ children, scene }) => (
  <section
    data-tour-id="dashboard-primary"
    className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-10"
  >
    <div className="min-w-0">{children}</div>
    <div className="min-w-0">{scene}</div>
  </section>
);

const heading = 'text-3xl font-black leading-tight text-[#f3f6ff] sm:text-4xl';

/** In the order the Fundamentals page takes them. */
const PILLARS = [
  {
    key: 'programming' as const,
    art: programmingArt,
    color: '#9fef00',
    route: '/fundamentals/programming',
    title: { en: 'Programming', ar: 'البرمجة' },
  },
  {
    key: 'os' as const,
    art: osArt,
    color: '#f3a43a',
    route: '/fundamentals/operating-systems',
    title: { en: 'Operating systems', ar: 'أنظمة التشغيل' },
  },
  {
    key: 'networking' as const,
    art: networkingArt,
    color: '#60a5fa',
    route: '/fundamentals/networking',
    title: { en: 'Networking', ar: 'الشبكات' },
  },
];

/* ── Nothing finished yet ── */

/** The course an admin chose as the place to start (the Spotlight's
 *  start-here pick). Absent means Fundamentals, the default. */
export interface StartHerePick {
  route: string;
  title: { en: string; ar: string };
  description: { en: string; ar: string };
}

export const StartHereCard: React.FC<{ tracks: TrackProgress[]; firstName: string; pick?: StartHerePick | null }> = ({
  tracks,
  firstName,
  pick,
}) => {
  const { lang } = useLang();
  const navigate = useNavigate();
  const ar = lang === 'ar';
  const totalOf = (key: TrackProgress['key']) => tracks.find((t) => t.key === key)?.total ?? 0;

  /* The three pillars, with what is actually published in each. */
  const stops = PILLARS.map((p) => {
    const total = totalOf(p.key);
    return {
      key: p.key,
      art: p.art,
      color: p.color,
      name: total > 0 ? `${p.title[lang]}, ${lessonCount(lang, total)}` : p.title[lang],
      onOpen: () => navigate(p.route),
      label: (
        <>
          <span className="block text-xs font-bold leading-tight text-[#f3f6ff] sm:text-sm">{p.title[lang]}</span>
          {total > 0 && <span className="mt-0.5 block text-xs text-[#8592ad]">{lessonCount(lang, total)}</span>}
        </>
      ),
    };
  });

  return (
    <Hero scene={<PillarScene mirror={ar} stops={stops} />}>
      <h1 className={heading} style={displayStyle(ar)}>
        {pick ? (
          <>
            {ar ? `أهلا ${firstName}، ابدأ بـ ` : `Welcome, ${firstName}. Begin with `}
            <bdi>{(ar ? pick.title.ar : pick.title.en) || pick.title.en || pick.title.ar}</bdi>
            {ar ? '' : '.'}
          </>
        ) : ar ? (
          `أهلا ${firstName}، ابدأ بالأساسيات`
        ) : (
          `Welcome, ${firstName}. Begin with Fundamentals.`
        )}
      </h1>
      <p className="mt-3 max-w-lg text-base leading-relaxed text-[#8592ad]">
        {pick ? (
          <span dir="auto">
            {(ar ? pick.description.ar : pick.description.en) ||
              pick.description.en ||
              pick.description.ar ||
              (ar
                ? 'هذا ما تقترحه الأكاديمية للبداية.'
                : 'This is where the Academy suggests you begin.')}
          </span>
        ) : ar ? (
          'كل ما في الأكاديمية يقوم على هذه المواضيع الثلاثة.'
        ) : (
          'Everything else in the Academy builds on these three.'
        )}
      </p>

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <button onClick={() => navigate(pick ? pick.route : '/fundamentals')} className={primaryButton}>
          {pick ? (ar ? 'ابدأ الآن' : 'Start now') : ar ? 'ابدأ الأساسيات' : 'Start Fundamentals'}
        </button>
        <button onClick={startTour} className={secondaryButton}>
          {ar ? 'جولة في الأكاديمية' : 'Tour the Academy'}
        </button>
      </div>
    </Hero>
  );
};

/* ── Something already underway ── */

export const ContinueCard: React.FC<{
  target: JourneyTarget;
  /** The next piece of the plan: the step a path is waiting on, a module left
   *  half finished, or the next stop in Fundamentals. Null when it would only
   *  repeat the lesson above. */
  next: JourneyTarget | null;
  path: Journey['path'];
}> = ({ target, next, path }) => {
  const { lang } = useLang();
  const navigate = useNavigate();
  const ar = lang === 'ar';
  const meta = subjectMeta(target.subject);
  const progress = target.progress && target.progress.total > 0 ? target.progress : null;
  const nameOf = (x: JourneyTarget) => x.title[lang] || x.title.en || x.title.ar;
  const nextMeta = next ? subjectMeta(next.subject) : null;

  return (
    <Hero
      scene={
        <JourneyScene
          mirror={ar}
          current={meta}
          next={nextMeta}
          onOpenCurrent={() => navigate(target.route)}
          onOpenNext={next ? () => navigate(next.route) : undefined}
          nextName={next ? `${ar ? 'الخطوة المقترحة' : 'Recommended next'}: ${nameOf(next)}` : undefined}
          nextLabel={
            next && nextMeta ? (
              <>
                <span className="block text-xs text-[#8592ad]">
                  {ar ? 'الخطوة المقترحة' : 'Recommended next'}
                </span>
                <span className="mt-1 line-clamp-2 text-sm font-bold leading-snug text-[#f3f6ff] sm:text-base">
                  <bdi>{nameOf(next)}</bdi>
                </span>
                <span className="mt-1 line-clamp-2 text-xs text-[#8592ad]">
                  <bdi>{next.context?.[lang] || nextMeta.label[lang]}</bdi>
                  {next.progress && next.progress.total > 0 && (
                    <>
                      {' · '}
                      <span dir="ltr">
                        {next.progress.done}/{next.progress.total}
                      </span>
                    </>
                  )}
                </span>
              </>
            ) : null
          }
        />
      }
    >
      <p className="truncate text-sm text-[#8592ad]">
        <bdi>{target.context?.[lang] || meta.label[lang]}</bdi>
      </p>

      <h1 className={`mt-2 ${heading}`} style={displayStyle(ar)}>
        <bdi>{nameOf(target)}</bdi>
      </h1>

      {progress && (
        <div className="mt-5 max-w-sm text-sm text-[#8592ad]">
          <p>{lessonsDone(lang, progress.done, progress.total)}</p>
          <Bar pct={progress.pct} className="mt-2" />
        </div>
      )}

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <button onClick={() => navigate(target.route)} className={primaryButton}>
          {ar ? 'تابع' : 'Continue'}
        </button>

        {/* The path this sits inside, unless the next stop already names it. */}
        {path && next?.kind !== 'path' && (
          <button onClick={() => navigate(`/paths/${path.path.slug}`)} className={secondaryButton}>
            <span className="truncate">{path.path.title[lang] || path.path.title.en}</span>
            <span className="flex-shrink-0 font-medium text-[#8592ad]" dir="ltr">
              {path.progress.pct}%
            </span>
          </button>
        )}
      </div>
    </Hero>
  );
};
