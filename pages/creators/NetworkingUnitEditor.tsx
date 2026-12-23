import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ListOrdered } from 'lucide-react';
import AuthorsField from '../../components/creators/AuthorsField';
import EditorFrame from '../../components/creators/studio/EditorFrame';
import { EditorSession, MissingItem } from '../../components/creators/studio/EditorSession';
import OrderedPicker, { type PickerRow } from '../../components/creators/studio/OrderedPicker';
import OwnerNote from '../../components/creators/studio/OwnerNote';
import { checksOfUnit } from '../../components/creators/studio/checks';
import { FieldRow, NumberField, Section } from '../../components/creators/studio/form';
import { minutes } from '../../components/creators/studio/format';
import { studioType } from '../../components/creators/studio/studioTypes';
import { useStudioEditor } from '../../components/creators/studio/useStudioEditor';
import { useWritingLanguage } from '../../components/creators/studio/useWritingLanguage';
import { LocalizedInput } from '../../components/creators/module-editor/fields';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { getNetworkingLessons } from '../../data/networking';
import {
  getCreatorNetworkingLessons,
  getCreatorNetworkingUnits,
  getNetworkingUnitById,
  getPublishedNetworkingUnits,
  saveItemAsAdmin,
  saveNetworkingUnit,
} from '../../services/creatorDataService';
import { hasText, otherLang, pairOf, pickText, type Pair } from '../../services/contentLang';
import { creditOf, makeCreatorMeta, statusOf, type ContentStatus, type NetworkingUnit } from '../../services/creatorTypes';
import type { NetworkingLesson } from '../../components/network-sim/types';
import { stashGet, stashSet } from '../../services/studioStash';
import { ADMIN_UNIT_STASH, type AdminUnitStash } from './networkingUnitStash';

/* ─── Networking unit editor ───
 *
 * A unit is a title, a line of description, a place on the Networking page and
 * an ordered list of lessons. The lessons can be anyone's: arranging them is
 * the unit author's work, writing them stays credited to whoever wrote them.
 */

const type = studioType('networking');
const newId = () => `unit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const EMPTY: Pair = { en: '', ar: '' };

interface Fields {
  title: Pair;
  description: Pair;
  coAuthorIds: string[];
  order: number;
  lessonIds: string[];
}

/** After the last unit there is, so a new one never jumps the queue. */
const nextOrder = (): number =>
  Math.max(0, ...[...getPublishedNetworkingUnits(), ...getCreatorNetworkingUnits()].map((u) => Number(u.order) || 0)) + 1;

const Editor: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  /* Someone else's unit, edited in place with its author kept. The server
     allows each write or refuses it. */
  const foreign = params.get('admin') === '1' || params.get('shared') === '1';

  const [fields, setFields] = useState<Fields>(() => ({
    title: EMPTY,
    description: EMPTY,
    coAuthorIds: [],
    order: nextOrder(),
    lessonIds: [],
  }));
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));

  const [missing, setMissing] = useState(false);
  const [owner, setOwner] = useState<{ ownerId: string; ownerName: string } | null>(null);
  const saved = useRef<NetworkingUnit | null>(null);
  const [ownId] = useState(() => id ?? newId());
  const { editing, language } = useWritingLanguage();

  const persist = async (status: ContentStatus) => {
    const before = saved.current;
    const author = user?.displayName || 'CyberKhana';
    const unit: NetworkingUnit = {
      ...(before ?? {}),
      ...(before
        ? { isCreatorContent: true as const, authorName: before.authorName || author, createdAt: before.createdAt }
        : makeCreatorMeta(status, author)),
      id: ownId,
      title: pairOf(fields.title.en.trim(), fields.title.ar.trim()),
      description: pairOf(fields.description.en.trim(), fields.description.ar.trim()),
      coAuthorIds: fields.coAuthorIds,
      order: Math.max(1, Math.round(fields.order) || 1),
      lessonIds: fields.lessonIds,
      status,
      isPublished: status === 'published',
      updatedAt: new Date().toISOString(),
    };
    if (owner) {
      await saveItemAsAdmin(owner.ownerId, 'networking-units', unit);
      saved.current = unit;
      const stash: AdminUnitStash = { id: ownId, ...owner, unit };
      stashSet(ADMIN_UNIT_STASH, JSON.stringify(stash));
      return { updatedAt: unit.updatedAt };
    }
    saveNetworkingUnit(unit);
    saved.current = getNetworkingUnitById(ownId) ?? unit;
    return { updatedAt: saved.current.updatedAt, path: id ? undefined : `/creators/networking/units/edit/${ownId}` };
  };

  const editor = useStudioEditor({
    snapshot: JSON.stringify(fields),
    restore: (text) => setFields((f) => ({ ...f, ...(JSON.parse(text) as Partial<Fields>) })),
    persist,
    existing: !!id,
    worthKeeping: hasText(fields.title.en) || hasText(fields.title.ar) || fields.lessonIds.length > 0,
    remote: !!owner,
    stored: owner ? null : { bucket: 'networking-units', key: ownId },
    heldKey: `${owner ? `${owner.ownerId}:` : ''}networking-unit:${ownId}`,
  });

  useEffect(() => {
    if (!id || saved.current) return;
    let unit = foreign ? undefined : getNetworkingUnitById(id);
    if (foreign) {
      try {
        const stash = JSON.parse(stashGet(ADMIN_UNIT_STASH) ?? 'null') as AdminUnitStash | null;
        if (stash?.id === id && stash.unit) {
          unit = stash.unit;
          setOwner({ ownerId: stash.ownerId, ownerName: stash.ownerName });
        }
      } catch {
        /* nothing usable was handed over: said below */
      }
    }
    if (!unit) {
      setMissing(true);
      return;
    }
    saved.current = unit;
    setFields({
      title: pairOf(unit.title.en, unit.title.ar),
      description: pairOf(unit.description?.en, unit.description?.ar),
      coAuthorIds: unit.coAuthorIds ?? [],
      order: Number(unit.order) || 1,
      lessonIds: Array.isArray(unit.lessonIds) ? unit.lessonIds : [],
    });
    editor.loaded({ status: statusOf(unit), updatedAt: unit.updatedAt ?? '' });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Everything that is live, and what I have not published yet. A draft can be
     given its place ahead of time: learners see it there once it is out. */
  const { lessons, live } = useMemo(() => {
    const published = getNetworkingLessons();
    const byId = new Map<string, NetworkingLesson>(published.map((l) => [l.id, l]));
    for (const lesson of getCreatorNetworkingLessons()) if (!byId.has(lesson.id)) byId.set(lesson.id, lesson);
    return { lessons: byId, live: new Set(published.map((l) => l.id)) };
  }, []);
  /** The page gives a lesson to the first unit that lists it. */
  const otherUnits = useMemo(() => getPublishedNetworkingUnits().filter((u) => u.id !== ownId), [ownId]);

  if (missing) return <MissingItem type={type} foreign={foreign} />;

  const { title, description, lessonIds } = fields;
  const { lang } = editing;
  const number = otherUnits.filter((u) => (Number(u.order) || 0) < fields.order).length + 1;

  const rowOf = (key: string): PickerRow => {
    const lesson = lessons.get(key);
    const elsewhere = otherUnits.find((u) => u.lessonIds.includes(key));
    return {
      key,
      icon: type.icon,
      color: type.color,
      title: lesson ? pickText(lesson.title, ui) || t('Untitled lesson', 'درس بلا عنوان') : t('A lesson that is no longer available', 'درس لم يعد متاحًا'),
      detail: lesson && `${minutes(lesson.estimatedMinutes, ui)}${t(', ', '، ')}${creditOf(lesson).displayName}`,
      note: !lesson
        ? undefined
        : !live.has(key)
          ? t("Learners won't see it until it's published", 'لن يراه المتعلمون قبل نشره')
          : elsewhere
            ? t(`Also in "${pickText(elsewhere.title, ui)}"`, `موجود أيضًا في «${pickText(elsewhere.title, ui)}»`)
            : undefined,
    };
  };
  const shown = lessonIds.flatMap((key) => (live.has(key) ? (lessons.get(key) ?? []) : []));

  return (
    <EditorFrame
      editor={editor}
      type={type}
      icon={ListOrdered}
      title={pickText(title, ui)}
      untitled={t('New unit', 'مرحلة جديدة')}
      checks={checksOfUnit({ title, lessonIds }, ui, (key) => live.has(key))}
      language={language}
      preview={{
        lang,
        borrowed: !hasText(title[lang]) && hasText(title[otherLang(lang)]),
        body: (
          <>
            <p className="text-[13px] font-semibold text-[#60a5fa]">{lang === 'ar' ? `المرحلة ${number}` : `Unit ${number}`}</p>
            <p className="mt-0.5 break-words text-[22px] font-bold leading-snug text-[#f3f6ff]">
              {pickText(title, lang) || <span className="text-[#8592ad]">{t('Untitled unit', 'مرحلة بلا عنوان')}</span>}
            </p>
            {pickText(description, lang) && <p className="mt-1.5 text-sm leading-relaxed text-[#b4bcd0]">{pickText(description, lang)}</p>}
            {shown.length === 0 ? (
              <p className="mt-5 text-sm text-[#9aa5bf]">
                {lessonIds.length
                  ? t('None of its lessons are published yet.', 'لم يُنشر أي من دروسها بعد.')
                  : t('Its lessons will show here.', 'ستظهر دروسها هنا.')}
              </p>
            ) : (
              <ol className="mt-5 space-y-1">
                {shown.map((lesson, i) => (
                  <li key={lesson.id} className="flex min-h-[52px] items-center gap-3.5">
                    <span dir="ltr" className="flex h-[34px] min-w-[42px] flex-shrink-0 items-center justify-center rounded-lg border border-[#3a475f] px-1.5 text-[13px] font-semibold text-[#f3f6ff]">
                      {number}.{i + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-medium leading-snug text-[#f3f6ff]">
                        <bdi>{pickText(lesson.title, lang)}</bdi>
                      </span>
                      <span className="block text-[13px] text-[#9aa5bf]">{minutes(lesson.estimatedMinutes, lang)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </>
        ),
      }}
      learnerHref="#/fundamentals/networking"
      notice={<OwnerNote owner={owner} what={{ en: 'unit', ar: 'مرحلة' }} />}
    >
      <Section>
        <LocalizedInput
          label={t('Title', 'العنوان')}
          value={title}
          onChange={(v) => set('title', v)}
          editing={editing}
          required
          placeholder={{ en: 'How data moves', ar: 'كيف تنتقل البيانات' }}
        />
        <LocalizedInput
          label={t('Description', 'الوصف')}
          value={description}
          onChange={(v) => set('description', v)}
          editing={editing}
          multiline
          rows={2}
          placeholder={{ en: 'One line on what this unit covers', ar: 'سطر واحد عمّا تغطيه المرحلة' }}
        />
        <AuthorsField value={fields.coAuthorIds} onChange={(v) => set('coAuthorIds', v)} owner={owner} />
        <FieldRow min={260}>
          <NumberField
            label={t('Position on the page', 'الترتيب في الصفحة')}
            value={fields.order}
            onChange={(v) => set('order', Math.round(v))}
            min={1}
            hint={t('Units show from the lowest to the highest.', 'تظهر المراحل من الأصغر إلى الأكبر.')}
          />
        </FieldRow>
      </Section>
      <OrderedPicker
        title={t('Lessons', 'الدروس')}
        hint={t('Learners take these in order.', 'يأخذها المتعلمون بهذا الترتيب.')}
        empty={t('No lessons yet. Add some from the list below.', 'لا دروس بعد. أضف من القائمة أدناه.')}
        picked={lessonIds.map(rowOf)}
        onChange={(keys) => set('lessonIds', keys)}
        addTitle={t('Add lessons', 'أضف دروسًا')}
        searchLabel={t('Search lessons', 'ابحث في الدروس')}
        groups={[{ rows: [...lessons.keys()].map(rowOf) }]}
        nothing={t('There are no networking lessons yet. Write one first.', 'لا توجد دروس شبكات بعد. اكتب درسًا أولًا.')}
      />
    </EditorFrame>
  );
};

const NetworkingUnitEditor: React.FC = () => (
  <EditorSession>
    <Editor />
  </EditorSession>
);

export default NetworkingUnitEditor;
