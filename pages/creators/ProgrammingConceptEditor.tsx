import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, Loader2, MonitorPlay, Play, Trophy, Wand2, X } from 'lucide-react';
import CodeEditor from '../../components/code-editor/CodeEditor';
import { isCancellable, runCode, runnerFor, type LoadProgress, type RunnerLanguage } from '../../components/code-editor/runners';
import MarkdownPreview from '../../components/creators/MarkdownPreview';
import LocalizedMarkdownField from '../../components/creators/module-editor/LocalizedMarkdownField';
import VideoFields, { type LessonVideoValue } from '../../components/creators/module-editor/VideoFields';
import { labelCls, LocalizedInput } from '../../components/creators/module-editor/fields';
import { HintList, TestList, type TestOutcome } from '../../components/creators/studio/ChallengeTests';
import EditorFrame from '../../components/creators/studio/EditorFrame';
import { EditorSession, MissingItem } from '../../components/creators/studio/EditorSession';
import LearnerTry from '../../components/creators/studio/LearnerTry';
import OwnerNote from '../../components/creators/studio/OwnerNote';
import { conceptChecks } from '../../components/creators/studio/checks';
import { FieldRow, LinkField, NumberField, Section, SelectField } from '../../components/creators/studio/form';
import { slugFrom } from '../../components/creators/studio/format';
import { fingerprint, lastRun, rememberRun } from '../../components/creators/studio/solutionRuns';
import { studioType } from '../../components/creators/studio/studioTypes';
import { btnQuiet, btnSecond } from '../../components/creators/studio/ui';
import { useStudioEditor } from '../../components/creators/studio/useStudioEditor';
import { useWritingLanguage } from '../../components/creators/studio/useWritingLanguage';
import { programmingLanguages } from '../../data/programming';
import { confirmDialog } from '../../components/ui/ConfirmHost';
import LessonVideo from '../../components/ui/LessonVideo';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { builtinToEditableConcept } from '../../data/builtinCourse';
import { getAllProgrammingLanguagesForAdmin } from '../../data/programming';
import type { TestCase } from '../../data/programming/types';
import {
  deleteProgrammingConcept,
  getCreatorProgrammingPatches,
  saveProgrammingAsAdmin,
  saveProgrammingConcept,
} from '../../services/creatorDataService';
import { hasText, otherLang, pairOf, pickText, type Lang, type Pair } from '../../services/contentLang';
import {
  makeCreatorMeta,
  statusOf,
  toLocalizedMarkdown,
  type ContentStatus,
  type CreatorProgrammingConcept,
} from '../../services/creatorTypes';
import { stashGet, stashSet } from '../../services/studioStash';
import { toYouTubeId } from '../../services/youtube';
import { blankStarter, markdownTemplate, starterTemplate } from './conceptTemplates';
import { ADMIN_PROGRAMMING_STASH, type AdminProgrammingStash } from './programmingEditStash';

const type = studioType('programming');
const newId = () => `prog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const EMPTY: Pair = { en: '', ar: '' };
const patchOf = (languageSlug: string) => getCreatorProgrammingPatches().find((p) => p.languageSlug === languageSlug);

interface Fields {
  title: Pair;
  slug: string;
  order: number;
  /** The module it is in, by address. */
  moduleSlug: string;
  type: 'lesson' | 'challenge';
  body: Pair;
  video: LessonVideoValue;
  starterCode: string;
  solution: string;
  testCases: TestCase[];
  hints: string[];
}

/** The part of a failure worth showing in a small box. Python gives its reason
 *  last; a compiler gives it first, after any warnings. */
function failureText(language: RunnerLanguage, error: string): string {
  const lines = error.trim().split('\n');
  if (language === 'python') return lines[lines.length - 1];
  const start = Math.max(0, lines.findIndex((line) => /\berror\b|panicked at/i.test(line)));
  return lines.slice(start, start + 8).join('\n');
}

function progressText({ phase, fraction }: LoadProgress, lang: Lang): string {
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  if (phase === 'downloading') {
    const share = fraction === undefined ? '' : ` ${Math.round(fraction * 100)}%`;
    return t(`Downloading the compiler${share}`, `جارٍ تنزيل المترجم${share}`);
  }
  if (phase === 'starting') return t('Starting the compiler', 'جارٍ تشغيل المترجم');
  return phase === 'compiling' ? t('Compiling', 'جارٍ الترجمة') : t('Running', 'جارٍ التشغيل');
}

const Editor: React.FC = () => {
  const { langSlug = '', moduleSlug = '', conceptSlug: address } = useParams<{ langSlug: string; moduleSlug: string; conceptSlug: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  /* Someone else's concept, edited in place with its author kept. The server
     allows each write or refuses it. */
  const foreign = params.get('admin') === '1' || params.get('shared') === '1';
  // An admin opening a concept that ships with the Academy.
  const builtin = params.get('builtin') === '1' && user?.role === 'admin';
  const original = programmingLanguages.find((l) => l.slug === langSlug)?.modules.find((m) => m.slug === moduleSlug);
  const runner = runnerFor(langSlug);

  const courses = useMemo(() => getAllProgrammingLanguagesForAdmin(), []);
  const course = courses.find((l) => l.slug === langSlug);
  const mine = patchOf(langSlug);
  const [ownId, setOwnId] = useState(newId);

  /** Everything already filed in a module, whoever wrote it. */
  const conceptsIn = (slug: string) => {
    const own = patchOf(langSlug)?.newConcepts[slug] ?? [];
    const rest = (course?.modules.find((m) => m.slug === slug)?.concepts ?? []).filter((c) => !own.some((o) => o.id === c.id));
    return [...rest, ...own].filter((c) => c.id !== ownId);
  };
  const lastIn = (slug: string) => Math.max(0, ...conceptsIn(slug).map((c) => Number(c.order) || 0)) + 1;

  const [fields, setFields] = useState<Fields>(() => ({
    title: EMPTY,
    slug: '',
    order: lastIn(moduleSlug),
    moduleSlug,
    type: 'lesson',
    body: EMPTY,
    video: { videoId: '' },
    starterCode: blankStarter(runner),
    solution: '',
    testCases: [],
    hints: [],
  }));
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));

  const [tab, setTab] = useState('details');
  const [trying, setTrying] = useState(false);
  const [missing, setMissing] = useState(false);
  const [owner, setOwner] = useState<{ ownerId: string; ownerName: string } | null>(null);
  const saved = useRef<CreatorProgrammingConcept | null>(null);
  /** The module it is filed under on this device now. */
  const filedIn = useRef(moduleSlug);
  const { editing, language } = useWritingLanguage();

  const videoId = toYouTubeId(fields.video.videoId ?? '');
  const challenge = fields.type === 'challenge';

  /* A concept is found by its address, so no two in a module may share one. */
  const slugsInUse = new Set(conceptsIn(fields.moduleSlug).map((c) => c.slug));
  const freeSlug = (wanted: string): string => {
    let slug = wanted;
    for (let n = 2; slugsInUse.has(slug); n++) slug = `${wanted}-${n}`;
    return slug;
  };

  const wantedSlug = slugFrom(fields.slug);
  const taken = slugsInUse.has(wantedSlug);

  const persist = async (status: ContentStatus) => {
    const before = saved.current;
    const author = user?.displayName || 'CyberKhana';
    // What is left out below is left out of the saved item too.
    const { videoId: _v, videoMinutes: _m, testCases: _t, hints: _h, solution: _s, ...rest } = before ?? ({} as Partial<CreatorProgrammingConcept>);
    const concept: CreatorProgrammingConcept = {
      ...rest,
      ...(before
        ? { isCreatorContent: true as const, authorName: before.authorName || author, createdAt: before.createdAt || new Date().toISOString() }
        : makeCreatorMeta(status, author)),
      // Keeping the id is what makes a copy of a built-in concept replace it.
      id: ownId,
      slug: before && fields.slug === before.slug && !taken ? before.slug : freeSlug(slugFrom(fields.slug) || slugFrom(fields.title.en) || ownId),
      title: fields.title,
      order: fields.order,
      type: fields.type,
      markdownContent: fields.body,
      // Only with a video: its XP is timed from its length (shared/xp.ts).
      ...(videoId ? { videoId, ...(fields.video.videoMinutes ? { videoMinutes: fields.video.videoMinutes } : {}) } : {}),
      starterCode: fields.starterCode,
      ...(challenge
        ? { testCases: fields.testCases, hints: fields.hints.filter(hasText), solution: hasText(fields.solution) ? fields.solution : undefined }
        : {}),
      status,
      isPublished: status === 'published',
      updatedAt: new Date().toISOString(),
    };

    if (owner) {
      await saveProgrammingAsAdmin({ ownerId: owner.ownerId, languageSlug: langSlug, kind: 'concept', moduleSlug: fields.moduleSlug, item: concept });
      const stash: AdminProgrammingStash = { kind: 'concept', ...owner, languageSlug: langSlug, moduleSlug: fields.moduleSlug, item: concept };
      stashSet(ADMIN_PROGRAMMING_STASH, JSON.stringify(stash));
      saved.current = concept;
    } else {
      if (before && filedIn.current !== fields.moduleSlug) deleteProgrammingConcept(langSlug, filedIn.current, ownId);
      saveProgrammingConcept(langSlug, fields.moduleSlug, concept);
      saved.current = patchOf(langSlug)?.newConcepts[fields.moduleSlug]?.find((c) => c.id === ownId) ?? concept;
    }
    filedIn.current = fields.moduleSlug;
    const moved = address !== concept.slug || moduleSlug !== fields.moduleSlug;
    return {
      updatedAt: saved.current.updatedAt,
      path: moved ? `/creators/programming/${langSlug}/${fields.moduleSlug}/${concept.slug}${params.size ? `?${params}` : ''}` : undefined,
    };
  };

  const editor = useStudioEditor({
    snapshot: JSON.stringify(fields),
    restore: (text) => setFields((f) => ({ ...f, ...(JSON.parse(text) as Partial<Fields>) })),
    persist,
    existing: !!address,
    worthKeeping:
      hasText(fields.title.en) || hasText(fields.title.ar) || hasText(fields.body.en) || hasText(fields.body.ar) || hasText(fields.solution) || !!videoId,
    remote: !!owner,
    stored: owner ? null : { bucket: 'programming-patches', key: langSlug },
    heldKey: `${owner ? `${owner.ownerId}:` : ''}programming-concept:${ownId}`,
  });

  useEffect(() => {
    if (!address || saved.current) return;
    let concept = foreign ? undefined : patchOf(langSlug)?.newConcepts[moduleSlug]?.find((c) => c.slug === address);
    let base = concept?.updatedAt ?? '';
    if (!concept && builtin) {
      const shipped = original?.concepts.find((c) => c.slug === address);
      if (shipped) concept = builtinToEditableConcept(shipped);
      base = 'builtin';
    }
    if (foreign) {
      try {
        const stash = JSON.parse(stashGet(ADMIN_PROGRAMMING_STASH) ?? 'null') as AdminProgrammingStash | null;
        if (stash?.kind === 'concept' && stash.item.slug === address) {
          concept = stash.item;
          base = concept.updatedAt ?? '';
          setOwner({ ownerId: stash.ownerId, ownerName: stash.ownerName });
        }
      } catch {
        /* nothing usable was handed over: said below */
      }
    }
    if (!concept) {
      setMissing(true);
      return;
    }
    saved.current = concept;
    setOwnId(concept.id);
    setFields({
      title: pairOf(concept.title.en, concept.title.ar),
      slug: concept.slug,
      order: concept.order,
      moduleSlug,
      type: concept.type,
      body: toLocalizedMarkdown(concept.markdownContent),
      video: { videoId: concept.videoId || '', videoMinutes: concept.videoMinutes },
      starterCode: concept.starterCode ?? '',
      solution: concept.solution ?? '',
      // Tests brought in from elsewhere may have come without an id.
      testCases: (concept.testCases ?? []).map((test, i) => (test.id ? test : { ...test, id: `tc-${i + 1}` })),
      hints: concept.hints ?? [],
    });
    editor.loaded({ status: statusOf(concept), updatedAt: base });
  }, [address]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Running the solution on its own tests ──
   * Through the same runner as a learner's Submit. An outcome is about one
   * solution and one set of tests, and stops counting once either changes. */
  const { solution, testCases } = fields;
  const of = useMemo(() => fingerprint(langSlug, solution, testCases), [langSlug, solution, testCases]);
  const [ran, setRan] = useState<{ of: string; outcomes: Record<string, TestOutcome> } | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<{ of: string; text: string } | null>(null);
  const active = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setRunning(null);
  }, []);
  useEffect(() => stop, [of, stop]);

  const canRun = hasText(solution) && testCases.length > 0;
  const runSolution = async () => {
    if (!canRun || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setTrouble(null);
    setRunning(t('Running', 'جارٍ التشغيل'));
    try {
      const outcomes: Record<string, TestOutcome> = {};
      for (const test of testCases) {
        const result = await runCode(runner, solution, test.input, {
          signal: controller.signal,
          onProgress: (progress) => {
            if (active.current === controller) setRunning(progressText(progress, ui));
          },
        });
        if (controller.signal.aborted) return;
        const got = (result.output || '').trimEnd();
        outcomes[test.id] = {
          passed: !result.error && got === test.expectedOutput.trimEnd(),
          got: result.error ? failureText(runner, result.error) : got,
        };
      }
      const failed = Object.values(outcomes).filter((o) => !o.passed).length;
      rememberRun(ownId, { of, failed, total: testCases.length });
      setRan({ of, outcomes });
    } catch (err) {
      if (!controller.signal.aborted) {
        setTrouble({ of, text: err instanceof Error && err.message ? err.message : t('Something went wrong.', 'حدث خطأ ما.') });
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setRunning(null);
      }
    }
  };

  const outcomes = ran?.of === of ? ran.outcomes : {};
  const run = canRun ? lastRun(ownId, of) : null;
  const before = saved.current;
  const codeIsLive =
    editor.status === 'published' &&
    before?.type === 'challenge' &&
    fingerprint(langSlug, before.solution ?? '', before.testCases ?? []) === of;

  /* ── What learners would read, a beat behind the typing ── */
  const body = useDeferredValue(fields.body);
  const { lang } = editing;
  const borrowed = !hasText(body[lang]) && hasText(body[otherLang(lang)]);
  const shownIn = borrowed ? otherLang(lang) : lang;

  if (missing || !langSlug) return <MissingItem type={type} foreign={foreign} />;

  const { title } = fields;
  const live = editor.status === 'published';
  const ownModule = mine?.newModules.find((m) => m.slug === fields.moduleSlug);
  const holder = ownModule ?? course?.modules.find((m) => m.slug === fields.moduleSlug);
  const moduleName = (m: { title: Pair } | undefined) => (m && pickText(m.title, ui)) || t('Untitled module', 'وحدة بلا عنوان');
  const modules = [...(course?.modules ?? []), ...(mine?.newModules ?? []).filter((m) => !course?.modules.some((c) => c.id === m.id))];

  const insertText = async () => {
    if (
      hasText(fields.body[lang]) &&
      !(await confirmDialog({
        title: t('Replace what is written?', 'استبدال المكتوب؟'),
        message:
          lang === 'ar'
            ? t('The Arabic text is replaced with the template.', 'سيحل القالب محل النص العربي.')
            : t('The English text is replaced with the template.', 'سيحل القالب محل النص الإنجليزي.'),
        confirmLabel: t('Replace', 'استبدال'),
        cancelLabel: t('Keep it', 'إبقاؤه'),
      }))
    )
      return;
    setFields((f) => ({ ...f, body: { ...f.body, [lang]: markdownTemplate(runner, f.type) } }));
  };
  const insertStarter = async () => {
    if (
      hasText(fields.starterCode) &&
      fields.starterCode !== blankStarter(runner) &&
      !(await confirmDialog({
        title: t('Replace the starter code?', 'استبدال شيفرة البداية؟'),
        message: t('What is there now is replaced with the template.', 'سيحل القالب محل الشيفرة الموجودة الآن.'),
        confirmLabel: t('Replace', 'استبدال'),
        cancelLabel: t('Keep it', 'إبقاؤها'),
      }))
    )
      return;
    setFields((f) => ({ ...f, starterCode: starterTemplate(runner, f.type) }));
  };

  const failed = run?.failed ?? 0;
  const runLine = running
    ? running
    : trouble?.of === of
      ? `${t("It couldn't be run.", 'تعذّر تشغيله.')} ${trouble.text}`
      : !hasText(solution)
        ? t('Write a solution, then run it on the tests.', 'اكتب الحل، ثم شغّله على الاختبارات.')
        : !testCases.length
          ? t('Add a test, then run the solution on it.', 'أضف اختبارًا، ثم شغّل الحل عليه.')
          : !run
            ? t('Not run since it was last changed.', 'لم يُشغَّل منذ آخر تغيير.')
            : failed === 0
              ? t('The solution passes every test.', 'الحل يجتاز كل الاختبارات.')
              : t(`The solution fails ${failed} of ${run.total}.`, `الحل لا يجتاز ${failed} من ${run.total}.`);
  const runColor = running || !run || trouble?.of === of ? (trouble?.of === of && !running ? '#ff9a9a' : '#9aa5bf') : failed ? '#ff9a9a' : '#74dfac';

  const kinds = [
    {
      id: 'lesson' as const,
      icon: BookOpen,
      color: '#74dfac',
      name: t('Lesson', 'درس'),
      about: t('Something to read, with a place to try the code.', 'محتوى للقراءة مع مساحة لتجربة الشيفرة.'),
    },
    {
      id: 'challenge' as const,
      icon: Trophy,
      color: '#f3a43a',
      name: t('Challenge', 'تحدٍّ'),
      about: t('Marked automatically, on tests you write.', 'يُصحَّح تلقائيًا على اختبارات تكتبها.'),
    },
  ];

  return (
    <>
      <EditorFrame
        editor={editor}
        type={type}
        icon={challenge ? Trophy : BookOpen}
        place={{
          label: `${course?.name ?? langSlug}${t(', ', '، ')}${holder ? moduleName(holder) : fields.moduleSlug}`,
          to: ownModule && !owner ? `/creators/programming/edit-module/${langSlug}/${ownModule.id}` : undefined,
        }}
        title={pickText(title, ui)}
        untitled={t('New concept', 'مفهوم جديد')}
        tabs={[
          { id: 'details', label: t('Details', 'التفاصيل') },
          { id: 'lesson', label: challenge ? t('Challenge', 'التحدي') : t('Lesson', 'الدرس') },
          { id: 'code', label: challenge ? t('Code and tests', 'الشيفرة والاختبارات') : t('Code', 'الشيفرة') },
        ]}
        tab={tab}
        onTab={setTab}
        checks={conceptChecks(
          {
            titleEn: title.en,
            titleAr: title.ar,
            type: fields.type,
            body: fields.body,
            hasVideo: !!videoId,
            starterCode: fields.starterCode,
            solution,
            tests: testCases.length,
            run,
            codeIsLive,
            cannotRun: trouble?.of === of,
          },
          ui
        )}
        checkActions={canRun && !run ? { solution: { label: running ?? t('Run', 'تشغيل'), busy: !!running, run: () => void runSolution() } } : {}}
        language={language}
        preview={
          tab === 'code'
            ? undefined
            : {
                lang,
                borrowed,
                title: pickText(title, lang),
                body: (
                  <>
                    {videoId && <LessonVideo videoId={videoId} title={pickText(title, lang) || t('Lesson video', 'فيديو الدرس')} className="mb-6" />}
                    <MarkdownPreview content={body[shownIn]} />
                  </>
                ),
              }
        }
        menu={[{ id: 'try', label: t('Try it as a learner', 'جرّبه كمتعلم'), icon: MonitorPlay, run: () => setTrying(true) }]}
        learnerHref={before ? `#/fundamentals/programming/${langSlug}/${moduleSlug}/${before.slug}` : undefined}
        original={!!original?.concepts.some((c) => c.id === saved.current?.id)}
        notice={<OwnerNote owner={owner} builtin={builtin && !owner} what={{ en: challenge ? 'challenge' : 'lesson', ar: challenge ? 'تحديًا' : 'درسًا' }} />}
      >
        {tab === 'details' && (
          <Section>
            <LocalizedInput
              label={t('Title', 'العنوان')}
              value={title}
              onChange={(next) =>
                setFields((f) => ({ ...f, title: next, slug: !live && f.slug === slugFrom(f.title.en) ? slugFrom(next.en) : f.slug }))
              }
              editing={editing}
              required
              placeholder={{ en: 'Variables and data types', ar: 'المتغيرات وأنواع البيانات' }}
            />
            <fieldset>
              <legend className={`${labelCls} mb-1.5`}>{t('Type', 'النوع')}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {kinds.map((kind) => {
                  const on = fields.type === kind.id;
                  return (
                    <label
                      key={kind.id}
                      className={`flex cursor-pointer items-start gap-3.5 rounded-xl border p-3.5 transition-colors focus-within:ring-2 focus-within:ring-[#00a859] ${
                        on ? 'border-[#00a859] bg-[#10271f]' : 'border-[#263248] bg-[#0d1420] hover:border-[#354562]'
                      }`}
                    >
                      <input type="radio" name="concept-type" className="sr-only" checked={on} onChange={() => set('type', kind.id)} />
                      <kind.icon size={20} aria-hidden className="mt-0.5 flex-shrink-0" style={{ color: on ? kind.color : '#9aa5bf' }} />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-[#f3f6ff]">{kind.name}</span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-[#9aa5bf]">{kind.about}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {!challenge && (testCases.length > 0 || hasText(solution)) && (
                <p className="mt-2 text-[13px] leading-relaxed text-[#f3a43a]">
                  {t(
                    'A lesson has no tests, hints or solution. The ones you wrote stay here until you close this page.',
                    'لا اختبارات ولا تلميحات ولا حل في الدرس. يبقى ما كتبته هنا حتى تغلق هذه الصفحة.'
                  )}
                </p>
              )}
            </fieldset>
            <FieldRow>
              {!owner && !builtin && (
                <SelectField
                  label={t('Module', 'الوحدة')}
                  value={fields.moduleSlug}
                  onChange={(next) => setFields((f) => ({ ...f, moduleSlug: next, order: lastIn(next) }))}
                  disabled={live}
                  hint={live ? t('Unpublish it to move it to another module.', 'ألغِ نشره لنقله إلى وحدة أخرى.') : undefined}
                  options={(modules.some((m) => m.slug === fields.moduleSlug) ? modules : [{ slug: fields.moduleSlug, title: pairOf(fields.moduleSlug, fields.moduleSlug) }, ...modules]).map(
                    (m) => ({ value: m.slug, label: moduleName(m) })
                  )}
                />
              )}
              <NumberField
                label={t('Position in the module', 'الترتيب في الوحدة')}
                value={fields.order}
                onChange={(v) => set('order', v)}
                hint={t('Lower numbers come first.', 'الأرقام الأصغر تظهر أولًا.')}
              />
            </FieldRow>
            <LinkField
              value={fields.slug}
              onChange={(v) => set('slug', v)}
              prefix={`/${langSlug}/${fields.moduleSlug}/`}
              problem={
                taken
                  ? t(`Another concept has this link, so this one gets ${freeSlug(wantedSlug)}.`, 'مفهوم آخر يستخدم هذا الرابط، لذا سيُضاف رقم في نهايته.')
                  : undefined
              }
              hint={live ? t('Changing it breaks links that learners have saved.', 'تغييره يعطّل الروابط التي حفظها المتعلمون.') : undefined}
            />
          </Section>
        )}

        {tab === 'lesson' && (
          <>
            <Section
              title={challenge ? t('What to do', 'المطلوب') : t('Lesson', 'الدرس')}
              action={
                <button type="button" onClick={() => void insertText()} className={btnSecond}>
                  <Wand2 size={16} aria-hidden /> {t('Start from a template', 'ابدأ من قالب')}
                </button>
              }
            >
              <LocalizedMarkdownField
                label={challenge ? t('Challenge text', 'نص التحدي') : t('Lesson text', 'نص الدرس')}
                value={fields.body}
                onChange={(v) => set('body', v)}
                editing={editing}
                placeholder={
                  challenge
                    ? { en: '## Your task\n\nSay what the program has to do.', ar: '## المطلوب\n\nاشرح ما يجب أن يفعله البرنامج.' }
                    : { en: '## Section heading\n\nExplain the topic here.', ar: '## عنوان القسم\n\nاشرح الموضوع هنا.' }
                }
              />
            </Section>
            <Section title={t('Video', 'الفيديو')}>
              <VideoFields value={fields.video} onChange={(patch) => setFields((f) => ({ ...f, video: { ...f.video, ...patch } }))} />
            </Section>
          </>
        )}

        {tab === 'code' && (
          <>
            <Section
              title={t('Starter code', 'شيفرة البداية')}
              hint={t('What the learner finds in the editor.', 'ما يجده المتعلم في المحرر.')}
              action={
                <button type="button" onClick={() => void insertStarter()} className={btnSecond}>
                  <Wand2 size={16} aria-hidden /> {t('Start from a template', 'ابدأ من قالب')}
                </button>
              }
            >
              <div dir="ltr" className="overflow-hidden rounded-xl border border-[#263248] bg-[#080c14]" data-code="starter">
                <CodeEditor value={fields.starterCode} onChange={(v) => set('starterCode', v)} language={runner} minHeight="160px" />
              </div>
            </Section>
            {challenge ? (
              <>
                <Section
                  title={t('Solution', 'الحل')}
                  hint={t('Shown to a learner who gives up. It has to pass your own tests.', 'يظهر للمتعلم الذي يستسلم. يجب أن يجتاز اختباراتك.')}
                >
                  <div dir="ltr" className="overflow-hidden rounded-xl border border-[#263248] bg-[#080c14]" data-code="solution">
                    <CodeEditor value={solution} onChange={(v) => set('solution', v)} language={runner} minHeight="140px" />
                  </div>
                </Section>
                <Section
                  title={t('Tests', 'الاختبارات')}
                  hint={
                    <span role="status" style={{ color: runColor }}>
                      {runLine}
                    </span>
                  }
                  action={
                    <div className="flex flex-wrap items-center gap-1.5">
                      {running && isCancellable(runner) && (
                        <button type="button" onClick={stop} className={btnQuiet}>
                          <X size={16} aria-hidden /> {t('Stop', 'إيقاف')}
                        </button>
                      )}
                      <button type="button" onClick={() => void runSolution()} disabled={!canRun || !!running} className={btnSecond}>
                        {running ? <Loader2 size={16} aria-hidden className="animate-spin" /> : <Play size={16} aria-hidden />}
                        {t('Run the solution', 'شغّل الحل')}
                      </button>
                    </div>
                  }
                >
                  <TestList tests={testCases} onChange={(v) => set('testCases', v)} outcomes={outcomes} />
                </Section>
                <Section title={t('Hints', 'التلميحات')} hint={t('Given one at a time, in this order.', 'تُعطى واحدًا تلو الآخر بهذا الترتيب.')}>
                  <HintList hints={fields.hints} onChange={(v) => set('hints', v)} />
                </Section>
              </>
            ) : (
              <p className="text-[13px] leading-relaxed text-[#9aa5bf]">
                {t('To have the code marked, make this a challenge in Details.', 'لتصحيح الشيفرة تلقائيًا، اجعل هذا المفهوم تحديًا من التفاصيل.')}
              </p>
            )}
            <button type="button" onClick={() => setTrying(true)} className={btnSecond}>
              <MonitorPlay size={16} aria-hidden /> {t('Try it as a learner', 'جرّبه كمتعلم')}
            </button>
          </>
        )}
      </EditorFrame>
      {trying && (
        <LearnerTry
          title={pickText(title, lang) || t('New concept', 'مفهوم جديد')}
          dir={shownIn === 'ar' ? 'rtl' : 'ltr'}
          body={fields.body[shownIn]}
          videoId={videoId}
          language={runner}
          starterCode={fields.starterCode}
          challenge={challenge ? { testCases, hints: fields.hints.filter(hasText), solution } : undefined}
          onClose={() => setTrying(false)}
        />
      )}
    </>
  );
};

const ProgrammingConceptEditor: React.FC = () => (
  <EditorSession>
    <Editor />
  </EditorSession>
);

export default ProgrammingConceptEditor;
