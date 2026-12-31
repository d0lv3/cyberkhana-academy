import { withLessonLanguage } from '../../components/ui/LessonLanguage';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { BookOpen, Code, ChevronDown, Youtube, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { getLanguage, getModule, getConcept } from '../../data/programming';
import { courseSteps, stepPath, type CourseStep } from '../../data/programming/courseMap';
import CourseViewerSidebar, { type SidebarModule } from '../../components/CourseViewerSidebar';
import { CodingEnvironment } from '../../components/code-editor';
import { runnerFor } from '../../components/code-editor/runners';
import Button from '../../components/ui/EnhancedButton';
import LessonMarkdown from '../../components/ui/LessonMarkdown';
import LessonVideo from '../../components/ui/LessonVideo';
import ResizeHandle from '../../components/ui/ResizeHandle';
import { youtubeEmbedUrl } from '../../services/youtube';
import { useLang } from '../../contexts/LangContext';
import { mdFor } from '../../services/creatorTypes';
import { useScrollToTop } from '../../hooks/useScrollToTop';
import { useStoredState, storedBoolean, storedNumber } from '../../hooks/useStoredState';
import { useTocCollapsed } from '../../hooks/useTocCollapsed';
import { useProgrammingDone } from '../../hooks/useCourseProgress';
import { completeProgrammingConcept, getProgrammingDone, recordActivity } from '../../services/progressService';
import { usePendingCompletion, usePendingStops, type FailReason } from '../../services/completionService';
import LessonHeader from '../../components/lesson/LessonHeader';
import LessonBar from '../../components/lesson/LessonBar';
import LessonEnding from '../../components/lesson/LessonEnding';
import LessonPlace from '../../components/lesson/LessonPlace';
import { afterCourse, islandTrail } from '../../services/courseNav';
import { requestFeedback } from '../../components/feedback/FeedbackHost';

type Tab = 'content' | 'code';

/* ── The split between the lesson and the workspace ──
 *
 * Held as a percentage of the body rather than pixels, so a split chosen on a
 * wide monitor does not squeeze the prose to nothing on a laptop. Remembered,
 * because how you like to read while you code is not a preference worth
 * restating on every concept. */
const CODE_PCT_KEY = 'ck.progLesson.codePct';
const CODE_OPEN_KEY = 'ck.progLesson.codeOpen';
const CODE_PCT_DEFAULT = 50;
const CODE_PCT_MIN = 25;
const CODE_PCT_MAX = 75;

const clampPct = (v: number) => Math.min(CODE_PCT_MAX, Math.max(CODE_PCT_MIN, v));

const ProgrammingLessonPage: React.FC = () => {
  const { langSlug, moduleSlug, conceptSlug } = useParams<{
    langSlug: string;
    moduleSlug: string;
    conceptSlug: string;
  }>();
  const navigate = useNavigate();
  const { lang, t } = useLang();
  const ar = lang === 'ar';

  const language = getLanguage(langSlug || '');
  const mod = getModule(langSlug || '', moduleSlug || '');
  const concept = getConcept(langSlug || '', moduleSlug || '', conceptSlug || '');

  // Each concept is a fresh document: both panes start at the top.
  const proseRef = useScrollToTop<HTMLDivElement>(conceptSlug);
  const workspaceRef = useScrollToTop<HTMLDivElement>(conceptSlug);

  const [mobileTab, setMobileTab] = useState<Tab>('content');
  const bodyRef = useRef<HTMLDivElement>(null);

  const [codePct, setCodePct] = useStoredState(CODE_PCT_KEY, CODE_PCT_DEFAULT, storedNumber(clampPct));
  const [codeOpen, setCodeOpen] = useStoredState(CODE_OPEN_KEY, true, storedBoolean);

  /* Pixels dragged become a share of the body, so the same drag means the same
     thing whatever the window is doing. */
  const resizeSplit = useCallback(
    (deltaX: number) => {
      const width = bodyRef.current?.clientWidth ?? 0;
      if (width <= 0) return;
      setCodePct((p) => clampPct(p + (deltaX / width) * 100));
    },
    [setCodePct]
  );
  const [videoOpen, setVideoOpen] = useState(true);
  const completed = useProgrammingDone(langSlug || '');
  /* Finished here, and waiting on the server's pace clock to be recorded. */
  const pendingIds = usePendingStops('programming', langSlug || '');
  const pendingAt = usePendingCompletion(
    concept ? { kind: 'programming', language: langSlug || '', stopId: concept.id } : null
  );
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{ id: string; reason: FailReason } | null>(null);

  const [tocMobileOpen, setTocMobileOpen] = useState(false);
  const [tocCollapsed, toggleToc] = useTocCollapsed();

  /* ── The course, as the contents list it ──
     Every module of the language, not just this one: the whole point of the
     column is being able to see where this step sits in the run. Challenges
     carry their own mark so a run of lessons and the test at the end of it do
     not read as the same kind of work. */
  const sidebarModules: SidebarModule[] = useMemo(
    () =>
      language?.modules.map((m) => ({
        id: m.id,
        title: m.title[lang] || m.title.en,
        lectures: m.concepts.map((c) => ({
          id: c.id,
          title: c.title[lang] || c.title.en,
          hasQuiz: false,
          kind: c.type === 'challenge' ? ('challenge' as const) : ('lesson' as const),
        })),
      })) ?? [],
    [language, lang]
  );

  /* Both ways along the bar walk the whole course, the same path the course
     map draws: the step after a module's last one is the first of the next. */
  const steps = language ? courseSteps(language) : [];
  const stepIdx = steps.findIndex((s) => s.module.slug === moduleSlug && s.concept.slug === conceptSlug);
  const nextStep: CourseStep | null =
    stepIdx >= 0 && stepIdx < steps.length - 1 ? steps[stepIdx + 1] : null;
  const here: CourseStep | null = stepIdx >= 0 ? steps[stepIdx] : null;

  /* Past the last step. It belongs to that step, so opening any other one
     closes it. */
  const [endingAt, setEndingAt] = useState<string | null>(null);
  const ending = !!concept && endingAt === concept.id;

  /* Moving through the course replaces the step in the history rather than
     stacking on it, so the back button means "leave the course" wherever you
     stopped, instead of walking back up every lesson you read. The way out is
     the arrow in the header, which names where it goes. */
  const goTo = (step: Pick<CourseStep, 'module' | 'concept'>) => {
    setEndingAt(null);
    navigate(stepPath(langSlug || '', step), { replace: true });
  };
  const goNext = () => {
    if (nextStep) goTo(nextStep);
    else if (concept) setEndingAt(concept.id);
  };
  const goPrevious = () => {
    if (ending) setEndingAt(null);
    else if (stepIdx > 0) goTo(steps[stepIdx - 1]);
  };

  /* The server records the step, comparing a challenge's test outputs first,
     and the tick comes back through the progress event with its answer, which
     is also what marks it on the contents. Resolves with the finished set, to
     ask whether that was the module's last step, or null when the server
     turned it down, with the reason left on the page. A step waiting on the
     pace clock counts as finished here: it is sent again by itself. */
  const markDone = async (id: string, outputs?: string[]): Promise<Set<string> | null> => {
    setSaving(true);
    setFailure(null);
    const outcome = await completeProgrammingConcept(langSlug || '', id, outputs ? { outputs } : undefined);
    setSaving(false);
    if (outcome.status === 'failed') {
      setFailure({ id, reason: outcome.reason });
      return null;
    }
    return new Set([...getProgrammingDone(langSlug || ''), id]);
  };

  /* A module is finished the moment its last concept is ticked off, and it is
     the module, not the single concept, that a learner has an opinion about.
     Both ways in are covered: reading the final lesson, or a challenge's tests
     going green. */
  const askAboutModule = (done: Set<string>) => {
    if (!mod || !language || mod.concepts.length === 0) return;
    if (!mod.concepts.every((c) => done.has(c.id))) return;
    requestFeedback({
      track: 'programming',
      contextId: mod.id,
      contextTitle: mod.title.en || mod.title.ar,
      contextSub: language.name,
    });
  };

  const handleChallengePass = async (outputs: string[]) => {
    if (!concept || completed.has(concept.id)) return;
    const done = await markDone(concept.id, outputs);
    if (done) askAboutModule(done);
  };

  const handleCompleteLesson = async () => {
    if (!concept || saving) return;
    const done = completed.has(concept.id) || pendingAt ? completed : await markDone(concept.id);
    if (!done) return;
    askAboutModule(done);
    goNext();
  };

  /* To the editor, wherever it is: another tab on a phone, or a pane that
     may have been put away. */
  const openEditor = () => {
    setMobileTab('code');
    setCodeOpen(true);
    requestAnimationFrame(() => workspaceRef.current?.querySelector<HTMLElement>('.cm-content')?.focus());
  };

  // Remember this as the learner's most recent activity (dashboard "Jump back in").
  useEffect(() => {
    if (language && concept) {
      recordActivity({
        kind: 'programming',
        route: `/fundamentals/programming/${langSlug}/${moduleSlug}/${concept.slug}`,
        title: concept.title,
        context: language.name,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concept?.id]);

  if (!language || !mod || !concept) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d1117]">
        <div className="text-center">
          <h2 className="text-xl font-bold text-[#f3f6ff] mb-4">{t('lesson.notFound')}</h2>
          <Button
            variant="outline"
            onClick={() => navigate('/fundamentals/programming')}
          >
            {t('lesson.backToProgramming')}
          </Button>
        </div>
      </div>
    );
  }

  const isChallenge = concept.type === 'challenge';
  const isDone = completed.has(concept.id);
  const finished = (id: string) => completed.has(id) || pendingIds.includes(id);
  const left = steps.filter((s) => !finished(s.concept.id));
  const courseRoute = `/fundamentals/programming/${langSlug}`;

  return (
    <div className="lesson-shell fixed inset-0 z-40 flex flex-col bg-[#0d1117] text-[#d2d7e3]">

      <LessonHeader
        trail={[
          ...islandTrail('programming', lang),
          { label: language.name, to: courseRoute },
          { label: concept.title[lang] || concept.title.en },
        ]}
        onOpenContents={() => setTocMobileOpen(true)}
        contentsHidden={tocCollapsed}
        onToggleContents={toggleToc}
        pinAt="lg"
      >
        {/* Put the workspace away and read. Desktop only: on a phone the two
            panes are already tabs, so there is nothing to minimise. */}
        {!ending && (
          <button
            onClick={() => setCodeOpen((open) => !open)}
            title={
              codeOpen
                ? ar ? 'إخفاء مساحة الكود' : 'Hide the workspace'
                : ar ? 'إظهار مساحة الكود' : 'Show the workspace'
            }
            aria-pressed={codeOpen}
            className="hidden items-center gap-1.5 rounded-md border border-[#263248] bg-[#0e1522] px-2.5 py-1 text-[10px] font-semibold text-[#9aa5bf] transition-colors hover:border-[#00a859]/40 hover:text-[#00a859] md:inline-flex"
          >
            {codeOpen ? (
              <PanelRightClose size={12} className="rtl-flip" />
            ) : (
              <PanelRightOpen size={12} className="rtl-flip" />
            )}
            {ar ? 'الكود' : 'Code'}
          </button>
        )}
      </LessonHeader>

      {/* ── MOBILE TAB SWITCHER ── */}
      <div className={`md:hidden border-b border-[#263248] bg-[#121a2a] ${ending ? 'hidden' : 'flex'}`}>
        <button
          aria-pressed={mobileTab === 'content'}
            onClick={() => setMobileTab('content')}
          className={`min-h-12 flex-1 flex items-center justify-center gap-2 py-3 text-xs font-semibold uppercase tracking-wider transition-colors ${
            mobileTab === 'content'
              ? 'text-[#00a859] border-b-2 border-[#00a859]'
              : 'text-[#8592ad]'
          }`}
        >
          <BookOpen size={14} /> {lang === 'ar' ? 'المحتوى' : 'Content'}
        </button>
        <button
          aria-pressed={mobileTab === 'code'}
            onClick={() => setMobileTab('code')}
          className={`min-h-12 flex-1 flex items-center justify-center gap-2 py-3 text-xs font-semibold uppercase tracking-wider transition-colors ${
            mobileTab === 'code'
              ? 'text-[#00a859] border-b-2 border-[#00a859]'
              : 'text-[#8592ad]'
          }`}
        >
          <Code size={14} /> {lang === 'ar' ? 'المحرر' : 'Editor'}
        </button>
      </div>

      {/* ── BODY ── */}
      <div className="min-h-0 flex-1 flex overflow-hidden">

        {/* ── The course, and where you are in it ──
             Pinned from a large screen only: the lesson and the workspace are
             already two columns, and a third at 768px leaves neither of them
             room. Below that it is the drawer behind the menu button. ── */}
        <CourseViewerSidebar
          modules={sidebarModules}
          activeLectureId={concept.id}
          completedLectures={[...completed]}
          pendingLectures={pendingIds}
          onSelectLecture={(id) => {
            const step = steps.find((s) => s.concept.id === id);
            if (step) goTo(step);
            setTocMobileOpen(false);
          }}
          mobileOpen={tocMobileOpen}
          onMobileClose={() => setTocMobileOpen(false)}
          collapsed={tocCollapsed}
          groupNoun={{ en: 'Module', ar: 'الوحدة' }}
          pinAt="lg"
        />

        {ending ? (
          <LessonEnding
            course={{ title: language.name, route: courseRoute }}
            left={left.map((s) => ({ id: s.concept.id, title: s.concept.title[lang] || s.concept.title.en }))}
            next={afterCourse('programming')}
            onOpen={(id) => {
              const step = steps.find((s) => s.concept.id === id);
              if (step) goTo(step);
            }}
          />
        ) : (
        /* ── Reading and writing ──
             The split is measured here rather than across the whole body, so
             the share a reader chose stays a share of what they work in,
             whether or not the contents are beside it. ── */
        <div ref={bodyRef} className="min-w-0 min-h-0 flex-1 flex overflow-hidden">

          {/* ── LEFT: Markdown. Takes whatever the workspace is not using, which
               is the whole screen once the workspace is put away. ── */}
          <div
            /* `flex` lives in the conditional, not the base: paired with `hidden`
               it would be two display rules on one element, and which one won
               would come down to the order Tailwind happened to emit them in. */
            className={`
              min-w-0 flex-1 flex-col overflow-hidden
              ${mobileTab === 'content' ? 'flex w-full' : 'hidden md:flex'}
            `}
          >
            <div ref={proseRef} className="flex-1 overflow-y-auto custom-scrollbar">
              {mod.videoId && (
                <div className={`mx-auto px-6 pt-6 md:px-8 ${codeOpen ? 'max-w-2xl' : 'max-w-4xl'}`}>
                  <div className="rounded-xl border border-[#263248] bg-[#0e1522] overflow-hidden">
                    <button
                      onClick={() => setVideoOpen((o) => !o)}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-[#9aa5bf] transition-colors hover:text-[#f3f6ff]"
                    >
                      <span className="flex items-center gap-2">
                        <Youtube size={15} className="text-[#ff4d4d]" />
                        {lang === 'ar' ? 'فيديو الوحدة' : 'Module video'}
                      </span>
                      <ChevronDown size={15} className={`transition-transform ${videoOpen ? '' : '-rotate-90'}`} />
                    </button>
                    {videoOpen && (
                      <div className="aspect-video border-t border-[#263248]">
                        <iframe
                          className="h-full w-full"
                          src={youtubeEmbedUrl(mod.videoId)}
                          title={`${mod.title[lang] || mod.title.en} video`}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
              <article
                className={`mx-auto px-4 py-6 sm:px-6 md:px-8 md:py-10 ${codeOpen ? 'max-w-2xl' : 'max-w-4xl'}`}
              >
                {here && (
                  <LessonPlace
                    className="mb-6"
                    label={ar ? `الوحدة ${here.moduleNumber}` : `Module ${here.moduleNumber}`}
                    title={mod.title[lang] || mod.title.en}
                  />
                )}
                {concept.videoId && (
                  <LessonVideo
                    videoId={concept.videoId}
                    title={concept.title[lang] || concept.title.en}
                    className="mb-6"
                  />
                )}
                <LessonMarkdown content={mdFor(concept.markdownContent, lang)} />
              </article>
            </div>

          </div>

          {/* Desktop: drag the boundary between reading and writing. Hidden while
              the workspace is put away, since there is nothing on the far side of
              it to grow. */}
          {codeOpen && (
            <div className="hidden md:flex">
              <ResizeHandle
                orientation="vertical"
                label={lang === 'ar' ? 'مساحة الكود' : 'Coding workspace'}
                onResize={resizeSplit}
                onReset={() => setCodePct(CODE_PCT_DEFAULT)}
              />
            </div>
          )}

          {/* ── RIGHT: Coding Environment ── */}
          <div
            /* The width only applies to the desktop split; on a phone the pane is
               whichever tab is showing, and takes the screen. */
            style={{ '--workspace-width': `${codePct}%` } as React.CSSProperties}
            className={`
              flex-col overflow-hidden border-[#263248] md:border-s
              ${codeOpen ? 'md:basis-[var(--workspace-width)] md:flex md:flex-shrink-0 md:min-w-0' : 'md:hidden'}
              ${mobileTab === 'code' ? 'flex w-full' : 'hidden'}
            `}
          >
            <div ref={workspaceRef} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 md:p-4">
              <CodingEnvironment
                key={`${langSlug}:${mod.id}:${concept.id}`}
                draftId={`${langSlug}:${mod.id}:${concept.id}`}
                starterCode={lang === 'ar' ? concept.starterCodeAr || concept.starterCode : concept.starterCode}
                sampleInput={concept.sampleInput}
                language={runnerFor(langSlug)}
                testCases={concept.testCases?.map((test) => ({
                  ...test,
                  description: lang === 'ar' ? test.descriptionAr || test.description : test.description,
                }))}
                hints={lang === 'ar' ? concept.hintsAr || concept.hints : concept.hints}
                solution={concept.solution}
                onPass={(outputs) => void handleChallengePass(outputs)}
              />
            </div>
          </div>
        </div>
        )}
      </div>

      <LessonBar
        index={stepIdx}
        total={steps.length}
        done={isDone}
        pendingAt={pendingAt}
        failure={failure?.id === concept.id ? failure.reason : null}
        saving={saving}
        gate={isChallenge ? { kind: 'challenge', go: openEditor } : null}
        ending={ending}
        doneCount={steps.length - left.length}
        onPrevious={goPrevious}
        onNext={goNext}
        onComplete={() => void handleCompleteLesson()}
      />
    </div>
  );
};

/* Read in a language of its own, which the switch in the header changes for
   this lesson alone (components/ui/LessonLanguage.tsx). */
export default withLessonLanguage(ProgrammingLessonPage);
