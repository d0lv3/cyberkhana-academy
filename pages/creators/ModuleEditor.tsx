import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { MonitorPlay } from 'lucide-react';
import AuthorsField from '../../components/creators/AuthorsField';
import CoverImageUploader from '../../components/creators/CoverImageUploader';
import LabEditor from '../../components/creators/LabEditor';
import MarkdownPreview from '../../components/creators/MarkdownPreview';
import { cleanQuiz } from '../../components/creators/QuizEditor';
import TagInput from '../../components/creators/TagInput';
import LessonsTab, { newChapter, type LessonSelection } from '../../components/creators/module-editor/LessonsTab';
import ModuleLanguagesField from '../../components/creators/module-editor/ModuleLanguagesField';
import { LocalizedInput } from '../../components/creators/module-editor/fields';
import EditorFrame, { type EditorPreview } from '../../components/creators/studio/EditorFrame';
import { EditorSession, MissingItem } from '../../components/creators/studio/EditorSession';
import OwnerNote from '../../components/creators/studio/OwnerNote';
import TranslationGaps from '../../components/creators/studio/TranslationGaps';
import { lessonHasContent, moduleChecks } from '../../components/creators/studio/checks';
import { ColorField, DifficultyField, FieldRow, LinkField, NumberField, Section, SelectField, SwitchRow } from '../../components/creators/studio/form';
import { slugFrom } from '../../components/creators/studio/format';
import { studioType, type StudioTypeId } from '../../components/creators/studio/studioTypes';
import { cardCls } from '../../components/creators/studio/ui';
import { useStudioEditor } from '../../components/creators/studio/useStudioEditor';
import { useWritingLanguage } from '../../components/creators/studio/useWritingLanguage';
import { confirmDialog } from '../../components/ui/ConfirmHost';
import LessonVideo from '../../components/ui/LessonVideo';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { fundamentalModules, MODULE_DOMAIN_META, MODULE_DOMAINS, modulePath, type ModuleDomain } from '../../data/fundamentalsData';
import { authorsById } from '../../services/authors';
import { hasText, isFallback, moduleLanguages, otherLang, pairOf, pickText, type Lang, type Pair } from '../../services/contentLang';
import { setModulePreview } from '../../services/contentStore';
import { saveModuleAsAdmin, type AdminModuleBucket } from '../../services/creatorDataService';
import {
  makeCreatorMeta,
  mdFor,
  statusOf,
  toLocalizedMarkdown,
  type ContentStatus,
  type CreatorFundamentalModule,
  type CreatorModuleChapter,
  type LocalizedMarkdown,
  type StudioContentKind,
} from '../../services/creatorTypes';
import { cleanLabs, type ModuleLab } from '../../services/labTypes';
import {
  servedBody,
  servedLab,
  servedName,
  servedQuiz,
  servedText,
  translationReport,
  UNNAMED,
  type Gap,
} from '../../services/moduleLocalize';
import { hasPerm } from '../../services/permissions';
import { stashGet, stashSet } from '../../services/studioStash';
import { toYouTubeId } from '../../services/youtube';
import type { Difficulty } from '../../types';
import { MODULE_STUDIOS, type ModuleKind } from './moduleKinds';

const TYPE_ID: Record<ModuleKind, StudioTypeId> = { os: 'os', standalone: 'module' };
const CONTENT_KIND: Record<ModuleKind, StudioContentKind> = { os: 'os-module', standalone: 'module' };

/** Where the module list hands over a module that is not in my own lists. */
const FOREIGN_STASH = 'academy-admin-module-edit';
interface ForeignStash {
  id: string;
  ownerId: string;
  ownerName: string;
  bucket: AdminModuleBucket;
  module: CreatorFundamentalModule;
}
/** And one that ships with the Academy, already turned into an editable copy. */
const BUILTIN_STASH = 'academy-builtin-module-edit';
interface BuiltinStash {
  id: string;
  module: CreatorFundamentalModule;
}

const uid = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const EMPTY: Pair = { en: '', ar: '' };

/* The names the editor used to give a new chapter and a new lesson. They were
   English, they were saved, and on a module written in Arabic they were all an
   English reader saw. Nobody chose them, so they are read back as no name. */
const OLD_PLACEHOLDER_NAMES = new Set(['New Chapter', 'New Section']);
const withoutPlaceholder = (name: string | undefined): string => (name && OLD_PLACEHOLDER_NAMES.has(name.trim()) ? '' : name ?? '');

/** Rough mm:ss reading and watching time, for the viewer's sidebar. */
function estimateDuration(s: { markdownContent: LocalizedMarkdown; videoId?: string; videoMinutes?: number }): string {
  const body = mdFor(s.markdownContent, 'en') || mdFor(s.markdownContent, 'ar');
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  const video = s.videoId ? (s.videoMinutes && s.videoMinutes > 0 ? s.videoMinutes : 4) : 0;
  return `${Math.max(1, Math.round(words / 180 + video))}:00`;
}

interface Fields {
  title: Pair;
  description: Pair;
  coAuthorIds: string[];
  slug: string;
  /** What it is written in, the main language first. */
  languages: Lang[];
  difficulty: Difficulty;
  domain: ModuleDomain;
  estimatedHours: number;
  color: string;
  cover: string;
  tags: string[];
  showInModules: boolean;
  chapters: CreatorModuleChapter[];
  labs: ModuleLab[];
}

function chaptersOf(mod: CreatorFundamentalModule): CreatorModuleChapter[] {
  if (mod.chapters?.length) {
    return mod.chapters.map((ch) => ({
      ...ch,
      title: withoutPlaceholder(ch.title),
      sections: ch.sections.map((s) => ({
        ...s,
        title: withoutPlaceholder(s.title),
        markdownContent: toLocalizedMarkdown(s.markdownContent),
      })),
    }));
  }
  // Written before chapters existed: one body.
  if (mod.markdownContent) {
    const lesson = { id: uid('sec'), title: 'Overview', subtitle: '', videoId: mod.videoId || '', markdownContent: toLocalizedMarkdown(mod.markdownContent) };
    return [{ id: uid('ch'), title: mod.title.en || 'Chapter 1', sections: [lesson] }];
  }
  return [newChapter()];
}

const Editor: React.FC<{ kind: ModuleKind }> = ({ kind }) => {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  const studio = MODULE_STUDIOS[kind];
  const type = studioType(TYPE_ID[kind]);
  /* Someone else's module, edited in place with its author kept. The server
     allows each write or refuses it. */
  const foreign = params.get('admin') === '1' || params.get('shared') === '1';
  // An admin opening a module that ships with the Academy.
  const builtin = params.get('builtin') === '1' && user?.role === 'admin';

  const [fields, setFields] = useState<Fields>(() => ({
    title: EMPTY,
    description: EMPTY,
    coAuthorIds: [],
    slug: '',
    /* Someone using the Studio in Arabic is most likely about to write in it. */
    languages: [ui],
    difficulty: 'Beginner',
    domain: 'general',
    estimatedHours: 1,
    color: studio.color,
    cover: '',
    tags: [],
    showInModules: true,
    chapters: [newChapter()],
    labs: [],
  }));
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));

  const [tab, setTab] = useState('details');
  const [selected, setSelected] = useState<LessonSelection | null>({ ci: 0, si: 0 });
  const [openLabId, setOpenLabId] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [owner, setOwner] = useState<{ ownerId: string; ownerName: string } | null>(null);
  const saved = useRef<CreatorFundamentalModule | null>(null);
  const [ownId] = useState(() => id ?? uid('mod'));

  const { title, description, languages, chapters, labs } = fields;
  const { editing, language } = useWritingLanguage(languages);
  const { lang } = editing;

  /* ── The module as it is saved, and as learners are sent it ── */
  const build = (status: ContentStatus): CreatorFundamentalModule => {
    const before = saved.current;
    const authorName = before?.authorName || user?.displayName || 'CyberKhana';
    /* The address it is reached at. With no English title to make one from,
       its own id serves: it is already Latin, and there is only one. */
    const slug = before && fields.slug === before.slug ? before.slug : slugFrom(fields.slug) || slugFrom(title.en) || ownId;

    const lessons = chapters.flatMap((c) => c.sections);
    const hasVideo = lessons.some((s) => s.videoId);
    const hasWords = lessons.some((s) => (mdFor(s.markdownContent, 'en') || mdFor(s.markdownContent, 'ar')).trim());

    /* A lab is a stop in the course, not a separate screen, so it is flattened
     * into courseData as a lecture like everything else. That is what puts it
     * in the sidebar, in the progress count and in "next lesson" for free.
     * Unfinished ones are left out by cleanLabs, since a lab with nothing in it
     * is worse in the sidebar than no lab at all.
     *
     * courseData is what learners are sent, so every text in it goes through
     * services/moduleLocalize.ts: the module's languages decide what is sent,
     * and a name is never left empty where the other language has one. */
    const readyLabs = cleanLabs(labs).map((lab) => servedLab(lab, languages));
    const labLecture = (lab: ModuleLab) => ({
      id: lab.id,
      title: lab.title,
      titleAr: lab.titleAr ?? '',
      subtitle: '',
      videoId: '',
      duration: `${lab.estimatedMinutes}:00`,
      quiz: null,
      kind: 'lab' as const,
      lab,
    });

    const courseModules = chapters.map((ch, ci) => {
      const chapterName = servedName(pairOf(ch.title, ch.titleAr), languages, UNNAMED.chapter(ci + 1));
      return {
        id: ch.id,
        title: chapterName.text,
        titleAr: chapterName.textAr,
        lectures: ch.sections.flatMap((s) => {
          const quiz = servedQuiz(cleanQuiz(s.quiz), languages);
          const lessonName = servedName(pairOf(s.title, s.titleAr), languages, UNNAMED.lesson);
          const subtitle = servedText(pairOf(s.subtitle, s.subtitleAr), languages);
          const body = servedBody(s.markdownContent, languages);
          const lecture = {
            id: s.id,
            title: lessonName.text,
            titleAr: lessonName.textAr,
            subtitle: subtitle.text,
            subtitleAr: subtitle.textAr,
            videoId: toYouTubeId(s.videoId || ''),
            // Only with a video; XP times the video from it (shared/xp.ts).
            videoMinutes: s.videoId && s.videoMinutes ? s.videoMinutes : undefined,
            duration: estimateDuration({ ...s, markdownContent: body }),
            // 'embedded' marker keeps the viewer's hasQuiz/gating checks working
            quiz: quiz.length ? 'embedded' : null,
            quizQuestions: quiz.length ? quiz : undefined,
            markdownContent: body,
          };
          const pinned = readyLabs.filter((lab) => lab.placement.at === 'after-section' && lab.placement.sectionId === s.id);
          return [lecture, ...pinned.map(labLecture)];
        }),
      };
    });

    /* Labs placed at the end, plus any pinned to a lesson that has since been
     * deleted: those move to the end rather than vanishing with it. */
    const lessonIds = new Set(lessons.map((s) => s.id));
    const trailingLabs = readyLabs.filter((lab) => lab.placement.at === 'end' || !lessonIds.has(lab.placement.sectionId));
    const labsChapter = servedName(pairOf('', ''), languages, UNNAMED.labs(trailingLabs.length));
    const courseData = {
      id: slug,
      title: servedText(title, languages).text,
      description: servedText(description, languages).text,
      modules: [
        ...courseModules,
        ...(trailingLabs.length
          ? [{ id: `${slug}-labs`, title: labsChapter.text, titleAr: labsChapter.textAr, lectures: trailingLabs.map(labLecture) }]
          : []),
      ],
    };

    // The single body of an old module has become its first lesson.
    const { markdownContent: _body, videoId: _video, ...rest } = before ?? ({} as Partial<CreatorFundamentalModule>);
    return {
      ...rest,
      ...(before
        ? { isCreatorContent: true as const, authorName, createdAt: before.createdAt }
        : makeCreatorMeta(status, authorName)),
      id: ownId,
      slug,
      title,
      description,
      coAuthorIds: fields.coAuthorIds,
      languages,
      /* An OS module belongs to its section. Any other is free, and an older
         one keeps the category it had. */
      category: kind === 'standalone' ? before?.category ?? 'general' : studio.category,
      contentType: hasVideo && hasWords ? 'mixed' : hasVideo ? 'video' : 'text',
      difficulty: fields.difficulty,
      tags: fields.tags,
      author: before?.author || 'CyberKhana',
      estimatedHours: fields.estimatedHours,
      coverImage: fields.cover || undefined,
      domain: fields.domain,
      // Labs are stops too, so the count matches what the sidebar lists.
      totalLessons: lessons.length + readyLabs.length,
      totalModules: chapters.length,
      totalQuizzes: lessons.filter((s) => cleanQuiz(s.quiz).length > 0).length,
      totalLabs: readyLabs.length,
      iconColor: fields.color,
      courseData,
      chapters,
      // Unfinished labs stay in the Studio. courseData has only finished ones.
      labs,
      showInModules: kind === 'os' ? fields.showInModules : true,
      status,
      isPublished: status === 'published',
      updatedAt: new Date().toISOString(),
    };
  };

  const persist = async (status: ContentStatus) => {
    const mod = build(status);
    if (owner) {
      await saveModuleAsAdmin(owner.ownerId, studio.bucket, mod);
      const stash: ForeignStash = { id: ownId, ...owner, bucket: studio.bucket, module: mod };
      stashSet(FOREIGN_STASH, JSON.stringify(stash));
      saved.current = mod;
      return { updatedAt: mod.updatedAt };
    }
    studio.save(mod);
    saved.current = studio.getById(ownId) ?? mod;
    return { updatedAt: saved.current.updatedAt, path: id ? undefined : `${studio.route}/edit/${ownId}` };
  };

  const editor = useStudioEditor({
    snapshot: JSON.stringify(fields),
    restore: (text) => setFields((f) => ({ ...f, ...(JSON.parse(text) as Partial<Fields>) })),
    persist,
    existing: !!id,
    worthKeeping: hasText(title.en) || hasText(title.ar) || labs.length > 0 || chapters.some((c) => c.sections.some(lessonHasContent)),
    remote: !!owner,
    stored: owner ? null : { bucket: studio.bucket, key: ownId },
    heldKey: `${owner ? `${owner.ownerId}:` : ''}${CONTENT_KIND[kind]}:${ownId}`,
  });

  useEffect(() => {
    if (!id || saved.current) return;
    let mod = foreign ? undefined : studio.getById(id);
    let base = mod?.updatedAt ?? '';
    try {
      if (!mod && builtin) {
        const stash = JSON.parse(stashGet(BUILTIN_STASH) ?? 'null') as BuiltinStash | null;
        if (stash?.id === id) mod = stash.module;
        base = 'builtin';
      }
      if (foreign) {
        const stash = JSON.parse(stashGet(FOREIGN_STASH) ?? 'null') as ForeignStash | null;
        if (stash?.id === id && stash.module && stash.bucket === studio.bucket) {
          mod = stash.module;
          base = mod.updatedAt ?? '';
          setOwner({ ownerId: stash.ownerId, ownerName: stash.ownerName });
        }
      }
    } catch {
      /* nothing usable was handed over: said below */
    }
    if (!mod) {
      setMissing(true);
      return;
    }
    saved.current = mod;
    setFields({
      title: pairOf(mod.title.en, mod.title.ar),
      description: pairOf(mod.description?.en, mod.description?.ar),
      coAuthorIds: mod.coAuthorIds ?? [],
      slug: mod.slug,
      languages: moduleLanguages(mod),
      difficulty: mod.difficulty,
      domain: mod.domain ?? 'general',
      estimatedHours: mod.estimatedHours,
      color: mod.iconColor || studio.color,
      cover: mod.coverImage ?? '',
      tags: mod.tags ?? [],
      showInModules: mod.showInModules,
      chapters: chaptersOf(mod),
      labs: mod.labs ?? [],
    });
    editor.loaded({ status: builtin && base === 'builtin' ? 'published' : statusOf(mod), updatedAt: base });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* What the second language still lacks. Nothing to report on a module
     written in one. */
  const report = useMemo(
    () => (languages.length === 2 ? translationReport({ title, description, chapters, labs }, languages[1]) : null),
    [languages, title, description, chapters, labs]
  );

  const at = selected ? chapters[selected.ci]?.sections[selected.si] : undefined;
  const lesson = useDeferredValue(at);

  /* Every lesson, by its chapter, so a lab can be placed after one by name. */
  const lessonOptions = useMemo(
    () =>
      chapters.flatMap((ch, ci) =>
        ch.sections.map((s) => ({
          id: s.id,
          label: `${pickText(pairOf(ch.title, ch.titleAr), lang) || (ui === 'ar' ? `الفصل ${ci + 1}` : `Chapter ${ci + 1}`)} / ${
            pickText(pairOf(s.title, s.titleAr), lang) || (ui === 'ar' ? 'درس بلا عنوان' : 'Untitled lesson')
          }`,
        }))
      ),
    [chapters, lang, ui]
  );

  if (missing) return <MissingItem type={type} foreign={foreign || builtin} />;

  const live = editor.status === 'published';

  const openGap = (gap: Gap) => {
    if (report) language.onChange(report.language);
    if (gap.target.tab === 'content') setSelected({ ci: gap.target.ci, si: gap.target.si ?? 0 });
    if (gap.target.tab === 'lab') setOpenLabId(gap.target.labId);
    setTab(gap.target.tab);
  };
  const openEmptyLesson = () => {
    for (const [ci, chapter] of chapters.entries()) {
      const si = chapter.sections.findIndex((s) => !lessonHasContent(s));
      if (si >= 0) {
        setSelected({ ci, si });
        break;
      }
    }
    setTab('content');
  };

  const addLanguage = async () => {
    const added = otherLang(languages[0]);
    const ok = await confirmDialog({
      title: added === 'ar' ? t('Write this module in Arabic too?', 'كتابة هذه الوحدة بالعربية أيضًا؟') : t('Write this module in English too?', 'كتابة هذه الوحدة بالإنجليزية أيضًا؟'),
      message:
        added === 'ar'
          ? t(
              'Every field gets a place for the Arabic. Until a part is translated, learners reading in Arabic see the English there.',
              'سيكون لكل حقل نص عربي. وحتى يُترجم أي جزء، يرى من يقرأ بالعربية النص الإنجليزي مكانه.'
            )
          : t(
              'Every field gets a place for the English. Until a part is translated, learners reading in English see the Arabic there.',
              'سيكون لكل حقل نص إنجليزي. وحتى يُترجم أي جزء، يرى من يقرأ بالإنجليزية النص العربي مكانه.'
            ),
      confirmLabel: added === 'ar' ? t('Add Arabic', 'أضف العربية') : t('Add English', 'أضف الإنجليزية'),
      cancelLabel: t('Not now', 'ليس الآن'),
      tone: 'default',
    });
    if (!ok) return;
    setFields((f) => ({ ...f, languages: [f.languages[0], added] }));
    language.onChange(added);
  };

  /* The module as it stands, in the viewer learners use, in a tab of its own. */
  const previewWhole = async () => {
    const people = authorsById(fields.coAuthorIds);
    const mod = { ...build(editor.status), ...(people.length ? { _coAuthors: people } : {}) };
    if (await setModulePreview(JSON.stringify(mod))) {
      window.open(`${window.location.origin}${window.location.pathname}#/fundamentals/module/__preview__`, '_blank', 'noopener');
      return;
    }
    await confirmDialog({
      title: t("The preview couldn't be opened", 'تعذّر فتح المعاينة'),
      message: t('This browser is out of space for it. Nothing you wrote is affected.', 'لا توجد مساحة كافية لها في هذا المتصفح. لم يتأثر شيء مما كتبته.'),
      confirmLabel: t('OK', 'حسنًا'),
      cancelLabel: t('Close', 'إغلاق'),
      tone: 'default',
    });
  };

  const bilingual = languages.length === 2;
  let preview: EditorPreview | undefined;
  if (tab === 'content' && lesson) {
    const body = toLocalizedMarkdown(lesson.markdownContent);
    const name = pairOf(lesson.title, lesson.titleAr);
    const subtitle = pickText(pairOf(lesson.subtitle, lesson.subtitleAr), lang);
    preview = {
      lang,
      borrowed: bilingual && isFallback(body, lang),
      title: pickText(name, lang) || t('Untitled lesson', 'درس بلا عنوان'),
      body: (
        <>
          {subtitle && <p className="-mt-2 mb-4 text-sm leading-relaxed text-[#9aa5bf]">{subtitle}</p>}
          {lesson.videoId && <LessonVideo videoId={lesson.videoId} title={t('Lesson video', 'فيديو الدرس')} className="mb-6" />}
          <MarkdownPreview content={pickText(body, lang)} />
        </>
      ),
    };
  } else if (tab === 'details') {
    preview = {
      lang,
      borrowed: bilingual && isFallback(title, lang),
      title: pickText(title, lang) || t('Untitled module', 'وحدة بلا عنوان'),
      body: (
        <>
          {pickText(description, lang) && <p className="text-sm leading-relaxed text-[#b4bcd0]">{pickText(description, lang)}</p>}
          <ol className="mt-5 space-y-4">
            {chapters.map((ch, ci) => (
              <li key={ch.id}>
                <p className="text-sm font-semibold text-[#f3f6ff]">
                  <bdi>{pickText(pairOf(ch.title, ch.titleAr), lang) || (lang === 'ar' ? `الفصل ${ci + 1}` : `Chapter ${ci + 1}`)}</bdi>
                </p>
                <ul className="mt-1.5 space-y-1.5">
                  {ch.sections.map((s) => (
                    <li key={s.id} className="text-sm text-[#b4bcd0]">
                      <bdi>{pickText(pairOf(s.title, s.titleAr), lang) || (lang === 'ar' ? 'درس بلا عنوان' : 'Untitled lesson')}</bdi>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </>
      ),
    };
  }

  return (
    <EditorFrame
      editor={editor}
      type={type}
      title={pickText(title, ui)}
      untitled={kind === 'os' ? t('New OS module', 'وحدة نظام تشغيل جديدة') : t('New module', 'وحدة جديدة')}
      tabs={[
        { id: 'details', label: t('Details', 'التفاصيل') },
        { id: 'content', label: t('Lessons', 'الدروس') },
        { id: 'lab', label: t('Labs', 'المختبرات') },
      ]}
      tab={tab}
      onTab={setTab}
      checks={moduleChecks({ title, languages, slug: fields.slug, chapters, labs, report }, ui)}
      checkActions={{
        lessons: { label: t('Fix', 'أصلحه'), closes: true, run: openEmptyLesson },
        ...(report?.gaps[0] ? { translation: { label: t('Open', 'افتحه'), closes: true, run: () => openGap(report.gaps[0]) } } : {}),
      }}
      language={{ ...language, onAdd: () => void addLanguage() }}
      preview={preview}
      roomy
      menu={[{ id: 'whole', label: t('Preview the whole module', 'معاينة الوحدة كاملة'), icon: MonitorPlay, run: previewWhole }]}
      learnerHref={saved.current ? `#${modulePath(saved.current)}` : undefined}
      original={fundamentalModules.some((m) => m.id === id)}
      notice={<OwnerNote owner={owner} builtin={builtin && !owner} what={{ en: 'module', ar: 'وحدة' }} />}
    >
      {report && lang === report.language && <TranslationGaps report={report} onOpen={openGap} />}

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
            placeholder={{ en: 'Windows security fundamentals', ar: 'أساسيات أمن ويندوز' }}
          />
          <LocalizedInput
            label={t('Description', 'الوصف')}
            value={description}
            onChange={(v) => set('description', v)}
            editing={editing}
            multiline
            placeholder={{ en: 'A sentence or two on what it covers', ar: 'جملة أو جملتان عمّا تتناوله الوحدة' }}
          />
          <AuthorsField value={fields.coAuthorIds} onChange={(v) => set('coAuthorIds', v)} owner={owner} />
          <ModuleLanguagesField value={languages} onChange={(v) => set('languages', v)} />
          <FieldRow>
            <DifficultyField value={fields.difficulty} onChange={(v) => set('difficulty', v)} />
            <NumberField label={t('Hours', 'الساعات')} value={fields.estimatedHours} onChange={(v) => set('estimatedHours', v)} min={0.5} step={0.5} />
            <SelectField
              label={t('Category', 'التصنيف')}
              value={fields.domain}
              onChange={(v) => set('domain', v as ModuleDomain)}
              options={MODULE_DOMAINS.map((d) => ({ value: d, label: MODULE_DOMAIN_META[d].label[ui] }))}
            />
            <ColorField label={t('Accent colour', 'اللون')} value={fields.color} onChange={(v) => set('color', v)} />
          </FieldRow>
          <LinkField
            value={fields.slug}
            onChange={(v) => set('slug', v)}
            prefix={kind === 'standalone' ? '/modules/' : '/fundamentals/module/'}
            hint={
              live
                ? t('Changing it breaks links that learners have saved.', 'تغييره يعطّل الروابط التي حفظها المتعلمون.')
                : t('Latin letters, numbers and hyphens. Leave it empty and it is filled in for you.', 'أحرف لاتينية وأرقام وشرطات. إن تركته فارغًا يُملأ عنك.')
            }
          />
          {kind === 'os' && (
            <SwitchRow
              label={t('Show it in the Modules hub too', 'أظهرها في مركز الوحدات أيضًا')}
              hint={t('It is always in Operating Systems.', 'تظهر دائمًا في أنظمة التشغيل.')}
              on={fields.showInModules}
              onChange={(v) => set('showInModules', v)}
            />
          )}
          <TagInput value={fields.tags} onChange={(v) => set('tags', v)} label={t('Tags', 'الوسوم')} />
          <CoverImageUploader value={fields.cover} onChange={(v) => set('cover', v)} accent={fields.color} shownOn={t('the module card', 'بطاقة الوحدة')} />
        </Section>
      )}

      {tab === 'content' && (
        <LessonsTab
          chapters={chapters}
          setChapters={(change) => setFields((f) => ({ ...f, chapters: change(f.chapters) }))}
          selected={selected}
          onSelect={setSelected}
          editing={editing}
        />
      )}

      {tab === 'lab' && (
        <LabEditor labs={labs} onChange={(v) => set('labs', v)} sections={lessonOptions} editing={editing} openLabId={openLabId} />
      )}
    </EditorFrame>
  );
};

/** The editor of both kinds of module. */
const ModuleEditor: React.FC<{ kind: ModuleKind }> = ({ kind }) => {
  const { user } = useAuth();
  const { lang } = useLang();
  if (!hasPerm(user, MODULE_STUDIOS[kind].permission)) {
    return (
      <p className={`${cardCls} px-6 py-14 text-center text-sm text-[#9aa5bf]`}>
        {lang === 'ar' ? 'لا تشمل صلاحياتك تعديل هذا المحتوى.' : "Your permissions don't cover editing this content."}
      </p>
    );
  }
  return (
    <EditorSession>
      <Editor kind={kind} />
    </EditorSession>
  );
};

export default ModuleEditor;
