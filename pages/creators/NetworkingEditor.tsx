import React, { useDeferredValue, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Network, Plus, Trash2 } from 'lucide-react';
import AuthorsField from '../../components/creators/AuthorsField';
import TagInput from '../../components/creators/TagInput';
import CoverImageUploader from '../../components/creators/CoverImageUploader';
import MarkdownPreview from '../../components/creators/MarkdownPreview';
import QuizEditor, { cleanQuiz } from '../../components/creators/QuizEditor';
import SimulationBuilder from '../../components/creators/SimulationBuilder';
import LocalizedMarkdownField from '../../components/creators/module-editor/LocalizedMarkdownField';
import { LocalizedInput } from '../../components/creators/module-editor/fields';
import EditorFrame from '../../components/creators/studio/EditorFrame';
import { EditorSession, MissingItem } from '../../components/creators/studio/EditorSession';
import OwnerNote from '../../components/creators/studio/OwnerNote';
import { FieldRow, LinkField, NumberField, Section, SelectField } from '../../components/creators/studio/form';
import { lessonChecks } from '../../components/creators/studio/checks';
import { slugFrom } from '../../components/creators/studio/format';
import { studioType } from '../../components/creators/studio/studioTypes';
import { btnPrimary, btnQuiet, cardCls } from '../../components/creators/studio/ui';
import { useStudioEditor } from '../../components/creators/studio/useStudioEditor';
import { useWritingLanguage } from '../../components/creators/studio/useWritingLanguage';
import NetworkSimulator from '../../components/network-sim/NetworkSimulator';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import {
  getCreatorNetworkingUnits,
  getNetworkingLessonById,
  saveItemAsAdmin,
  saveNetworkingLesson,
  saveNetworkingUnit,
} from '../../services/creatorDataService';
import {
  makeCreatorMeta,
  statusOf,
  type ContentStatus,
  type CreatorNetworkingLesson,
  type QuizQuestion,
} from '../../services/creatorTypes';
import { hasText, otherLang, pairOf, pickText, type Pair } from '../../services/contentLang';
import { stashGet, stashSet } from '../../services/studioStash';
import { getNetworkingLessons, networkingLessons } from '../../data/networking';
import { builtinToEditableLesson } from '../../data/builtinCourse';
import { hasSimulation, toLocalizedText, type NetworkSimulation } from '../../components/network-sim/types';
import { ADMIN_NETWORKING_STASH, type AdminNetworkingStash } from './networkingEditStash';

const type = studioType('networking');
const newId = () => `net-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const EMPTY: Pair = { en: '', ar: '' };

const emptySimulation = (): NetworkSimulation => ({
  // Never a shared placeholder: every new lesson used to save as "sim-new",
  // and the simulator could not tell one lesson from the next.
  id: `sim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
  nodes: [],
  edges: [],
  steps: [],
});

/** Everything that is saved with the lesson, in one place, so it can be kept
 *  and put back whole. */
interface Fields {
  title: Pair;
  description: Pair;
  /** The people it was made with, by account. */
  coAuthorIds: string[];
  slug: string;
  order: number;
  estimatedMinutes: number;
  tags: string[];
  coverSvg: string;
  body: Pair;
  quiz: QuizQuestion[];
  simulation: NetworkSimulation;
  /* Whether this lesson ships a simulation at all. Held apart from the
     simulation itself, so taking it out and putting it back does not throw away
     a topology that is already built. */
  withSimulation: boolean;
  /** The unit it is taught in, and where: 1 is first. Mine only. */
  unitId: string;
  position: number;
}

const Editor: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  /* Someone else's lesson, edited in place with its author kept: as an admin
     (?admin=1), or because they shared it (?shared=1). Neither is gated here
     beyond the stash being present. The server allows each write or refuses it. */
  const foreign = params.get('admin') === '1' || params.get('shared') === '1';
  // An admin opening a lesson that ships with the Academy. The first Update
  // writes a copy that takes its place.
  const builtin = params.get('builtin') === '1' && user?.role === 'admin';

  const units = getCreatorNetworkingUnits();
  const [fields, setFields] = useState<Fields>(() => {
    const unit = id ? undefined : units.find((u) => u.id === params.get('unit'));
    return {
      title: EMPTY,
      description: EMPTY,
      coAuthorIds: [],
      slug: '',
      order: 100,
      estimatedMinutes: 10,
      tags: [],
      coverSvg: '',
      body: EMPTY,
      quiz: [],
      simulation: emptySimulation(),
      withSimulation: false,
      unitId: unit?.id ?? '',
      position: (unit?.lessonIds.length ?? 0) + 1,
    };
  });
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));

  const [tab, setTab] = useState('details');
  const [missing, setMissing] = useState(false);
  const [owner, setOwner] = useState<{ ownerId: string; ownerName: string } | null>(null);
  /** The lesson as last saved, and the id a new one is going to have. */
  const saved = useRef<CreatorNetworkingLesson | null>(null);
  const [ownId] = useState(() => id ?? newId());
  const { editing, language } = useWritingLanguage();

  const persist = async (status: ContentStatus) => {
    const before = saved.current;
    const author = user?.displayName || 'CyberKhana';
    const lesson: CreatorNetworkingLesson = {
      ...(before ?? {}),
      ...(before
        ? { isCreatorContent: true as const, authorName: before.authorName || author, createdAt: before.createdAt }
        : makeCreatorMeta(status, author)),
      id: ownId,
      slug: fields.slug.trim() || slugFrom(fields.title.en) || ownId,
      title: fields.title,
      description: fields.description,
      coAuthorIds: fields.coAuthorIds,
      order: fields.order,
      estimatedMinutes: fields.estimatedMinutes,
      tags: fields.tags,
      coverSvg: fields.coverSvg.trim() || undefined,
      markdownContent: fields.body,
      quiz: cleanQuiz(fields.quiz),
      simulation: fields.withSimulation && fields.simulation.nodes.length > 0 ? fields.simulation : undefined,
      status,
      isPublished: status === 'published',
      updatedAt: new Date().toISOString(),
    };

    if (owner) {
      await saveItemAsAdmin(owner.ownerId, 'networking-lessons', lesson);
      saved.current = lesson;
      stashSet(ADMIN_NETWORKING_STASH, JSON.stringify({ id: ownId, ...owner, lesson }));
      return { updatedAt: lesson.updatedAt };
    }

    saveNetworkingLesson(lesson);
    // Saving dates it, and that date is what later changes are measured from.
    saved.current = getNetworkingLessonById(ownId) ?? lesson;

    /* Its place in a unit is the unit's to remember. */
    for (const unit of getCreatorNetworkingUnits()) {
      const others = unit.lessonIds.filter((x) => x !== ownId);
      const next =
        unit.id === fields.unitId
          ? [...others.slice(0, fields.position - 1), ownId, ...others.slice(fields.position - 1)]
          : others;
      if (next.join('\n') !== unit.lessonIds.join('\n')) saveNetworkingUnit({ ...unit, lessonIds: next });
    }
    return { updatedAt: saved.current.updatedAt, path: id ? undefined : `/creators/networking/edit/${ownId}` };
  };

  const editor = useStudioEditor({
    snapshot: JSON.stringify(fields),
    restore: (text) => setFields((f) => ({ ...f, ...(JSON.parse(text) as Partial<Fields>) })),
    persist,
    existing: !!id,
    worthKeeping:
      hasText(fields.title.en) ||
      hasText(fields.title.ar) ||
      hasText(fields.body.en) ||
      hasText(fields.body.ar) ||
      fields.simulation.nodes.length > 0,
    remote: !!owner,
    stored: owner ? null : { bucket: 'networking-lessons', key: ownId },
    heldKey: `${owner ? `${owner.ownerId}:` : ''}networking:${ownId}`,
  });

  useEffect(() => {
    if (!id || saved.current) return;
    let lesson = foreign ? undefined : getNetworkingLessonById(id);
    let base = lesson?.updatedAt ?? '';
    if (!lesson && builtin) {
      const original = networkingLessons.find((l) => l.id === id);
      if (original) lesson = builtinToEditableLesson(original);
      base = 'builtin';
    }
    if (foreign) {
      // It came from a list only its reader may open, and is handed over from
      // there (services/studioStash.ts).
      try {
        const stash = JSON.parse(stashGet(ADMIN_NETWORKING_STASH) ?? 'null') as AdminNetworkingStash | null;
        if (stash?.id === id && stash.lesson) {
          lesson = stash.lesson;
          base = lesson.updatedAt ?? '';
          setOwner({ ownerId: stash.ownerId, ownerName: stash.ownerName });
        }
      } catch {
        /* nothing usable was handed over: said below */
      }
    }
    if (!lesson) {
      setMissing(true);
      return;
    }
    saved.current = lesson;
    const unit = foreign ? undefined : getCreatorNetworkingUnits().find((u) => u.lessonIds.includes(id));
    setFields({
      title: pairOf(lesson.title.en, lesson.title.ar),
      description: pairOf(lesson.description.en, lesson.description.ar),
      coAuthorIds: lesson.coAuthorIds ?? [],
      slug: lesson.slug,
      order: lesson.order,
      estimatedMinutes: lesson.estimatedMinutes,
      tags: lesson.tags ?? [],
      coverSvg: lesson.coverSvg ?? '',
      body: toLocalizedText(lesson.markdownContent),
      quiz: lesson.quiz ?? [],
      simulation: lesson.simulation ?? emptySimulation(),
      withSimulation: hasSimulation(lesson.simulation),
      unitId: unit?.id ?? '',
      position: unit ? unit.lessonIds.indexOf(id) + 1 : 1,
    });
    editor.loaded({ status: builtin && base === 'builtin' ? 'published' : statusOf(lesson), updatedAt: base });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* What learners would read, a beat behind the typing on a long lesson. */
  const body = useDeferredValue(fields.body);
  const { lang } = editing;
  const borrowed = !hasText(body[lang]) && hasText(body[otherLang(lang)]);

  if (missing) return <MissingItem type={type} foreign={foreign} />;

  const { title, slug, simulation, withSimulation } = fields;
  const unit = units.find((u) => u.id === fields.unitId);
  const inUnit = unit ? unit.lessonIds.filter((x) => x !== ownId).length + 1 : 0;
  const taken = !!slug && getNetworkingLessons().some((l) => l.slug === slug && l.id !== ownId);

  /** The link follows the title until it has been published or typed by hand. */
  const onTitle = (next: Pair) =>
    setFields((f) => ({
      ...f,
      title: next,
      slug: editor.status !== 'published' && f.slug === slugFrom(f.title.en) ? slugFrom(next.en) : f.slug,
    }));

  return (
    <EditorFrame
      editor={editor}
      type={type}
      place={unit && { label: pickText(unit.title, ui), to: `/creators/networking/units/edit/${unit.id}` }}
      title={pickText(title, ui)}
      untitled={t('New networking lesson', 'درس شبكات جديد')}
      tabs={[
        { id: 'details', label: t('Details', 'التفاصيل') },
        { id: 'lesson', label: t('Lesson', 'الدرس') },
        { id: 'simulation', label: t('Simulation', 'المحاكاة') },
      ]}
      tab={tab}
      onTab={setTab}
      checks={lessonChecks(
        { titleEn: title.en, titleAr: title.ar, body: fields.body, withSimulation, simulationSteps: simulation.steps.length },
        ui
      )}
      language={language}
      preview={
        tab === 'simulation'
          ? undefined
          : {
              lang,
              borrowed,
              title: pickText(title, lang),
              body: <MarkdownPreview content={body[borrowed ? otherLang(lang) : lang]} />,
            }
      }
      learnerHref={saved.current?.slug ? `#/fundamentals/networking/lesson/${saved.current.slug}` : undefined}
      original={networkingLessons.some((l) => l.id === id)}
      notice={<OwnerNote owner={owner} builtin={builtin && !owner} what={{ en: 'lesson', ar: 'درسًا' }} />}
    >
      {tab === 'details' && (
        <Section>
          <LocalizedInput
            label={t('Title', 'العنوان')}
            value={title}
            onChange={onTitle}
            editing={editing}
            required
            placeholder={{ en: 'The TCP handshake', ar: 'المصافحة الثلاثية في TCP' }}
          />
          <LocalizedInput
            label={t('Description', 'الوصف')}
            value={fields.description}
            onChange={(v) => set('description', v)}
            editing={editing}
            multiline
            placeholder={{ en: 'One line on what it teaches', ar: 'سطر واحد عمّا يعلّمه الدرس' }}
          />
          <AuthorsField value={fields.coAuthorIds} onChange={(v) => set('coAuthorIds', v)} owner={owner} />
          <FieldRow>
            {!owner && units.length > 0 && (
              <SelectField
                label={t('Unit', 'المرحلة')}
                value={fields.unitId}
                onChange={(unitId) => {
                  const next = units.find((u) => u.id === unitId);
                  const at = next?.lessonIds.indexOf(ownId) ?? -1;
                  setFields((f) => ({ ...f, unitId, position: at >= 0 ? at + 1 : (next?.lessonIds.length ?? 0) + 1 }));
                }}
                options={[
                  { value: '', label: t('No unit', 'بلا مرحلة') },
                  ...units.map((u) => ({ value: u.id, label: pickText(u.title, ui) || t('Untitled unit', 'مرحلة بلا عنوان') })),
                ]}
              />
            )}
            {unit ? (
              <NumberField
                label={t('Position in the unit', 'الترتيب في المرحلة')}
                value={Math.min(fields.position, inUnit)}
                onChange={(v) => set('position', Math.round(v))}
                min={1}
                max={inUnit}
              />
            ) : (
              <NumberField
                label={t('Order', 'الترتيب')}
                value={fields.order}
                onChange={(v) => set('order', v)}
                hint={t('Lower numbers come first.', 'الأرقام الأصغر تظهر أولًا.')}
              />
            )}
            <NumberField
              label={t('Minutes', 'الدقائق')}
              value={fields.estimatedMinutes}
              onChange={(v) => set('estimatedMinutes', v)}
              min={1}
            />
          </FieldRow>
          <LinkField
            value={slug}
            onChange={(v) => set('slug', v)}
            prefix="/networking/lesson/"
            problem={
              taken
                ? t('Another lesson already uses this link, so learners may open that one.', 'درس آخر يستخدم هذا الرابط، وقد يفتحه المتعلمون بدل هذا.')
                : undefined
            }
          />
          <TagInput value={fields.tags} onChange={(v) => set('tags', v)} label={t('Tags', 'الوسوم')} />
          <CoverImageUploader
            value={fields.coverSvg}
            onChange={(v) => set('coverSvg', v)}
            accent={type.color}
            shownOn={t('the lesson card', 'بطاقة الدرس')}
          />
        </Section>
      )}

      {tab === 'lesson' && (
        <>
          <Section>
            <LocalizedMarkdownField
              label={t('Lesson text', 'نص الدرس')}
              value={fields.body}
              onChange={(v) => set('body', v)}
              editing={editing}
              placeholder={{
                en: '## Section heading\n\nExplain the topic here.',
                ar: '## عنوان القسم\n\nاشرح الموضوع هنا.',
              }}
            />
          </Section>
          <Section
            title={t('Lesson quiz', 'اختبار الدرس')}
            hint={t(
              'Learners need 70% to finish the lesson. Without a quiz they mark it as complete themselves. It is asked as written here, in either language.',
              'يحتاج المتعلم إلى 70% لإنهاء الدرس. بلا اختبار، يحدده المتعلم مكتملًا بنفسه. تُطرح الأسئلة كما تُكتب هنا في اللغتين.'
            )}
          >
            <QuizEditor value={fields.quiz} onChange={(v) => set('quiz', v)} />
          </Section>
        </>
      )}

      {tab === 'simulation' &&
        (!withSimulation ? (
          <section className={`${cardCls} px-6 py-12 text-center`}>
            <Network size={26} aria-hidden className="mx-auto text-[#60a5fa]" />
            <h2 className="mt-4 text-base font-semibold text-[#f3f6ff]">{t('No simulation in this lesson', 'لا محاكاة في هذا الدرس')}</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#9aa5bf]">
              {t(
                'Learners read it full width. Add one if the topic is better shown than described: packets crossing a network, or a handshake step by step.',
                'يقرؤه المتعلمون بعرض الصفحة. أضف محاكاة إن كان الموضوع يُفهم بالمشاهدة أكثر من الشرح، مثل حزم تعبر الشبكة أو مصافحة خطوة بخطوة.'
              )}
            </p>
            <button type="button" onClick={() => set('withSimulation', true)} className={`${btnPrimary} mt-6`}>
              <Plus size={16} aria-hidden /> {t('Add a simulation', 'أضف محاكاة')}
            </button>
            {simulation.nodes.length > 0 && (
              <p className="mt-4 text-[13px] text-[#9aa5bf]">
                {t('The one you already built is still here, until you close this page.', 'ما بنيته سابقًا ما زال هنا حتى تغلق هذه الصفحة.')}
              </p>
            )}
          </section>
        ) : (
          <>
            <div className={`${cardCls} flex flex-wrap items-center justify-between gap-3 py-2 pe-2 ps-4`}>
              <p className="text-sm text-[#b4bcd0]">
                {t('It sits beside the text, and learners can resize or hide it.', 'تظهر بجانب النص، ويمكن للمتعلم تغيير حجمها أو إخفاؤها.')}
              </p>
              <button type="button" onClick={() => set('withSimulation', false)} className={`${btnQuiet} hover:!text-[#ff9a9a]`}>
                <Trash2 size={15} aria-hidden /> {t('Remove the simulation', 'إزالة المحاكاة')}
              </button>
            </div>
            <div className="grid items-start gap-6 xl:grid-cols-2">
              <div className="min-w-0">
                <SimulationBuilder value={simulation} onChange={(v) => set('simulation', v)} lang={lang} />
              </div>
              <div className="min-w-0 overflow-hidden rounded-2xl border border-[#263248] bg-[#0b1019] xl:sticky xl:top-[128px]">
                <p className="border-b border-[#1f2a3e] px-5 py-3 text-[13px] font-semibold text-[#b4bcd0]">
                  {t('What learners see', 'ما يراه المتعلمون')}
                </p>
                <div className="p-4">
                  {simulation.nodes.length === 0 ? (
                    <p className="flex h-[420px] items-center justify-center px-6 text-center text-sm text-[#9aa5bf]">
                      {t('Add devices and steps to see it move.', 'أضف أجهزة وخطوات لترى الحركة.')}
                    </p>
                  ) : (
                    <div className="h-[520px]">
                      <NetworkSimulator
                        simulation={simulation}
                        lang={lang}
                        onNodeMove={(nodeId, x, y) =>
                          setFields((f) => ({
                            ...f,
                            simulation: { ...f.simulation, nodes: f.simulation.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)) },
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        ))}
    </EditorFrame>
  );
};

const NetworkingEditor: React.FC = () => (
  <EditorSession>
    <Editor />
  </EditorSession>
);

export default NetworkingEditor;
