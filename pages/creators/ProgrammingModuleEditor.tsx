import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, Folder, Trophy } from 'lucide-react';
import AuthorsField from '../../components/creators/AuthorsField';
import EditorFrame from '../../components/creators/studio/EditorFrame';
import { EditorSession, MissingItem } from '../../components/creators/studio/EditorSession';
import OwnerNote from '../../components/creators/studio/OwnerNote';
import { checksOfProgrammingModule } from '../../components/creators/studio/checks';
import { FieldRow, LinkField, NumberField, Section, TextField } from '../../components/creators/studio/form';
import { slugFrom } from '../../components/creators/studio/format';
import { studioType } from '../../components/creators/studio/studioTypes';
import { useStudioEditor } from '../../components/creators/studio/useStudioEditor';
import { useWritingLanguage } from '../../components/creators/studio/useWritingLanguage';
import { LocalizedInput } from '../../components/creators/module-editor/fields';
import LessonVideo from '../../components/ui/LessonVideo';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { builtinToEditableProgrammingModule } from '../../data/builtinCourse';
import { getAllProgrammingLanguagesForAdmin, programmingLanguages } from '../../data/programming';
import type { ProgrammingModule } from '../../data/programming/types';
import { getCreatorProgrammingPatches, saveProgrammingAsAdmin, saveProgrammingModule } from '../../services/creatorDataService';
import { hasText, otherLang, pairOf, pickText, type Pair } from '../../services/contentLang';
import { makeCreatorMeta, statusOf, type ContentStatus, type CreatorMeta } from '../../services/creatorTypes';
import { stashGet, stashSet } from '../../services/studioStash';
import { parseYouTubeId } from '../../services/youtube';
import { ADMIN_PROGRAMMING_STASH, type AdminProgrammingStash } from './programmingEditStash';

const type = studioType('programming');
const newId = () => `mod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const EMPTY: Pair = { en: '', ar: '' };

type StudioModule = ProgrammingModule & Partial<CreatorMeta>;

interface Fields {
  title: Pair;
  description: Pair;
  coAuthorIds: string[];
  slug: string;
  /** As typed: a link or an id. */
  video: string;
  order: number;
}

const patchOf = (languageSlug: string) => getCreatorProgrammingPatches().find((p) => p.languageSlug === languageSlug);

const Editor: React.FC = () => {
  const { langSlug = '', moduleId: id } = useParams<{ langSlug: string; moduleId: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  /* Someone else's module, edited in place with its author kept. The server
     allows each write or refuses it. */
  const foreign = params.get('admin') === '1' || params.get('shared') === '1';
  // An admin opening a module that ships with the Academy.
  const builtin = params.get('builtin') === '1' && user?.role === 'admin';

  const [fields, setFields] = useState<Fields>({ title: EMPTY, description: EMPTY, coAuthorIds: [], slug: '', video: '', order: 100 });
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));

  const [missing, setMissing] = useState(false);
  const [owner, setOwner] = useState<{ ownerId: string; ownerName: string } | null>(null);
  const saved = useRef<StudioModule | null>(null);
  const [ownId] = useState(() => id ?? newId());
  const { editing, language } = useWritingLanguage();

  const course = getAllProgrammingLanguagesForAdmin().find((l) => l.slug === langSlug);
  const learnersHave = course?.modules.find((m) => m.id === ownId);

  /* Its concepts are filed under its address, so the address is settled once
     there are any, and two modules can never have the same one. */
  const mine = patchOf(langSlug);
  const drafts = saved.current ? mine?.newConcepts[saved.current.slug] ?? [] : [];
  const settled =
    !!owner || builtin || (saved.current !== null && (statusOf(saved.current) === 'published' || drafts.length > 0 || !!learnersHave?.concepts.length));
  const slugsInUse = new Set([...(course?.modules ?? []), ...(mine?.newModules ?? [])].filter((m) => m.id !== ownId).map((m) => m.slug));
  const freeSlug = (wanted: string): string => {
    let slug = wanted;
    for (let n = 2; slugsInUse.has(slug); n++) slug = `${wanted}-${n}`;
    return slug;
  };

  const persist = async (status: ContentStatus) => {
    const before = saved.current;
    const author = user?.displayName || 'CyberKhana';
    const now = new Date().toISOString();
    const mod: StudioModule = {
      ...(before ?? {}),
      ...(before
        ? { isCreatorContent: true as const, authorName: before.authorName || author, createdAt: before.createdAt || now }
        : makeCreatorMeta(status, author)),
      id: ownId,
      slug: settled && before ? before.slug : freeSlug(slugFrom(fields.slug) || slugFrom(fields.title.en) || ownId),
      title: fields.title,
      description: fields.description,
      coAuthorIds: fields.coAuthorIds,
      order: fields.order,
      videoId: parseYouTubeId(fields.video) || undefined,
      concepts: before?.concepts ?? [],
      status,
      isPublished: status === 'published',
      updatedAt: now,
    };
    if (owner) {
      await saveProgrammingAsAdmin({ ownerId: owner.ownerId, languageSlug: langSlug, kind: 'module', item: mod });
      const stash: AdminProgrammingStash = { kind: 'module', ...owner, languageSlug: langSlug, item: mod };
      stashSet(ADMIN_PROGRAMMING_STASH, JSON.stringify(stash));
      saved.current = mod;
      return { updatedAt: now };
    }
    saveProgrammingModule(langSlug, mod);
    saved.current = patchOf(langSlug)?.newModules.find((m) => m.id === ownId) ?? mod;
    return {
      updatedAt: saved.current.updatedAt ?? now,
      path: id ? undefined : `/creators/programming/edit-module/${langSlug}/${ownId}`,
    };
  };

  const editor = useStudioEditor({
    snapshot: JSON.stringify(fields),
    restore: (text) => setFields((f) => ({ ...f, ...(JSON.parse(text) as Partial<Fields>) })),
    persist,
    existing: !!id,
    worthKeeping: hasText(fields.title.en) || hasText(fields.title.ar),
    remote: !!owner,
    stored: owner ? null : { bucket: 'programming-patches', key: langSlug },
    heldKey: `${owner ? `${owner.ownerId}:` : ''}programming-module:${ownId}`,
  });

  useEffect(() => {
    if (!id || saved.current) return;
    let mod: StudioModule | undefined = foreign ? undefined : patchOf(langSlug)?.newModules.find((m) => m.id === id);
    let base = mod?.updatedAt ?? '';
    if (!mod && builtin) {
      const original = programmingLanguages.find((l) => l.slug === langSlug)?.modules.find((m) => m.id === id);
      if (original) mod = builtinToEditableProgrammingModule(original);
      base = 'builtin';
    }
    if (foreign) {
      try {
        const stash = JSON.parse(stashGet(ADMIN_PROGRAMMING_STASH) ?? 'null') as AdminProgrammingStash | null;
        if (stash?.kind === 'module' && stash.item.id === id) {
          mod = stash.item;
          base = mod.updatedAt ?? '';
          setOwner({ ownerId: stash.ownerId, ownerName: stash.ownerName });
        }
      } catch {
        /* nothing usable was handed over: said below */
      }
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
      video: mod.videoId ?? '',
      order: mod.order,
    });
    editor.loaded({ status: statusOf(mod), updatedAt: base });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (missing || !langSlug) return <MissingItem type={type} foreign={foreign} />;

  const { title, description, slug } = fields;
  const { lang } = editing;
  const languageName = course?.name ?? langSlug;
  const videoId = parseYouTubeId(fields.video);
  /* What it holds, with what learners already have first in line. */
  const concepts = [...(learnersHave?.concepts ?? []), ...drafts.filter((d) => !learnersHave?.concepts.some((c) => c.id === d.id))].sort(
    (a, b) => a.order - b.order
  );

  return (
    <EditorFrame
      editor={editor}
      type={type}
      icon={Folder}
      place={{ label: languageName }}
      title={pickText(title, ui)}
      untitled={t(`New ${languageName} module`, `وحدة ${languageName} جديدة`)}
      checks={checksOfProgrammingModule({ title }, ui)}
      language={language}
      preview={{
        lang,
        borrowed: !hasText(title[lang]) && hasText(title[otherLang(lang)]),
        title: pickText(title, lang) || t('Untitled module', 'وحدة بلا عنوان'),
        body: (
          <>
            {pickText(description, lang) && <p className="text-sm leading-relaxed text-[#b4bcd0]">{pickText(description, lang)}</p>}
            {videoId && <LessonVideo videoId={videoId} title={t('Module video', 'فيديو الوحدة')} className="mt-5" />}
            {concepts.length === 0 ? (
              <p className="mt-5 text-sm text-[#9aa5bf]">{t('Its lessons and challenges will show here.', 'ستظهر دروسها وتحدياتها هنا.')}</p>
            ) : (
              <ol className="mt-5 space-y-1">
                {concepts.map((concept) => {
                  const Icon = concept.type === 'challenge' ? Trophy : BookOpen;
                  const waiting = drafts.some((d) => d.id === concept.id && statusOf(d) !== 'published');
                  return (
                    <li key={concept.id} className="flex min-h-[40px] items-center gap-3 text-sm text-[#d2d7e3]">
                      <Icon size={16} aria-hidden className={`flex-shrink-0 ${concept.type === 'challenge' ? 'text-[#f3a43a]' : 'text-[#9aa5bf]'}`} />
                      <span className="min-w-0">
                        <bdi>{pickText(concept.title, lang) || t('Untitled concept', 'مفهوم بلا عنوان')}</bdi>
                        {waiting && <span className="block text-[13px] text-[#f3a43a]">{t('Hidden until it’s published', 'مخفي حتى يُنشر')}</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        ),
      }}
      learnerHref={`#/fundamentals/programming/${langSlug}`}
      original={!!programmingLanguages.find((l) => l.slug === langSlug)?.modules.some((m) => m.id === id)}
      notice={<OwnerNote owner={owner} builtin={builtin && !owner} what={{ en: 'module', ar: 'وحدة' }} />}
    >
      <Section>
        <LocalizedInput
          label={t('Title', 'العنوان')}
          value={title}
          onChange={(next) =>
            setFields((f) => ({ ...f, title: next, slug: !settled && f.slug === slugFrom(f.title.en) ? slugFrom(next.en) : f.slug }))
          }
          editing={editing}
          required
          placeholder={{ en: 'Control flow', ar: 'التحكم في مسار التنفيذ' }}
        />
        <LocalizedInput
          label={t('Description', 'الوصف')}
          value={description}
          onChange={(v) => set('description', v)}
          editing={editing}
          multiline
          placeholder={{ en: 'One line on what it covers', ar: 'سطر واحد عمّا تغطيه الوحدة' }}
        />
        <AuthorsField value={fields.coAuthorIds} onChange={(v) => set('coAuthorIds', v)} owner={owner} />
        <TextField
          label={t('YouTube video (optional)', 'فيديو يوتيوب (اختياري)')}
          value={fields.video}
          onChange={(v) => set('video', v)}
          placeholder="https://youtu.be/dQw4w9WgXcQ"
          mono
          hint={t('Shown at the top of each of its lessons.', 'يظهر أعلى كل درس من دروسها.')}
          problem={
            hasText(fields.video) && !videoId
              ? t('No video found in this. Paste the link to one YouTube video, or its ID.', 'لم نجد فيديو هنا. الصق رابط فيديو واحد من يوتيوب أو معرّفه.')
              : undefined
          }
        />
        <FieldRow min={260}>
          <LinkField
            value={slug}
            onChange={(v) => set('slug', v)}
            disabled={settled}
            hint={
              settled
                ? t('It stays as it is, since the concepts inside are found through it.', 'يبقى كما هو، فالمفاهيم داخل الوحدة مرتبطة به.')
                : t('It is settled once the module has a concept in it.', 'يثبت بعد إضافة أول مفهوم إلى الوحدة.')
            }
            problem={
              !settled && slugsInUse.has(slugFrom(slug))
                ? t(`Another module has this link, so this one gets ${freeSlug(slugFrom(slug))}.`, 'وحدة أخرى تستخدم هذا الرابط، لذا سيُضاف رقم في نهايته.')
                : undefined
            }
          />
          <NumberField
            label={t('Order', 'الترتيب')}
            value={fields.order}
            onChange={(v) => set('order', v)}
            hint={t('Lower numbers come first.', 'الأرقام الأصغر تظهر أولًا.')}
          />
        </FieldRow>
      </Section>
    </EditorFrame>
  );
};

const ProgrammingModuleEditor: React.FC = () => (
  <EditorSession>
    <Editor />
  </EditorSession>
);

export default ProgrammingModuleEditor;
